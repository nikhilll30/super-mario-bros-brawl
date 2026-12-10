// ============================================================================
// SUPER MARIO BROS. BRAWL — 60FPS PHYSICS, COMBAT & MATCH SIMULATION ENGINE
// ============================================================================

import { computeAIInput } from './ai';
import { createEmptyInput, InputManager } from './input';
import { spawnSmashBall, updateItems } from './items';
import { FIGHTER_ROSTER } from './roster';
import { STAGES } from './stages';
import type {
  ActiveHitbox,
  FighterState,
  GameWorld,
  InputSnapshot,
  MatchConfig,
  MatchStats,
  MoveKind,
  MoveSpec,
  PlatformDef,
  Projectile,
} from './types';

interface FighterExtras {
  doubleTapDownTimer: number;
  prevDown: boolean;
  jabQueued: boolean;
  lastAttackerId: number | null;
  lastAttackerTimer: number;
  rollDir: 1 | -1;
  airDodgeUsed: boolean;
  parasolGliding: boolean;
  marioFinaleTimer: number;
  negativeZoneTimer: number;
  peachBlossomTimer: number;
  wahPocalypseTimer: number;
  dragonFireCooldown: number;
  pummelCooldown: number;
  bowserSlamLanded: boolean;
  starHitCooldowns: Map<number, number>;
  misfire: boolean;
  techWindow: number;
}

const fighterExtrasMap = new WeakMap<FighterState, FighterExtras>();

function getExtras(f: FighterState): FighterExtras {
  let ex = fighterExtrasMap.get(f);
  if (!ex) {
    ex = {
      doubleTapDownTimer: 0,
      prevDown: false,
      jabQueued: false,
      lastAttackerId: null,
      lastAttackerTimer: 0,
      rollDir: f.facing,
      airDodgeUsed: false,
      parasolGliding: false,
      marioFinaleTimer: 0,
      negativeZoneTimer: 0,
      peachBlossomTimer: 0,
      wahPocalypseTimer: 0,
      dragonFireCooldown: 0,
      pummelCooldown: 0,
      bowserSlamLanded: false,
      starHitCooldowns: new Map<number, number>(),
      misfire: false,
      techWindow: 0,
    };
    fighterExtrasMap.set(f, ex);
  }
  return ex;
}

// ============================================================================
// GEOMETRY & HELPERS
// ============================================================================

function getMainPlatform(world: GameWorld): PlatformDef {
  return (
    world.stage.platforms.find((p) => !p.passThrough) ??
    world.stage.platforms[0]
  );
}

function findSpawnPlatform(
  platforms: PlatformDef[],
  x: number,
  y: number
): PlatformDef | null {
  let best: PlatformDef | null = null;
  let bestY = Infinity;
  for (const p of platforms) {
    if (x >= p.x && x <= p.x + p.width && p.y >= y - 20 && p.y < bestY) {
      bestY = p.y;
      best = p;
    }
  }
  return best;
}

function getHurtbox(f: FighterState): {
  cx: number;
  cy: number;
  halfW: number;
  halfH: number;
} {
  const w = f.def.width * f.scale;
  const h = f.def.height * f.scale * (f.action === 'crouch' ? 0.68 : 1);
  return {
    cx: f.x,
    cy: f.y - h * 0.5,
    halfW: w * 0.5,
    halfH: h * 0.5,
  };
}

function circleIntersectsHurtbox(
  cx: number,
  cy: number,
  radius: number,
  target: FighterState
): boolean {
  const hb = getHurtbox(target);
  const dx = Math.max(0, Math.abs(cx - hb.cx) - hb.halfW);
  const dy = Math.max(0, Math.abs(cy - hb.cy) - hb.halfH);
  return dx * dx + dy * dy <= radius * radius;
}

function computeBrawlKnockback(
  damageAfterHit: number,
  hitDamage: number,
  victimWeight: number,
  kbg: number,
  bkb: number
): number {
  const p = damageAfterHit;
  const d = hitDamage;
  const w = victimWeight;
  return (
    (((p / 10 + (p * d) / 20) * (200 / (w + 100)) * 1.4 + 18) * kbg * 0.12) +
    bkb
  );
}

function predictLethalHit(
  world: GameWorld,
  x: number,
  y: number,
  vx: number,
  vy: number,
  kb: number
): boolean {
  if (kb < 20) return false;
  if (kb >= 28.5) return true;

  let sx = x;
  let sy = y;
  let svx = vx;
  let svy = vy;
  const bz = world.stage.blastZones;
  const grav = 0.45 * world.stage.gravityScale;

  for (let t = 0; t < 34; t++) {
    sx += svx;
    sy += svy;
    svx *= 0.986;
    svy = svy * 0.99 + grav;
    if (sx < bz.left || sx > bz.right || sy < bz.top || sy > bz.bottom) {
      return true;
    }
  }
  return false;
}

function isMoveAerial(kind: MoveKind | null): boolean {
  return (
    kind === 'nair' ||
    kind === 'fair' ||
    kind === 'bair' ||
    kind === 'uair' ||
    kind === 'dair'
  );
}

// ============================================================================
// WORLD CREATION & TRAINING HELPERS
// ============================================================================

export function createGameWorld(config: MatchConfig): GameWorld {
  const stage = STAGES[config.stageId] ?? STAGES.battlefield;
  const activeSlots = config.slots.filter((s) => s.control !== 'OFF');
  const slotsToUse =
    activeSlots.length > 0 ? activeSlots : config.slots.slice(0, 1);

  const mainPlat =
    stage.platforms.find((p) => !p.passThrough) ?? stage.platforms[0];

  const fighters: FighterState[] = slotsToUse.map((slot, idx) => {
    const def = FIGHTER_ROSTER[slot.fighterId] ?? FIGHTER_ROSTER.mario;
    const spawn = stage.spawns[idx % stage.spawns.length] ?? {
      x: 600 + idx * 140,
      y: mainPlat ? mainPlat.y - 40 : 500,
      facing: idx % 2 === 0 ? 1 : -1,
    };

    const plat = findSpawnPlatform(stage.platforms, spawn.x, spawn.y) ?? mainPlat;
    const startY = plat ? plat.y : spawn.y;

    const initialStocks = config.trainingMode
      ? 99
      : config.mode === 'stock'
        ? Math.max(1, config.stocks)
        : 99;

    const fighter: FighterState = {
      id: slot.slotIndex,
      slot: { ...slot },
      def,
      x: spawn.x,
      y: startY,
      vx: 0,
      vy: 0,
      facing: spawn.facing,
      grounded: Boolean(plat),
      onPlatformId: plat ? plat.id : null,
      jumpsRemaining: def.maxJumps,
      action: 'idle',
      actionFrame: 0,
      currentMove: null,
      moveHitIds: new Set<number>(),
      smashCharge: 0,
      damage: 0,
      stocks: initialStocks,
      kos: 0,
      falls: 0,
      damageDealt: 0,
      maxLaunchSpeed: 0,
      finalSmashesUsed: 0,
      hitstunFrames: 0,
      hitlagFrames: 0,
      invincibleFrames: 0,
      respawnPlatformFrames: 0,
      shieldHp: 100,
      shieldActive: false,
      ledgeCooldown: 0,
      ledgeSide: null,
      ledgePlatformId: null,
      grabTargetId: null,
      grabbedById: null,
      grabTimer: 0,
      hasFinalSmash: false,
      finalSmashTimer: 0,
      giantTimer: 0,
      starTimer: 0,
      gigaBowserTimer: 0,
      superDragonTimer: 0,
      peachFloatTimer: 90,
      upBUsed: false,
      dropThroughTimer: 0,
      comboCount: 0,
      jabStep: 0,
      animTime: idx * 0.7,
      squashX: 1,
      squashY: 1,
      hitFlash: 0,
      lastDamagedTime: -999,
      scale: 1,
      lastInput: createEmptyInput(),
    };

    getExtras(fighter);
    return fighter;
  });

  const centerX = mainPlat
    ? mainPlat.x + mainPlat.width * 0.5
    : stage.worldWidth * 0.5;
  const centerY = mainPlat ? mainPlat.y - 120 : stage.worldHeight * 0.5;

  return {
    config: { ...config, slots: config.slots.map((s) => ({ ...s })) },
    stage,
    fighters,
    projectiles: [],
    items: [],
    activeHitboxes: [],
    camera: {
      x: centerX,
      y: centerY,
      zoom: 0.94,
      targetX: centerX,
      targetY: centerY,
      targetZoom: 0.94,
      shakeMagnitude: 0,
      shakeX: 0,
      shakeY: 0,
    },
    frame: 0,
    timeRemaining: config.trainingMode ? 999 : Math.max(30, config.timeSeconds),
    countdownTimer: config.trainingMode ? 0 : 48,
    countdownStage: config.trainingMode ? -1 : 3,
    globalHitlag: 0,
    slowMoTimer: 0,
    paused: false,
    matchOver: false,
    matchEndTimer: 0,
    showHitboxes: false,
    killSpark: null,
    finalSmashBanner: null,
    screenFlash: 0,
    screenFlashColor: '#ffffff',
    darkOverlayAlpha: 0,
    events: [],
    nextEntityId: 100,
    stats: null,
  };
}

export function triggerTrainingSmashBall(world: GameWorld): void {
  // Replace any existing Smash Ball with a fresh easily-reachable one
  world.items = world.items.filter((it) => it.kind !== 'smash_ball');
  spawnSmashBall(world);
  const ball = world.items.find((it) => it.kind === 'smash_ball');
  if (ball) {
    const main = getMainPlatform(world);
    ball.x = main ? main.x + main.width * 0.5 : 800;
    ball.y = main ? main.y - 165 : 400;
    ball.hp = 14;
    ball.maxHp = 14;
  }
}

export function resetTrainingDamage(world: GameWorld): void {
  for (const f of world.fighters) {
    f.damage = 0;
    f.comboCount = 0;
    f.shieldHp = 100;
    f.hitFlash = 0;
  }
}

// ============================================================================
// MATCH STATS & VICTORY EVALUATION
// ============================================================================

function buildMatchStats(world: GameWorld): MatchStats {
  const placements = world.fighters.map((f) => {
    const score =
      world.config.mode === 'stock'
        ? f.stocks * 100 + f.kos * 10 - f.falls * 2 + Math.round(f.damageDealt * 0.05)
        : (f.kos - f.falls) * 100 + Math.round(f.damageDealt * 0.1);

    return {
      slot: { ...f.slot },
      fighterName: f.def.name,
      stocksLeft: Math.max(0, f.stocks),
      kos: f.kos,
      falls: f.falls,
      damageDealt: Math.round(f.damageDealt),
      maxLaunchSpeed: Math.round(f.maxLaunchSpeed * 10) / 10,
      finalSmashesUsed: f.finalSmashesUsed,
      score,
    };
  });

  placements.sort((a, b) => {
    if (world.config.mode === 'stock' && b.stocksLeft !== a.stocksLeft) {
      return b.stocksLeft - a.stocksLeft;
    }
    if (b.score !== a.score) return b.score - a.score;
    if (b.kos !== a.kos) return b.kos - a.kos;
    return b.damageDealt - a.damageDealt;
  });

  const top = placements[0];
  const second = placements[1];
  const isDraw =
    Boolean(top && second) &&
    top.stocksLeft === second.stocksLeft &&
    top.kos === second.kos &&
    top.falls === second.falls &&
    top.damageDealt === second.damageDealt;

  return {
    winnerSlotId: top ? top.slot.slotIndex : 0,
    isDraw,
    durationSeconds: Math.round(world.frame / 60),
    placements,
  };
}

function endMatch(world: GameWorld): void {
  if (world.matchOver) return;
  world.matchOver = true;
  world.matchEndTimer = 110;
  world.slowMoTimer = 46;
  world.stats = buildMatchStats(world);
  world.events.push({
    type: 'game_end',
    text: 'GAME!',
    color: '#facc15',
  });
}

// ============================================================================
// DAMAGE, KNOCKBACK & HIT APPLICATION
// ============================================================================

function releaseGrab(world: GameWorld, holder: FighterState): void {
  if (holder.grabTargetId !== null) {
    const victim = world.fighters.find((f) => f.id === holder.grabTargetId);
    if (victim && victim.grabbedById === holder.id) {
      victim.grabbedById = null;
      if (victim.action === 'grabbed') {
        victim.action = victim.grounded ? 'idle' : 'airborne';
        victim.actionFrame = 0;
      }
    }
    holder.grabTargetId = null;
  }
}

interface HitParams {
  attacker: FighterState | null;
  victim: FighterState;
  damage: number;
  bkb: number;
  kbg: number;
  angleDeg: number;
  directionSign: 1 | -1;
  effect: MoveSpec['effect'];
  hitlag: number;
  hitX: number;
  hitY: number;
  reflectorFlip?: boolean;
  unblockable?: boolean;
}

function applyHitToFighter(world: GameWorld, params: HitParams): void {
  const {
    attacker,
    victim,
    damage,
    bkb,
    kbg,
    angleDeg,
    directionSign,
    effect,
    hitlag,
    hitX,
    hitY,
    reflectorFlip,
    unblockable,
  } = params;

  if (victim.action === 'ko' || victim.action === 'respawn') return;
  if (victim.invincibleFrames > 0 || victim.starTimer > 0) return;

  // Release any grab the victim was holding or held in
  if (victim.grabTargetId !== null) {
    releaseGrab(world, victim);
  }
  if (victim.grabbedById !== null) {
    const prevHolder = world.fighters.find((f) => f.id === victim.grabbedById);
    if (prevHolder && prevHolder !== attacker) {
      releaseGrab(world, prevHolder);
    }
  }

  // Shield block check
  if (
    !unblockable &&
    victim.shieldActive &&
    (victim.action === 'shield' || victim.action === 'shield_stun')
  ) {
    const shieldDmg = damage * 1.15 + 3;
    victim.shieldHp = Math.max(0, victim.shieldHp - shieldDmg);
    victim.vx = directionSign * Math.min(9, 2.5 + damage * 0.3);
    victim.hitlagFrames = Math.max(3, Math.round(hitlag * 0.6));
    if (attacker) {
      attacker.hitlagFrames = Math.max(
        attacker.hitlagFrames,
        Math.round(hitlag * 0.5)
      );
    }

    if (victim.shieldHp <= 0) {
      triggerShieldBreak(world, victim);
    } else {
      victim.action = 'shield_stun';
      victim.actionFrame = 0;
      world.events.push({
        type: 'shield_hit',
        x: hitX,
        y: hitY,
        power: damage,
        slotId: victim.id,
        color: victim.slot.playerColor,
      });
    }
    return;
  }

  // Scale damage for Giant Mushroom & Giga Bowser
  let finalDamage = damage;
  let kbScale = 1.0;
  if (attacker) {
    if (attacker.gigaBowserTimer > 0) {
      finalDamage *= 1.42;
      kbScale *= 1.32;
    } else if (attacker.giantTimer > 0) {
      finalDamage *= 1.25;
      kbScale *= 1.18;
    }
  }

  // Check Super Armor (Giga Bowser, Bowser armored moves, Yoshi armored double-jump)
  const victimMove =
    victim.currentMove &&
    (victim.action === 'attack' || victim.action === 'special')
      ? victim.def.moves[victim.currentMove]
      : null;
  const hasArmor =
    victim.gigaBowserTimer > 0 ||
    victim.superDragonTimer > 0 ||
    Boolean(victimMove?.armor) ||
    (victim.def.id === 'yoshi' &&
      victim.action === 'airborne' &&
      victim.vy < -3 &&
      victim.jumpsRemaining === 0 &&
      finalDamage < 14);

  // Apply damage & stats
  victim.damage = Math.min(999, victim.damage + finalDamage);
  victim.hitFlash = 10;
  victim.lastDamagedTime = world.frame;
  if (attacker && attacker.id !== victim.id) {
    attacker.damageDealt += finalDamage;
    const vex = getExtras(victim);
    vex.lastAttackerId = attacker.id;
    vex.lastAttackerTimer = 420;
    if (victim.action === 'hitstun' || victim.action === 'tumble') {
      attacker.comboCount++;
    } else {
      attacker.comboCount = 1;
    }
  }

  // Super Cape flip effect!
  if (reflectorFlip) {
    victim.facing = victim.facing === 1 ? -1 : 1;
    victim.vx = -victim.vx * 0.65;
  }

  // Effective weight (Giant / Giga Bowser are much heavier)
  const effectiveWeight =
    victim.def.weight *
    (victim.gigaBowserTimer > 0 ? 1.55 : victim.giantTimer > 0 ? 1.28 : 1.0);

  const kb =
    computeBrawlKnockback(
      victim.damage,
      finalDamage,
      effectiveWeight,
      kbg,
      bkb
    ) * kbScale;

  // Launch angle (0 = forward, 90 = up, 145 = back-up, 270 = meteor spike)
  const rad = (angleDeg * Math.PI) / 180;
  let vx = Math.cos(rad) * directionSign * kb;
  let vy = -Math.sin(rad) * kb;

  // Meteor spike onto grounded target bounces them upward slightly!
  if (victim.grounded && vy > 2 && angleDeg >= 220 && angleDeg <= 320) {
    vy = -Math.abs(vy) * 0.65;
  }

  const launchSpeed = Math.hypot(vx, vy);
  const lethal = !hasArmor && predictLethalHit(world, victim.x, victim.y - 34, vx, vy, kb);
  const actualHitlag = Math.max(
    3,
    Math.min(18, Math.round(hitlag * (lethal ? 1.45 : 1)))
  );

  if (attacker) {
    attacker.hitlagFrames = Math.max(attacker.hitlagFrames, actualHitlag);
  }

  if (!hasArmor) {
    victim.vx = vx;
    victim.vy = vy;
    victim.grounded = false;
    victim.onPlatformId = null;
    victim.action = 'hitstun';
    victim.actionFrame = 0;
    victim.currentMove = null;
    victim.smashCharge = 0;
    victim.shieldActive = false;
    victim.hitstunFrames = Math.min(72, Math.max(8, Math.round(kb * 1.85)));
    victim.hitlagFrames = actualHitlag;
    victim.squashX = 1.26;
    victim.squashY = 0.78;
    getExtras(victim).parasolGliding = false;
    getExtras(victim).jabQueued = false;

    if (launchSpeed > victim.maxLaunchSpeed) {
      victim.maxLaunchSpeed = launchSpeed;
    }
    if (attacker && launchSpeed > attacker.maxLaunchSpeed) {
      attacker.maxLaunchSpeed = launchSpeed;
    }
  } else {
    // Armored tanking: minor flinch flash only
    victim.hitlagFrames = Math.max(victim.hitlagFrames, Math.round(actualHitlag * 0.5));
  }

  // Camera shake scaled to hit power
  const shake = Math.min(18, kb * 0.55);
  world.camera.shakeMagnitude = Math.max(world.camera.shakeMagnitude, shake);

  // Red Kill-Spark cinematic freeze/zoom on lethal hits!
  const worldAngle = Math.atan2(vy, vx);
  if (lethal) {
    world.killSpark = {
      x: hitX,
      y: hitY,
      angle: worldAngle,
      timer: 28,
      maxTimer: 28,
    };
    world.globalHitlag = Math.max(world.globalHitlag, 14);
    world.slowMoTimer = Math.max(world.slowMoTimer, 22);
    world.camera.shakeMagnitude = Math.max(world.camera.shakeMagnitude, 20);
    world.screenFlash = Math.max(world.screenFlash, 0.45);
    world.screenFlashColor = '#ef4444';
  }

  world.events.push({
    type: 'hit',
    x: hitX,
    y: hitY,
    power: kb,
    angle: worldAngle,
    effect,
    slotId: victim.id,
    fighterId: victim.def.id,
    color: attacker ? attacker.def.accentColor : '#ffffff',
    lethal,
  });
}

function triggerShieldBreak(world: GameWorld, f: FighterState): void {
  f.shieldHp = 35;
  f.shieldActive = false;
  f.action = 'shield_break';
  f.actionFrame = 0;
  f.currentMove = null;
  f.vy = -12.5;
  f.vx = 0;
  f.grounded = false;
  f.onPlatformId = null;
  world.camera.shakeMagnitude = Math.max(world.camera.shakeMagnitude, 14);
  world.screenFlash = Math.max(world.screenFlash, 0.4);
  world.screenFlashColor = '#38bdf8';

  world.events.push({
    type: 'shield_break',
    x: f.x,
    y: f.y - f.def.height * 0.5,
    slotId: f.id,
    fighterId: f.def.id,
    color: f.slot.playerColor,
    text: 'SHIELD BREAK!',
  });
}

// ============================================================================
// PROJECTILE SPAWNING & SIMULATION
// ============================================================================

function spawnProjectile(
  world: GameWorld,
  owner: FighterState,
  kind: Projectile['kind'],
  overrides: Partial<Projectile> = {}
): Projectile {
  const dir = owner.facing;
  const cx = owner.x + dir * 32 * owner.scale;
  const cy = owner.y - 36 * owner.scale;

  const base: Projectile = {
    id: world.nextEntityId++,
    ownerId: owner.id,
    fighterId: owner.def.id,
    kind,
    x: cx,
    y: cy,
    vx: dir * 10,
    vy: 0,
    radius: 14,
    damage: 7,
    baseKnockback: 3.6,
    knockbackGrowth: 0.55,
    angle: 42,
    life: 95,
    maxLife: 95,
    bounces: 0,
    gravity: 0,
    effect: 'fire',
    color: owner.def.accentColor,
    hitTargets: new Set<number>(),
    rotation: 0,
    ...overrides,
  };

  world.projectiles.push(base);
  return base;
}

function explodeProjectile(world: GameWorld, proj: Projectile): void {
  const radius = proj.kind === 'wah_meteor' ? 145 : 130;
  const attacker = world.fighters.find((f) => f.id === proj.ownerId) ?? null;

  world.camera.shakeMagnitude = Math.max(
    world.camera.shakeMagnitude,
    proj.kind === 'wah_meteor' ? 15 : 12
  );
  world.events.push({
    type: 'explosion',
    x: proj.x,
    y: proj.y,
    power: proj.kind === 'wah_meteor' ? 1.35 : 1.1,
    color: proj.color,
    effect: proj.effect,
  });

  for (const target of world.fighters) {
    if (target.id === proj.ownerId) continue;
    if (target.action === 'ko' || target.action === 'respawn') continue;
    if (!circleIntersectsHurtbox(proj.x, proj.y, radius, target)) continue;
    if (proj.hitTargets.has(target.id)) continue;
    proj.hitTargets.add(target.id);

    const dir: 1 | -1 = target.x >= proj.x ? 1 : -1;
    applyHitToFighter(world, {
      attacker,
      victim: target,
      damage: proj.damage,
      bkb: proj.baseKnockback,
      kbg: proj.knockbackGrowth,
      angleDeg: proj.angle,
      directionSign: dir,
      effect: proj.effect,
      hitlag: proj.kind === 'wah_meteor' ? 11 : 8,
      hitX: proj.x,
      hitY: proj.y,
    });
  }
}

function updateProjectiles(world: GameWorld): void {
  const bz = world.stage.blastZones;

  for (let i = world.projectiles.length - 1; i >= 0; i--) {
    const p = world.projectiles[i];
    p.life--;
    p.rotation += 0.22 * (p.vx >= 0 ? 1 : -1);

    // Mario Finale sinusoidal twin flame waves!
    if (p.kind === 'mario_finale') {
      const elapsed = p.maxLife - p.life;
      const waveSign = p.bounces >= 0 ? 1 : -1;
      p.vy = Math.cos(elapsed * 0.28) * 6.8 * waveSign;
      // Refresh multi-hit every 10 frames so sweeping flame hits cleanly
      if (elapsed % 10 === 0) {
        p.hitTargets.clear();
      }
    } else {
      p.vy += p.gravity * world.stage.gravityScale;
    }

    const prevY = p.y;
    p.x += p.vx;
    p.y += p.vy;

    // Platform interactions (bouncing fireballs, tennis balls, bob-omb toss, wah_meteor impact)
    let exploded = false;
    for (const plat of world.stage.platforms) {
      if (
        p.x >= plat.x - p.radius * 0.4 &&
        p.x <= plat.x + plat.width + p.radius * 0.4 &&
        prevY + p.radius * 0.6 <= plat.y + 10 &&
        p.y + p.radius * 0.6 >= plat.y &&
        p.vy > 0
      ) {
        if (p.kind === 'wah_meteor') {
          if (!plat.passThrough) {
            explodeProjectile(world, p);
            exploded = true;
            break;
          }
        } else if (p.bounces > 0) {
          p.y = plat.y - p.radius * 0.6;
          p.vy = -Math.max(5.5, Math.abs(p.vy) * 0.72);
          p.bounces--;
        } else if (p.kind === 'bobomb_toss') {
          explodeProjectile(world, p);
          exploded = true;
          break;
        } else if (p.kind === 'turnip' || p.kind === 'egg') {
          p.life = 0;
          break;
        }
      }
    }

    if (exploded) {
      world.projectiles.splice(i, 1);
      continue;
    }

    // Reflector hitbox interaction (Mario Cape, Peach Toad, Waluigi Racket Dash)
    let reflected = false;
    for (const hb of world.activeHitboxes) {
      if (!hb.reflector || hb.ownerId === p.ownerId) continue;
      if (p.kind === 'mario_finale' || p.kind === 'wah_meteor') continue;
      const dist = Math.hypot(hb.x - p.x, hb.y - p.y);
      if (dist <= hb.radius + p.radius + 8) {
        p.ownerId = hb.ownerId;
        p.vx = -p.vx * 1.4;
        p.vy = -Math.abs(p.vy) * 0.5 - 1.2;
        p.damage *= 1.35;
        p.baseKnockback *= 1.15;
        p.life = Math.min(p.maxLife, p.life + 45);
        p.hitTargets.clear();
        reflected = true;
        world.events.push({
          type: 'reflect',
          x: p.x,
          y: p.y,
          slotId: hb.ownerId,
          color: '#38bdf8',
        });
        break;
      }
    }
    if (reflected) continue;

    // Fighter collision
    let removeProj = false;
    const owner = world.fighters.find((f) => f.id === p.ownerId) ?? null;

    for (const target of world.fighters) {
      if (target.id === p.ownerId) continue;
      if (target.action === 'ko' || target.action === 'respawn') continue;
      if (p.hitTargets.has(target.id)) continue;
      if (!circleIntersectsHurtbox(p.x, p.y, p.radius, target)) continue;

      if (p.kind === 'bobomb_toss' || p.kind === 'wah_meteor') {
        explodeProjectile(world, p);
        removeProj = true;
        break;
      }

      p.hitTargets.add(target.id);
      const dir: 1 | -1 =
        Math.abs(p.vx) > 0.2 ? (p.vx >= 0 ? 1 : -1) : target.x >= p.x ? 1 : -1;

      applyHitToFighter(world, {
        attacker: owner,
        victim: target,
        damage: p.damage,
        bkb: p.baseKnockback,
        kbg: p.knockbackGrowth,
        angleDeg: p.angle,
        directionSign: dir,
        effect: p.effect,
        hitlag: p.kind === 'mario_finale' ? 4 : 5,
        hitX: p.x,
        hitY: p.y,
      });

      if (p.kind !== 'mario_finale' && p.kind !== 'flame') {
        removeProj = true;
        break;
      }
    }

    if (
      removeProj ||
      p.life <= 0 ||
      p.x < bz.left - 120 ||
      p.x > bz.right + 120 ||
      p.y < bz.top - 160 ||
      p.y > bz.bottom + 120
    ) {
      if (p.kind === 'bobomb_toss' && !removeProj && p.life <= 0) {
        explodeProjectile(world, p);
      }
      world.projectiles.splice(i, 1);
    }
  }
}

// ============================================================================
// FIGHTER MOVE INITIATION & SPECIALS
// ============================================================================

function startMove(
  f: FighterState,
  kind: MoveKind,
  action: 'attack' | 'special' | 'grab' | 'throw' | 'final_smash'
): void {
  f.action = action;
  f.actionFrame = 0;
  f.currentMove = kind;
  f.moveHitIds.clear();
  f.shieldActive = false;
  const ex = getExtras(f);
  ex.jabQueued = false;
  ex.bowserSlamLanded = false;
  ex.misfire = false;
}

function startSmashCharge(
  world: GameWorld,
  f: FighterState,
  kind: 'fsmash' | 'usmash' | 'dsmash'
): void {
  f.action = 'smash_charge';
  f.actionFrame = 0;
  f.currentMove = kind;
  f.smashCharge = 0;
  f.moveHitIds.clear();
  f.shieldActive = false;
  f.vx *= 0.35;
  world.events.push({
    type: 'smash_charge',
    x: f.x,
    y: f.y - f.def.height * 0.5,
    slotId: f.id,
    fighterId: f.def.id,
    color: f.def.auraColor,
  });
}

function unleashFinalSmash(world: GameWorld, f: FighterState): void {
  const ex = getExtras(f);
  f.hasFinalSmash = false;
  f.finalSmashTimer = 0;
  f.finalSmashesUsed++;
  f.shieldActive = false;
  f.smashCharge = 0;
  f.moveHitIds.clear();

  world.finalSmashBanner = {
    fighterId: f.def.id,
    fighterName: f.def.name,
    moveName: f.def.specialNames.finalSmash,
    accentColor: f.def.accentColor,
    timer: 72,
    maxTimer: 72,
  };
  world.globalHitlag = Math.max(world.globalHitlag, 22);
  world.darkOverlayAlpha = 0.65;
  world.screenFlash = 0.8;
  world.screenFlashColor = f.def.auraColor;
  world.camera.shakeMagnitude = Math.max(world.camera.shakeMagnitude, 18);

  world.events.push({
    type: 'final_smash',
    x: f.x,
    y: f.y - f.def.height * 0.5,
    slotId: f.id,
    fighterId: f.def.id,
    color: f.def.accentColor,
    text: f.def.specialNames.finalSmash,
  });

  switch (f.def.id) {
    case 'mario': {
      startMove(f, 'final_smash', 'final_smash');
      f.invincibleFrames = Math.max(f.invincibleFrames, 95);
      f.vx = 0;
      f.vy = 0;
      ex.marioFinaleTimer = 78;
      break;
    }
    case 'luigi': {
      startMove(f, 'final_smash', 'final_smash');
      f.invincibleFrames = Math.max(f.invincibleFrames, 110);
      f.vx = 0;
      f.vy = 0;
      ex.negativeZoneTimer = 105;
      break;
    }
    case 'bowser': {
      // GIGA BOWSER transformation!
      f.gigaBowserTimer = 480;
      f.invincibleFrames = Math.max(f.invincibleFrames, 45);
      f.action = 'idle';
      f.actionFrame = 0;
      f.currentMove = null;
      f.squashX = 1.35;
      f.squashY = 1.35;
      // Transformation shockwave pushes nearby foes
      for (const other of world.fighters) {
        if (other.id === f.id || other.action === 'ko' || other.action === 'respawn')
          continue;
        if (Math.hypot(other.x - f.x, other.y - f.y) < 190) {
          applyHitToFighter(world, {
            attacker: f,
            victim: other,
            damage: 12,
            bkb: 7.5,
            kbg: 0.9,
            angleDeg: 55,
            directionSign: other.x >= f.x ? 1 : -1,
            effect: 'fire',
            hitlag: 8,
            hitX: other.x,
            hitY: other.y - 34,
          });
        }
      }
      break;
    }
    case 'peach': {
      startMove(f, 'final_smash', 'final_smash');
      f.invincibleFrames = Math.max(f.invincibleFrames, 100);
      f.vx = 0;
      f.vy = 0;
      // Heal Peach 35%!
      f.damage = Math.max(0, f.damage - 35);
      ex.peachBlossomTimer = 90;
      break;
    }
    case 'yoshi': {
      // SUPER DRAGON transformation!
      f.superDragonTimer = 420;
      f.invincibleFrames = Math.max(f.invincibleFrames, 45);
      f.grounded = false;
      f.onPlatformId = null;
      f.action = 'airborne';
      f.actionFrame = 0;
      f.currentMove = null;
      f.vy = -7;
      ex.dragonFireCooldown = 8;
      break;
    }
    case 'waluigi': {
      startMove(f, 'final_smash', 'final_smash');
      f.invincibleFrames = Math.max(f.invincibleFrames, 100);
      f.vx = 0;
      f.vy = 0;
      ex.wahPocalypseTimer = 96;
      break;
    }
  }
}

function handleSpecialFrame(
  world: GameWorld,
  f: FighterState,
  input: InputSnapshot
): void {
  const kind = f.currentMove;
  if (!kind) return;
  const spec = f.def.moves[kind];
  const ex = getExtras(f);
  const frame = f.actionFrame;

  // Apply velocity boost right at startup end
  if (frame === spec.startup && spec.velocityBoost) {
    let bx = spec.velocityBoost.x * f.facing;
    let by = spec.velocityBoost.y;

    // Luigi Green Missile occasional Misfire!
    if (f.def.id === 'luigi' && kind === 'side_b') {
      ex.misfire = Math.random() < 0.14;
      if (ex.misfire) {
        bx *= 1.38;
        world.camera.shakeMagnitude = Math.max(world.camera.shakeMagnitude, 10);
        world.events.push({
          type: 'explosion',
          x: f.x,
          y: f.y - 34,
          power: 0.9,
          color: '#4ade80',
          effect: 'fire',
        });
      }
    }

    if (kind === 'up_b') {
      // Allow slight horizontal steering on Up-B
      if (Math.abs(input.moveX) > 0.25) {
        f.facing = input.moveX > 0 ? 1 : -1;
        bx = Math.abs(spec.velocityBoost.x) * Math.sign(input.moveX) * 1.15;
      }
      f.grounded = false;
      f.onPlatformId = null;
    }

    f.vx = bx;
    f.vy = by;
  }

  // Bowser Bomb & Yoshi Bomb: brief upward hop during startup, then slam down
  if (
    (f.def.id === 'bowser' || f.def.id === 'yoshi') &&
    kind === 'down_b'
  ) {
    if (frame === 2) {
      f.grounded = false;
      f.onPlatformId = null;
      f.vy = -8.5;
      f.vx = f.facing * 2.5;
    }
    if (frame >= spec.startup && !ex.bowserSlamLanded) {
      f.vy = Math.max(f.vy, spec.velocityBoost?.y ?? 17.5);
      f.vx *= 0.85;
      if (f.grounded) {
        ex.bowserSlamLanded = true;
        world.camera.shakeMagnitude = Math.max(world.camera.shakeMagnitude, 13);
        world.events.push({
          type: 'explosion',
          x: f.x,
          y: f.y,
          power: 1.0,
          color: f.def.accentColor,
          effect: 'meteor',
        });
        // Landing shockwave hitbox
        world.activeHitboxes.push({
          id: world.nextEntityId++,
          ownerId: f.id,
          x: f.x,
          y: f.y - 20,
          radius: 78 * f.scale,
          damage: spec.damage * 0.85,
          baseKnockback: spec.baseKnockback,
          knockbackGrowth: spec.knockbackGrowth,
          angle: 68,
          effect: 'meteor',
          hitlag: 10,
          hitTargets: f.moveHitIds,
        });
      }
    }
  }

  // Bowser Flying Slam: lunges up then dives down
  if (f.def.id === 'bowser' && kind === 'side_b' && frame > spec.startup + 6) {
    f.vy += 0.95;
  }

  // Bowser Whirling Fortress & Waluigi Air Swim & Tornado/Cyclone air drift control
  if (
    (kind === 'up_b' ||
      (kind === 'down_b' && (f.def.id === 'mario' || f.def.id === 'luigi'))) &&
    frame >= spec.startup &&
    frame < spec.startup + spec.active
  ) {
    f.vx += input.moveX * 0.55;
    const maxDrift = f.def.airSpeed * 1.25;
    f.vx = Math.max(-maxDrift, Math.min(maxDrift, f.vx));
  }

  // Yoshi Egg Roll steering
  if (
    f.def.id === 'yoshi' &&
    kind === 'side_b' &&
    frame >= spec.startup &&
    frame < spec.startup + spec.active
  ) {
    if (Math.abs(input.moveX) > 0.35) {
      f.vx += Math.sign(input.moveX) * 0.45;
      f.facing = f.vx >= 0 ? 1 : -1;
    }
  }

  // Peach Parasol opens after Up-B rise
  if (f.def.id === 'peach' && kind === 'up_b' && frame === spec.startup + 12) {
    ex.parasolGliding = true;
  }

  // Projectile-spawning specials!
  if (kind === 'neutral_b') {
    if (f.def.id === 'mario' && frame === spec.startup) {
      spawnProjectile(world, f, 'fireball', {
        vx: f.facing * 9.6,
        vy: -2.4,
        gravity: 0.46,
        bounces: 4,
        radius: 13,
        damage: 6.5,
        baseKnockback: 3.2,
        knockbackGrowth: 0.45,
        angle: 48,
        life: 110,
        maxLife: 110,
        effect: 'fire',
        color: '#ff6b00',
      });
    } else if (f.def.id === 'luigi' && frame === spec.startup) {
      spawnProjectile(world, f, 'green_fireball', {
        vx: f.facing * 10.6,
        vy: 0,
        gravity: 0,
        bounces: 0,
        radius: 13,
        damage: 7,
        baseKnockback: 3.5,
        knockbackGrowth: 0.48,
        angle: 45,
        life: 88,
        maxLife: 88,
        effect: 'electric',
        color: '#4ade80',
      });
    } else if (
      f.def.id === 'bowser' &&
      frame >= spec.startup &&
      frame < spec.startup + spec.active &&
      (frame - spec.startup) % 3 === 0
    ) {
      const spreadY = (Math.random() - 0.5) * 2.2;
      spawnProjectile(world, f, 'flame', {
        x: f.x + f.facing * 48 * f.scale,
        y: f.y - 46 * f.scale,
        vx: f.facing * (8.5 + Math.random() * 2.5),
        vy: spreadY,
        gravity: -0.02,
        radius: 18 * f.scale,
        damage: 4.5,
        baseKnockback: 2.8,
        knockbackGrowth: 0.35,
        angle: 35,
        life: 28,
        maxLife: 28,
        effect: 'fire',
        color: '#ff4500',
      });
    } else if (f.def.id === 'waluigi' && frame === spec.startup) {
      spawnProjectile(world, f, 'tennis_ball', {
        vx: f.facing * 15.8,
        vy: -0.9,
        gravity: 0.09,
        bounces: 2,
        radius: 12,
        damage: 8.5,
        baseKnockback: 4.4,
        knockbackGrowth: 0.65,
        angle: 32,
        life: 85,
        maxLife: 85,
        effect: 'electric',
        color: '#facc15',
      });
    }
  } else if (kind === 'down_b') {
    if (f.def.id === 'peach' && frame === spec.startup) {
      spawnProjectile(world, f, 'turnip', {
        vx: f.facing * 10.6,
        vy: -6.8,
        gravity: 0.42,
        bounces: 0,
        radius: 15,
        damage: 9.5,
        baseKnockback: 4.8,
        knockbackGrowth: 0.7,
        angle: 50,
        life: 100,
        maxLife: 100,
        effect: 'magic',
        color: '#f472b6',
      });
    } else if (f.def.id === 'waluigi' && frame === spec.startup) {
      spawnProjectile(world, f, 'bobomb_toss', {
        vx: f.facing * 6.8,
        vy: -7.4,
        gravity: 0.46,
        bounces: 1,
        radius: 16,
        damage: 14.5,
        baseKnockback: 6.8,
        knockbackGrowth: 0.98,
        angle: 55,
        life: 92,
        maxLife: 92,
        effect: 'fire',
        color: '#a855f7',
      });
    }
  } else if (kind === 'up_b' && f.def.id === 'yoshi' && frame === spec.startup) {
    spawnProjectile(world, f, 'egg', {
      vx: f.facing * 9.5 + input.moveX * 3.0,
      vy: -11.5,
      gravity: 0.48,
      bounces: 0,
      radius: 16,
      damage: 9.5,
      baseKnockback: 5.0,
      knockbackGrowth: 0.72,
      angle: 58,
      life: 105,
      maxLife: 105,
      effect: 'physical',
      color: '#4ade80',
    });
  }
}

function updateFinalSmashState(world: GameWorld, f: FighterState): void {
  const ex = getExtras(f);

  // MARIO FINALE: twin sinusoidal blazing flame waves
  if (ex.marioFinaleTimer > 0) {
    ex.marioFinaleTimer--;
    f.vx = 0;
    f.vy = 0;
    if (ex.marioFinaleTimer % 5 === 0) {
      for (const waveSign of [1, -1] as const) {
        spawnProjectile(world, f, 'mario_finale', {
          x: f.x + f.facing * 44,
          y: f.y - 40 + waveSign * 14,
          vx: f.facing * 13.5,
          vy: 0,
          bounces: waveSign, // encodes wave phase sign
          gravity: 0,
          radius: 36,
          damage: 6.5,
          baseKnockback: 5.8,
          knockbackGrowth: 0.92,
          angle: 28,
          life: 86,
          maxLife: 86,
          effect: 'fire',
          color: '#ff5500',
        });
      }
      world.camera.shakeMagnitude = Math.max(world.camera.shakeMagnitude, 5);
    }
    if (ex.marioFinaleTimer === 0) {
      f.action = f.grounded ? 'idle' : 'airborne';
      f.currentMove = null;
    }
    return;
  }

  // LUIGI NEGATIVE ZONE: massive pulsing dark aura
  if (ex.negativeZoneTimer > 0) {
    ex.negativeZoneTimer--;
    f.vx = 0;
    f.vy = 0;
    world.darkOverlayAlpha = Math.max(world.darkOverlayAlpha, 0.45);

    const auraRadius = 350;
    const isFinalBurst = ex.negativeZoneTimer === 1;
    const isPulseTick = ex.negativeZoneTimer % 12 === 0;

    if (isPulseTick || isFinalBurst) {
      world.camera.shakeMagnitude = Math.max(
        world.camera.shakeMagnitude,
        isFinalBurst ? 18 : 6
      );

      for (const other of world.fighters) {
        if (other.id === f.id || other.action === 'ko' || other.action === 'respawn')
          continue;
        const dist = Math.hypot(other.x - f.x, other.y - f.y);
        if (dist > auraRadius) continue;

        // Slow enemy inside Negative Zone
        other.vx *= 0.45;
        other.vy *= 0.45;

        applyHitToFighter(world, {
          attacker: f,
          victim: other,
          damage: isFinalBurst ? 14 : 4.2,
          bkb: isFinalBurst ? 10.2 : 2.2,
          kbg: isFinalBurst ? 1.38 : 0.25,
          angleDeg: isFinalBurst ? 55 : 80,
          directionSign: other.x >= f.x ? 1 : -1,
          effect: 'dark',
          hitlag: isFinalBurst ? 12 : 3,
          hitX: other.x,
          hitY: other.y - 36,
          unblockable: true,
        });
      }

      if (isFinalBurst) {
        world.events.push({
          type: 'explosion',
          x: f.x,
          y: f.y - 40,
          power: 1.5,
          color: '#7c3aed',
          effect: 'dark',
        });
      }
    }

    if (ex.negativeZoneTimer === 0) {
      f.action = f.grounded ? 'idle' : 'airborne';
      f.currentMove = null;
    }
    return;
  }

  // PEACH BLOSSOM: screen-wide petal storm + healing
  if (ex.peachBlossomTimer > 0) {
    ex.peachBlossomTimer--;
    f.vx = 0;
    f.vy = 0;
    world.darkOverlayAlpha = Math.max(world.darkOverlayAlpha, 0.35);

    const isWave =
      ex.peachBlossomTimer === 64 ||
      ex.peachBlossomTimer === 38 ||
      ex.peachBlossomTimer === 6;

    if (isWave) {
      const finalWave = ex.peachBlossomTimer === 6;
      world.screenFlash = Math.max(world.screenFlash, finalWave ? 0.55 : 0.22);
      world.screenFlashColor = '#f472b6';
      world.camera.shakeMagnitude = Math.max(
        world.camera.shakeMagnitude,
        finalWave ? 16 : 6
      );

      for (const other of world.fighters) {
        if (other.id === f.id || other.action === 'ko' || other.action === 'respawn')
          continue;
        applyHitToFighter(world, {
          attacker: f,
          victim: other,
          damage: finalWave ? 14 : 6,
          bkb: finalWave ? 9.4 : 3.2,
          kbg: finalWave ? 1.3 : 0.4,
          angleDeg: finalWave ? 62 : 85,
          directionSign: other.x >= f.x ? 1 : -1,
          effect: 'magic',
          hitlag: finalWave ? 11 : 4,
          hitX: other.x,
          hitY: other.y - 36,
          unblockable: true,
        });
      }
    }

    if (ex.peachBlossomTimer === 0) {
      f.action = f.grounded ? 'idle' : 'airborne';
      f.currentMove = null;
    }
    return;
  }

  // WALUIGI WAH-POCALYPSE: giant meteor blasts from the sky!
  if (ex.wahPocalypseTimer > 0) {
    ex.wahPocalypseTimer--;
    f.vx = 0;
    f.vy = 0;
    world.darkOverlayAlpha = Math.max(world.darkOverlayAlpha, 0.42);

    if (ex.wahPocalypseTimer % 8 === 0) {
      const enemies = world.fighters.filter(
        (o) => o.id !== f.id && o.action !== 'ko' && o.action !== 'respawn'
      );
      const target =
        enemies.length > 0
          ? enemies[Math.floor(Math.random() * enemies.length)]
          : null;
      const main = getMainPlatform(world);
      const spawnX = target
        ? target.x + (Math.random() - 0.5) * 260
        : main.x + Math.random() * main.width;

      spawnProjectile(world, f, 'wah_meteor', {
        x: spawnX,
        y: -50,
        vx: (Math.random() - 0.5) * 4.5,
        vy: 14.5 + Math.random() * 3.5,
        gravity: 0.16,
        radius: 34,
        damage: 16,
        baseKnockback: 8.6,
        knockbackGrowth: 1.28,
        angle: 60,
        life: 95,
        maxLife: 95,
        effect: 'dark',
        color: '#9333ea',
      });
    }

    if (ex.wahPocalypseTimer === 0) {
      f.action = f.grounded ? 'idle' : 'airborne';
      f.currentMove = null;
    }
    return;
  }

  // Fallback exit
  f.action = f.grounded ? 'idle' : 'airborne';
  f.currentMove = null;
}

// ============================================================================
// FIGHTER SIMULATION STEP
// ============================================================================

function stepFighter(
  world: GameWorld,
  f: FighterState,
  input: InputSnapshot
): void {
  const ex = getExtras(f);
  f.lastInput = input;
  f.animTime += 1 / 60;

  // Decay visual squash/flash/timers
  f.squashX += (1 - f.squashX) * 0.22;
  f.squashY += (1 - f.squashY) * 0.22;
  if (f.hitFlash > 0) f.hitFlash--;
  if (f.invincibleFrames > 0) f.invincibleFrames--;
  if (f.ledgeCooldown > 0) f.ledgeCooldown--;
  if (f.dropThroughTimer > 0) f.dropThroughTimer--;
  if (ex.doubleTapDownTimer > 0) ex.doubleTapDownTimer--;
  if (ex.pummelCooldown > 0) ex.pummelCooldown--;
  if (ex.techWindow > 0) ex.techWindow--;
  if (ex.lastAttackerTimer > 0) {
    ex.lastAttackerTimer--;
    if (ex.lastAttackerTimer === 0) ex.lastAttackerId = null;
  }

  // Powerup timers & target scale
  if (f.giantTimer > 0) f.giantTimer--;
  if (f.starTimer > 0) f.starTimer--;
  if (f.gigaBowserTimer > 0) f.gigaBowserTimer--;
  if (f.superDragonTimer > 0) f.superDragonTimer--;
  if (f.finalSmashTimer > 0) {
    f.finalSmashTimer--;
    if (f.finalSmashTimer === 0) {
      f.hasFinalSmash = false;
    }
  }

  const targetScale =
    f.gigaBowserTimer > 0 ? 1.65 : f.giantTimer > 0 ? 1.45 : 1.0;
  f.scale += (targetScale - f.scale) * 0.14;

  // Decay star contact cooldowns
  for (const [tid, cd] of ex.starHitCooldowns.entries()) {
    if (cd <= 1) ex.starHitCooldowns.delete(tid);
    else ex.starHitCooldowns.set(tid, cd - 1);
  }

  // Double-tap down detection for soft-platform drop-through
  const downNow = input.moveY > 0.65;
  let doubleTappedDown = false;
  if (downNow && !ex.prevDown) {
    if (ex.doubleTapDownTimer > 0) {
      doubleTappedDown = true;
      ex.doubleTapDownTimer = 0;
    } else {
      ex.doubleTapDownTimer = 14;
    }
  }
  ex.prevDown = downNow;

  if (input.shieldPressed) {
    ex.techWindow = 10;
  }

  // KO state
  if (f.action === 'ko') {
    return;
  }

  // Hitlag freeze
  if (f.hitlagFrames > 0) {
    f.hitlagFrames--;
    return;
  }

  // Regenerate shield when not actively shielding
  if (!f.shieldActive && f.action !== 'shield_break') {
    f.shieldHp = Math.min(100, f.shieldHp + 0.14);
  }

  // Star invincibility body hitbox!
  if (f.starTimer > 0 && f.action !== 'respawn') {
    const hb = getHurtbox(f);
    for (const other of world.fighters) {
      if (other.id === f.id || other.action === 'ko' || other.action === 'respawn')
        continue;
      if (ex.starHitCooldowns.has(other.id)) continue;
      if (circleIntersectsHurtbox(hb.cx, hb.cy, Math.max(hb.halfW, hb.halfH) + 10, other)) {
        ex.starHitCooldowns.set(other.id, 18);
        applyHitToFighter(world, {
          attacker: f,
          victim: other,
          damage: 14,
          bkb: 7.2,
          kbg: 1.05,
          angleDeg: 52,
          directionSign: other.x >= f.x ? 1 : -1,
          effect: 'magic',
          hitlag: 7,
          hitX: (hb.cx + other.x) * 0.5,
          hitY: hb.cy,
        });
      }
    }
  }

  // --------------------------------------------------------------------------
  // YOSHI SUPER DRAGON FREE-FLIGHT STATE
  // --------------------------------------------------------------------------
  if (f.superDragonTimer > 0 && f.action !== 'respawn') {
    f.grounded = false;
    f.onPlatformId = null;
    f.action = 'airborne';
    f.actionFrame++;

    const flySpeed = 8.4;
    f.vx += (input.moveX * flySpeed - f.vx) * 0.18;
    f.vy += (input.moveY * flySpeed - f.vy) * 0.18;
    if (Math.abs(input.moveX) > 0.15) {
      f.facing = input.moveX > 0 ? 1 : -1;
    }

    f.x += f.vx;
    f.y += f.vy;

    // Keep within safe stage view
    const bz = world.stage.blastZones;
    f.x = Math.max(bz.left + 140, Math.min(bz.right - 140, f.x));
    f.y = Math.max(bz.top + 180, Math.min(bz.bottom - 140, f.y));

    if (ex.dragonFireCooldown > 0) ex.dragonFireCooldown--;
    if (
      (input.attack || input.special || input.attackPressed || input.specialPressed) &&
      ex.dragonFireCooldown <= 0
    ) {
      ex.dragonFireCooldown = 11;
      spawnProjectile(world, f, 'dragon_flame', {
        x: f.x + f.facing * 42,
        y: f.y - 38,
        vx: f.facing * 14.2,
        vy: input.moveY * 4.0,
        gravity: 0,
        radius: 26,
        damage: 12.5,
        baseKnockback: 7.4,
        knockbackGrowth: 1.12,
        angle: 35,
        life: 72,
        maxLife: 72,
        effect: 'fire',
        color: '#f97316',
      });
    }
    return;
  }

  // --------------------------------------------------------------------------
  // RESPAWN HALO PLATFORM
  // --------------------------------------------------------------------------
  if (f.action === 'respawn') {
    f.actionFrame++;
    f.respawnPlatformFrames--;
    f.vx = 0;
    f.vy = 0;
    f.invincibleFrames = Math.max(f.invincibleFrames, 120);

    const moved =
      Math.abs(input.moveX) > 0.3 ||
      Math.abs(input.moveY) > 0.3 ||
      input.jumpPressed ||
      input.attackPressed ||
      input.specialPressed;

    if ((moved && f.actionFrame >= 20) || f.respawnPlatformFrames <= 0) {
      f.action = 'airborne';
      f.actionFrame = 0;
      f.invincibleFrames = 120;
      f.respawnPlatformFrames = 0;
    }
    return;
  }

  // --------------------------------------------------------------------------
  // FINAL SMASH CINEMATIC EXECUTION
  // --------------------------------------------------------------------------
  if (f.action === 'final_smash') {
    f.actionFrame++;
    updateFinalSmashState(world, f);
    return;
  }

  // --------------------------------------------------------------------------
  // GRABBED BY ANOTHER FIGHTER
  // --------------------------------------------------------------------------
  if (f.action === 'grabbed') {
    f.actionFrame++;
    const holder = world.fighters.find((o) => o.id === f.grabbedById);
    if (
      !holder ||
      (holder.action !== 'grab_hold' && holder.action !== 'throw') ||
      holder.grabTargetId !== f.id
    ) {
      f.grabbedById = null;
      f.action = f.grounded ? 'idle' : 'airborne';
      f.actionFrame = 0;
    } else {
      f.x = holder.x + holder.facing * 36 * holder.scale;
      f.y = holder.y;
      f.vx = 0;
      f.vy = 0;
      f.facing = holder.facing === 1 ? -1 : 1;
    }
    return;
  }

  // --------------------------------------------------------------------------
  // HOLDING A GRABBED OPPONENT
  // --------------------------------------------------------------------------
  if (f.action === 'grab_hold') {
    f.actionFrame++;
    f.grabTimer--;
    f.vx *= 0.7;

    const victim = world.fighters.find((o) => o.id === f.grabTargetId);
    if (!victim || victim.action !== 'grabbed') {
      f.grabTargetId = null;
      f.action = 'idle';
      f.actionFrame = 0;
      return;
    }

    // Pummel on attack press
    if (input.attackPressed && ex.pummelCooldown <= 0) {
      ex.pummelCooldown = 14;
      victim.damage = Math.min(999, victim.damage + 2.5);
      victim.hitFlash = 6;
      f.damageDealt += 2.5;
      world.events.push({
        type: 'hit',
        x: victim.x,
        y: victim.y - 34,
        power: 3,
        angle: 0,
        effect: 'physical',
        slotId: victim.id,
        color: f.def.accentColor,
      });
    }

    // Check 4-way throw input or grab timeout
    let throwKind: MoveKind | null = null;
    if (f.actionFrame >= 4) {
      if (input.moveY < -0.55) throwKind = 'uthrow';
      else if (input.moveY > 0.55) throwKind = 'dthrow';
      else if (input.moveX * f.facing > 0.55) throwKind = 'fthrow';
      else if (input.moveX * f.facing < -0.55) throwKind = 'bthrow';
      else if (f.grabTimer <= 0) throwKind = 'fthrow';
    }

    if (throwKind) {
      startMove(f, throwKind, 'throw');
    }
    return;
  }

  // --------------------------------------------------------------------------
  // EXECUTING THROW
  // --------------------------------------------------------------------------
  if (f.action === 'throw' && f.currentMove) {
    f.actionFrame++;
    const spec = f.def.moves[f.currentMove];
    f.vx *= 0.8;

    if (f.actionFrame === spec.startup && f.grabTargetId !== null) {
      const victim = world.fighters.find((o) => o.id === f.grabTargetId);
      f.grabTargetId = null;
      if (victim) {
        victim.grabbedById = null;
        victim.action = 'airborne';
        const throwDir: 1 | -1 = f.facing;
        applyHitToFighter(world, {
          attacker: f,
          victim,
          damage: spec.damage,
          bkb: spec.baseKnockback,
          kbg: spec.knockbackGrowth,
          angleDeg: spec.angle,
          directionSign: throwDir,
          effect: spec.effect,
          hitlag: spec.hitlag ?? 5,
          hitX: victim.x,
          hitY: victim.y - 34,
          unblockable: true,
        });
      }
    }

    const total = spec.startup + spec.active + spec.recovery;
    if (f.actionFrame >= total) {
      f.action = f.grounded ? 'idle' : 'airborne';
      f.currentMove = null;
      f.actionFrame = 0;
    }
    return;
  }

  // --------------------------------------------------------------------------
  // LEDGE HANG
  // --------------------------------------------------------------------------
  if (f.action === 'ledge_hang') {
    f.actionFrame++;
    f.vx = 0;
    f.vy = 0;

    const plat =
      world.stage.platforms.find((p) => p.id === f.ledgePlatformId) ??
      getMainPlatform(world);
    const edgeX = f.ledgeSide === 'left' ? plat.x : plat.x + plat.width;

    if (f.actionFrame >= 6) {
      // Ledge Jump
      if (input.jumpPressed) {
        f.x = edgeX + f.facing * 12;
        f.y = plat.y;
        f.vx = f.facing * 4.8;
        f.vy = -f.def.jumpForce * 1.05;
        f.grounded = false;
        f.ledgeSide = null;
        f.ledgePlatformId = null;
        f.ledgeCooldown = 36;
        f.action = 'airborne';
        f.actionFrame = 0;
        f.squashX = 0.82;
        f.squashY = 1.22;
        world.events.push({ type: 'jump', x: f.x, y: f.y, slotId: f.id });
        return;
      }

      // Ledge Getup Attack
      if (input.attackPressed || input.specialPressed) {
        f.x = edgeX + f.facing * 26;
        f.y = plat.y;
        f.grounded = true;
        f.onPlatformId = plat.id;
        f.ledgeSide = null;
        f.ledgePlatformId = null;
        f.ledgeCooldown = 36;
        f.invincibleFrames = Math.max(f.invincibleFrames, 14);
        startMove(f, 'ftilt', 'attack');
        return;
      }

      // Ledge Roll
      if (input.shieldPressed) {
        f.x = edgeX + f.facing * 24;
        f.y = plat.y;
        f.grounded = true;
        f.onPlatformId = plat.id;
        f.ledgeSide = null;
        f.ledgePlatformId = null;
        f.ledgeCooldown = 36;
        f.action = 'roll';
        f.actionFrame = 0;
        ex.rollDir = f.facing;
        f.invincibleFrames = Math.max(f.invincibleFrames, 18);
        return;
      }

      // Normal Climb inward
      if (input.moveX * f.facing > 0.5 && f.actionFrame >= 10) {
        f.x = edgeX + f.facing * 36;
        f.y = plat.y;
        f.grounded = true;
        f.onPlatformId = plat.id;
        f.ledgeSide = null;
        f.ledgePlatformId = null;
        f.ledgeCooldown = 36;
        f.invincibleFrames = Math.max(f.invincibleFrames, 14);
        f.action = 'idle';
        f.actionFrame = 0;
        return;
      }

      // Drop from ledge (down, away, or timeout)
      if (
        input.moveY > 0.65 ||
        input.moveX * f.facing < -0.65 ||
        f.actionFrame >= 240
      ) {
        f.ledgeSide = null;
        f.ledgePlatformId = null;
        f.ledgeCooldown = 36;
        f.action = 'fall';
        f.actionFrame = 0;
        f.vy = 2.0;
        return;
      }
    }
    return;
  }

  // --------------------------------------------------------------------------
  // SHIELD BREAK (DIZZY)
  // --------------------------------------------------------------------------
  if (f.action === 'shield_break') {
    f.actionFrame++;
    f.shieldActive = false;
    if (f.grounded) f.vx *= 0.8;
    applyMovementAndPlatforms(world, f, false);
    if (f.actionFrame >= 180) {
      f.action = f.grounded ? 'idle' : 'airborne';
      f.actionFrame = 0;
    }
    return;
  }

  // --------------------------------------------------------------------------
  // HITSTUN & TUMBLE
  // --------------------------------------------------------------------------
  if (f.action === 'hitstun') {
    f.actionFrame++;
    f.hitstunFrames--;

    // Authentic Brawl DI (Directional Influence)
    f.vx += input.moveX * 0.14;
    f.vy += input.moveY * 0.08;
    f.vx *= 0.988;
    f.vy *= 0.992;

    const prevGrounded = f.grounded;
    const preVy = f.vy;
    applyMovementAndPlatforms(world, f, false);

    // Ground bounce / tech check
    if (!prevGrounded && f.grounded) {
      if (ex.techWindow > 0) {
        // Successful tech!
        f.hitstunFrames = 0;
        f.invincibleFrames = Math.max(f.invincibleFrames, 16);
        f.action = 'land';
        f.actionFrame = 0;
        f.vx = input.moveX * 6;
        world.events.push({
          type: 'reflect',
          x: f.x,
          y: f.y - 20,
          slotId: f.id,
          color: '#60a5fa',
        });
        return;
      } else if (preVy > 9 && f.hitstunFrames > 8) {
        f.grounded = false;
        f.vy = -preVy * 0.45;
        f.vx *= 0.78;
        world.camera.shakeMagnitude = Math.max(world.camera.shakeMagnitude, 5);
      }
    }

    if (f.hitstunFrames <= 0) {
      f.action = f.grounded
        ? 'land'
        : Math.hypot(f.vx, f.vy) > 7
          ? 'tumble'
          : 'airborne';
      f.actionFrame = 0;
    }
    return;
  }

  // --------------------------------------------------------------------------
  // SHIELD STUN
  // --------------------------------------------------------------------------
  if (f.action === 'shield_stun') {
    f.actionFrame++;
    f.vx *= 0.82;
    applyMovementAndPlatforms(world, f, false);
    if (f.actionFrame >= 10) {
      if (input.shield && f.grounded && f.shieldHp > 0) {
        f.action = 'shield';
        f.shieldActive = true;
      } else {
        f.action = f.grounded ? 'idle' : 'airborne';
        f.shieldActive = false;
      }
      f.actionFrame = 0;
    }
    return;
  }

  // --------------------------------------------------------------------------
  // ROLL / SPOT DODGE / AIR DODGE
  // --------------------------------------------------------------------------
  if (f.action === 'roll') {
    f.actionFrame++;
    f.shieldActive = false;
    if (f.actionFrame >= 3 && f.actionFrame <= 15) {
      f.invincibleFrames = Math.max(f.invincibleFrames, 2);
      f.vx = ex.rollDir * (f.def.runSpeed * 1.45);
    } else {
      f.vx *= 0.72;
    }
    applyMovementAndPlatforms(world, f, false);
    if (f.actionFrame >= 23) {
      f.facing = ex.rollDir === 1 ? -1 : 1;
      f.action = f.grounded ? 'idle' : 'airborne';
      f.actionFrame = 0;
    }
    return;
  }

  if (f.action === 'spot_dodge') {
    f.actionFrame++;
    f.shieldActive = false;
    f.vx *= 0.75;
    if (f.actionFrame >= 2 && f.actionFrame <= 13) {
      f.invincibleFrames = Math.max(f.invincibleFrames, 2);
    }
    applyMovementAndPlatforms(world, f, false);
    if (f.actionFrame >= 20) {
      f.action = f.grounded ? 'idle' : 'airborne';
      f.actionFrame = 0;
    }
    return;
  }

  if (f.action === 'air_dodge') {
    f.actionFrame++;
    f.shieldActive = false;
    if (f.actionFrame >= 2 && f.actionFrame <= 16) {
      f.invincibleFrames = Math.max(f.invincibleFrames, 2);
    }
    f.vx *= 0.94;
    applyMovementAndPlatforms(world, f, false);
    if (f.grounded) {
      f.action = 'land';
      f.actionFrame = 0;
    } else if (f.actionFrame >= 24) {
      f.action = 'fall';
      f.actionFrame = 0;
    }
    return;
  }

  // --------------------------------------------------------------------------
  // SMASH CHARGE
  // --------------------------------------------------------------------------
  if (f.action === 'smash_charge' && f.currentMove) {
    f.actionFrame++;
    f.smashCharge = Math.min(60, f.smashCharge + 1);
    f.vx *= 0.78;
    applyMovementAndPlatforms(world, f, false);

    if (!f.grounded) {
      f.action = 'airborne';
      f.currentMove = null;
      f.smashCharge = 0;
      f.actionFrame = 0;
      return;
    }

    if (!input.attack || f.smashCharge >= 60) {
      f.action = 'attack';
      f.actionFrame = 0;
      f.moveHitIds.clear();
    }
    return;
  }

  // --------------------------------------------------------------------------
  // JUMP SQUAT (3 FRAMES WITH UP-SMASH / UP-B CANCEL & SHORT HOP)
  // --------------------------------------------------------------------------
  if (f.action === 'jump_squat') {
    f.actionFrame++;
    f.vx *= 0.88;

    // Authentic Smash jump-squat cancel into Up-Smash or Up-B!
    if (input.attackPressed && input.moveY < -0.45) {
      startSmashCharge(world, f, 'usmash');
      return;
    }
    if (input.specialPressed && input.moveY < -0.45) {
      if (f.hasFinalSmash && Math.abs(input.moveX) < 0.45) {
        unleashFinalSmash(world, f);
        return;
      }
      if (!f.upBUsed) {
        f.upBUsed = true;
        startMove(f, 'up_b', 'special');
        return;
      }
    }

    applyMovementAndPlatforms(world, f, false);

    if (f.actionFrame >= 3) {
      const shortHop = !input.jump;
      f.vy = -(shortHop ? f.def.jumpForce * 0.72 : f.def.jumpForce);
      f.vx =
        f.vx * 0.65 +
        input.moveX * f.def.airSpeed * 0.55;
      f.grounded = false;
      f.onPlatformId = null;
      f.jumpsRemaining = Math.max(0, f.def.maxJumps - 1);
      f.action = 'airborne';
      f.actionFrame = 0;
      f.squashX = 0.8;
      f.squashY = 1.26;
      world.events.push({ type: 'jump', x: f.x, y: f.y, slotId: f.id });
    }
    return;
  }

  // --------------------------------------------------------------------------
  // LANDING LAG
  // --------------------------------------------------------------------------
  if (f.action === 'land') {
    f.actionFrame++;
    f.vx *= f.def.traction;
    applyMovementAndPlatforms(world, f, false);
    if (f.actionFrame >= 6) {
      f.action = 'idle';
      f.actionFrame = 0;
    }
    return;
  }

  // --------------------------------------------------------------------------
  // ACTIVE ATTACK / SPECIAL / GRAB
  // --------------------------------------------------------------------------
  if (
    (f.action === 'attack' || f.action === 'special' || f.action === 'grab') &&
    f.currentMove
  ) {
    f.actionFrame++;
    const spec = f.def.moves[f.currentMove];

    // Queue 3-hit jab combo!
    if (
      f.action === 'attack' &&
      (f.currentMove === 'jab1' || f.currentMove === 'jab2') &&
      input.attackPressed &&
      f.actionFrame >= 3
    ) {
      ex.jabQueued = true;
    }

    // Dash attack momentum boost
    if (
      f.currentMove === 'dash_attack' &&
      f.actionFrame === spec.startup &&
      spec.velocityBoost
    ) {
      f.vx = spec.velocityBoost.x * f.facing;
    }

    // Special-specific motion & projectiles
    if (f.action === 'special') {
      handleSpecialFrame(world, f, input);
    }

    // Physics during move
    if (f.grounded) {
      if (f.action === 'special' && (f.currentMove === 'side_b' || f.currentMove === 'down_b')) {
        f.vx *= 0.94;
      } else {
        f.vx *= f.def.traction;
      }
    } else {
      // Allow air drift during aerials
      if (isMoveAerial(f.currentMove)) {
        f.vx += input.moveX * 0.42;
        const maxAir = f.def.airSpeed;
        f.vx = Math.max(-maxAir, Math.min(maxAir, f.vx));
        // Peach can hover even during aerials!
        if (
          f.def.id === 'peach' &&
          input.jump &&
          f.peachFloatTimer > 0 &&
          f.vy >= -0.8
        ) {
          f.vy = 0;
          f.peachFloatTimer--;
        }
      }
    }

    const wasGrounded = f.grounded;
    applyMovementAndPlatforms(world, f, false);

    // Landing during an aerial cancels into landing lag!
    if (!wasGrounded && f.grounded && isMoveAerial(f.currentMove)) {
      f.currentMove = null;
      f.smashCharge = 0;
      f.action = 'land';
      f.actionFrame = 0;
      f.squashX = 1.24;
      f.squashY = 0.78;
      return;
    }

    // Emit active hitbox during active window
    const inActive =
      f.actionFrame >= spec.startup &&
      f.actionFrame < spec.startup + spec.active;

    if (inActive && f.action === 'grab') {
      const gx = f.x + spec.hitboxOffset.x * f.facing * f.scale;
      const gy = f.y + spec.hitboxOffset.y * f.scale;
      const gr = spec.hitboxRadius * f.scale;
      for (const target of world.fighters) {
        if (
          target.id === f.id ||
          target.action === 'ko' ||
          target.action === 'respawn' ||
          target.invincibleFrames > 0 ||
          target.starTimer > 0 ||
          target.gigaBowserTimer > 0 ||
          target.superDragonTimer > 0
        ) {
          continue;
        }
        if (circleIntersectsHurtbox(gx, gy, gr, target)) {
          f.action = 'grab_hold';
          f.actionFrame = 0;
          f.currentMove = null;
          f.grabTargetId = target.id;
          f.grabTimer = 78;
          f.vx = 0;

          target.action = 'grabbed';
          target.actionFrame = 0;
          target.currentMove = null;
          target.shieldActive = false;
          target.grabbedById = f.id;
          target.vx = 0;
          target.vy = 0;
          return;
        }
      }
    } else if (inActive && (!spec.projectile || spec.kind === 'up_b')) {
      const chargeMult = spec.chargeable ? 1 + (f.smashCharge / 60) * 0.4 : 1;

      // Luigi Up-B sweetspot vs late hit
      let dmg = spec.damage * chargeMult;
      let bkb = spec.baseKnockback * (1 + (chargeMult - 1) * 0.6);
      let kbg = spec.knockbackGrowth * (1 + (chargeMult - 1) * 0.5);
      let hitlag = spec.hitlag ?? 6;

      if (f.def.id === 'luigi' && spec.kind === 'up_b') {
        const isSweetspot = f.actionFrame <= spec.startup + 3;
        if (!isSweetspot) {
          dmg = 7.5;
          bkb = 4.2;
          kbg = 0.6;
          hitlag = 5;
        } else {
          hitlag = 14;
        }
      }

      if (f.def.id === 'luigi' && spec.kind === 'side_b' && ex.misfire) {
        dmg *= 1.45;
        bkb *= 1.25;
        kbg *= 1.2;
        hitlag = 13;
      }

      const hx = f.x + spec.hitboxOffset.x * f.facing * f.scale;
      const hy = f.y + spec.hitboxOffset.y * f.scale;
      const hr = spec.hitboxRadius * f.scale;

      world.activeHitboxes.push({
        id: world.nextEntityId++,
        ownerId: f.id,
        x: hx,
        y: hy,
        radius: hr,
        damage: dmg,
        baseKnockback: bkb,
        knockbackGrowth: kbg,
        angle: spec.angle,
        effect: spec.effect,
        hitlag,
        hitTargets: f.moveHitIds,
        reflector: spec.reflector,
      });
    }

    // Smooth jab combo chaining!
    if (
      ex.jabQueued &&
      f.actionFrame >= spec.startup + spec.active + 1 &&
      (f.currentMove === 'jab1' || f.currentMove === 'jab2')
    ) {
      const nextJab: MoveKind = f.currentMove === 'jab1' ? 'jab2' : 'jab3';
      f.jabStep = nextJab === 'jab2' ? 2 : 3;
      startMove(f, nextJab, 'attack');
      return;
    }

    const total = spec.startup + spec.active + spec.recovery;
    if (f.actionFrame >= total) {
      f.currentMove = null;
      f.smashCharge = 0;
      f.jabStep = 0;
      f.action = f.grounded ? 'idle' : 'fall';
      f.actionFrame = 0;
    }
    return;
  }

  // --------------------------------------------------------------------------
  // SHIELDING STATE
  // --------------------------------------------------------------------------
  if (f.action === 'shield') {
    f.actionFrame++;
    f.vx *= 0.78;

    if (!f.grounded || !input.shield) {
      f.shieldActive = false;
      f.action = f.grounded ? 'idle' : 'airborne';
      f.actionFrame = 0;
    } else {
      f.shieldActive = true;
      f.shieldHp = Math.max(0, f.shieldHp - 0.26);

      if (f.shieldHp <= 0) {
        triggerShieldBreak(world, f);
        return;
      }

      // Jump out of shield
      if (input.jumpPressed) {
        f.shieldActive = false;
        f.action = 'jump_squat';
        f.actionFrame = 0;
        return;
      }

      // Grab out of shield
      if (input.attackPressed || input.grabPressed) {
        startMove(f, 'grab', 'grab');
        return;
      }

      // Roll left / right
      if (Math.abs(input.moveX) > 0.65) {
        f.shieldActive = false;
        ex.rollDir = input.moveX > 0 ? 1 : -1;
        f.facing = ex.rollDir;
        f.action = 'roll';
        f.actionFrame = 0;
        return;
      }

      // Down + shield on soft platform -> drop through! Else spot dodge!
      if (input.moveY > 0.65) {
        const curPlat = world.stage.platforms.find((p) => p.id === f.onPlatformId);
        if (curPlat && curPlat.passThrough) {
          f.shieldActive = false;
          f.dropThroughTimer = 15;
          f.grounded = false;
          f.onPlatformId = null;
          f.y += 5;
          f.vy = 4.6;
          f.action = 'fall';
          f.actionFrame = 0;
          return;
        }
        f.shieldActive = false;
        f.action = 'spot_dodge';
        f.actionFrame = 0;
        return;
      }

      applyMovementAndPlatforms(world, f, false);
      return;
    }
  }

  // --------------------------------------------------------------------------
  // FREE GROUNDED / AIRBORNE CONTROL
  // --------------------------------------------------------------------------
  f.shieldActive = false;

  // Special trigger (including Final Smash!)
  if (input.specialPressed) {
    const wantsFinalSmash =
      f.hasFinalSmash &&
      ((Math.abs(input.moveX) < 0.55 && Math.abs(input.moveY) < 0.55) ||
        (f.grounded && input.moveY > -0.6));

    if (wantsFinalSmash) {
      unleashFinalSmash(world, f);
      return;
    }

    if (input.moveY < -0.5) {
      if (!f.upBUsed) {
        f.upBUsed = true;
        startMove(f, 'up_b', 'special');
        return;
      }
    } else if (input.moveY > 0.5) {
      startMove(f, 'down_b', 'special');
      return;
    } else if (Math.abs(input.moveX) > 0.35) {
      f.facing = input.moveX > 0 ? 1 : -1;
      startMove(f, 'side_b', 'special');
      return;
    } else {
      startMove(f, 'neutral_b', 'special');
      return;
    }
  }

  // Grab trigger (grounded)
  if (input.grabPressed && f.grounded) {
    if (Math.abs(input.moveX) > 0.25) {
      f.facing = input.moveX > 0 ? 1 : -1;
    }
    startMove(f, 'grab', 'grab');
    return;
  }

  // Attack trigger (Grounded or Aerial)
  if (input.attackPressed) {
    if (f.grounded) {
      // Chargeable Smash Attacks via quick flick!
      if (input.smashFlickX !== 0) {
        f.facing = input.smashFlickX > 0 ? 1 : -1;
        startSmashCharge(world, f, 'fsmash');
        return;
      }
      if (input.smashFlickY < 0) {
        startSmashCharge(world, f, 'usmash');
        return;
      }
      if (input.smashFlickY > 0) {
        startSmashCharge(world, f, 'dsmash');
        return;
      }

      // Dash attack when running fast
      if (
        f.action === 'run' &&
        Math.abs(f.vx) > f.def.walkSpeed * 1.12 &&
        Math.abs(input.moveX) > 0.5
      ) {
        f.facing = input.moveX > 0 ? 1 : -1;
        startMove(f, 'dash_attack', 'attack');
        return;
      }

      // Tilts & Jab 1
      if (input.moveY < -0.45) {
        startMove(f, 'utilt', 'attack');
        return;
      }
      if (input.moveY > 0.45) {
        startMove(f, 'dtilt', 'attack');
        return;
      }
      if (Math.abs(input.moveX) > 0.3) {
        f.facing = input.moveX > 0 ? 1 : -1;
        startMove(f, 'ftilt', 'attack');
        return;
      }
      f.jabStep = 1;
      startMove(f, 'jab1', 'attack');
      return;
    } else {
      // 5 Aerials!
      ex.parasolGliding = false;
      if (input.moveY < -0.45) {
        startMove(f, 'uair', 'attack');
        return;
      }
      if (input.moveY > 0.45) {
        startMove(f, 'dair', 'attack');
        return;
      }
      if (Math.abs(input.moveX) > 0.3) {
        const sameAsFacing = Math.sign(input.moveX) === f.facing;
        startMove(f, sameAsFacing ? 'fair' : 'bair', 'attack');
        return;
      }
      startMove(f, 'nair', 'attack');
      return;
    }
  }

  // Shield / Air Dodge
  if (f.grounded && input.shield && f.shieldHp > 2) {
    f.action = 'shield';
    f.actionFrame = 0;
    f.shieldActive = true;
    f.vx *= 0.65;
    return;
  }

  if (!f.grounded && input.shieldPressed && !ex.airDodgeUsed) {
    ex.airDodgeUsed = true;
    ex.parasolGliding = false;
    f.action = 'air_dodge';
    f.actionFrame = 0;
    f.vx = input.moveX * 7.2;
    f.vy = input.moveY * 5.2;
    return;
  }

  // Grounded movement
  if (f.grounded) {
    // Jump
    if (input.jumpPressed) {
      f.action = 'jump_squat';
      f.actionFrame = 0;
      f.squashX = 1.18;
      f.squashY = 0.84;
      return;
    }

    // Soft-platform drop-through (double-tap down, or flick down while crouching)
    const curPlat = world.stage.platforms.find((p) => p.id === f.onPlatformId);
    if (
      curPlat &&
      curPlat.passThrough &&
      (doubleTappedDown || (input.moveY > 0.7 && input.smashFlickY > 0))
    ) {
      f.dropThroughTimer = 15;
      f.grounded = false;
      f.onPlatformId = null;
      f.y += 5;
      f.vy = 4.5;
      f.action = 'fall';
      f.actionFrame = 0;
      return;
    }

    // Crouch
    if (input.moveY > 0.6 && Math.abs(input.moveX) < 0.45) {
      f.action = 'crouch';
      f.actionFrame++;
      f.vx *= f.def.traction;
      applyMovementAndPlatforms(world, f, false);
      return;
    }

    // Walk / Run / Dash
    const absX = Math.abs(input.moveX);
    if (absX > 0.15) {
      const dir: 1 | -1 = input.moveX > 0 ? 1 : -1;
      const shouldRun =
        input.smashFlickX !== 0 ||
        f.action === 'run' ||
        (absX >= 0.78 && Math.abs(f.vx) > f.def.walkSpeed * 0.85);

      if (f.facing !== dir && f.action === 'run' && Math.abs(f.vx) > 3) {
        // Snappy dash turnaround
        f.vx *= 0.35;
      }
      f.facing = dir;

      const targetSpeed = shouldRun
        ? f.def.runSpeed * dir
        : f.def.walkSpeed * input.moveX;
      const accel = shouldRun ? 0.32 : 0.24;
      f.vx += (targetSpeed - f.vx) * accel;
      f.action = shouldRun ? 'run' : 'walk';
      f.actionFrame++;
    } else {
      f.vx *= f.def.traction;
      if (Math.abs(f.vx) < 0.12) f.vx = 0;
      f.action = 'idle';
      f.actionFrame++;
    }

    applyMovementAndPlatforms(world, f, false);
  } else {
    // Airborne movement
    f.actionFrame++;

    // Double Jump (also cancels tumble!)
    if (input.jumpPressed && f.jumpsRemaining > 0) {
      f.jumpsRemaining--;
      f.vy = -f.def.doubleJumpForce;
      if (Math.abs(input.moveX) > 0.15) {
        f.vx = input.moveX * f.def.airSpeed * 1.1;
        f.facing = input.moveX > 0 ? 1 : -1;
      }
      ex.parasolGliding = false;
      f.action = 'airborne';
      f.actionFrame = 0;
      f.squashX = 0.84;
      f.squashY = 1.22;
      world.events.push({ type: 'jump', x: f.x, y: f.y, slotId: f.id });
    }

    // Air horizontal drift
    const airAccel = 0.46;
    if (Math.abs(input.moveX) > 0.1) {
      f.vx += input.moveX * airAccel;
      const maxAir = f.def.airSpeed * (ex.parasolGliding ? 1.1 : 1.0);
      if (Math.abs(f.vx) > maxAir) {
        f.vx += (Math.sign(f.vx) * maxAir - f.vx) * 0.2;
      }
    } else {
      f.vx *= 0.96;
    }

    // Peach Hover (hold jump in air for up to 90 frames!)
    const hovering =
      f.def.id === 'peach' &&
      input.jump &&
      f.peachFloatTimer > 0 &&
      f.vy >= -0.8 &&
      f.action !== 'tumble';

    if (hovering) {
      f.vy = 0;
      f.peachFloatTimer--;
      f.action = 'airborne';
    } else {
      // Cancel parasol glide if holding down
      if (ex.parasolGliding && input.moveY > 0.6) {
        ex.parasolGliding = false;
      }

      // Fast-fall on down flick while falling!
      if (
        f.vy > 0.5 &&
        !ex.parasolGliding &&
        (input.smashFlickY > 0 || (downNow && f.action === 'fast_fall'))
      ) {
        f.action = 'fast_fall';
        f.vy = Math.max(f.vy, f.def.fastFallSpeed);
      } else if (f.action !== 'tumble') {
        f.action = f.vy > 0.5 ? 'fall' : 'airborne';
      }
    }

    applyMovementAndPlatforms(world, f, hovering);
  }
}

// ============================================================================
// PLATFORM COLLISION, LEDGE GRAB & BLAST ZONES
// ============================================================================

function applyMovementAndPlatforms(
  world: GameWorld,
  f: FighterState,
  skipGravity: boolean
): void {
  const ex = getExtras(f);

  if (!f.grounded && !skipGravity) {
    const grav = f.def.gravity * world.stage.gravityScale;
    const maxFall = ex.parasolGliding
      ? 2.3
      : f.action === 'fast_fall'
        ? f.def.fastFallSpeed
        : f.def.fallSpeed;
    f.vy = Math.min(maxFall, f.vy + grav);
  }

  const prevX = f.x;
  const prevY = f.y;
  f.x += f.vx;
  f.y += f.vy;

  const halfW = (f.def.width * f.scale) * 0.42;
  const height = f.def.height * f.scale;

  // Check if still standing on current platform
  if (f.grounded) {
    const curPlat = world.stage.platforms.find((p) => p.id === f.onPlatformId);
    if (
      !curPlat ||
      f.x + halfW < curPlat.x ||
      f.x - halfW > curPlat.x + curPlat.width
    ) {
      f.grounded = false;
      f.onPlatformId = null;
      if (
        f.action === 'idle' ||
        f.action === 'walk' ||
        f.action === 'run' ||
        f.action === 'crouch' ||
        f.action === 'shield'
      ) {
        f.action = 'fall';
        f.shieldActive = false;
      }
    } else {
      f.y = curPlat.y;
      f.vy = 0;
    }
  }

  // Landing & solid platform side/ceiling collision
  if (!f.grounded) {
    for (const plat of world.stage.platforms) {
      // Top surface landing
      const withinX =
        f.x + halfW >= plat.x && f.x - halfW <= plat.x + plat.width;
      const canLandOn = !plat.passThrough || f.dropThroughTimer <= 0;

      if (
        withinX &&
        canLandOn &&
        f.vy >= 0 &&
        prevY <= plat.y + 10 &&
        f.y >= plat.y
      ) {
        f.y = plat.y;
        f.vy = 0;
        f.grounded = true;
        f.onPlatformId = plat.id;
        f.jumpsRemaining = f.def.maxJumps;
        f.upBUsed = false;
        f.peachFloatTimer = 90;
        ex.airDodgeUsed = false;
        ex.parasolGliding = false;
        f.squashX = 1.22;
        f.squashY = 0.8;

        if (
          f.action === 'airborne' ||
          f.action === 'fall' ||
          f.action === 'fast_fall' ||
          f.action === 'tumble'
        ) {
          f.action = 'land';
          f.actionFrame = 0;
        }
        break;
      }

      // Solid platform wall & underside collision (prevents clipping through main deck!)
      if (!plat.passThrough) {
        const platBottom = plat.y + plat.thickness;
        const overlapsY = f.y > plat.y + 8 && f.y - height < platBottom;

        if (overlapsY) {
          // Left wall
          if (prevX + halfW <= plat.x + 6 && f.x + halfW > plat.x) {
            f.x = plat.x - halfW;
            f.vx = f.action === 'hitstun' ? -Math.abs(f.vx) * 0.55 : 0;
          }
          // Right wall
          else if (
            prevX - halfW >= plat.x + plat.width - 6 &&
            f.x - halfW < plat.x + plat.width
          ) {
            f.x = plat.x + plat.width + halfW;
            f.vx = f.action === 'hitstun' ? Math.abs(f.vx) * 0.55 : 0;
          }
        }

        // Underside ceiling bonk
        if (
          withinX &&
          f.vy < 0 &&
          prevY - height >= platBottom - 10 &&
          f.y - height < platBottom
        ) {
          f.y = platBottom + height;
          f.vy = Math.abs(f.vy) * 0.35;
        }
      }
    }
  }

  // Ledge grabbing on grabbableLedges
  const allowLedgeVy =
    f.action === 'special' && f.currentMove === 'up_b' ? f.vy >= -7.5 : f.vy >= -2.5;
  if (
    !f.grounded &&
    f.ledgeCooldown <= 0 &&
    allowLedgeVy &&
    f.lastInput.moveY < 0.6 &&
    f.action !== 'hitstun' &&
    f.action !== 'ko' &&
    f.action !== 'respawn' &&
    f.action !== 'shield_break' &&
    f.action !== 'grabbed' &&
    f.superDragonTimer <= 0
  ) {
    const handY = f.y - height * 0.72;
    for (const plat of world.stage.platforms) {
      if (!plat.grabbableLedges) continue;

      const leftEdgeX = plat.x;
      const rightEdgeX = plat.x + plat.width;

      const tryGrab = (side: 'left' | 'right', edgeX: number): boolean => {
        const dx = f.x - edgeX;
        const dy = handY - plat.y;
        const correctSide =
          side === 'left' ? dx <= 20 && dx >= -64 : dx >= -20 && dx <= 64;
        if (!correctSide || Math.abs(dy) > 58) return false;

        // Ensure ledge is not already occupied
        const occupied = world.fighters.some(
          (o) =>
            o.id !== f.id &&
            o.action === 'ledge_hang' &&
            o.ledgePlatformId === plat.id &&
            o.ledgeSide === side
        );
        if (occupied) return false;

        f.action = 'ledge_hang';
        f.actionFrame = 0;
        f.currentMove = null;
        f.ledgeSide = side;
        f.ledgePlatformId = plat.id;
        f.facing = side === 'left' ? 1 : -1;
        f.x = side === 'left' ? edgeX - 16 : edgeX + 16;
        f.y = plat.y + 42;
        f.vx = 0;
        f.vy = 0;
        f.invincibleFrames = Math.max(f.invincibleFrames, 35);
        f.jumpsRemaining = f.def.maxJumps;
        f.upBUsed = false;
        f.peachFloatTimer = 90;
        ex.airDodgeUsed = false;
        ex.parasolGliding = false;

        world.events.push({
          type: 'ledge_grab',
          x: edgeX,
          y: plat.y,
          slotId: f.id,
          color: f.slot.playerColor,
        });
        return true;
      };

      if (tryGrab('left', leftEdgeX) || tryGrab('right', rightEdgeX)) {
        break;
      }
    }
  }
}

function checkBlastZoneKO(world: GameWorld, f: FighterState): void {
  if (f.action === 'ko' || f.action === 'respawn') return;

  const bz = world.stage.blastZones;
  const hitLeft = f.x < bz.left;
  const hitRight = f.x > bz.right;
  const hitBottom = f.y > bz.bottom;
  // Top blast zone only KOs fighters launched upward in hitstun or tumble!
  const hitTop =
    f.y < bz.top && (f.action === 'hitstun' || f.action === 'tumble');

  if (!hitLeft && !hitRight && !hitBottom && !hitTop) return;

  const ex = getExtras(f);
  f.falls++;

  if (ex.lastAttackerId !== null && ex.lastAttackerId !== f.id) {
    const attacker = world.fighters.find((o) => o.id === ex.lastAttackerId);
    if (attacker) {
      attacker.kos++;
    }
  }
  ex.lastAttackerId = null;
  ex.lastAttackerTimer = 0;

  // Release any grab
  releaseGrab(world, f);

  // Clamped KO edge coordinate for directional Light Pillar VFX
  const koX = Math.max(bz.left, Math.min(bz.right, f.x));
  const koY = Math.max(bz.top, Math.min(bz.bottom, f.y));

  world.camera.shakeMagnitude = Math.max(world.camera.shakeMagnitude, 22);
  world.screenFlash = Math.max(world.screenFlash, 0.52);
  world.screenFlashColor = f.slot.playerColor;

  world.events.push({
    type: 'ko',
    x: koX,
    y: koY,
    slotId: f.id,
    fighterId: f.def.id,
    color: f.slot.playerColor,
    text: `${f.def.name} KO!`,
  });

  // Reset damage & temporary states
  f.damage = 0;
  f.comboCount = 0;
  f.shieldHp = 100;
  f.shieldActive = false;
  f.currentMove = null;
  f.smashCharge = 0;
  f.hitstunFrames = 0;
  f.hitlagFrames = 0;
  f.hasFinalSmash = false;
  f.finalSmashTimer = 0;
  f.giantTimer = 0;
  f.starTimer = 0;
  f.gigaBowserTimer = 0;
  f.superDragonTimer = 0;
  f.scale = 1;
  f.upBUsed = false;
  f.peachFloatTimer = 90;
  f.jumpsRemaining = f.def.maxJumps;
  ex.airDodgeUsed = false;
  ex.parasolGliding = false;
  ex.marioFinaleTimer = 0;
  ex.negativeZoneTimer = 0;
  ex.peachBlossomTimer = 0;
  ex.wahPocalypseTimer = 0;

  if (world.config.mode === 'stock' && !world.config.trainingMode) {
    f.stocks = Math.max(0, f.stocks - 1);
  }

  if (f.stocks > 0 || world.config.trainingMode || world.config.mode === 'time') {
    const main = getMainPlatform(world);
    const centerX = main ? main.x + main.width * 0.5 : world.stage.worldWidth * 0.5;
    f.x = centerX + (f.id - 1.5) * 40;
    f.y = main ? main.y - 230 : 280;
    f.vx = 0;
    f.vy = 0;
    f.grounded = false;
    f.onPlatformId = null;
    f.action = 'respawn';
    f.actionFrame = 0;
    f.respawnPlatformFrames = 180;
    f.invincibleFrames = 120;
  } else {
    f.action = 'ko';
    f.actionFrame = 0;
    f.vx = 0;
    f.vy = 0;

    // Check Stock Match Victory
    if (world.fighters.length >= 2 && !world.config.trainingMode) {
      const alive = world.fighters.filter((o) => o.stocks > 0);
      if (alive.length <= 1) {
        endMatch(world);
      }
    }
  }
}

// ============================================================================
// HITBOX RESOLUTION & FIGHTER SEPARATION
// ============================================================================

function resolveActiveHitboxes(world: GameWorld): void {
  for (const hb of world.activeHitboxes) {
    const attacker = world.fighters.find((f) => f.id === hb.ownerId) ?? null;

    for (const victim of world.fighters) {
      if (victim.id === hb.ownerId) continue;
      if (victim.action === 'ko' || victim.action === 'respawn') continue;
      if (hb.hitTargets.has(victim.id)) continue;

      if (!circleIntersectsHurtbox(hb.x, hb.y, hb.radius, victim)) continue;

      hb.hitTargets.add(victim.id);

      let dirSign: 1 | -1 = attacker ? attacker.facing : 1;
      // Symmetric attacks (dsmash, tornado, cyclone, bowser bomb) push outward from attacker center
      if (attacker && attacker.currentMove) {
        const spec = attacker.def.moves[attacker.currentMove];
        if (spec && Math.abs(spec.hitboxOffset.x) <= 6 && spec.angle < 80) {
          dirSign = victim.x >= attacker.x ? 1 : -1;
        }
      }

      applyHitToFighter(world, {
        attacker,
        victim,
        damage: hb.damage,
        bkb: hb.baseKnockback,
        kbg: hb.knockbackGrowth,
        angleDeg: hb.angle,
        directionSign: dirSign,
        effect: hb.effect,
        hitlag: hb.hitlag,
        hitX: (hb.x + victim.x) * 0.5,
        hitY: (hb.y + (victim.y - victim.def.height * 0.5)) * 0.5,
        reflectorFlip: Boolean(hb.reflector && attacker?.def.id === 'mario'),
      });
    }
  }
}

function separateOverlappingFighters(world: GameWorld): void {
  for (let i = 0; i < world.fighters.length; i++) {
    const a = world.fighters[i];
    if (
      a.action === 'ko' ||
      a.action === 'respawn' ||
      a.action === 'ledge_hang' ||
      a.action === 'roll' ||
      a.action === 'grabbed' ||
      a.action === 'grab_hold'
    ) {
      continue;
    }

    for (let j = i + 1; j < world.fighters.length; j++) {
      const b = world.fighters[j];
      if (
        b.action === 'ko' ||
        b.action === 'respawn' ||
        b.action === 'ledge_hang' ||
        b.action === 'roll' ||
        b.action === 'grabbed' ||
        b.action === 'grab_hold'
      ) {
        continue;
      }

      const ha = getHurtbox(a);
      const hb = getHurtbox(b);
      const minDistX = (ha.halfW + hb.halfW) * 0.78;
      const minDistY = (ha.halfH + hb.halfH) * 0.85;
      const dx = b.x - a.x;
      const dy = hb.cy - ha.cy;

      if (Math.abs(dx) < minDistX && Math.abs(dy) < minDistY) {
        const push = (minDistX - Math.abs(dx)) * 0.16;
        const sign = dx === 0 ? (a.id < b.id ? 1 : -1) : Math.sign(dx);
        a.x -= sign * push;
        b.x += sign * push;
      }
    }
  }
}

// ============================================================================
// DYNAMIC SMASH CAMERA
// ============================================================================

function updateCamera(world: GameWorld): void {
  const cam = world.camera;
  const stage = world.stage;
  const live = world.fighters.filter((f) => f.action !== 'ko');

  if (live.length === 0) {
    cam.targetX = stage.worldWidth * 0.5;
    cam.targetY = stage.worldHeight * 0.52;
    cam.targetZoom = 0.88;
  } else {
    let minX = Infinity;
    let maxX = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;

    for (const f of live) {
      // Soft-clamp far offstage coordinates so one launched fighter doesn't crush everyone to ants
      const cx = Math.max(-100, Math.min(stage.worldWidth + 100, f.x));
      const cy = Math.max(-80, Math.min(stage.worldHeight + 40, f.y - 36));
      if (cx < minX) minX = cx;
      if (cx > maxX) maxX = cx;
      if (cy < minY) minY = cy;
      if (cy > maxY) maxY = cy;
    }

    // Also keep Smash Ball gently in consideration if present
    const ball = world.items.find((it) => it.kind === 'smash_ball');
    if (ball) {
      minX = Math.min(minX, ball.x);
      maxX = Math.max(maxX, ball.x);
      minY = Math.min(minY, ball.y);
      maxY = Math.max(maxY, ball.y);
    }

    const spanX = Math.max(380, maxX - minX + 460);
    const spanY = Math.max(240, maxY - minY + 340);

    const zoomX = stage.worldWidth / spanX;
    const zoomY = stage.worldHeight / spanY;
    let targetZoom = Math.max(0.68, Math.min(1.22, Math.min(zoomX, zoomY)));

    let targetX = (minX + maxX) * 0.5;
    let targetY = (minY + maxY) * 0.5 - 24;

    // Dramatic Red Kill-Spark zoom-in bias!
    if (world.killSpark) {
      targetX = targetX * 0.55 + world.killSpark.x * 0.45;
      targetY = targetY * 0.55 + world.killSpark.y * 0.45;
      targetZoom = Math.min(1.22, targetZoom + 0.14);
    }

    // Clamp camera target to keep artwork framed nicely
    cam.targetX = Math.max(220, Math.min(stage.worldWidth - 220, targetX));
    cam.targetY = Math.max(160, Math.min(stage.worldHeight - 170, targetY));
    cam.targetZoom = targetZoom;
  }

  cam.x += (cam.targetX - cam.x) * 0.1;
  cam.y += (cam.targetY - cam.y) * 0.1;
  cam.zoom += (cam.targetZoom - cam.zoom) * 0.08;

  if (cam.shakeMagnitude > 0.2) {
    cam.shakeX = (Math.random() - 0.5) * 2 * cam.shakeMagnitude;
    cam.shakeY = (Math.random() - 0.5) * 2 * cam.shakeMagnitude;
    cam.shakeMagnitude *= 0.84;
  } else {
    cam.shakeMagnitude = 0;
    cam.shakeX = 0;
    cam.shakeY = 0;
  }
}

// ============================================================================
// MAIN SIMULATION STEP (60 FPS)
// ============================================================================

export function stepGameWorld(
  world: GameWorld,
  inputManager: InputManager
): void {
  world.events.length = 0;

  if (world.paused) {
    return;
  }

  world.frame++;

  // Screen effects decay
  world.screenFlash = Math.max(0, world.screenFlash - 0.042);

  const darkActive =
    world.finalSmashBanner !== null ||
    world.fighters.some((f) => f.action === 'final_smash');
  const targetDark = darkActive ? 0.52 : 0;
  world.darkOverlayAlpha += (targetDark - world.darkOverlayAlpha) * 0.12;
  if (world.darkOverlayAlpha < 0.005) world.darkOverlayAlpha = 0;

  // Update cinematic overlays
  if (world.finalSmashBanner) {
    world.finalSmashBanner.timer--;
    if (world.finalSmashBanner.timer <= 0) {
      world.finalSmashBanner = null;
    }
  }

  if (world.killSpark) {
    world.killSpark.timer--;
    if (world.killSpark.timer <= 0) {
      world.killSpark = null;
    }
  }

  // Global hitlag freeze (Kill-Spark & Final Smash cut-in!)
  if (world.globalHitlag > 0) {
    world.globalHitlag--;
    updateCamera(world);
    return;
  }

  // Dramatic slow-motion on Kill-Spark / final KO
  if (world.slowMoTimer > 0) {
    world.slowMoTimer--;
    if (world.slowMoTimer % 2 === 1) {
      updateCamera(world);
      return;
    }
  }

  // Match countdown ("3", "2", "1", "BRAWL!")
  if (world.countdownStage >= 0) {
    if (world.frame === 1 && world.countdownStage === 3) {
      world.events.push({ type: 'countdown', text: '3', color: '#facc15' });
    }
    world.countdownTimer--;
    if (world.countdownTimer <= 0) {
      world.countdownStage--;
      if (world.countdownStage === 2) {
        world.countdownTimer = 46;
        world.events.push({ type: 'countdown', text: '2', color: '#facc15' });
      } else if (world.countdownStage === 1) {
        world.countdownTimer = 46;
        world.events.push({ type: 'countdown', text: '1', color: '#fb923c' });
      } else if (world.countdownStage === 0) {
        world.countdownTimer = 38;
        world.events.push({ type: 'go', text: 'BRAWL!', color: '#ef4444' });
        world.camera.shakeMagnitude = Math.max(world.camera.shakeMagnitude, 8);
      } else {
        world.countdownStage = -1;
        world.countdownTimer = 0;
      }
    }

    // During 3..2..1 fighters breathe idly in place
    if (world.countdownStage > 0) {
      for (const f of world.fighters) {
        f.animTime += 1 / 60;
      }
      updateCamera(world);
      return;
    }
  }

  // Match over cooldown
  if (world.matchOver) {
    if (world.matchEndTimer > 0) world.matchEndTimer--;
  } else if (!world.config.trainingMode) {
    // Decrement match clock
    world.timeRemaining = Math.max(0, world.timeRemaining - 1 / 60);
    if (world.timeRemaining <= 0) {
      endMatch(world);
    }
  }

  // Rebuild active hitboxes for this frame
  world.activeHitboxes.length = 0;

  // Poll inputs & simulate every fighter
  for (const fighter of world.fighters) {
    let input: InputSnapshot;
    if (world.matchOver) {
      input = createEmptyInput();
    } else if (fighter.slot.control === 'P1') {
      input = inputManager.poll('P1');
    } else if (fighter.slot.control === 'P2') {
      input = inputManager.poll('P2');
    } else if (fighter.slot.control === 'CPU') {
      input = computeAIInput(world, fighter);
    } else {
      input = createEmptyInput();
    }

    stepFighter(world, fighter, input);
  }

  // Fighter-to-fighter spacing
  separateOverlappingFighters(world);

  // Resolve melee & special hitboxes
  resolveActiveHitboxes(world);

  // Step projectiles (including reflector interaction with activeHitboxes)
  updateProjectiles(world);

  // Step items & Smash Ball
  updateItems(world);

  // Check Blast Zone KOs
  for (const fighter of world.fighters) {
    checkBlastZoneKO(world, fighter);
  }

  // Update dynamic Brawl camera
  updateCamera(world);
}

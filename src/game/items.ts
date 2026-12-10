// ============================================================================
// SUPER MARIO BROS. BRAWL — STAGE ITEMS & SMASH BALL SYSTEM
// ============================================================================

import type { FighterState, GameWorld, ItemKind, StageItem } from './types';

interface ItemSpawnerState {
  nextItemFrame: number;
  nextSmashBallFrame: number;
}

const spawnerStates = new WeakMap<GameWorld, ItemSpawnerState>();

function getSpawnerState(world: GameWorld): ItemSpawnerState {
  let st = spawnerStates.get(world);
  if (!st) {
    st = {
      nextItemFrame: 260 + Math.floor(Math.random() * 140),
      nextSmashBallFrame: 660 + Math.floor(Math.random() * 240),
    };
    spawnerStates.set(world, st);
  }
  return st;
}

function getMainPlatform(world: GameWorld) {
  return (
    world.stage.platforms.find((p) => !p.passThrough) ??
    world.stage.platforms[0]
  );
}

function fighterCenter(f: FighterState): { x: number; y: number; rx: number; ry: number } {
  const h = f.def.height * f.scale;
  const w = f.def.width * f.scale;
  return {
    x: f.x,
    y: f.y - h * 0.5,
    rx: w * 0.5,
    ry: h * 0.5,
  };
}

function circleIntersectsFighter(
  cx: number,
  cy: number,
  radius: number,
  fighter: FighterState
): boolean {
  const c = fighterCenter(fighter);
  const dx = Math.abs(cx - c.x);
  const dy = Math.abs(cy - c.y);
  const clampX = Math.max(0, dx - c.rx);
  const clampY = Math.max(0, dy - c.ry);
  return clampX * clampX + clampY * clampY <= radius * radius;
}

export function spawnSmashBall(world: GameWorld): void {
  // Avoid duplicating an active Smash Ball
  if (world.items.some((it) => it.kind === 'smash_ball')) {
    return;
  }

  const main = getMainPlatform(world);
  const centerX = main ? main.x + main.width * 0.5 : world.stage.worldWidth * 0.5;
  const baseY = main ? main.y - 250 : 340;
  const x = centerX + (Math.random() - 0.5) * 320;
  const y = Math.max(160, baseY - 60);

  const ball: StageItem = {
    id: world.nextEntityId++,
    kind: 'smash_ball',
    x,
    y,
    vx: (Math.random() < 0.5 ? -1 : 1) * 2.2,
    vy: 0,
    radius: 28,
    hp: 26,
    maxHp: 26,
    life: 1380,
    grounded: false,
    state: 'floating',
    phase: Math.random() * Math.PI * 2,
    lastHitterId: null,
  };

  world.items.push(ball);
  world.events.push({
    type: 'smash_ball_spawn',
    x: ball.x,
    y: ball.y,
    color: '#ffffff',
    text: 'SMASH BALL!',
  });
}

export function spawnRandomItem(world: GameWorld): void {
  const platforms = world.stage.platforms;
  if (platforms.length === 0) return;

  const roll = Math.random();
  let kind: ItemKind;
  if (roll < 0.28) kind = 'mushroom';
  else if (roll < 0.54) kind = 'heart';
  else if (roll < 0.82) kind = 'bobomb';
  else kind = 'star';

  const plat = platforms[Math.floor(Math.random() * platforms.length)];
  const margin = Math.min(48, plat.width * 0.2);
  const x = plat.x + margin + Math.random() * Math.max(10, plat.width - margin * 2);
  const y = Math.max(90, plat.y - 180);

  const item: StageItem = {
    id: world.nextEntityId++,
    kind,
    x,
    y,
    vx: kind === 'bobomb' ? (Math.random() < 0.5 ? -1.4 : 1.4) : 0,
    vy: 0,
    radius: kind === 'bobomb' ? 20 : 22,
    hp: 10,
    maxHp: 10,
    life: kind === 'bobomb' ? 780 : 960,
    grounded: false,
    state: 'active',
    phase: 0,
    lastHitterId: null,
  };

  world.items.push(item);
}

function explodeBobomb(world: GameWorld, item: StageItem): void {
  const blastRadius = 165;
  const damage = 26;
  const bkb = 9.2;
  const kbg = 1.24;

  world.camera.shakeMagnitude = Math.max(world.camera.shakeMagnitude, 18);
  world.screenFlash = Math.max(world.screenFlash, 0.52);
  world.screenFlashColor = '#ff9500';
  world.globalHitlag = Math.max(world.globalHitlag, 6);

  world.events.push({
    type: 'explosion',
    x: item.x,
    y: item.y,
    power: 1.45,
    color: '#ff6b00',
    effect: 'fire',
  });

  for (const fighter of world.fighters) {
    if (fighter.action === 'ko' || fighter.action === 'respawn') continue;
    if (fighter.invincibleFrames > 0 || fighter.starTimer > 0) continue;

    const c = fighterCenter(fighter);
    const dx = c.x - item.x;
    const dy = c.y - item.y;
    const dist = Math.hypot(dx, dy);
    if (dist > blastRadius + Math.max(c.rx, c.ry)) continue;

    if (fighter.shieldActive && fighter.action === 'shield') {
      fighter.shieldHp = Math.max(0, fighter.shieldHp - damage * 1.45);
      fighter.action = 'shield_stun';
      fighter.actionFrame = 0;
      fighter.vx = (dx >= 0 ? 1 : -1) * 6;
      world.events.push({
        type: 'shield_hit',
        x: c.x,
        y: c.y,
        power: 1.2,
        slotId: fighter.id,
        color: fighter.slot.playerColor,
      });
      continue;
    }

    // Super armor (Giga Bowser) still takes damage with reduced knockback
    const hasHeavyArmor = fighter.gigaBowserTimer > 0;
    fighter.damage = Math.min(999, fighter.damage + damage);
    fighter.hitFlash = 14;
    fighter.lastDamagedTime = world.frame;

    const p = fighter.damage;
    const w = fighter.def.weight * (fighter.gigaBowserTimer > 0 ? 1.5 : 1);
    const rawKb =
      ((((p / 10 + (p * damage) / 20) * (200 / (w + 100)) * 1.4 + 18) *
        kbg *
        0.12) +
        bkb) *
      (hasHeavyArmor ? 0.35 : 1);

    const launchAngle = Math.atan2(Math.min(-0.35, dy / (dist + 1)), dx / (dist + 1));
    const vx = Math.cos(launchAngle) * rawKb;
    const vy = Math.sin(launchAngle) * rawKb;

    if (!hasHeavyArmor) {
      fighter.vx = vx;
      fighter.vy = vy;
      fighter.grounded = false;
      fighter.onPlatformId = null;
      fighter.action = 'hitstun';
      fighter.actionFrame = 0;
      fighter.currentMove = null;
      fighter.hitstunFrames = Math.min(68, Math.max(14, Math.round(rawKb * 1.8)));
      fighter.hitlagFrames = 9;
      fighter.squashX = 1.28;
      fighter.squashY = 0.76;
    }

    const speed = Math.hypot(vx, vy);
    if (speed > fighter.maxLaunchSpeed) {
      fighter.maxLaunchSpeed = speed;
    }

    world.events.push({
      type: 'hit',
      x: c.x,
      y: c.y,
      power: rawKb,
      angle: launchAngle,
      effect: 'fire',
      slotId: fighter.id,
      fighterId: fighter.def.id,
      color: '#ff6b00',
      lethal: rawKb >= 25,
    });
  }
}

function updateSmashBall(world: GameWorld, item: StageItem): boolean {
  item.phase += 0.026;
  item.life--;

  const main = getMainPlatform(world);
  const centerX = main ? main.x + main.width * 0.5 : world.stage.worldWidth * 0.5;
  const centerY = main ? main.y - 235 : 345;
  const ampX = main ? Math.min(420, main.width * 0.38) : 360;
  const ampY = 125;

  // Smooth figure-8 (Lissajous) target path
  const targetX = centerX + Math.sin(item.phase) * ampX;
  const targetY = centerY + Math.sin(item.phase * 2) * ampY;

  let ax = (targetX - item.x) * 0.008;
  let ay = (targetY - item.y) * 0.008;

  // Subtle evasion when a fighter gets close so chasing feels lively
  for (const f of world.fighters) {
    if (f.action === 'ko' || f.action === 'respawn') continue;
    const c = fighterCenter(f);
    const dx = item.x - c.x;
    const dy = item.y - c.y;
    const dist = Math.hypot(dx, dy);
    if (dist > 1 && dist < 170) {
      const repel = ((170 - dist) / 170) * 0.24;
      ax += (dx / dist) * repel;
      ay += (dy / dist) * repel;
    }
  }

  item.vx = (item.vx + ax) * 0.94;
  item.vy = (item.vy + ay) * 0.94;

  const speed = Math.hypot(item.vx, item.vy);
  const maxSpeed = 5.4;
  if (speed > maxSpeed) {
    item.vx = (item.vx / speed) * maxSpeed;
    item.vy = (item.vy / speed) * maxSpeed;
  }

  item.x += item.vx;
  item.y += item.vy;

  // Keep comfortably within stage airspace
  const minX = main ? main.x - 40 : 180;
  const maxX = main ? main.x + main.width + 40 : 1420;
  const minY = 120;
  const maxY = main ? main.y - 70 : 520;

  if (item.x < minX) {
    item.x = minX;
    item.vx = Math.abs(item.vx);
  } else if (item.x > maxX) {
    item.x = maxX;
    item.vx = -Math.abs(item.vx);
  }
  if (item.y < minY) {
    item.y = minY;
    item.vy = Math.abs(item.vy);
  } else if (item.y > maxY) {
    item.y = maxY;
    item.vy = -Math.abs(item.vy);
  }

  const itemTargetKey = -1000 - item.id;

  // Damage from active hitboxes
  for (const hb of world.activeHitboxes) {
    if (hb.hitTargets.has(itemTargetKey)) continue;
    const dist = Math.hypot(hb.x - item.x, hb.y - item.y);
    if (dist <= hb.radius + item.radius) {
      hb.hitTargets.add(itemTargetKey);
      const dmg = Math.max(4, hb.damage);
      item.hp -= dmg;
      item.lastHitterId = hb.ownerId;
      const pushDirX = item.x >= hb.x ? 1 : -1;
      item.vx = pushDirX * 7.5;
      item.vy = -4.5;

      world.events.push({
        type: 'hit',
        x: item.x,
        y: item.y,
        power: 9,
        angle: 0,
        effect: 'magic',
        color: '#fef08a',
      });
    }
  }

  // Damage from projectiles
  for (let i = world.projectiles.length - 1; i >= 0; i--) {
    const proj = world.projectiles[i];
    if (proj.hitTargets.has(itemTargetKey)) continue;
    const dist = Math.hypot(proj.x - item.x, proj.y - item.y);
    if (dist <= proj.radius + item.radius) {
      proj.hitTargets.add(itemTargetKey);
      item.hp -= Math.max(3, proj.damage);
      item.lastHitterId = proj.ownerId;
      item.vx += Math.sign(proj.vx || 1) * 5;
      item.vy -= 2.5;

      world.events.push({
        type: 'hit',
        x: item.x,
        y: item.y,
        power: 7,
        angle: 0,
        effect: proj.effect,
        color: proj.color,
      });

      // Consume standard projectiles on impact
      if (
        proj.kind !== 'mario_finale' &&
        proj.kind !== 'wah_meteor' &&
        proj.kind !== 'dragon_flame'
      ) {
        world.projectiles.splice(i, 1);
      }
    }
  }

  // Shatter check!
  if (item.hp <= 0) {
    const winner =
      world.fighters.find(
        (f) => f.id === item.lastHitterId && f.action !== 'ko'
      ) ??
      world.fighters.find((f) => f.action !== 'ko');

    if (winner) {
      winner.hasFinalSmash = true;
      winner.finalSmashTimer = 1200; // 20s window
      world.camera.shakeMagnitude = Math.max(world.camera.shakeMagnitude, 15);
      world.screenFlash = Math.max(world.screenFlash, 0.72);
      world.screenFlashColor = '#ffffff';
      world.globalHitlag = Math.max(world.globalHitlag, 8);

      world.events.push({
        type: 'smash_ball_break',
        x: item.x,
        y: item.y,
        slotId: winner.id,
        fighterId: winner.def.id,
        color: winner.def.accentColor,
        text: `${winner.def.name} READY!`,
      });
    }
    return false; // remove
  }

  return item.life > 0;
}

function updateStandardItem(world: GameWorld, item: StageItem): boolean {
  item.life--;
  item.phase += 1;

  const prevY = item.y;
  const grav = 0.42 * world.stage.gravityScale;
  item.vy = Math.min(12, item.vy + grav);
  item.x += item.vx;
  item.y += item.vy;
  item.grounded = false;

  // Land on platforms
  let landedPlat = null;
  for (const plat of world.stage.platforms) {
    if (
      item.x >= plat.x - 4 &&
      item.x <= plat.x + plat.width + 4 &&
      prevY + item.radius <= plat.y + 8 &&
      item.y + item.radius >= plat.y &&
      item.vy >= 0
    ) {
      item.y = plat.y - item.radius;
      item.vy = 0;
      item.grounded = true;
      landedPlat = plat;
      break;
    }
  }

  if (item.kind === 'star' && item.grounded) {
    item.vy = -7.6;
    if (Math.abs(item.vx) < 0.5) {
      item.vx = Math.random() < 0.5 ? -2.6 : 2.6;
    }
    if (landedPlat) {
      if (item.x < landedPlat.x + 28) item.vx = Math.abs(item.vx);
      if (item.x > landedPlat.x + landedPlat.width - 28)
        item.vx = -Math.abs(item.vx);
    }
  }

  if (item.kind === 'bobomb') {
    if (item.phase > 75 && item.state === 'active') {
      item.state = 'armed';
    }
    if (item.grounded && item.state === 'armed') {
      if (Math.abs(item.vx) < 0.5) {
        item.vx = Math.random() < 0.5 ? -1.6 : 1.6;
      }
      if (landedPlat) {
        if (item.x <= landedPlat.x + 22) item.vx = Math.abs(item.vx);
        if (item.x >= landedPlat.x + landedPlat.width - 22)
          item.vx = -Math.abs(item.vx);
      }
    }

    // Explode if struck by an attack hitbox or projectile
    for (const hb of world.activeHitboxes) {
      if (Math.hypot(hb.x - item.x, hb.y - item.y) <= hb.radius + item.radius + 6) {
        explodeBobomb(world, item);
        return false;
      }
    }
    for (let i = world.projectiles.length - 1; i >= 0; i--) {
      const p = world.projectiles[i];
      if (Math.hypot(p.x - item.x, p.y - item.y) <= p.radius + item.radius + 6) {
        explodeBobomb(world, item);
        return false;
      }
    }

    // Explode on timer after walking armed
    if (item.phase >= 420 || item.life <= 1) {
      explodeBobomb(world, item);
      return false;
    }
  } else {
    if (item.grounded) {
      item.vx *= 0.85;
    }
  }

  // Fighter pickup / collision
  for (const fighter of world.fighters) {
    if (fighter.action === 'ko' || fighter.action === 'respawn') continue;
    if (!circleIntersectsFighter(item.x, item.y, item.radius + 6, fighter)) {
      continue;
    }

    if (item.kind === 'bobomb') {
      if (item.phase < 24) continue; // brief spawn grace
      explodeBobomb(world, item);
      return false;
    }

    if (item.kind === 'mushroom') {
      fighter.giantTimer = 480;
      fighter.squashX = 1.25;
      fighter.squashY = 1.25;
      world.events.push({
        type: 'item_pickup',
        x: item.x,
        y: item.y,
        slotId: fighter.id,
        fighterId: fighter.def.id,
        color: '#ef4444',
        text: 'SUPER MUSHROOM!',
      });
      return false;
    }

    if (item.kind === 'star') {
      fighter.starTimer = 360;
      world.events.push({
        type: 'item_pickup',
        x: item.x,
        y: item.y,
        slotId: fighter.id,
        fighterId: fighter.def.id,
        color: '#facc15',
        text: 'SUPER STAR!',
      });
      return false;
    }

    if (item.kind === 'heart') {
      fighter.damage = Math.max(0, fighter.damage - 45);
      world.events.push({
        type: 'item_pickup',
        x: item.x,
        y: item.y,
        slotId: fighter.id,
        fighterId: fighter.def.id,
        color: '#ec4899',
        text: '-45% HEAL!',
      });
      return false;
    }
  }

  // Off-stage cleanup
  if (
    item.y > world.stage.blastZones.bottom + 80 ||
    item.x < world.stage.blastZones.left - 80 ||
    item.x > world.stage.blastZones.right + 80
  ) {
    return false;
  }

  return item.life > 0;
}

export function updateItems(world: GameWorld): void {
  // Periodic spawning during active matches (not in training mode)
  if (
    world.config.itemsEnabled &&
    !world.config.trainingMode &&
    world.countdownStage <= 0 &&
    !world.matchOver
  ) {
    const st = getSpawnerState(world);

    if (world.frame >= st.nextItemFrame) {
      const regularCount = world.items.filter(
        (it) => it.kind !== 'smash_ball'
      ).length;
      if (regularCount < 3) {
        spawnRandomItem(world);
      }
      st.nextItemFrame = world.frame + 420 + Math.floor(Math.random() * 200);
    }

    if (world.frame >= st.nextSmashBallFrame) {
      const hasBall = world.items.some((it) => it.kind === 'smash_ball');
      const anyoneHasFS = world.fighters.some(
        (f) =>
          f.hasFinalSmash ||
          f.gigaBowserTimer > 0 ||
          f.superDragonTimer > 0 ||
          f.action === 'final_smash'
      );
      if (!hasBall && !anyoneHasFS) {
        spawnSmashBall(world);
        st.nextSmashBallFrame =
          world.frame + 1140 + Math.floor(Math.random() * 320);
      } else {
        st.nextSmashBallFrame = world.frame + 240;
      }
    }
  }

  // Step all existing items
  for (let i = world.items.length - 1; i >= 0; i--) {
    const item = world.items[i];
    const keep =
      item.kind === 'smash_ball'
        ? updateSmashBall(world, item)
        : updateStandardItem(world, item);
    if (!keep) {
      world.items.splice(i, 1);
    }
  }
}

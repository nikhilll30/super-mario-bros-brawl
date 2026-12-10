// ============================================================================
// SUPER MARIO BROS. BRAWL — SCALING CPU FIGHTER AI (LEVELS 1..9)
// ============================================================================

import { createEmptyInput } from './input';
import type { FighterState, GameWorld, InputSnapshot, StageItem } from './types';

interface AIMemory {
  decisionCooldown: number;
  shieldHoldTimer: number;
  smashHoldTarget: number;
  jumpHoldTimer: number;
  actionCooldown: number;
  cachedMoveX: number;
  cachedMoveY: number;
  prevJump: boolean;
  prevAttack: boolean;
  prevSpecial: boolean;
  prevShield: boolean;
  prevGrab: boolean;
}

const aiMemories = new WeakMap<FighterState, AIMemory>();

function getMemory(fighter: FighterState): AIMemory {
  let mem = aiMemories.get(fighter);
  if (!mem) {
    mem = {
      decisionCooldown: 0,
      shieldHoldTimer: 0,
      smashHoldTarget: 12,
      jumpHoldTimer: 0,
      actionCooldown: 0,
      cachedMoveX: 0,
      cachedMoveY: 0,
      prevJump: false,
      prevAttack: false,
      prevSpecial: false,
      prevShield: false,
      prevGrab: false,
    };
    aiMemories.set(fighter, mem);
  }
  return mem;
}

function getMainPlatform(world: GameWorld) {
  return (
    world.stage.platforms.find((p) => !p.passThrough) ??
    world.stage.platforms[0]
  );
}

function findNearestOpponent(
  world: GameWorld,
  fighter: FighterState
): FighterState | null {
  let best: FighterState | null = null;
  let bestDist = Infinity;

  for (const other of world.fighters) {
    if (other.id === fighter.id) continue;
    if (other.action === 'ko' || other.action === 'respawn') continue;
    const d = Math.hypot(other.x - fighter.x, other.y - fighter.y);
    if (d < bestDist) {
      bestDist = d;
      best = other;
    }
  }
  return best;
}

function findIncomingThreat(world: GameWorld, fighter: FighterState): boolean {
  const cy = fighter.y - fighter.def.height * 0.5;

  // Incoming active hitboxes
  for (const hb of world.activeHitboxes) {
    if (hb.ownerId === fighter.id) continue;
    const d = Math.hypot(hb.x - fighter.x, hb.y - cy);
    if (d < hb.radius + 78) return true;
  }

  // Incoming projectiles traveling toward us
  for (const proj of world.projectiles) {
    if (proj.ownerId === fighter.id) continue;
    const dx = fighter.x - proj.x;
    const dy = cy - proj.y;
    const dist = Math.hypot(dx, dy);
    if (dist < 175 && dx * proj.vx > -15) {
      return true;
    }
  }

  return false;
}

function findNearbyDangerBobomb(
  world: GameWorld,
  fighter: FighterState
): StageItem | null {
  for (const item of world.items) {
    if (item.kind !== 'bobomb') continue;
    if (Math.hypot(item.x - fighter.x, item.y - (fighter.y - 30)) < 125) {
      return item;
    }
  }
  return null;
}

function findTargetItem(
  world: GameWorld,
  fighter: FighterState
): StageItem | null {
  // Always prioritize Smash Ball!
  const smashBall = world.items.find((it) => it.kind === 'smash_ball');
  if (smashBall) return smashBall;

  let best: StageItem | null = null;
  let bestDist = 320;
  for (const it of world.items) {
    if (it.kind === 'bobomb') continue;
    if (it.kind === 'heart' && fighter.damage < 25) continue;
    const d = Math.hypot(it.x - fighter.x, it.y - (fighter.y - 30));
    if (d < bestDist) {
      bestDist = d;
      best = it;
    }
  }
  return best;
}

function finalizeEdges(input: InputSnapshot, mem: AIMemory): InputSnapshot {
  input.jumpPressed = input.jumpPressed || (input.jump && !mem.prevJump);
  input.attackPressed = input.attackPressed || (input.attack && !mem.prevAttack);
  input.specialPressed =
    input.specialPressed || (input.special && !mem.prevSpecial);
  input.shieldPressed = input.shieldPressed || (input.shield && !mem.prevShield);
  input.grabPressed = input.grabPressed || (input.grab && !mem.prevGrab);

  // If explicitly pulsing a press without holding next frame, keep prev accurate
  mem.prevJump = input.jump;
  mem.prevAttack = input.attack;
  mem.prevSpecial = input.special;
  mem.prevShield = input.shield;
  mem.prevGrab = input.grab;
  return input;
}

export function computeAIInput(
  world: GameWorld,
  fighter: FighterState
): InputSnapshot {
  const input = createEmptyInput();
  const mem = getMemory(fighter);
  const level = Math.max(1, Math.min(9, fighter.slot.cpuLevel));
  const skill = (level - 1) / 8; // 0.0 (Lv 1) .. 1.0 (Lv 9)

  if (mem.decisionCooldown > 0) mem.decisionCooldown--;
  if (mem.actionCooldown > 0) mem.actionCooldown--;
  if (mem.jumpHoldTimer > 0) mem.jumpHoldTimer--;

  // No input during KO or countdown
  if (fighter.action === 'ko' || world.countdownStage > 0 || world.matchOver) {
    return finalizeEdges(input, mem);
  }

  // Drop off respawn platform quickly
  if (fighter.action === 'respawn') {
    if (fighter.actionFrame > 28) {
      input.moveY = 1;
      input.jump = true;
    }
    return finalizeEdges(input, mem);
  }

  const main = getMainPlatform(world);
  const stageLeft = main ? main.x : 240;
  const stageRight = main ? main.x + main.width : 1360;
  const stageTopY = main ? main.y : 600;
  const stageCenterX = (stageLeft + stageRight) * 0.5;

  const opponent = findNearestOpponent(world, fighter);

  // --------------------------------------------------------------------------
  // 1. SUPER DRAGON FLIGHT MODE (YOSHI FINAL SMASH)
  // --------------------------------------------------------------------------
  if (fighter.superDragonTimer > 0 && opponent) {
    const dx = opponent.x - fighter.x;
    const dy = opponent.y - 36 - (fighter.y - 36);
    const dist = Math.hypot(dx, dy) || 1;
    input.moveX = Math.max(-1, Math.min(1, dx / 90));
    input.moveY = Math.max(-1, Math.min(1, dy / 90));
    if (dist < 480 && world.frame % 10 === 0) {
      input.attack = true;
      input.attackPressed = true;
    }
    return finalizeEdges(input, mem);
  }

  // --------------------------------------------------------------------------
  // 2. LEDGE GETUP
  // --------------------------------------------------------------------------
  if (fighter.action === 'ledge_hang') {
    const waitFrames = Math.max(8, 22 - level * 2);
    if (fighter.actionFrame >= waitFrames) {
      const foeNearLedge =
        opponent !== null &&
        Math.hypot(opponent.x - fighter.x, opponent.y - fighter.y) < 130;
      const roll = Math.random();
      if (foeNearLedge && roll < 0.45) {
        input.shield = true; // Ledge roll
        input.shieldPressed = true;
      } else if (foeNearLedge && roll < 0.78) {
        input.attack = true; // Ledge attack
        input.attackPressed = true;
      } else if (roll < 0.88) {
        input.jump = true; // Ledge jump
        input.jumpPressed = true;
        input.moveX = fighter.facing;
      } else {
        input.moveX = fighter.facing; // Normal climb
      }
    }
    return finalizeEdges(input, mem);
  }

  // --------------------------------------------------------------------------
  // 3. CONTINUE CHARGING SMASH OR HOLDING GRAB
  // --------------------------------------------------------------------------
  if (fighter.action === 'smash_charge') {
    const foeClose =
      opponent !== null &&
      Math.hypot(opponent.x - fighter.x, opponent.y - fighter.y) < 110;
    if (fighter.smashCharge < mem.smashHoldTarget && !foeClose) {
      input.attack = true;
    }
    // Releasing input.attack triggers the smash attack!
    return finalizeEdges(input, mem);
  }

  if (fighter.action === 'grab_hold') {
    if (fighter.actionFrame >= 6) {
      const nearLeftEdge = fighter.x - stageLeft < 240;
      const nearRightEdge = stageRight - fighter.x < 240;
      if (nearLeftEdge) {
        input.moveX = -1;
      } else if (nearRightEdge) {
        input.moveX = 1;
      } else if (opponent && opponent.damage >= 95) {
        input.moveY = -1; // Up-throw kill attempt
      } else if (Math.random() < 0.45) {
        input.moveY = 1; // Down-throw combo starter
      } else {
        input.moveX = fighter.facing;
      }
    }
    return finalizeEdges(input, mem);
  }

  // --------------------------------------------------------------------------
  // 4. SMART OFF-STAGE RECOVERY
  // --------------------------------------------------------------------------
  const offStageLeft = fighter.x < stageLeft + 24;
  const offStageRight = fighter.x > stageRight - 24;
  const offStage = offStageLeft || offStageRight;
  const belowDeck = fighter.y > stageTopY + 18;

  if (!fighter.grounded && (offStage || belowDeck)) {
    const dirToCenter = stageCenterX >= fighter.x ? 1 : -1;
    input.moveX = dirToCenter;

    // DI / Escape tumble first
    if (fighter.action === 'tumble') {
      if (fighter.jumpsRemaining > 0) {
        input.jump = true;
        input.jumpPressed = true;
      } else if (!fighter.upBUsed) {
        input.moveY = -1;
        input.special = true;
        input.specialPressed = true;
      }
      return finalizeEdges(input, mem);
    }

    // Peach float recovery
    if (
      fighter.def.id === 'peach' &&
      fighter.peachFloatTimer > 10 &&
      fighter.y > stageTopY - 35 &&
      fighter.vy > 0
    ) {
      input.jump = true;
      return finalizeEdges(input, mem);
    }

    const falling = fighter.vy > 1.2;
    const recoveryReliability = 0.62 + skill * 0.37;

    if (
      falling &&
      fighter.y > stageTopY - 55 &&
      fighter.jumpsRemaining > 0 &&
      mem.actionCooldown <= 0
    ) {
      if (Math.random() < recoveryReliability) {
        input.jump = true;
        input.jumpPressed = true;
        mem.jumpHoldTimer = 10;
        mem.actionCooldown = 14;
      }
      return finalizeEdges(input, mem);
    }

    // Horizontal Side-B recovery when high and far out (high levels)
    const distFromEdge = offStageLeft
      ? stageLeft - fighter.x
      : fighter.x - stageRight;
    if (
      skill >= 0.45 &&
      distFromEdge > 170 &&
      fighter.y < stageTopY + 30 &&
      (fighter.def.id === 'luigi' ||
        fighter.def.id === 'peach' ||
        fighter.def.id === 'waluigi') &&
      mem.actionCooldown <= 0
    ) {
      input.moveX = dirToCenter;
      input.moveY = 0;
      input.special = true;
      input.specialPressed = true;
      mem.actionCooldown = 28;
      return finalizeEdges(input, mem);
    }

    // Up-B recovery when out of jumps or dangerously low
    if (
      !fighter.upBUsed &&
      (fighter.jumpsRemaining === 0 || fighter.y > stageTopY + 85) &&
      (falling || fighter.y > stageTopY + 35) &&
      mem.actionCooldown <= 0
    ) {
      input.moveX = dirToCenter * 0.45;
      input.moveY = -1;
      input.special = true;
      input.specialPressed = true;
      mem.actionCooldown = 20;
      return finalizeEdges(input, mem);
    }

    if (mem.jumpHoldTimer > 0) {
      input.jump = true;
    }
    return finalizeEdges(input, mem);
  }

  // --------------------------------------------------------------------------
  // 5. UNLEASH FINAL SMASH IMMEDIATELY WHEN READY
  // --------------------------------------------------------------------------
  if (fighter.hasFinalSmash && opponent) {
    const dx = opponent.x - fighter.x;
    const dy = opponent.y - fighter.y;
    const dist = Math.hypot(dx, dy);
    const globalOrTransform =
      fighter.def.id === 'bowser' ||
      fighter.def.id === 'peach' ||
      fighter.def.id === 'yoshi' ||
      fighter.def.id === 'waluigi';
    const goodLineOfSight =
      fighter.def.id === 'mario'
        ? Math.abs(dy) < 160 && dist < 760
        : dist < 310;

    if (globalOrTransform || goodLineOfSight) {
      // Face target first if Mario Finale
      if (
        fighter.def.id === 'mario' &&
        Math.sign(dx) !== 0 &&
        Math.sign(dx) !== fighter.facing
      ) {
        input.moveX = Math.sign(dx);
        return finalizeEdges(input, mem);
      }
      input.moveX = 0;
      input.moveY = 0;
      input.special = true;
      input.specialPressed = true;
      return finalizeEdges(input, mem);
    }
  }

  // --------------------------------------------------------------------------
  // 6. DODGE ARMED BOB-OMB
  // --------------------------------------------------------------------------
  const bomb = findNearbyDangerBobomb(world, fighter);
  if (bomb && bomb.state === 'armed') {
    input.moveX = fighter.x >= bomb.x ? 1 : -1;
    if (fighter.grounded && Math.abs(fighter.x - bomb.x) < 75) {
      input.jump = true;
      input.jumpPressed = true;
    }
    return finalizeEdges(input, mem);
  }

  // --------------------------------------------------------------------------
  // 7. DEFENSIVE SHIELDING & ROLLING
  // --------------------------------------------------------------------------
  if (mem.shieldHoldTimer > 0) {
    mem.shieldHoldTimer--;
    if (fighter.grounded && fighter.shieldHp > 20) {
      input.shield = true;
      if (
        opponent &&
        Math.abs(opponent.x - fighter.x) < 75 &&
        skill > 0.5 &&
        mem.shieldHoldTimer === 4
      ) {
        // Out-of-shield grab or roll
        if (Math.random() < 0.55) {
          input.shield = false;
          input.grab = true;
          input.grabPressed = true;
        } else {
          input.moveX = opponent.x >= fighter.x ? -1 : 1;
        }
      }
      return finalizeEdges(input, mem);
    }
  }

  if (
    fighter.grounded &&
    fighter.shieldHp > 32 &&
    fighter.gigaBowserTimer <= 0 &&
    findIncomingThreat(world, fighter)
  ) {
    const shieldChance = 0.08 + skill * 0.55;
    if (Math.random() < shieldChance) {
      input.shield = true;
      input.shieldPressed = true;
      mem.shieldHoldTimer = 10 + Math.floor(Math.random() * 14);
      return finalizeEdges(input, mem);
    }
  }

  // --------------------------------------------------------------------------
  // 8. CHASE SMASH BALL OR BENEFICIAL ITEM
  // --------------------------------------------------------------------------
  const targetItem = findTargetItem(world, fighter);
  if (targetItem) {
    const dx = targetItem.x - fighter.x;
    const dy = targetItem.y - (fighter.y - 36);
    const dist = Math.hypot(dx, dy);

    input.moveX = Math.abs(dx) > 18 ? Math.sign(dx) : 0;

    if (dy < -42 && (fighter.grounded || fighter.jumpsRemaining > 0) && mem.actionCooldown <= 0) {
      input.jump = true;
      input.jumpPressed = true;
      mem.jumpHoldTimer = 10;
      mem.actionCooldown = 14;
    }

    if (targetItem.kind === 'smash_ball' && dist < 110 && mem.actionCooldown <= 0) {
      if (Math.abs(dx) > 10) {
        input.moveX = Math.sign(dx);
      }
      if (dy < -30) input.moveY = -1;
      else if (dy > 35) input.moveY = 1;
      input.attack = true;
      input.attackPressed = true;
      mem.actionCooldown = Math.max(8, 20 - level);
    }

    if (mem.jumpHoldTimer > 0) input.jump = true;
    return finalizeEdges(input, mem);
  }

  // --------------------------------------------------------------------------
  // 9. TRAINING DUMMY CHECK (LV 1 IN TRAINING MODE)
  // --------------------------------------------------------------------------
  if (world.config.trainingMode && level <= 1) {
    // Stay calmly near center stage so player can practice combos freely
    if (Math.abs(stageCenterX - fighter.x) > 260) {
      input.moveX = Math.sign(stageCenterX - fighter.x) * 0.45;
    }
    return finalizeEdges(input, mem);
  }

  // --------------------------------------------------------------------------
  // 10. COMBAT ENGAGEMENT AGAINST NEAREST OPPONENT
  // --------------------------------------------------------------------------
  if (!opponent) {
    if (Math.abs(stageCenterX - fighter.x) > 120) {
      input.moveX = Math.sign(stageCenterX - fighter.x) * 0.6;
    }
    return finalizeEdges(input, mem);
  }

  const dx = opponent.x - fighter.x;
  const dy = opponent.y - fighter.y;
  const absX = Math.abs(dx);
  const dist = Math.hypot(dx, dy);
  const dirToFoe = dx >= 0 ? 1 : -1;

  // Continue jab combo cleanly if already jabbing close to foe
  if (
    fighter.action === 'attack' &&
    (fighter.currentMove === 'jab1' || fighter.currentMove === 'jab2') &&
    dist < 95 &&
    Math.random() < 0.4 + skill * 0.5
  ) {
    input.attack = true;
    input.attackPressed = true;
    return finalizeEdges(input, mem);
  }

  // Escape tumble in midair over stage
  if (fighter.action === 'tumble' && !fighter.grounded) {
    input.moveX = Math.sign(stageCenterX - fighter.x);
    if (fighter.jumpsRemaining > 0 && Math.random() < 0.25 + skill * 0.4) {
      input.jump = true;
      input.jumpPressed = true;
    }
    return finalizeEdges(input, mem);
  }

  // Cadence gate so lower CPU levels feel human and don't react every single frame
  if (mem.decisionCooldown > 0) {
    input.moveX = mem.cachedMoveX;
    input.moveY = mem.cachedMoveY;
    if (mem.jumpHoldTimer > 0) input.jump = true;
    return finalizeEdges(input, mem);
  }

  const baseCadence = Math.max(2, Math.round(16 - level * 1.5));
  mem.decisionCooldown = baseCadence + Math.floor(Math.random() * 4);

  // Airborne combat
  if (!fighter.grounded) {
    input.moveX = absX > 18 ? dirToFoe : 0;
    mem.cachedMoveX = input.moveX;
    mem.cachedMoveY = 0;

    if (dist < 108 && mem.actionCooldown <= 0) {
      const attackChance = 0.32 + skill * 0.58;
      if (Math.random() < attackChance) {
        if (dy < -32) {
          input.moveY = -1; // Up-air
        } else if (dy > 38) {
          input.moveY = 1; // Down-air
        } else if (absX > 22) {
          input.moveX = dirToFoe; // Fair or Bair depending on facing
        } else {
          input.moveX = 0; // Nair
        }
        input.attack = true;
        input.attackPressed = true;
        mem.actionCooldown = Math.max(10, 22 - level);
      }
    } else if (
      fighter.vy > 2.5 &&
      dy > 60 &&
      skill > 0.5 &&
      fighter.x > stageLeft + 80 &&
      fighter.x < stageRight - 80
    ) {
      // Fast-fall back to stage
      input.moveY = 1;
      input.smashFlickY = 1;
    }

    return finalizeEdges(input, mem);
  }

  // Grounded combat
  const moveThrottle = level <= 2 ? 0.55 : 1.0;

  // Far range: approach or fire projectile
  if (dist > 290) {
    input.moveX = dirToFoe * moveThrottle;
    mem.cachedMoveX = input.moveX;
    mem.cachedMoveY = 0;

    const hasProjectile =
      fighter.def.id === 'mario' ||
      fighter.def.id === 'luigi' ||
      fighter.def.id === 'peach' ||
      fighter.def.id === 'waluigi' ||
      fighter.def.id === 'yoshi';

    if (
      hasProjectile &&
      Math.abs(dy) < 90 &&
      mem.actionCooldown <= 0 &&
      Math.random() < 0.14 + skill * 0.25
    ) {
      if (fighter.facing !== dirToFoe) {
        input.moveX = dirToFoe;
      } else {
        input.moveX = 0;
        input.moveY =
          fighter.def.id === 'peach' || fighter.def.id === 'waluigi'
            ? 1
            : fighter.def.id === 'yoshi'
              ? -1
              : 0;
        input.special = true;
        input.specialPressed = true;
        mem.actionCooldown = Math.max(22, 44 - level * 2);
      }
    } else if (dy < -95 && Math.random() < 0.35 + skill * 0.35) {
      input.jump = true;
      input.jumpPressed = true;
      mem.jumpHoldTimer = 10;
    }

    return finalizeEdges(input, mem);
  }

  // Mid range (110..290): rush, short-hop aerial, dash attack, or Side-B
  if (dist > 110) {
    input.moveX = dirToFoe * moveThrottle;
    mem.cachedMoveX = input.moveX;
    mem.cachedMoveY = 0;

    if (dy < -85 && Math.random() < 0.45) {
      input.jump = true;
      input.jumpPressed = true;
      mem.jumpHoldTimer = 9;
      return finalizeEdges(input, mem);
    }

    if (mem.actionCooldown <= 0) {
      const roll = Math.random();
      if (roll < 0.16 + skill * 0.22) {
        // Short-hop approach
        input.jump = true;
        input.jumpPressed = true;
        mem.jumpHoldTimer = 2;
        mem.actionCooldown = 14;
      } else if (roll < 0.30 + skill * 0.18 && Math.abs(dy) < 55) {
        // Dash attack or Side-B burst
        if (
          Math.random() < 0.48 &&
          (fighter.def.id === 'luigi' ||
            fighter.def.id === 'bowser' ||
            fighter.def.id === 'peach' ||
            fighter.def.id === 'yoshi' ||
            fighter.def.id === 'waluigi')
        ) {
          input.moveX = dirToFoe;
          input.special = true;
          input.specialPressed = true;
          mem.actionCooldown = 26;
        } else {
          input.attack = true;
          input.attackPressed = true;
          mem.actionCooldown = 18;
        }
      }
    }

    return finalizeEdges(input, mem);
  }

  // Close range (<= 110): Punish, Grab vs Shield, Smash at high %, Tilts & Jabs
  input.moveX = absX > 22 ? dirToFoe : 0;
  mem.cachedMoveX = 0;
  mem.cachedMoveY = 0;

  if (mem.actionCooldown > 0) {
    return finalizeEdges(input, mem);
  }

  // Grab shielding opponents!
  if (
    opponent.shieldActive &&
    absX < 84 &&
    Math.random() < 0.35 + skill * 0.55
  ) {
    input.moveX = dirToFoe;
    input.grab = true;
    input.grabPressed = true;
    mem.actionCooldown = 18;
    return finalizeEdges(input, mem);
  }

  // High opponent damage (>= 70%) -> go for lethal Smash Attacks!
  const smashBias = opponent.damage >= 70 ? 0.42 + skill * 0.38 : 0.12 + skill * 0.14;
  const roll = Math.random();

  if (roll < smashBias) {
    mem.smashHoldTarget = 4 + Math.floor(Math.random() * (6 + level * 2));
    if (dy < -36) {
      input.moveX = 0;
      input.moveY = -1;
      input.smashFlickY = -1;
    } else if (absX < 38 && Math.random() < 0.45) {
      input.moveX = 0;
      input.moveY = 1;
      input.smashFlickY = 1;
    } else {
      input.moveX = dirToFoe;
      input.smashFlickX = dirToFoe;
    }
    input.attack = true;
    input.attackPressed = true;
    mem.actionCooldown = Math.max(14, 28 - level);
    return finalizeEdges(input, mem);
  }

  // Close-range mixup: Tilts, Jabs, Grab, or Close Special
  if (roll < smashBias + 0.14 && absX < 74) {
    input.moveX = dirToFoe;
    input.grab = true;
    input.grabPressed = true;
    mem.actionCooldown = 20;
  } else if (roll < smashBias + 0.34) {
    // Directional tilt
    if (dy < -32) {
      input.moveX = 0;
      input.moveY = -1;
    } else if (Math.random() < 0.38) {
      input.moveX = 0;
      input.moveY = 1;
    } else {
      input.moveX = dirToFoe * 0.55;
    }
    input.attack = true;
    input.attackPressed = true;
    mem.actionCooldown = Math.max(10, 22 - level);
  } else if (roll < smashBias + 0.48) {
    // Close special (Fire Breath, Tornado, Cyclone, Tongue, Toad)
    if (fighter.def.id === 'mario' || fighter.def.id === 'luigi') {
      input.moveX = 0;
      input.moveY = 1; // Tornado / Cyclone
    } else {
      input.moveX = 0;
      input.moveY = 0; // Fire Breath / Toad / Tongue
    }
    input.special = true;
    input.specialPressed = true;
    mem.actionCooldown = Math.max(18, 34 - level);
  } else {
    // Jab combo opener
    input.moveX = 0;
    input.moveY = 0;
    input.attack = true;
    input.attackPressed = true;
    mem.actionCooldown = Math.max(8, 18 - level);
  }

  return finalizeEdges(input, mem);
}

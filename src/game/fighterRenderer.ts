// ============================================================================
// SUPER MARIO BROS. BRAWL — ARTICULATED 2.5D FIGHTER RIG RENDERER
// ============================================================================

import type { FighterState, GameWorld, MoveSpec } from './types';

interface FighterPose {
  bodyTilt: number;
  bodyOffsetY: number;
  headTilt: number;
  frontArmAngle: number;
  backArmAngle: number;
  frontLegAngle: number;
  backLegAngle: number;
  crouchFactor: number;
  spinAngle: number;
  isBallForm: boolean;
  isRocketForm: boolean;
  showCape: boolean;
  showParasol: boolean;
  showFireFist: boolean;
  showPlasmaFist: boolean;
  showTongue: boolean;
  racketSwingAngle: number;
  smearProgress: number; // 0 = no smear, 0..1 = active smear arc
}

const EFFECT_SMEAR_COLORS: Record<MoveSpec['effect'], { outer: string; core: string }> = {
  physical: { outer: 'rgba(255, 224, 130, 0.75)', core: 'rgba(255, 255, 255, 0.92)' },
  fire: { outer: 'rgba(255, 90, 20, 0.85)', core: 'rgba(255, 236, 130, 0.95)' },
  electric: { outer: 'rgba(56, 224, 150, 0.82)', core: 'rgba(224, 255, 250, 0.95)' },
  magic: { outer: 'rgba(244, 114, 182, 0.82)', core: 'rgba(255, 245, 210, 0.95)' },
  slash: { outer: 'rgba(239, 68, 68, 0.82)', core: 'rgba(255, 255, 255, 0.96)' },
  meteor: { outer: 'rgba(56, 189, 248, 0.88)', core: 'rgba(255, 85, 110, 0.95)' },
  dark: { outer: 'rgba(147, 51, 234, 0.85)', core: 'rgba(233, 213, 255, 0.95)' },
};

export function renderFighter(ctx: CanvasRenderingContext2D, fighter: FighterState, world: GameWorld): void {
  if (fighter.action === 'ko') return;

  const t = fighter.animTime;
  const gigaScale = fighter.gigaBowserTimer > 0 ? 1.52 : 1.0;
  const totalScale = fighter.scale * gigaScale;
  const pose = computePose(fighter, t);

  // Subtle vibration during hitlag freeze frames
  const hitlagJitterX = fighter.hitlagFrames > 0 ? Math.sin(world.frame * 2.7 + fighter.id) * 3.5 : 0;
  const hitlagJitterY = fighter.hitlagFrames > 0 ? Math.cos(world.frame * 3.1 + fighter.id) * 2.2 : 0;

  // Invincibility blink (skip blinking during Super Star rainbow mode)
  const isBlinking = fighter.invincibleFrames > 0 && fighter.starTimer <= 0 && Math.floor(world.frame / 3) % 2 === 0;

  ctx.save();
  ctx.translate(fighter.x + hitlagJitterX, fighter.y + hitlagJitterY);

  // 1. Respawn angelic golden halo platform
  if (fighter.action === 'respawn' || fighter.respawnPlatformFrames > 0) {
    drawRespawnPlatform(ctx, world.frame, fighter.slot.playerColor);
  }

  // 2. Final Smash Ready Rainbow Aura (behind body)
  if (fighter.hasFinalSmash) {
    drawFinalSmashAura(ctx, fighter, world.frame, totalScale);
  }

  // 3. Super Star Rainbow Halo
  if (fighter.starTimer > 0) {
    drawSuperStarAura(ctx, fighter, world.frame, totalScale);
  }

  // 4. Smash Charge Golden Shimmer
  if (fighter.action === 'smash_charge') {
    drawSmashChargeShimmer(ctx, fighter, world.frame, totalScale);
  }

  // 5. Giga Bowser / Super Dragon Aura
  if (fighter.gigaBowserTimer > 0) {
    drawVolcanicAura(ctx, fighter, world.frame, totalScale);
  }

  // Apply facing, squash/stretch, scale, and body transforms
  ctx.save();
  if (isBlinking) {
    ctx.globalAlpha = 0.52;
  }

  const sx = fighter.facing * fighter.squashX * totalScale;
  const sy = fighter.squashY * totalScale;
  ctx.scale(sx, sy);

  // Rotate around center-mass for tumble / spin / rocket moves
  const centerH = fighter.def.height * 0.5;
  ctx.translate(0, pose.bodyOffsetY);
  if (pose.spinAngle !== 0 || pose.bodyTilt !== 0) {
    ctx.translate(0, -centerH);
    ctx.rotate(pose.spinAngle + pose.bodyTilt);
    ctx.translate(0, centerH);
  }

  // Render the specific articulated fighter rig
  const rimColor = world.stage.rimLightColor;
  switch (fighter.def.id) {
    case 'mario':
      drawMarioRig(ctx, fighter, pose, rimColor, world.frame);
      break;
    case 'luigi':
      drawLuigiRig(ctx, fighter, pose, rimColor, world.frame);
      break;
    case 'bowser':
      drawBowserRig(ctx, fighter, pose, rimColor, world.frame);
      break;
    case 'peach':
      drawPeachRig(ctx, fighter, pose, rimColor, world.frame);
      break;
    case 'yoshi':
      drawYoshiRig(ctx, fighter, pose, rimColor, world.frame);
      break;
    case 'waluigi':
      drawWaluigiRig(ctx, fighter, pose, rimColor, world.frame);
      break;
  }

  // Dynamic Attack Motion-Blur Smear Arc
  if (pose.smearProgress > 0 && fighter.currentMove) {
    const move = fighter.def.moves[fighter.currentMove];
    if (move) {
      drawAttackSmear(ctx, move, pose.smearProgress);
    }
  }

  // Super Star rainbow shimmer overlay
  if (fighter.starTimer > 0) {
    const hue = (world.frame * 18) % 360;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.fillStyle = `hsla(${hue}, 100%, 65%, 0.28)`;
    ctx.beginPath();
    ctx.ellipse(0, -fighter.def.height * 0.5, fighter.def.width * 0.65, fighter.def.height * 0.58, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // Hit flash crisp bright overlay
  if (fighter.hitFlash > 0) {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = Math.min(0.85, fighter.hitFlash * 0.18);
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.ellipse(0, -fighter.def.height * 0.5, fighter.def.width * 0.68, fighter.def.height * 0.56, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  ctx.restore(); // end fighter local transform

  // 6. Shield Bubble (unflipped in world orientation)
  if (fighter.shieldActive || fighter.action === 'shield' || fighter.action === 'shield_stun') {
    drawShieldBubble(ctx, fighter, totalScale, world.frame);
  }

  // 7. Dizzy orbiting stars on shield_break
  if (fighter.action === 'shield_break') {
    drawDizzyStars(ctx, fighter, totalScale, world.frame);
  }

  // 8. Crisp overhead P1 / P2 / CPU badge
  drawPlayerBadge(ctx, fighter, totalScale, world.frame);

  ctx.restore();
}

// ============================================================================
// ARTICULATED POSE SOLVER
// ============================================================================

function computePose(f: FighterState, t: number): FighterPose {
  const pose: FighterPose = {
    bodyTilt: 0,
    bodyOffsetY: Math.sin(t * 4.2) * 1.4,
    headTilt: Math.sin(t * 4.2 - 0.5) * 0.04,
    frontArmAngle: -0.35 + Math.sin(t * 4.2) * 0.08,
    backArmAngle: 0.45 - Math.sin(t * 4.2) * 0.08,
    frontLegAngle: -0.14,
    backLegAngle: 0.16,
    crouchFactor: 0,
    spinAngle: 0,
    isBallForm: false,
    isRocketForm: false,
    showCape: false,
    showParasol: false,
    showFireFist: false,
    showPlasmaFist: false,
    showTongue: false,
    racketSwingAngle: -0.65,
    smearProgress: 0,
  };

  switch (f.action) {
    case 'walk': {
      const cyc = Math.sin(t * 11);
      pose.bodyTilt = 0.09;
      pose.bodyOffsetY = -Math.abs(cyc) * 2.5;
      pose.frontLegAngle = cyc * 0.55;
      pose.backLegAngle = -cyc * 0.55;
      pose.frontArmAngle = -cyc * 0.5;
      pose.backArmAngle = cyc * 0.5;
      break;
    }
    case 'run': {
      const cyc = Math.sin(t * 17);
      pose.bodyTilt = 0.24;
      pose.bodyOffsetY = -Math.abs(cyc) * 4.2;
      pose.frontLegAngle = cyc * 0.92;
      pose.backLegAngle = -cyc * 0.92;
      pose.frontArmAngle = -cyc * 0.85 - 0.2;
      pose.backArmAngle = cyc * 0.85 + 0.1;
      break;
    }
    case 'jump_squat':
    case 'land': {
      pose.crouchFactor = 0.45;
      pose.bodyTilt = 0.12;
      pose.frontArmAngle = 0.6;
      pose.backArmAngle = 0.7;
      break;
    }
    case 'airborne': {
      const rising = f.vy < 0;
      pose.bodyTilt = rising ? -0.08 : 0.1;
      pose.frontLegAngle = rising ? -0.55 : -0.25;
      pose.backLegAngle = rising ? 0.48 : 0.32;
      pose.frontArmAngle = rising ? -1.4 : -0.75;
      pose.backArmAngle = rising ? -0.9 : 0.55;
      // Yoshi iconic flutter kick while airborne after double jump
      if (f.def.id === 'yoshi' && f.jumpsRemaining === 0 && rising) {
        const flut = Math.sin(t * 42);
        pose.frontLegAngle = flut * 0.95;
        pose.backLegAngle = -flut * 0.95;
      }
      break;
    }
    case 'fall':
    case 'fast_fall': {
      pose.bodyTilt = f.action === 'fast_fall' ? 0.22 : 0.08;
      pose.frontArmAngle = -1.1;
      pose.backArmAngle = -0.8;
      pose.frontLegAngle = -0.25;
      pose.backLegAngle = 0.35;
      break;
    }
    case 'crouch': {
      pose.crouchFactor = 0.75;
      pose.bodyTilt = 0.18;
      pose.frontArmAngle = 0.4;
      pose.backArmAngle = 0.6;
      break;
    }
    case 'shield':
    case 'shield_stun': {
      pose.crouchFactor = 0.45;
      pose.bodyTilt = 0.14;
      pose.frontArmAngle = -0.95;
      pose.backArmAngle = -0.7;
      break;
    }
    case 'shield_break': {
      pose.bodyTilt = Math.sin(t * 7) * 0.22;
      pose.headTilt = Math.cos(t * 7) * 0.2;
      pose.frontArmAngle = 0.55 + Math.sin(t * 5) * 0.2;
      pose.backArmAngle = 0.65 - Math.sin(t * 5) * 0.2;
      break;
    }
    case 'roll':
    case 'air_dodge': {
      pose.spinAngle = f.actionFrame * 0.52;
      pose.crouchFactor = 0.55;
      break;
    }
    case 'spot_dodge': {
      pose.bodyTilt = -0.24;
      pose.frontArmAngle = -0.8;
      pose.backArmAngle = 0.8;
      break;
    }
    case 'ledge_hang': {
      pose.bodyOffsetY = 18;
      pose.frontArmAngle = -2.45;
      pose.backArmAngle = -2.35;
      pose.frontLegAngle = 0.15;
      pose.backLegAngle = -0.1;
      break;
    }
    case 'grab':
    case 'grab_hold': {
      pose.bodyTilt = 0.22;
      pose.frontArmAngle = -0.05;
      pose.backArmAngle = -0.15;
      break;
    }
    case 'grabbed':
    case 'hitstun': {
      pose.bodyTilt = -0.45;
      pose.headTilt = -0.28;
      pose.frontArmAngle = -1.75;
      pose.backArmAngle = 1.2;
      pose.frontLegAngle = -0.45;
      pose.backLegAngle = 0.6;
      break;
    }
    case 'tumble': {
      pose.spinAngle = f.actionFrame * 0.36;
      pose.frontArmAngle = -1.6;
      pose.backArmAngle = 1.1;
      pose.frontLegAngle = -0.5;
      pose.backLegAngle = 0.65;
      break;
    }
    case 'smash_charge': {
      const chargePulse = Math.sin(f.actionFrame * 0.9) * 0.05;
      pose.crouchFactor = 0.38;
      pose.bodyTilt = -0.24 + chargePulse;
      pose.frontArmAngle = 1.15;
      pose.backArmAngle = 1.35;
      pose.racketSwingAngle = -2.1;
      if (f.def.id === 'mario') pose.showFireFist = true;
      if (f.def.id === 'luigi') pose.showPlasmaFist = true;
      break;
    }
    case 'attack':
    case 'special':
    case 'throw':
    case 'final_smash': {
      applyAttackPose(f, pose);
      break;
    }
  }

  return pose;
}

function applyAttackPose(f: FighterState, pose: FighterPose): void {
  const mk = f.currentMove;
  if (!mk) return;
  const move = f.def.moves[mk];
  if (!move) return;

  const total = Math.max(1, move.startup + move.active + move.recovery);
  const frame = f.actionFrame;
  const inStartup = frame < move.startup;
  const inActive = frame >= move.startup && frame < move.startup + move.active;
  const inEarlyRecovery = frame >= move.startup + move.active && frame < move.startup + move.active + 5;

  if (inActive || inEarlyRecovery) {
    pose.smearProgress = Math.min(1, (frame - move.startup + 1) / Math.max(1, move.active + 4));
  }

  // Fighter-specific signature special animations
  if (mk === 'side_b') {
    if (f.def.id === 'mario') {
      pose.showCape = true;
      pose.bodyTilt = 0.25;
      pose.frontArmAngle = inStartup ? 1.1 : -0.35;
      return;
    }
    if (f.def.id === 'luigi') {
      pose.isRocketForm = true;
      pose.bodyTilt = Math.PI * 0.44;
      pose.frontArmAngle = -1.65;
      pose.backArmAngle = -1.65;
      pose.frontLegAngle = 0.05;
      pose.backLegAngle = -0.05;
      return;
    }
    if (f.def.id === 'yoshi') {
      pose.isBallForm = true;
      pose.spinAngle = frame * 0.45;
      return;
    }
  }

  if (mk === 'up_b') {
    if (f.def.id === 'peach') {
      pose.showParasol = true;
      pose.frontArmAngle = -2.45;
      pose.backArmAngle = 0.3;
      pose.frontLegAngle = 0.12;
      pose.backLegAngle = -0.18;
      return;
    }
    if (f.def.id === 'bowser') {
      pose.isBallForm = true;
      pose.spinAngle = frame * 0.62;
      return;
    }
    // Mario / Luigi Super Jump Punch
    pose.bodyTilt = -0.12;
    pose.frontArmAngle = -2.65;
    pose.backArmAngle = 0.7;
    pose.frontLegAngle = -0.7;
    pose.backLegAngle = 0.45;
    if (f.def.id === 'mario') pose.showFireFist = true;
    if (f.def.id === 'luigi') pose.showPlasmaFist = true;
    return;
  }

  if (mk === 'down_b') {
    if (f.def.id === 'mario' || f.def.id === 'luigi') {
      pose.spinAngle = frame * 0.72;
      pose.frontArmAngle = -0.05;
      pose.backArmAngle = Math.PI + 0.05;
      if (f.def.id === 'luigi') pose.showPlasmaFist = true;
      return;
    }
    if (f.def.id === 'bowser' || f.def.id === 'yoshi') {
      pose.crouchFactor = 0.55;
      pose.frontLegAngle = -0.8;
      pose.backLegAngle = -0.8;
      pose.frontArmAngle = -1.8;
      return;
    }
  }

  if (mk === 'neutral_b') {
    pose.bodyTilt = 0.16;
    pose.frontArmAngle = inStartup ? 0.7 : -0.1;
    if (f.def.id === 'mario') pose.showFireFist = true;
    if (f.def.id === 'luigi') pose.showPlasmaFist = true;
    if (f.def.id === 'yoshi') pose.showTongue = !inStartup;
    pose.racketSwingAngle = inStartup ? -2.0 : 0.45;
    return;
  }

  // General directional attacks (jab, tilts, smashes, aerials, throws)
  if (mk === 'utilt' || mk === 'usmash' || mk === 'uair' || mk === 'uthrow') {
    pose.bodyTilt = inStartup ? 0.15 : -0.22;
    pose.frontArmAngle = inStartup ? 0.8 : -2.45;
    pose.backArmAngle = -1.6;
    pose.racketSwingAngle = inStartup ? 0.8 : -2.4;
  } else if (mk === 'dtilt' || mk === 'dsmash' || mk === 'dair' || mk === 'dthrow') {
    pose.crouchFactor = mk === 'dair' ? 0.1 : 0.65;
    pose.bodyTilt = 0.28;
    pose.frontLegAngle = inStartup ? 0.2 : -1.15;
    pose.backLegAngle = 0.75;
    pose.frontArmAngle = 0.65;
    pose.racketSwingAngle = 1.15;
  } else if (mk === 'bair' || mk === 'bthrow') {
    pose.bodyTilt = -0.35;
    pose.frontLegAngle = 0.95;
    pose.backLegAngle = -0.4;
    pose.frontArmAngle = 2.4;
    pose.racketSwingAngle = 2.4;
  } else if (mk === 'nair') {
    pose.spinAngle = (frame / total) * Math.PI * 2;
    pose.frontLegAngle = -0.85;
    pose.backLegAngle = 0.85;
  } else {
    // jab, ftilt, fsmash, fair, dash_attack, fthrow, final_smash
    pose.bodyTilt = inStartup ? -0.22 : 0.34;
    pose.frontArmAngle = inStartup ? 1.1 : -0.12;
    pose.backArmAngle = inStartup ? -0.5 : 1.0;
    pose.frontLegAngle = inStartup ? -0.25 : -0.6;
    pose.backLegAngle = inStartup ? 0.25 : 0.65;
    pose.racketSwingAngle = inStartup ? -2.1 : 0.35;
    if (mk === 'fsmash' && f.def.id === 'mario') pose.showFireFist = true;
    if (mk === 'fsmash' && f.def.id === 'luigi') pose.showPlasmaFist = true;
  }
}

// ============================================================================
// 1. MARIO ARTICULATED 2.5D RIG
// ============================================================================

function drawMarioRig(
  ctx: CanvasRenderingContext2D,
  f: FighterState,
  pose: FighterPose,
  rimColor: string,
  frame: number,
): void {
  const drop = pose.crouchFactor * 12;
  const hipY = -24 + drop;
  const torsoY = -40 + drop;
  const headY = -55 + drop;

  // Super Cape fluttering behind Mario on side_b!
  if (pose.showCape) {
    ctx.save();
    const wave = Math.sin(frame * 0.9) * 8;
    const capeGrad = ctx.createLinearGradient(-4, torsoY, 54, torsoY + 12);
    capeGrad.addColorStop(0, '#f59e0b');
    capeGrad.addColorStop(0.5, '#fde047');
    capeGrad.addColorStop(1, '#fffbeb');
    ctx.fillStyle = capeGrad;
    ctx.beginPath();
    ctx.moveTo(4, torsoY - 6);
    ctx.quadraticCurveTo(32, torsoY - 26 + wave, 58, torsoY - 10 - wave);
    ctx.quadraticCurveTo(46, torsoY + 18 + wave, 14, torsoY + 24);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = '#92400e';
    ctx.lineWidth = 2.4;
    ctx.stroke();
    ctx.restore();
  }

  // Back arm
  drawHumanoidLimb(ctx, -4, torsoY - 2, pose.backArmAngle, 16, '#b91c1c', '#f1f5f9', 6.5, 7.5);
  // Back leg & boot
  drawBootedLeg(ctx, -5, hipY, pose.backLegAngle, 19, '#1e3a8a', '#5c2d16', 7.5, 9.5);

  // Sculpted torso (crimson shirt + royal-blue overalls)
  const torsoGrad = ctx.createLinearGradient(-15, torsoY - 14, 15, hipY + 8);
  torsoGrad.addColorStop(0, '#ef4444');
  torsoGrad.addColorStop(1, '#991b1b');
  ctx.fillStyle = torsoGrad;
  ctx.beginPath();
  ctx.ellipse(0, torsoY + 4, 14.5, 16.5, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#240b0b';
  ctx.lineWidth = 2.2;
  ctx.stroke();

  // Blue overalls front & straps
  const overallGrad = ctx.createLinearGradient(-12, torsoY, 14, hipY + 8);
  overallGrad.addColorStop(0, '#3b82f6');
  overallGrad.addColorStop(0.6, '#1d4ed8');
  overallGrad.addColorStop(1, '#1e3a8a');
  ctx.fillStyle = overallGrad;
  ctx.beginPath();
  ctx.ellipse(1, hipY - 3, 13.5, 12.5, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillRect(-8, torsoY - 8, 5, 16);
  ctx.fillRect(4, torsoY - 8, 5, 16);

  // Gleaming gold overall buttons
  ctx.fillStyle = '#fde047';
  ctx.beginPath();
  ctx.arc(-5, torsoY + 4, 2.7, 0, Math.PI * 2);
  ctx.arc(7, torsoY + 4, 2.7, 0, Math.PI * 2);
  ctx.fill();

  // Front leg & chunky brown boot
  drawBootedLeg(ctx, 5, hipY, pose.frontLegAngle, 19, '#2563eb', '#78350f', 7.5, 10);

  // Head + Iconic Crimson Cap
  ctx.save();
  ctx.translate(1, headY);
  ctx.rotate(pose.headTilt);
  drawPlumberHead(ctx, {
    capTop: '#ff4d5a',
    capMid: '#dc2626',
    capDark: '#7f1d1d',
    emblem: 'M',
    emblemColor: '#dc2626',
    headRx: 14,
    headRy: 13.5,
    noseX: 11,
    noseRx: 6.5,
    noseRy: 4.8,
    rimColor,
    stacheStyle: 'scalloped',
  });
  ctx.restore();

  // Front arm + White Glove (or Blazing Fire Fist!)
  const fistPos = drawHumanoidLimb(ctx, 4, torsoY - 2, pose.frontArmAngle, 17, '#ef4444', '#ffffff', 6.5, 8);
  if (pose.showFireFist) {
    drawElementalFistGlow(ctx, fistPos.x, fistPos.y, '#ff5400', '#fde047', frame);
  }
}

// ============================================================================
// 2. LUIGI ARTICULATED 2.5D RIG
// ============================================================================

function drawLuigiRig(
  ctx: CanvasRenderingContext2D,
  f: FighterState,
  pose: FighterPose,
  rimColor: string,
  frame: number,
): void {
  const drop = pose.crouchFactor * 13;
  const hipY = -27 + drop;
  const torsoY = -45 + drop;
  const headY = -61 + drop;

  // Green Missile fiery jet cone behind boots!
  if (pose.isRocketForm) {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const jetLen = 28 + Math.sin(frame * 1.9) * 8;
    const jg = ctx.createLinearGradient(0, -4, 0, jetLen);
    jg.addColorStop(0, '#ffffff');
    jg.addColorStop(0.35, '#4ade80');
    jg.addColorStop(0.75, '#ff6b2b');
    jg.addColorStop(1, 'rgba(255, 107, 43, 0)');
    ctx.fillStyle = jg;
    ctx.beginPath();
    ctx.moveTo(-10, 0);
    ctx.lineTo(0, jetLen);
    ctx.lineTo(10, 0);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  // Back arm & slim longer leg
  drawHumanoidLimb(ctx, -4, torsoY - 2, pose.backArmAngle, 18, '#15803d', '#f1f5f9', 5.8, 7);
  drawBootedLeg(ctx, -4, hipY, pose.backLegAngle, 22, '#1e3a8a', '#4c2612', 6.8, 9.5);

  // Slim emerald torso
  const torsoGrad = ctx.createLinearGradient(-13, torsoY - 14, 13, hipY + 8);
  torsoGrad.addColorStop(0, '#4ade80');
  torsoGrad.addColorStop(0.55, '#16a34a');
  torsoGrad.addColorStop(1, '#0c4a26');
  ctx.fillStyle = torsoGrad;
  ctx.beginPath();
  ctx.ellipse(0, torsoY + 5, 12.5, 17.5, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#0a2614';
  ctx.lineWidth = 2.1;
  ctx.stroke();

  // Deep navy overalls
  const overallGrad = ctx.createLinearGradient(-10, torsoY, 12, hipY + 8);
  overallGrad.addColorStop(0, '#2563eb');
  overallGrad.addColorStop(1, '#172554');
  ctx.fillStyle = overallGrad;
  ctx.beginPath();
  ctx.ellipse(1, hipY - 3, 12, 13, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillRect(-7, torsoY - 8, 4.5, 17);
  ctx.fillRect(3.5, torsoY - 8, 4.5, 17);

  ctx.fillStyle = '#fde047';
  ctx.beginPath();
  ctx.arc(-4.5, torsoY + 4, 2.5, 0, Math.PI * 2);
  ctx.arc(6, torsoY + 4, 2.5, 0, Math.PI * 2);
  ctx.fill();

  // Front leg & boot
  drawBootedLeg(ctx, 5, hipY, pose.frontLegAngle, 22, '#1d4ed8', '#6b3416', 6.8, 9.5);

  // Taller Luigi Head & Emerald Cap
  ctx.save();
  ctx.translate(1, headY);
  ctx.rotate(pose.headTilt);
  drawPlumberHead(ctx, {
    capTop: '#4ade80',
    capMid: '#16a34a',
    capDark: '#064e24',
    emblem: 'L',
    emblemColor: '#16a34a',
    headRx: 12.8,
    headRy: 14.5,
    noseX: 10.5,
    noseRx: 5.8,
    noseRy: 5.5,
    rimColor,
    stacheStyle: 'sleek',
  });
  ctx.restore();

  // Front arm + Crackling Emerald Plasma Fist!
  const fistPos = drawHumanoidLimb(ctx, 4, torsoY - 2, pose.frontArmAngle, 19, '#22c55e', '#ffffff', 5.8, 7.5);
  if (pose.showPlasmaFist) {
    drawElementalFistGlow(ctx, fistPos.x, fistPos.y, '#10b981', '#7dd3fc', frame);
  }
}

// ============================================================================
// 3. BOWSER ARTICULATED 2.5D RIG (+ GIGA BOWSER!)
// ============================================================================

function drawBowserRig(
  ctx: CanvasRenderingContext2D,
  f: FighterState,
  pose: FighterPose,
  rimColor: string,
  frame: number,
): void {
  const isGiga = f.gigaBowserTimer > 0;
  const drop = pose.crouchFactor * 16;

  // Spinning Spiked Shell Form during Up-B Whirling Fortress!
  if (pose.isBallForm) {
    ctx.save();
    ctx.translate(0, -34);
    const shellGrad = ctx.createRadialGradient(-6, -8, 6, 0, 0, 30);
    shellGrad.addColorStop(0, isGiga ? '#451a03' : '#22c55e');
    shellGrad.addColorStop(0.65, isGiga ? '#1c1917' : '#15803d');
    shellGrad.addColorStop(1, '#052e16');
    ctx.fillStyle = shellGrad;
    ctx.beginPath();
    ctx.arc(0, 0, 27, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = isGiga ? '#ff4500' : '#fef3c7';
    ctx.lineWidth = 4;
    ctx.stroke();

    // 8 radial ivory spikes
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      ctx.save();
      ctx.rotate(a);
      ctx.fillStyle = isGiga ? '#fde047' : '#fffbeb';
      ctx.beginPath();
      ctx.moveTo(-5, -26);
      ctx.lineTo(0, -39);
      ctx.lineTo(5, -26);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = '#1f1209';
      ctx.lineWidth = 1.8;
      ctx.stroke();
      ctx.restore();
    }
    ctx.restore();
    return;
  }

  const hipY = -28 + drop;
  const torsoY = -48 + drop;
  const headY = -66 + drop;
  const skinLight = isGiga ? '#b45309' : '#fbbf24';
  const skinDark = isGiga ? '#451a03' : '#b45309';
  const shellMain = isGiga ? '#1f1818' : '#15803d';
  const shellRim = isGiga ? '#ff5400' : '#fef3c7';

  // Spiked tail whipping behind
  ctx.save();
  ctx.fillStyle = skinDark;
  ctx.beginPath();
  ctx.moveTo(-16, hipY - 2);
  ctx.quadraticCurveTo(-36, hipY + 4, -44, hipY - 8 + Math.sin(frame * 0.16) * 4);
  ctx.quadraticCurveTo(-28, hipY + 14, -12, hipY + 8);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = '#240f06';
  ctx.lineWidth = 2.4;
  ctx.stroke();
  ctx.restore();

  // Back clawed arm & thick leg
  drawBowserArm(ctx, -6, torsoY - 4, pose.backArmAngle, skinDark, isGiga);
  drawBowserLeg(ctx, -10, hipY, pose.backLegAngle, skinDark);

  // Massive Spiked Carapace Shell on back
  ctx.save();
  const shellGrad = ctx.createRadialGradient(-18, torsoY - 6, 4, -14, torsoY, 34);
  shellGrad.addColorStop(0, isGiga ? '#7f1d1d' : '#22c55e');
  shellGrad.addColorStop(0.65, shellMain);
  shellGrad.addColorStop(1, '#091a0d');
  ctx.fillStyle = shellGrad;
  ctx.beginPath();
  ctx.ellipse(-12, torsoY + 2, 23, 28, -0.25, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = shellRim;
  ctx.lineWidth = 4.5;
  ctx.stroke();

  // Shell spikes
  const shellSpikes = [
    { x: -30, y: torsoY - 12, a: -1.1 },
    { x: -34, y: torsoY + 4, a: -1.55 },
    { x: -24, y: torsoY + 18, a: -2.05 },
    { x: -16, y: torsoY - 22, a: -0.5 },
  ];
  for (const sp of shellSpikes) {
    ctx.save();
    ctx.translate(sp.x, sp.y);
    ctx.rotate(sp.a);
    ctx.fillStyle = isGiga ? '#fde68a' : '#fffbeb';
    ctx.beginPath();
    ctx.moveTo(-5, 2);
    ctx.lineTo(0, -14);
    ctx.lineTo(5, 2);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = '#1c1008';
    ctx.lineWidth = 1.8;
    ctx.stroke();
    ctx.restore();
  }
  ctx.restore();

  // Hulking ribbed golden dragon torso
  const bodyGrad = ctx.createLinearGradient(-12, torsoY - 18, 22, hipY + 10);
  bodyGrad.addColorStop(0, skinLight);
  bodyGrad.addColorStop(0.65, '#d97706');
  bodyGrad.addColorStop(1, skinDark);
  ctx.fillStyle = bodyGrad;
  ctx.beginPath();
  ctx.ellipse(4, torsoY + 6, 21, 24, 0.14, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#291106';
  ctx.lineWidth = 2.6;
  ctx.stroke();

  // Cream belly plates
  ctx.fillStyle = isGiga ? '#fb923c' : '#fef3c7';
  ctx.beginPath();
  ctx.ellipse(12, torsoY + 7, 13, 19, 0.15, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = 'rgba(120, 53, 15, 0.55)';
  ctx.lineWidth = 2;
  for (let py = torsoY - 4; py <= torsoY + 18; py += 7) {
    ctx.beginPath();
    ctx.moveTo(2, py);
    ctx.lineTo(22, py + 2);
    ctx.stroke();
  }

  // Spiked iron neck collar
  ctx.fillStyle = '#18181b';
  ctx.fillRect(-5, headY + 10, 26, 7);
  ctx.fillStyle = '#f8fafc';
  for (const sx of [0, 8, 16]) {
    ctx.beginPath();
    ctx.moveTo(sx - 2, headY + 10);
    ctx.lineTo(sx, headY + 17);
    ctx.lineTo(sx + 2, headY + 10);
    ctx.fill();
  }

  // Front clawed leg
  drawBowserLeg(ctx, 8, hipY, pose.frontLegAngle, skinLight);

  // Fierce Bowser Head + Curved Ivory Horns + Crimson Mane
  ctx.save();
  ctx.translate(10, headY);
  ctx.rotate(pose.headTilt);

  // Curved horns
  ctx.fillStyle = '#fffbeb';
  ctx.strokeStyle = '#291106';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(-4, -10);
  ctx.quadraticCurveTo(-18, -22, -10, -32);
  ctx.quadraticCurveTo(-2, -20, 4, -12);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  ctx.beginPath();
  ctx.moveTo(2, -12);
  ctx.quadraticCurveTo(8, -24, 18, -28);
  ctx.quadraticCurveTo(14, -16, 8, -10);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Fiery crimson mane
  ctx.fillStyle = isGiga ? '#ff2a00' : '#dc2626';
  ctx.beginPath();
  ctx.moveTo(-14, -6);
  ctx.lineTo(-18, -20);
  ctx.lineTo(-6, -15);
  ctx.lineTo(0, -24);
  ctx.lineTo(7, -14);
  ctx.closePath();
  ctx.fill();

  // Olive-green cranium
  ctx.fillStyle = isGiga ? '#3f1d1d' : '#4d7c0f';
  ctx.beginPath();
  ctx.ellipse(0, -4, 15, 13, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Golden snout + roaring fanged jaw
  ctx.fillStyle = skinLight;
  ctx.beginPath();
  ctx.ellipse(12, 3, 14, 10, 0.08, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Open mouth with fangs
  ctx.fillStyle = '#7f1d1d';
  ctx.beginPath();
  ctx.ellipse(14, 8, 9, 5, 0.1, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.moveTo(10, 5);
  ctx.lineTo(12, 10);
  ctx.lineTo(14, 5);
  ctx.moveTo(17, 5);
  ctx.lineTo(19, 10);
  ctx.lineTo(21, 5);
  ctx.fill();

  // Fierce glowing eye + fiery brow
  ctx.fillStyle = isGiga ? '#ff2a00' : '#fef08a';
  ctx.beginPath();
  ctx.ellipse(7, -5, 4.5, 4, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = isGiga ? '#ffffff' : '#b91c1c';
  ctx.beginPath();
  ctx.arc(8.5, -5, 2, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = '#dc2626';
  ctx.beginPath();
  ctx.moveTo(0, -10);
  ctx.lineTo(13, -7);
  ctx.lineTo(11, -13);
  ctx.closePath();
  ctx.fill();

  // Stage rim highlight along brow/snout
  ctx.strokeStyle = rimColor;
  ctx.globalAlpha = 0.55;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(10, -2, 14, -1.2, 0.2);
  ctx.stroke();
  ctx.restore();

  // Front clawed arm with spiked black-and-steel cuff
  drawBowserArm(ctx, 10, torsoY - 2, pose.frontArmAngle, skinLight, isGiga);
}

// ============================================================================
// 4. PEACH ARTICULATED 2.5D RIG (+ PARASOL & HOVER!)
// ============================================================================

function drawPeachRig(
  ctx: CanvasRenderingContext2D,
  f: FighterState,
  pose: FighterPose,
  rimColor: string,
  frame: number,
): void {
  const drop = pose.crouchFactor * 11;
  const hipY = -28 + drop;
  const torsoY = -44 + drop;
  const headY = -58 + drop;

  // Hover sparkles beneath satin hem when floating
  if (f.peachFloatTimer > 0) {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const hg = ctx.createRadialGradient(0, -4, 4, 0, -4, 34);
    hg.addColorStop(0, 'rgba(255, 235, 160, 0.72)');
    hg.addColorStop(0.55, 'rgba(244, 114, 182, 0.42)');
    hg.addColorStop(1, 'rgba(244, 114, 182, 0)');
    ctx.fillStyle = hg;
    ctx.beginPath();
    ctx.ellipse(0, -2, 34, 12, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // Ornate Pink-and-Gold Open Parasol during Up-B!
  if (pose.showParasol) {
    ctx.save();
    ctx.translate(10, headY - 36);
    // Gold shaft
    ctx.strokeStyle = '#f59e0b';
    ctx.lineWidth = 3.5;
    ctx.beginPath();
    ctx.moveTo(0, -8);
    ctx.lineTo(0, 56);
    ctx.stroke();

    // Canopy dome
    const canGrad = ctx.createLinearGradient(0, -26, 0, 6);
    canGrad.addColorStop(0, '#fbcfe8');
    canGrad.addColorStop(0.55, '#ec4899');
    canGrad.addColorStop(1, '#be185d');
    ctx.fillStyle = canGrad;
    ctx.beginPath();
    ctx.moveTo(-42, 4);
    ctx.quadraticCurveTo(0, -34, 42, 4);
    ctx.quadraticCurveTo(22, -4, 0, 4);
    ctx.quadraticCurveTo(-22, -4, -42, 4);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = '#fbbf24';
    ctx.lineWidth = 2.6;
    ctx.stroke();

    // Spire finial
    ctx.fillStyle = '#fde047';
    ctx.beginPath();
    ctx.moveTo(-4, -14);
    ctx.lineTo(0, -26);
    ctx.lineTo(4, -14);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  // Flowing golden blonde hair behind back
  const hairWave = Math.sin(frame * 0.14) * 3.5;
  const hairGrad = ctx.createLinearGradient(-22, headY - 8, 6, torsoY + 18);
  hairGrad.addColorStop(0, '#fef08a');
  hairGrad.addColorStop(0.55, '#facc15');
  hairGrad.addColorStop(1, '#ca8a04');
  ctx.fillStyle = hairGrad;
  ctx.beginPath();
  ctx.moveTo(-8, headY - 6);
  ctx.quadraticCurveTo(-26, headY + 12, -20 + hairWave, torsoY + 14);
  ctx.quadraticCurveTo(-8, torsoY + 20, 4, torsoY + 4);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = '#854d0e';
  ctx.lineWidth = 2;
  ctx.stroke();

  // Back gloved arm
  drawHumanoidLimb(ctx, -3, torsoY - 2, pose.backArmAngle, 16, '#f9a8d4', '#ffffff', 4.6, 5.5);

  // Layered Pink Satin Gown Skirt with flared pleats & gold trim!
  const skirtSway = Math.sin(f.animTime * 9) * (f.action === 'run' ? 5 : 1.5);
  const skirtGrad = ctx.createLinearGradient(-22, hipY - 4, 22, 0);
  skirtGrad.addColorStop(0, '#fbcfe8');
  skirtGrad.addColorStop(0.45, '#f472b6');
  skirtGrad.addColorStop(1, '#be185d');
  ctx.fillStyle = skirtGrad;
  ctx.beginPath();
  ctx.moveTo(-10, hipY - 4);
  ctx.quadraticCurveTo(-24 + skirtSway, hipY + 14, -22 + skirtSway, -2);
  ctx.quadraticCurveTo(0, 4, 22 + skirtSway * 0.5, -2);
  ctx.quadraticCurveTo(22, hipY + 14, 10, hipY - 4);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = '#831843';
  ctx.lineWidth = 2.2;
  ctx.stroke();

  // Gold embroidered dress hem trim
  ctx.strokeStyle = '#fde047';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(-21 + skirtSway, -4);
  ctx.quadraticCurveTo(0, 2, 21 + skirtSway * 0.5, -4);
  ctx.stroke();

  // Crimson-rose hip pannier peplum
  ctx.fillStyle = '#db2777';
  ctx.beginPath();
  ctx.ellipse(0, hipY + 3, 15, 7, 0, 0, Math.PI);
  ctx.fill();

  // Fitted royal bodice + puffed sleeves + blue brooch
  const bodiceGrad = ctx.createLinearGradient(-10, torsoY - 10, 10, hipY);
  bodiceGrad.addColorStop(0, '#fce7f3');
  bodiceGrad.addColorStop(0.5, '#f472b6');
  bodiceGrad.addColorStop(1, '#be185d');
  ctx.fillStyle = bodiceGrad;
  ctx.beginPath();
  ctx.moveTo(-10, torsoY - 8);
  ctx.lineTo(10, torsoY - 8);
  ctx.lineTo(8, hipY - 2);
  ctx.lineTo(-8, hipY - 2);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = '#831843';
  ctx.lineWidth = 1.8;
  ctx.stroke();

  // Puffed royal shoulder sleeve
  ctx.fillStyle = '#fbcfe8';
  ctx.beginPath();
  ctx.arc(5, torsoY - 5, 7, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Sky-blue chest brooch jewel
  ctx.fillStyle = '#38bdf8';
  ctx.beginPath();
  ctx.ellipse(7, torsoY - 4, 3, 4, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#fde047';
  ctx.lineWidth = 1.5;
  ctx.stroke();

  // Head + Golden Jeweled Crown
  ctx.save();
  ctx.translate(1, headY);
  ctx.rotate(pose.headTilt);

  // Face
  const faceGrad = ctx.createRadialGradient(4, -2, 2, 0, 0, 14);
  faceGrad.addColorStop(0, '#fff1e6');
  faceGrad.addColorStop(0.7, '#fcd5be');
  faceGrad.addColorStop(1, '#d99a7e');
  ctx.fillStyle = faceGrad;
  ctx.beginPath();
  ctx.ellipse(0, 0, 12, 12.5, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = 'rgba(110, 52, 42, 0.55)';
  ctx.lineWidth = 1.8;
  ctx.stroke();

  // Expressive blue eye & rosy cheek
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.ellipse(5, -1, 3.2, 4.2, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#0284c7';
  ctx.beginPath();
  ctx.ellipse(5.8, -0.5, 2, 3, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.arc(4.8, -2, 1.1, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = 'rgba(244, 114, 182, 0.45)';
  ctx.beginPath();
  ctx.ellipse(4, 4, 3, 1.8, 0, 0, Math.PI * 2);
  ctx.fill();

  // Golden sweeping bangs
  ctx.fillStyle = hairGrad;
  ctx.beginPath();
  ctx.moveTo(-12, -2);
  ctx.quadraticCurveTo(-10, -15, 2, -14);
  ctx.quadraticCurveTo(14, -14, 12, -4);
  ctx.quadraticCurveTo(4, -8, -4, -3);
  ctx.quadraticCurveTo(-8, 6, -12, 8);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = '#854d0e';
  ctx.lineWidth = 1.6;
  ctx.stroke();

  // Gleaming Golden Crown with Pink & Cyan Gems!
  const crownGrad = ctx.createLinearGradient(-8, -24, 8, -11);
  crownGrad.addColorStop(0, '#fef9c3');
  crownGrad.addColorStop(0.5, '#facc15');
  crownGrad.addColorStop(1, '#b45309');
  ctx.fillStyle = crownGrad;
  ctx.beginPath();
  ctx.moveTo(-8, -12);
  ctx.lineTo(-10, -22);
  ctx.lineTo(-4, -17);
  ctx.lineTo(0, -25);
  ctx.lineTo(4, -17);
  ctx.lineTo(10, -22);
  ctx.lineTo(8, -12);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = '#78350f';
  ctx.lineWidth = 1.6;
  ctx.stroke();

  ctx.fillStyle = '#ec4899';
  ctx.beginPath();
  ctx.arc(0, -16, 2.2, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#38bdf8';
  ctx.beginPath();
  ctx.arc(-5, -15, 1.5, 0, Math.PI * 2);
  ctx.arc(5, -15, 1.5, 0, Math.PI * 2);
  ctx.fill();

  // Rim highlight
  ctx.strokeStyle = rimColor;
  ctx.globalAlpha = 0.55;
  ctx.lineWidth = 1.8;
  ctx.beginPath();
  ctx.arc(0, -2, 13, -1.2, 0.4);
  ctx.stroke();
  ctx.restore();

  // Front long white opera gloved arm
  drawHumanoidLimb(ctx, 5, torsoY - 3, pose.frontArmAngle, 17, '#ffffff', '#ffffff', 4.6, 5.8);
}

// ============================================================================
// 5. YOSHI ARTICULATED 2.5D RIG (+ SUPER DRAGON WINGS!)
// ============================================================================

function drawYoshiRig(
  ctx: CanvasRenderingContext2D,
  f: FighterState,
  pose: FighterPose,
  rimColor: string,
  frame: number,
): void {
  // Rolling Spotted Yoshi Egg form during side_b Egg Roll!
  if (pose.isBallForm) {
    ctx.save();
    ctx.translate(0, -26);
    const eg = ctx.createRadialGradient(-7, -8, 4, 0, 0, 26);
    eg.addColorStop(0, '#ffffff');
    eg.addColorStop(0.75, '#f0fdf4');
    eg.addColorStop(1, '#bbf7d0');
    ctx.fillStyle = eg;
    ctx.beginPath();
    ctx.ellipse(0, 0, 21, 25, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#14532d';
    ctx.lineWidth = 2.6;
    ctx.stroke();
    ctx.fillStyle = '#22c55e';
    ctx.beginPath();
    ctx.arc(-8, -7, 6, 0, Math.PI * 2);
    ctx.arc(8, 2, 6.5, 0, Math.PI * 2);
    ctx.arc(-3, 12, 5.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    return;
  }

  const drop = pose.crouchFactor * 12;
  const hipY = -23 + drop;
  const torsoY = -39 + drop;
  const headY = -54 + drop;

  // Giant Radiant Golden Super Dragon Wings!
  if (f.superDragonTimer > 0) {
    ctx.save();
    const flap = Math.sin(frame * 0.42) * 0.48;
    ctx.translate(-10, torsoY - 2);
    ctx.rotate(-0.4 + flap);
    const wg = ctx.createLinearGradient(0, 0, -56, -42);
    wg.addColorStop(0, '#fffbeb');
    wg.addColorStop(0.45, '#fbbf24');
    wg.addColorStop(1, '#f97316');
    ctx.fillStyle = wg;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.quadraticCurveTo(-30, -52, -62, -32);
    ctx.quadraticCurveTo(-48, -10, -52, 8);
    ctx.quadraticCurveTo(-28, 2, -22, 16);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 2.5;
    ctx.stroke();
    ctx.restore();
  }

  // Agile dino tail
  ctx.fillStyle = '#16a34a';
  ctx.beginPath();
  ctx.moveTo(-10, hipY - 2);
  ctx.quadraticCurveTo(-28, hipY - 2, -32, hipY - 12 + Math.sin(frame * 0.2) * 3);
  ctx.quadraticCurveTo(-20, hipY + 10, -6, hipY + 8);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = '#14532d';
  ctx.lineWidth = 2.2;
  ctx.stroke();

  // Back arm & orange booted leg
  drawHumanoidLimb(ctx, -2, torsoY, pose.backArmAngle, 13, '#15803d', '#16a34a', 5, 5.5);
  drawBootedLeg(ctx, -5, hipY, pose.backLegAngle, 18, '#15803d', '#ea580c', 7, 10.5);

  // Iconic crimson back saddle with white rim
  ctx.fillStyle = '#dc2626';
  ctx.beginPath();
  ctx.ellipse(-11, torsoY + 3, 10, 7, -0.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 2.6;
  ctx.stroke();

  // Sculpted jade torso + crisp white belly
  const bodyGrad = ctx.createLinearGradient(-14, torsoY - 14, 14, hipY + 8);
  bodyGrad.addColorStop(0, '#4ade80');
  bodyGrad.addColorStop(0.55, '#22c55e');
  bodyGrad.addColorStop(1, '#15803d');
  ctx.fillStyle = bodyGrad;
  ctx.beginPath();
  ctx.ellipse(0, torsoY + 5, 14.5, 17, 0.16, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#14532d';
  ctx.lineWidth = 2.2;
  ctx.stroke();

  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.ellipse(7, torsoY + 6, 8.5, 13.5, 0.14, 0, Math.PI * 2);
  ctx.fill();

  // Front orange booted leg
  drawBootedLeg(ctx, 5, hipY, pose.frontLegAngle, 18, '#22c55e', '#f97316', 7, 11);

  // Sculpted Yoshi Dino Head + Big Snout + Crest Spines
  ctx.save();
  ctx.translate(4, headY);
  ctx.rotate(pose.headTilt);

  // Snapping pink tongue on Neutral-B!
  if (pose.showTongue) {
    ctx.strokeStyle = '#f43f5e';
    ctx.lineWidth = 7;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(12, 4);
    ctx.lineTo(54, 2);
    ctx.stroke();
    ctx.fillStyle = '#fb7185';
    ctx.beginPath();
    ctx.arc(56, 2, 6, 0, Math.PI * 2);
    ctx.fill();
  }

  // Orange-red crest spines along back of head
  ctx.fillStyle = '#ea580c';
  ctx.strokeStyle = '#7c2d12';
  ctx.lineWidth = 1.6;
  for (let i = 0; i < 3; i++) {
    ctx.beginPath();
    ctx.moveTo(-10 - i * 1.5, -8 + i * 7);
    ctx.lineTo(-19 - i * 1.5, -5 + i * 7);
    ctx.lineTo(-10 - i * 1.5, -1 + i * 7);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }

  // Cranium & white cheek
  ctx.fillStyle = bodyGrad;
  ctx.beginPath();
  ctx.ellipse(-2, -1, 12, 13, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#14532d';
  ctx.lineWidth = 2;
  ctx.stroke();

  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.ellipse(2, 6, 11, 8, 0, 0, Math.PI * 2);
  ctx.fill();

  // Iconic bulbous jade snout
  const snoutGrad = ctx.createRadialGradient(16, -2, 2, 13, 1, 14);
  snoutGrad.addColorStop(0, '#86efac');
  snoutGrad.addColorStop(0.55, '#22c55e');
  snoutGrad.addColorStop(1, '#15803d');
  ctx.fillStyle = snoutGrad;
  ctx.beginPath();
  ctx.ellipse(14, 1, 13, 10.5, 0.08, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Nostril
  ctx.fillStyle = '#14532d';
  ctx.beginPath();
  ctx.ellipse(15, -4, 1.5, 2.2, 0, 0, Math.PI * 2);
  ctx.fill();

  // Raised big expressive Yoshi eye
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.ellipse(3, -10, 5.2, 7.5, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#14532d';
  ctx.lineWidth = 1.8;
  ctx.stroke();

  ctx.fillStyle = '#0f172a';
  ctx.beginPath();
  ctx.ellipse(4.8, -9.5, 2.5, 4.2, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.arc(3.8, -11.5, 1.4, 0, Math.PI * 2);
  ctx.fill();

  // Rim highlight
  ctx.strokeStyle = rimColor;
  ctx.globalAlpha = 0.55;
  ctx.lineWidth = 1.8;
  ctx.beginPath();
  ctx.arc(12, 0, 12, -1.2, 0.2);
  ctx.stroke();
  ctx.restore();

  // Front arm
  drawHumanoidLimb(ctx, 4, torsoY, pose.frontArmAngle, 13.5, '#22c55e', '#4ade80', 5, 5.8);
}

// ============================================================================
// 6. WALUIGI ARTICULATED 2.5D RIG (+ GLOWING TENNIS RACKET!)
// ============================================================================

function drawWaluigiRig(
  ctx: CanvasRenderingContext2D,
  f: FighterState,
  pose: FighterPose,
  rimColor: string,
  frame: number,
): void {
  const drop = pose.crouchFactor * 14;
  const hipY = -30 + drop;
  const torsoY = -50 + drop;
  const headY = -67 + drop;

  // Back long lanky arm & leg
  drawHumanoidLimb(ctx, -4, torsoY - 2, pose.backArmAngle, 20, '#6b21a8', '#f1f5f9', 4.8, 6.6);
  drawBootedLeg(ctx, -4, hipY, pose.backLegAngle, 25, '#1e1b4b', '#d97706', 5.8, 10.5);

  // Lanky royal-violet tunic + dark charcoal overalls
  const tunicGrad = ctx.createLinearGradient(-11, torsoY - 14, 11, hipY + 8);
  tunicGrad.addColorStop(0, '#a855f7');
  tunicGrad.addColorStop(0.55, '#7e22ce');
  tunicGrad.addColorStop(1, '#3b0764');
  ctx.fillStyle = tunicGrad;
  ctx.beginPath();
  ctx.ellipse(0, torsoY + 5, 11, 18.5, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#1e0836';
  ctx.lineWidth = 2;
  ctx.stroke();

  ctx.fillStyle = '#1e1b4b';
  ctx.beginPath();
  ctx.ellipse(1, hipY - 3, 10.5, 13, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillRect(-6, torsoY - 8, 4, 18);
  ctx.fillRect(3, torsoY - 8, 4, 18);

  // Gleaming gold buttons
  ctx.fillStyle = '#facc15';
  ctx.beginPath();
  ctx.arc(-4, torsoY + 5, 2.4, 0, Math.PI * 2);
  ctx.arc(5, torsoY + 5, 2.4, 0, Math.PI * 2);
  ctx.fill();

  // Front long leg + curled-tip orange shoe
  drawBootedLeg(ctx, 5, hipY, pose.frontLegAngle, 25, '#312e81', '#ea580c', 5.8, 11);

  // Sharp angular Waluigi Head + Violet Cap with inverted 'Γ'
  ctx.save();
  ctx.translate(1, headY);
  ctx.rotate(pose.headTilt);

  // Angular face
  const faceGrad = ctx.createRadialGradient(4, -2, 2, 0, 0, 15);
  faceGrad.addColorStop(0, '#ffebd9');
  faceGrad.addColorStop(0.65, '#e8ad86');
  faceGrad.addColorStop(1, '#8c4b3c');
  ctx.fillStyle = faceGrad;
  ctx.beginPath();
  ctx.moveTo(-10, -8);
  ctx.lineTo(10, -8);
  ctx.lineTo(11, 4);
  ctx.lineTo(2, 14);
  ctx.lineTo(-9, 6);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = '#2d1230';
  ctx.lineWidth = 2;
  ctx.stroke();

  // Mischievous eye
  ctx.fillStyle = '#581c87';
  ctx.beginPath();
  ctx.ellipse(5, -2, 4.5, 3.5, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.ellipse(5.5, -2, 3, 2.4, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#110618';
  ctx.beginPath();
  ctx.arc(6.5, -2, 1.3, 0, Math.PI * 2);
  ctx.fill();

  // Curled sharp zigzag mustache!
  ctx.strokeStyle = '#180c12';
  ctx.lineWidth = 2.8;
  ctx.lineJoin = 'miter';
  ctx.beginPath();
  ctx.moveTo(2, 5);
  ctx.lineTo(8, 3);
  ctx.lineTo(14, 7);
  ctx.lineTo(19, 1);
  ctx.stroke();

  // Prominent pointed rose-pink nose
  ctx.fillStyle = '#ec6d96';
  ctx.beginPath();
  ctx.ellipse(11, 1, 6.2, 3.6, 0.25, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#701a40';
  ctx.lineWidth = 1.4;
  ctx.stroke();

  // Violet cap + brim + golden inverted 'Γ'
  const capGrad = ctx.createRadialGradient(-2, -13, 3, 0, -9, 16);
  capGrad.addColorStop(0, '#c084fc');
  capGrad.addColorStop(0.55, '#7e22ce');
  capGrad.addColorStop(1, '#3b0764');
  ctx.fillStyle = capGrad;
  ctx.beginPath();
  ctx.ellipse(0, -10, 14, 9.5, -0.08, Math.PI, Math.PI * 2);
  ctx.lineTo(18, -7);
  ctx.lineTo(-14, -7);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = '#1e0836';
  ctx.lineWidth = 2;
  ctx.stroke();

  ctx.fillStyle = '#facc15';
  ctx.font = '900 10px "Outfit", Impact, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('Γ', 4, -12);

  // Stage rim highlight
  ctx.strokeStyle = rimColor;
  ctx.globalAlpha = 0.55;
  ctx.lineWidth = 1.8;
  ctx.beginPath();
  ctx.arc(2, -6, 14, -1.2, 0.3);
  ctx.stroke();
  ctx.restore();

  // Front arm + Glowing Neon-Yellow Tennis Racket!
  const handPos = drawHumanoidLimb(ctx, 4, torsoY - 2, pose.frontArmAngle, 21, '#9333ea', '#ffffff', 4.8, 6.8);
  drawWaluigiRacket(ctx, handPos.x, handPos.y, pose.racketSwingAngle, frame);
}

function drawWaluigiRacket(
  ctx: CanvasRenderingContext2D,
  hx: number,
  hy: number,
  angle: number,
  frame: number,
): void {
  ctx.save();
  ctx.translate(hx, hy);
  ctx.rotate(angle);

  // Handle
  ctx.strokeStyle = '#312e81';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(15, 0);
  ctx.stroke();

  // Glowing aura on racket hoop
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  ctx.fillStyle = `rgba(250, 204, 21, ${0.26 + Math.sin(frame * 0.25) * 0.1})`;
  ctx.beginPath();
  ctx.ellipse(27, 0, 14, 10, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // Strings
  ctx.strokeStyle = 'rgba(254, 240, 138, 0.72)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(20, -6);
  ctx.lineTo(20, 6);
  ctx.moveTo(27, -8);
  ctx.lineTo(27, 8);
  ctx.moveTo(34, -6);
  ctx.lineTo(34, 6);
  ctx.moveTo(16, 0);
  ctx.lineTo(38, 0);
  ctx.stroke();

  // Neon-gold rim
  ctx.strokeStyle = '#facc15';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.ellipse(27, 0, 12.5, 8.5, 0, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();
}

// ============================================================================
// SHARED ANATOMY & EFFECT HELPERS
// ============================================================================

interface PlumberHeadStyle {
  capTop: string;
  capMid: string;
  capDark: string;
  emblem: string;
  emblemColor: string;
  headRx: number;
  headRy: number;
  noseX: number;
  noseRx: number;
  noseRy: number;
  rimColor: string;
  stacheStyle: 'scalloped' | 'sleek';
}

function drawPlumberHead(ctx: CanvasRenderingContext2D, s: PlumberHeadStyle): void {
  // Back hair
  ctx.fillStyle = '#4a2511';
  ctx.beginPath();
  ctx.ellipse(-7, 2, 7.5, 9, 0, 0, Math.PI * 2);
  ctx.fill();

  // Shaded face
  const faceGrad = ctx.createRadialGradient(4, -2, 2, 0, 0, s.headRx + 4);
  faceGrad.addColorStop(0, '#ffe6cc');
  faceGrad.addColorStop(0.62, '#f0b082');
  faceGrad.addColorStop(1, '#a65c3a');
  ctx.fillStyle = faceGrad;
  ctx.beginPath();
  ctx.ellipse(0, 0, s.headRx, s.headRy, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#3d1c0d';
  ctx.lineWidth = 2;
  ctx.stroke();

  // Expressive eye
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.ellipse(5.5, -2.5, 3.2, 4.4, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#1d4ed8';
  ctx.beginPath();
  ctx.ellipse(6.3, -2, 2, 3.1, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.arc(5.4, -3.5, 1.1, 0, Math.PI * 2);
  ctx.fill();

  // Iconic mustache
  ctx.fillStyle = '#291208';
  if (s.stacheStyle === 'scalloped') {
    ctx.beginPath();
    ctx.ellipse(9, 5.5, 7.5, 3.4, 0.1, 0, Math.PI * 2);
    ctx.fill();
  } else {
    ctx.beginPath();
    ctx.moveTo(2, 4.5);
    ctx.quadraticCurveTo(10, 2.5, 16, 7);
    ctx.quadraticCurveTo(9, 8.5, 2, 6.5);
    ctx.closePath();
    ctx.fill();
  }

  // Sculpted nose
  const noseGrad = ctx.createRadialGradient(s.noseX + 2, 0, 1, s.noseX, 1.5, s.noseRx + 2);
  noseGrad.addColorStop(0, '#ffeedb');
  noseGrad.addColorStop(0.6, '#f2ac7f');
  noseGrad.addColorStop(1, '#ab5b38');
  ctx.fillStyle = noseGrad;
  ctx.beginPath();
  ctx.ellipse(s.noseX, 1.5, s.noseRx, s.noseRy, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = 'rgba(72, 30, 14, 0.55)';
  ctx.lineWidth = 1.4;
  ctx.stroke();

  // Sculpted Cap + curved visor brim
  const capGrad = ctx.createRadialGradient(-2, -13, 3, 0, -9, 18);
  capGrad.addColorStop(0, s.capTop);
  capGrad.addColorStop(0.55, s.capMid);
  capGrad.addColorStop(1, s.capDark);
  ctx.fillStyle = capGrad;
  ctx.beginPath();
  ctx.ellipse(-1, -8, s.headRx + 2.5, 11.5, -0.08, Math.PI, Math.PI * 2);
  ctx.lineTo(s.headRx + 8, -6);
  ctx.quadraticCurveTo(2, -10, -s.headRx - 3, -6);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = '#260a0c';
  ctx.lineWidth = 2;
  ctx.stroke();

  // White emblem circle + letter
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.arc(5, -13, 5.2, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = s.emblemColor;
  ctx.font = '900 8px "Outfit", Impact, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(s.emblem, 5.2, -12.6);

  // Stage rim light on cap & nose
  ctx.strokeStyle = s.rimColor;
  ctx.globalAlpha = 0.55;
  ctx.lineWidth = 1.8;
  ctx.beginPath();
  ctx.arc(0, -6, s.headRx + 2, -1.25, 0.25);
  ctx.stroke();
}

function drawHumanoidLimb(
  ctx: CanvasRenderingContext2D,
  ox: number,
  oy: number,
  angle: number,
  length: number,
  sleeveColor: string,
  handColor: string,
  thickness: number,
  handRadius: number,
): { x: number; y: number } {
  const ex = ox + Math.cos(angle) * length;
  const ey = oy + Math.sin(angle) * length;

  ctx.strokeStyle = '#1b1414';
  ctx.lineWidth = thickness + 3.2;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(ox, oy);
  ctx.lineTo(ex, ey);
  ctx.stroke();

  ctx.strokeStyle = sleeveColor;
  ctx.lineWidth = thickness;
  ctx.beginPath();
  ctx.moveTo(ox, oy);
  ctx.lineTo(ex, ey);
  ctx.stroke();

  // Gloved fist
  ctx.fillStyle = handColor;
  ctx.beginPath();
  ctx.arc(ex, ey, handRadius, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = 'rgba(30, 20, 20, 0.72)';
  ctx.lineWidth = 1.8;
  ctx.stroke();

  return { x: ex, y: ey };
}

function drawBootedLeg(
  ctx: CanvasRenderingContext2D,
  ox: number,
  oy: number,
  angle: number,
  length: number,
  pantColor: string,
  bootColor: string,
  thickness: number,
  bootWidth: number,
): void {
  const rad = Math.PI * 0.5 + angle;
  const ex = ox + Math.cos(rad) * length;
  const ey = oy + Math.sin(rad) * length;

  ctx.strokeStyle = '#18131a';
  ctx.lineWidth = thickness + 3.2;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(ox, oy);
  ctx.lineTo(ex, ey);
  ctx.stroke();

  ctx.strokeStyle = pantColor;
  ctx.lineWidth = thickness;
  ctx.beginPath();
  ctx.moveTo(ox, oy);
  ctx.lineTo(ex, ey);
  ctx.stroke();

  // Sculpted chunky boot
  ctx.save();
  ctx.translate(ex + 2, ey + 2);
  ctx.rotate(angle * 0.4);
  ctx.fillStyle = bootColor;
  ctx.beginPath();
  ctx.ellipse(2, 0, bootWidth, 5.8, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#241208';
  ctx.lineWidth = 1.8;
  ctx.stroke();
  ctx.restore();
}

function drawBowserArm(
  ctx: CanvasRenderingContext2D,
  ox: number,
  oy: number,
  angle: number,
  skinColor: string,
  isGiga: boolean,
): void {
  const len = 24;
  const ex = ox + Math.cos(angle) * len;
  const ey = oy + Math.sin(angle) * len;

  ctx.strokeStyle = '#240e06';
  ctx.lineWidth = 14;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(ox, oy);
  ctx.lineTo(ex, ey);
  ctx.stroke();

  ctx.strokeStyle = skinColor;
  ctx.lineWidth = 10;
  ctx.beginPath();
  ctx.moveTo(ox, oy);
  ctx.lineTo(ex, ey);
  ctx.stroke();

  // Spiked black-iron wrist cuff
  const mx = ox + Math.cos(angle) * (len * 0.68);
  const my = oy + Math.sin(angle) * (len * 0.68);
  ctx.fillStyle = '#18181b';
  ctx.beginPath();
  ctx.arc(mx, my, 7.2, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = isGiga ? '#ff5400' : '#f8fafc';
  ctx.lineWidth = 2;
  ctx.stroke();

  // Clawed fist
  ctx.fillStyle = skinColor;
  ctx.beginPath();
  ctx.arc(ex, ey, 8.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#240e06';
  ctx.lineWidth = 2;
  ctx.stroke();
}

function drawBowserLeg(
  ctx: CanvasRenderingContext2D,
  ox: number,
  oy: number,
  angle: number,
  skinColor: string,
): void {
  const rad = Math.PI * 0.5 + angle;
  const ex = ox + Math.cos(rad) * 23;
  const ey = oy + Math.sin(rad) * 23;

  ctx.strokeStyle = '#240e06';
  ctx.lineWidth = 15;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(ox, oy);
  ctx.lineTo(ex, ey);
  ctx.stroke();

  ctx.strokeStyle = skinColor;
  ctx.lineWidth = 11;
  ctx.beginPath();
  ctx.moveTo(ox, oy);
  ctx.lineTo(ex, ey);
  ctx.stroke();

  // Clawed dino foot
  ctx.fillStyle = skinColor;
  ctx.beginPath();
  ctx.ellipse(ex + 3, ey + 2, 12, 6.8, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#240e06';
  ctx.lineWidth = 2;
  ctx.stroke();

  // White claws
  ctx.fillStyle = '#fffbeb';
  ctx.beginPath();
  ctx.moveTo(ex + 12, ey - 1);
  ctx.lineTo(ex + 18, ey + 2);
  ctx.lineTo(ex + 12, ey + 5);
  ctx.closePath();
  ctx.fill();
}

function drawElementalFistGlow(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  outer: string,
  inner: string,
  frame: number,
): void {
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  const r = 16 + Math.sin(frame * 0.8) * 3.5;
  const g = ctx.createRadialGradient(x, y, 2, x, y, r);
  g.addColorStop(0, '#ffffff');
  g.addColorStop(0.4, inner);
  g.addColorStop(0.75, outer);
  g.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

// ============================================================================
// MOTION-BLUR ATTACK SMEAR ARCS & SHARED AURAS/HUD
// ============================================================================

function drawAttackSmear(ctx: CanvasRenderingContext2D, move: MoveSpec, progress: number): void {
  const palette = EFFECT_SMEAR_COLORS[move.effect] ?? EFFECT_SMEAR_COLORS.physical;
  const fade = 1 - progress * 0.85;
  const cx = move.hitboxOffset.x * 0.45;
  const cy = move.hitboxOffset.y;
  const radius = Math.max(26, move.hitboxRadius * 1.15);

  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  ctx.globalAlpha = Math.max(0, fade);

  // Determine arc sweep direction based on move offset
  let startA = -1.25;
  let endA = 0.85;
  if (move.hitboxOffset.y < -52) {
    // Upward swipe
    startA = -Math.PI * 0.88;
    endA = -0.15;
  } else if (move.hitboxOffset.y > -16) {
    // Downward / meteor swipe
    startA = 0.15;
    endA = Math.PI * 0.92;
  } else if (move.hitboxOffset.x < -10) {
    // Back air
    startA = Math.PI * 0.65;
    endA = Math.PI * 1.45;
  }

  // Outer wide smear crescent
  ctx.strokeStyle = palette.outer;
  ctx.lineWidth = Math.max(6, radius * 0.42 * (1 - progress * 0.5));
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.arc(cx, cy, radius, startA, endA);
  ctx.stroke();

  // Razor-bright inner smear core
  ctx.strokeStyle = palette.core;
  ctx.lineWidth = Math.max(2.5, radius * 0.16 * (1 - progress * 0.5));
  ctx.beginPath();
  ctx.arc(cx, cy, radius * 0.96, startA + 0.15, endA - 0.1);
  ctx.stroke();

  ctx.restore();
}

function drawFinalSmashAura(
  ctx: CanvasRenderingContext2D,
  f: FighterState,
  frame: number,
  scale: number,
): void {
  const cy = -f.def.height * 0.5 * scale;
  const rx = f.def.width * 0.92 * scale;
  const ry = f.def.height * 0.72 * scale;
  const hue1 = (frame * 8) % 360;
  const hue2 = (hue1 + 110) % 360;

  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  const pulse = 1 + Math.sin(frame * 0.35) * 0.1;

  const grad = ctx.createRadialGradient(0, cy, rx * 0.2, 0, cy, ry * 1.35 * pulse);
  grad.addColorStop(0, `hsla(${hue1}, 100%, 72%, 0.72)`);
  grad.addColorStop(0.5, `hsla(${hue2}, 100%, 58%, 0.45)`);
  grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.ellipse(0, cy, rx * 1.35 * pulse, ry * 1.35 * pulse, 0, 0, Math.PI * 2);
  ctx.fill();

  // Rising prismatic flame tongues
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + frame * 0.11;
    const px = Math.cos(a) * rx * 0.65;
    const py = cy + Math.sin(a) * ry * 0.55;
    ctx.fillStyle = `hsla(${(hue1 + i * 55) % 360}, 100%, 70%, 0.55)`;
    ctx.beginPath();
    ctx.ellipse(px, py - 8, 8 * scale, 18 * scale, Math.cos(a) * 0.3, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

function drawSuperStarAura(
  ctx: CanvasRenderingContext2D,
  f: FighterState,
  frame: number,
  scale: number,
): void {
  const cy = -f.def.height * 0.5 * scale;
  const r = f.def.height * 0.85 * scale;
  const hue = (frame * 22) % 360;

  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  const g = ctx.createRadialGradient(0, cy, 4, 0, cy, r);
  g.addColorStop(0, `hsla(${hue}, 100%, 82%, 0.75)`);
  g.addColorStop(0.6, `hsla(${(hue + 90) % 360}, 100%, 60%, 0.35)`);
  g.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(0, cy, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawSmashChargeShimmer(
  ctx: CanvasRenderingContext2D,
  f: FighterState,
  frame: number,
  scale: number,
): void {
  const cy = -f.def.height * 0.48 * scale;
  const chargeRatio = Math.min(1, f.smashCharge / 60);
  const pulse = 0.75 + Math.sin(frame * 0.85) * 0.25;
  const r = (36 + chargeRatio * 24) * scale;

  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  const g = ctx.createRadialGradient(0, cy, 4, 0, cy, r);
  g.addColorStop(0, `rgba(255, 250, 200, ${0.55 * pulse})`);
  g.addColorStop(0.5, `rgba(250, 204, 21, ${0.42 * pulse})`);
  g.addColorStop(1, 'rgba(250, 204, 21, 0)');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(0, cy, r, 0, Math.PI * 2);
  ctx.fill();

  ctx.strokeStyle = `rgba(255, 245, 170, ${0.7 * pulse})`;
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.arc(0, cy, r * (0.65 + (frame % 12) / 24), 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();
}

function drawVolcanicAura(
  ctx: CanvasRenderingContext2D,
  f: FighterState,
  frame: number,
  scale: number,
): void {
  const cy = -f.def.height * 0.5 * scale;
  const r = f.def.height * 0.82 * scale;

  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  const g = ctx.createRadialGradient(0, cy, 10, 0, cy, r);
  g.addColorStop(0, 'rgba(255, 180, 40, 0.55)');
  g.addColorStop(0.55, 'rgba(220, 38, 38, 0.42)');
  g.addColorStop(1, 'rgba(180, 20, 10, 0)');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(0, cy, r * (0.95 + Math.sin(frame * 0.4) * 0.08), 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawShieldBubble(
  ctx: CanvasRenderingContext2D,
  f: FighterState,
  scale: number,
  frame: number,
): void {
  const hpRatio = Math.max(0.22, Math.min(1, f.shieldHp / 100));
  const cy = -f.def.height * 0.48 * scale;
  const r = Math.max(f.def.width, f.def.height) * 0.64 * scale * (0.38 + 0.62 * hpRatio);
  const color = f.slot.playerColor || '#38bdf8';

  ctx.save();
  ctx.translate(0, cy);

  // Translucent glossy shield orb
  const grad = ctx.createRadialGradient(-r * 0.25, -r * 0.28, r * 0.1, 0, 0, r);
  grad.addColorStop(0, 'rgba(255, 255, 255, 0.45)');
  grad.addColorStop(0.55, `${color}48`);
  grad.addColorStop(0.88, `${color}aa`);
  grad.addColorStop(1, '#ffffff');
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, Math.PI * 2);
  ctx.fill();

  ctx.strokeStyle = f.action === 'shield_stun' ? '#ffffff' : color;
  ctx.lineWidth = 3;
  ctx.stroke();

  // Specular glass crescent highlight
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.72)';
  ctx.lineWidth = 3.5;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.arc(0, 0, r * 0.78, -2.55, -1.55);
  ctx.stroke();

  // Warning fracture lines when shield is cracking (< 42 HP)
  if (f.shieldHp < 42) {
    const flicker = 0.65 + Math.sin(frame * 0.7) * 0.35;
    ctx.strokeStyle = `rgba(255, 255, 255, ${flicker})`;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(-r * 0.4, -r * 0.3);
    ctx.lineTo(-r * 0.1, -r * 0.05);
    ctx.lineTo(r * 0.25, -r * 0.28);
    ctx.moveTo(-r * 0.1, -r * 0.05);
    ctx.lineTo(r * 0.15, r * 0.36);
    ctx.lineTo(r * 0.48, r * 0.2);
    ctx.stroke();
  }

  ctx.restore();
}

function drawDizzyStars(
  ctx: CanvasRenderingContext2D,
  f: FighterState,
  scale: number,
  frame: number,
): void {
  const cy = -f.def.height * scale - 14;
  ctx.save();
  for (let i = 0; i < 3; i++) {
    const a = frame * 0.16 + (i * Math.PI * 2) / 3;
    const x = Math.cos(a) * 26 * scale;
    const y = cy + Math.sin(a) * 8 * scale;
    const sz = 6 + (Math.sin(a) + 1) * 2.5;
    ctx.fillStyle = i % 2 === 0 ? '#fde047' : '#ffffff';
    ctx.strokeStyle = '#92400e';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    for (let p = 0; p < 10; p++) {
      const pr = p % 2 === 0 ? sz : sz * 0.45;
      const pa = (p * Math.PI) / 5 - Math.PI / 2;
      const px = x + Math.cos(pa) * pr;
      const py = y + Math.sin(pa) * pr;
      if (p === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }
  ctx.restore();
}

function drawRespawnPlatform(ctx: CanvasRenderingContext2D, frame: number, accent: string): void {
  const bob = Math.sin(frame * 0.14) * 2;
  ctx.save();
  ctx.translate(0, 4 + bob);

  // Downward celestial light beams
  const beamGrad = ctx.createLinearGradient(0, 0, 0, 44);
  beamGrad.addColorStop(0, 'rgba(255, 240, 180, 0.52)');
  beamGrad.addColorStop(1, 'rgba(255, 240, 180, 0)');
  ctx.fillStyle = beamGrad;
  ctx.beginPath();
  ctx.moveTo(-26, 4);
  ctx.lineTo(-14, 44);
  ctx.lineTo(14, 44);
  ctx.lineTo(26, 4);
  ctx.closePath();
  ctx.fill();

  // Gleaming forged-gold respawn halo saucer
  const platGrad = ctx.createLinearGradient(-34, -4, 34, 8);
  platGrad.addColorStop(0, '#78350f');
  platGrad.addColorStop(0.5, '#fde047');
  platGrad.addColorStop(1, '#78350f');
  ctx.fillStyle = platGrad;
  ctx.beginPath();
  ctx.ellipse(0, 2, 34, 8, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 2;
  ctx.stroke();

  // Player-colored inner rim ring
  ctx.strokeStyle = accent;
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.ellipse(0, 1, 22, 4.5, 0, 0, Math.PI * 2);
  ctx.stroke();

  ctx.restore();
}

function drawPlayerBadge(
  ctx: CanvasRenderingContext2D,
  f: FighterState,
  scale: number,
  frame: number,
): void {
  const topY = -f.def.height * scale - 24;
  const color = f.slot.playerColor || '#ef4444';
  const label = f.slot.control === 'CPU' ? 'CPU' : f.slot.control;

  ctx.save();
  ctx.translate(0, topY);

  // Downward indicator triangle
  ctx.fillStyle = color;
  ctx.strokeStyle = 'rgba(10, 12, 18, 0.9)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(-6, 3);
  ctx.lineTo(6, 3);
  ctx.lineTo(0, 11);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Compact sleek pill tag
  const pillW = 36;
  const pillH = 17;
  ctx.fillStyle = 'rgba(14, 16, 24, 0.86)';
  ctx.beginPath();
  ctx.roundRect(-pillW / 2, -pillH + 2, pillW, pillH, 4);
  ctx.fill();
  ctx.strokeStyle = f.hasFinalSmash
    ? `hsl(${(frame * 12) % 360}, 100%, 66%)`
    : color;
  ctx.lineWidth = 2;
  ctx.stroke();

  ctx.fillStyle = '#ffffff';
  ctx.font = '800 11px "Outfit", "Rajdhani", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, 0, -pillH / 2 + 2.5);

  ctx.restore();
}

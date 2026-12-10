// ============================================================================
// SUPER MARIO BROS. BRAWL — PAINTERLY 2.5D CHARACTER PORTRAITS (512x512)
// ============================================================================

import type { FighterId } from './types';

const PORTRAIT_SIZE = 512;
const PEACH_URL = './assets/portrait-peach.jpg';

const urlCache = new Map<FighterId, string>();
const imageCache = new Map<FighterId, HTMLImageElement>();

export function getFighterPortraitUrl(fighterId: FighterId): string {
  if (fighterId === 'peach') {
    return PEACH_URL;
  }
  const existing = urlCache.get(fighterId);
  if (existing) return existing;

  const url = generatePainterlyPortrait(fighterId);
  urlCache.set(fighterId, url);
  return url;
}

export function getFighterPortraitImage(fighterId: FighterId): HTMLImageElement | null {
  const cached = imageCache.get(fighterId);
  if (cached && cached.complete && cached.naturalWidth > 0) {
    return cached;
  }
  if (!cached) {
    const img = new Image();
    img.src = getFighterPortraitUrl(fighterId);
    imageCache.set(fighterId, img);
  }
  return null;
}

export async function preloadPortraits(): Promise<void> {
  const ids: FighterId[] = ['mario', 'luigi', 'bowser', 'peach', 'yoshi', 'waluigi'];
  await Promise.all(
    ids.map(
      (id) =>
        new Promise<void>((resolve) => {
          const url = getFighterPortraitUrl(id);
          const existing = imageCache.get(id);
          if (existing && existing.complete && existing.naturalWidth > 0) {
            resolve();
            return;
          }
          const img = new Image();
          img.onload = () => resolve();
          img.onerror = () => resolve();
          img.src = url;
          imageCache.set(id, img);
        }),
    ),
  );
}

// ============================================================================
// PROCEDURAL PAINTERLY PORTRAIT ENGINE
// ============================================================================

function generatePainterlyPortrait(fighterId: Exclude<FighterId, 'peach'>): string {
  if (typeof document === 'undefined') return '';
  const canvas = document.createElement('canvas');
  canvas.width = PORTRAIT_SIZE;
  canvas.height = PORTRAIT_SIZE;
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';

  switch (fighterId) {
    case 'mario':
      paintMarioPortrait(ctx);
      break;
    case 'luigi':
      paintLuigiPortrait(ctx);
      break;
    case 'bowser':
      paintBowserPortrait(ctx);
      break;
    case 'yoshi':
      paintYoshiPortrait(ctx);
      break;
    case 'waluigi':
      paintWaluigiPortrait(ctx);
      break;
  }

  paintPortraitVignette(ctx);
  return canvas.toDataURL('image/png');
}

// ----------------------------------------------------------------------------
// SHARED PAINTERLY HELPERS
// ----------------------------------------------------------------------------

function paintSkyBackdrop(
  ctx: CanvasRenderingContext2D,
  topColor: string,
  midColor: string,
  horizonColor: string,
  glowColor: string,
  glowX: number,
  glowY: number,
): void {
  const sky = ctx.createLinearGradient(0, 0, 0, PORTRAIT_SIZE);
  sky.addColorStop(0, topColor);
  sky.addColorStop(0.55, midColor);
  sky.addColorStop(1, horizonColor);
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, PORTRAIT_SIZE, PORTRAIT_SIZE);

  // Dramatic diagonal heroic backlight
  const halo = ctx.createRadialGradient(glowX, glowY, 20, glowX, glowY, 330);
  halo.addColorStop(0, glowColor);
  halo.addColorStop(0.5, glowColor.replace('0.85', '0.28').replace('0.9', '0.28'));
  halo.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = halo;
  ctx.fillRect(0, 0, PORTRAIT_SIZE, PORTRAIT_SIZE);

  // Soft painterly twilight clouds
  const clouds = [
    { x: 95, y: 120, rx: 145, ry: 48, a: 0.18 },
    { x: 420, y: 150, rx: 165, ry: 55, a: 0.16 },
    { x: 110, y: 390, rx: 190, ry: 68, a: 0.22 },
    { x: 410, y: 375, rx: 185, ry: 60, a: 0.2 },
  ];
  for (const c of clouds) {
    const cg = ctx.createRadialGradient(c.x, c.y, 10, c.x, c.y, c.rx);
    cg.addColorStop(0, `rgba(255, 224, 185, ${c.a})`);
    cg.addColorStop(0.6, `rgba(215, 140, 110, ${c.a * 0.55})`);
    cg.addColorStop(1, 'rgba(30, 20, 45, 0)');
    ctx.fillStyle = cg;
    ctx.beginPath();
    ctx.ellipse(c.x, c.y, c.rx, c.ry, -0.15, 0, Math.PI * 2);
    ctx.fill();
  }
}

function paintEnergyRibbon(
  ctx: CanvasRenderingContext2D,
  color1: string,
  color2: string,
  flip = false,
): void {
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  const sx = flip ? -1 : 1;
  ctx.translate(PORTRAIT_SIZE / 2, PORTRAIT_SIZE / 2);
  ctx.scale(sx, 1);
  ctx.translate(-PORTRAIT_SIZE / 2, -PORTRAIT_SIZE / 2);

  for (let pass = 0; pass < 3; pass++) {
    ctx.beginPath();
    ctx.moveTo(45, 455);
    ctx.bezierCurveTo(25, 310, 120, 480, 390, 395);
    ctx.bezierCurveTo(495, 355, 480, 165, 360, 82);
    ctx.strokeStyle = pass === 0 ? color1 : pass === 1 ? color2 : '#ffffff';
    ctx.lineWidth = pass === 0 ? 28 : pass === 1 ? 11 : 3.5;
    ctx.globalAlpha = pass === 0 ? 0.28 : pass === 1 ? 0.52 : 0.78;
    ctx.lineCap = 'round';
    ctx.stroke();
  }
  ctx.restore();
}

function paintEmbersAndStars(
  ctx: CanvasRenderingContext2D,
  seed: number,
  colorA: string,
  colorB: string,
  count: number,
  stars = true,
): void {
  let s = seed;
  const rand = () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  for (let i = 0; i < count; i++) {
    const x = 24 + rand() * 464;
    const y = 24 + rand() * 464;
    const r = 2 + rand() * 6.5;
    const col = rand() > 0.45 ? colorA : colorB;
    if (stars && i % 3 === 0) {
      ctx.fillStyle = col;
      ctx.globalAlpha = 0.65 + rand() * 0.35;
      drawStar4(ctx, x, y, r * 1.9);
    } else {
      const g = ctx.createRadialGradient(x, y, 0, x, y, r * 2);
      g.addColorStop(0, '#ffffff');
      g.addColorStop(0.45, col);
      g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.globalAlpha = 0.55 + rand() * 0.4;
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(x, y, r * 2, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.restore();
}

function drawStar4(ctx: CanvasRenderingContext2D, x: number, y: number, r: number): void {
  ctx.beginPath();
  ctx.moveTo(x, y - r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.quadraticCurveTo(x, y, x, y + r);
  ctx.quadraticCurveTo(x, y, x - r, y);
  ctx.quadraticCurveTo(x, y, x, y - r);
  ctx.closePath();
  ctx.fill();
}

function paintPortraitVignette(ctx: CanvasRenderingContext2D): void {
  const vig = ctx.createRadialGradient(256, 240, 170, 256, 256, 360);
  vig.addColorStop(0, 'rgba(0,0,0,0)');
  vig.addColorStop(0.72, 'rgba(10, 6, 16, 0.16)');
  vig.addColorStop(1, 'rgba(8, 5, 14, 0.62)');
  ctx.fillStyle = vig;
  ctx.fillRect(0, 0, PORTRAIT_SIZE, PORTRAIT_SIZE);

  // Subtle gilded inner border sheen
  ctx.strokeStyle = 'rgba(255, 224, 150, 0.2)';
  ctx.lineWidth = 4;
  ctx.strokeRect(2, 2, PORTRAIT_SIZE - 4, PORTRAIT_SIZE - 4);
}

// ----------------------------------------------------------------------------
// 1. MARIO — BLAZING HEROIC CHAMPION
// ----------------------------------------------------------------------------

function paintMarioPortrait(ctx: CanvasRenderingContext2D): void {
  paintSkyBackdrop(ctx, '#1c1838', '#522546', '#c85a32', 'rgba(255, 168, 52, 0.85)', 360, 280);

  // Subtle flame aura behind shoulders
  const aura = ctx.createRadialGradient(255, 290, 40, 255, 290, 225);
  aura.addColorStop(0, 'rgba(255, 150, 35, 0.55)');
  aura.addColorStop(0.55, 'rgba(230, 57, 70, 0.28)');
  aura.addColorStop(1, 'rgba(230, 57, 70, 0)');
  ctx.fillStyle = aura;
  ctx.fillRect(0, 0, PORTRAIT_SIZE, PORTRAIT_SIZE);

  ctx.save();
  // Broad crimson tunic shoulders
  const shirtGrad = ctx.createLinearGradient(110, 310, 410, 490);
  shirtGrad.addColorStop(0, '#ff4d5a');
  shirtGrad.addColorStop(0.48, '#d91f2e');
  shirtGrad.addColorStop(1, '#7a0c18');
  ctx.fillStyle = shirtGrad;
  ctx.beginPath();
  ctx.moveTo(75, 512);
  ctx.quadraticCurveTo(96, 365, 178, 342);
  ctx.lineTo(340, 342);
  ctx.quadraticCurveTo(426, 368, 444, 512);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = 'rgba(35, 10, 12, 0.72)';
  ctx.lineWidth = 4;
  ctx.stroke();

  // Royal-blue denim overalls + straps
  const denimGrad = ctx.createLinearGradient(140, 340, 370, 512);
  denimGrad.addColorStop(0, '#3b82f6');
  denimGrad.addColorStop(0.5, '#1d4ed8');
  denimGrad.addColorStop(1, '#0f2364');
  ctx.fillStyle = denimGrad;
  ctx.beginPath();
  ctx.moveTo(148, 512);
  ctx.lineTo(164, 348);
  ctx.lineTo(205, 344);
  ctx.lineTo(212, 412);
  ctx.lineTo(304, 412);
  ctx.lineTo(310, 344);
  ctx.lineTo(352, 348);
  ctx.lineTo(368, 512);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Gleaming beveled gold overall buttons
  for (const bx of [192, 322]) {
    const bg = ctx.createRadialGradient(bx - 5, 424, 2, bx, 430, 18);
    bg.addColorStop(0, '#fffbeb');
    bg.addColorStop(0.45, '#fbbf24');
    bg.addColorStop(1, '#92400e');
    ctx.fillStyle = bg;
    ctx.beginPath();
    ctx.arc(bx, 430, 16, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#5c2808';
    ctx.lineWidth = 2.5;
    ctx.stroke();
  }

  // Neck shadow
  ctx.fillStyle = '#c88058';
  ctx.beginPath();
  ctx.ellipse(256, 342, 42, 24, 0, 0, Math.PI * 2);
  ctx.fill();

  // Ears
  for (const dir of [-1, 1]) {
    const eg = ctx.createRadialGradient(256 + dir * 82, 246, 4, 256 + dir * 82, 246, 26);
    eg.addColorStop(0, '#ffd4b0');
    eg.addColorStop(1, '#b86842');
    ctx.fillStyle = eg;
    ctx.beginPath();
    ctx.ellipse(256 + dir * 82, 248, 19, 26, dir * 0.14, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(65, 28, 14, 0.65)';
    ctx.lineWidth = 3;
    ctx.stroke();
  }

  // Brown sideburns & back hair
  ctx.fillStyle = '#4a2511';
  ctx.beginPath();
  ctx.ellipse(180, 232, 18, 34, -0.15, 0, Math.PI * 2);
  ctx.ellipse(332, 232, 18, 34, 0.15, 0, Math.PI * 2);
  ctx.fill();

  // Sculpted heroic face with warm firelight bounce on right cheek
  const faceGrad = ctx.createRadialGradient(284, 238, 18, 254, 246, 108);
  faceGrad.addColorStop(0, '#ffe3c4');
  faceGrad.addColorStop(0.55, '#f2b184');
  faceGrad.addColorStop(1, '#a85a38');
  ctx.fillStyle = faceGrad;
  ctx.beginPath();
  ctx.moveTo(178, 206);
  ctx.quadraticCurveTo(172, 290, 212, 326);
  ctx.quadraticCurveTo(256, 354, 300, 326);
  ctx.quadraticCurveTo(340, 290, 334, 206);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = 'rgba(60, 24, 12, 0.7)';
  ctx.lineWidth = 3.5;
  ctx.stroke();

  // Warm orange rim highlight from fireball on right side of jaw
  ctx.strokeStyle = 'rgba(255, 190, 90, 0.72)';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.arc(256, 250, 78, -0.25, 1.05);
  ctx.stroke();

  // Determined heroic sapphire eyes
  for (const dir of [-1, 1]) {
    const ex = 256 + dir * 32;
    const ey = 230;
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.ellipse(ex, ey, 16, 20, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#24140e';
    ctx.lineWidth = 2.5;
    ctx.stroke();

    const iris = ctx.createLinearGradient(ex, ey - 13, ex, ey + 13);
    iris.addColorStop(0, '#0ea5e9');
    iris.addColorStop(0.6, '#1d4ed8');
    iris.addColorStop(1, '#1e3a8a');
    ctx.fillStyle = iris;
    ctx.beginPath();
    ctx.ellipse(ex + dir * -1.5, ey + 1, 10, 14, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#090b12';
    ctx.beginPath();
    ctx.ellipse(ex + dir * -1.5, ey + 1, 5.5, 8.5, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(ex - 4, ey - 6, 4.2, 0, Math.PI * 2);
    ctx.arc(ex + 4, ey + 5, 2, 0, Math.PI * 2);
    ctx.fill();

    // Furrowed heroic brow
    ctx.fillStyle = '#3d1c0c';
    ctx.beginPath();
    ctx.moveTo(ex - dir * 18, ey - 17);
    ctx.quadraticCurveTo(ex, ey - 28, ex + dir * 20, ey - 25);
    ctx.lineTo(ex + dir * 18, ey - 15);
    ctx.quadraticCurveTo(ex, ey - 18, ex - dir * 17, ey - 10);
    ctx.closePath();
    ctx.fill();
  }

  // Sculpted scalloped iconic mustache
  const stacheGrad = ctx.createLinearGradient(185, 265, 325, 308);
  stacheGrad.addColorStop(0, '#3b1c0e');
  stacheGrad.addColorStop(0.5, '#1f0e07');
  stacheGrad.addColorStop(1, '#4a2414');
  ctx.fillStyle = stacheGrad;
  ctx.beginPath();
  ctx.moveTo(256, 266);
  ctx.bezierCurveTo(222, 264, 182, 272, 188, 294);
  ctx.quadraticCurveTo(202, 312, 220, 299);
  ctx.quadraticCurveTo(238, 316, 256, 302);
  ctx.quadraticCurveTo(274, 316, 292, 299);
  ctx.quadraticCurveTo(310, 312, 324, 294);
  ctx.bezierCurveTo(330, 272, 290, 264, 256, 266);
  ctx.closePath();
  ctx.fill();

  // Confident smirk beneath mustache
  ctx.strokeStyle = '#6c2f1a';
  ctx.lineWidth = 3.5;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(234, 316);
  ctx.quadraticCurveTo(256, 326, 280, 313);
  ctx.stroke();

  // Iconic bulbous shaded nose
  const noseGrad = ctx.createRadialGradient(264, 254, 4, 256, 262, 32);
  noseGrad.addColorStop(0, '#ffebd4');
  noseGrad.addColorStop(0.55, '#f2ab7e');
  noseGrad.addColorStop(1, '#ad5836');
  ctx.fillStyle = noseGrad;
  ctx.beginPath();
  ctx.ellipse(256, 264, 29, 22, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = 'rgba(85, 34, 16, 0.55)';
  ctx.lineWidth = 2.5;
  ctx.stroke();

  // Iconic Crimson Mario Cap
  const capGrad = ctx.createRadialGradient(232, 130, 20, 256, 165, 145);
  capGrad.addColorStop(0, '#ff5964');
  capGrad.addColorStop(0.55, '#dc1f2d');
  capGrad.addColorStop(1, '#780b15');
  ctx.fillStyle = capGrad;
  ctx.beginPath();
  ctx.moveTo(156, 202);
  ctx.bezierCurveTo(148, 108, 206, 78, 256, 78);
  ctx.bezierCurveTo(306, 78, 364, 108, 356, 202);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = 'rgba(40, 6, 10, 0.78)';
  ctx.lineWidth = 4;
  ctx.stroke();

  // Curved brim with dramatic underside shadow
  const brimGrad = ctx.createLinearGradient(152, 185, 360, 210);
  brimGrad.addColorStop(0, '#b91522');
  brimGrad.addColorStop(0.5, '#ef233c');
  brimGrad.addColorStop(1, '#ff758f');
  ctx.fillStyle = brimGrad;
  ctx.beginPath();
  ctx.moveTo(148, 206);
  ctx.quadraticCurveTo(256, 168, 364, 206);
  ctx.quadraticCurveTo(256, 192, 148, 206);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // White emblem badge + crisp 'M'
  ctx.fillStyle = '#fffaf5';
  ctx.beginPath();
  ctx.ellipse(256, 142, 34, 29, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = 'rgba(130, 15, 22, 0.45)';
  ctx.lineWidth = 2.5;
  ctx.stroke();

  ctx.fillStyle = '#dc1f2d';
  ctx.font = '900 40px "Outfit", Impact, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('M', 256, 145);

  // Raised white gloved fist in foreground right-bottom holding blazing Fireball!
  const gloveGrad = ctx.createRadialGradient(380, 396, 8, 392, 412, 54);
  gloveGrad.addColorStop(0, '#ffffff');
  gloveGrad.addColorStop(0.6, '#f1e7dc');
  gloveGrad.addColorStop(1, '#b99c8e');
  ctx.fillStyle = gloveGrad;
  ctx.beginPath();
  ctx.ellipse(394, 412, 44, 38, -0.25, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = 'rgba(55, 28, 18, 0.72)';
  ctx.lineWidth = 3.5;
  ctx.stroke();

  // Blazing Fireball hovering above Mario's glove!
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  const fireHalo = ctx.createRadialGradient(392, 336, 8, 392, 336, 96);
  fireHalo.addColorStop(0, '#ffffff');
  fireHalo.addColorStop(0.28, '#fde047');
  fireHalo.addColorStop(0.6, '#ff5400');
  fireHalo.addColorStop(1, 'rgba(255, 40, 0, 0)');
  ctx.fillStyle = fireHalo;
  ctx.beginPath();
  ctx.arc(392, 336, 96, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  ctx.restore();
  paintEnergyRibbon(ctx, '#ff5400', '#fbbf24', false);
  paintEmbersAndStars(ctx, 101, '#fde047', '#ff6b2b', 34, true);
}

// ----------------------------------------------------------------------------
// 2. LUIGI — EMERALD THUNDER ACROBAT
// ----------------------------------------------------------------------------

function paintLuigiPortrait(ctx: CanvasRenderingContext2D): void {
  paintSkyBackdrop(ctx, '#09142b', '#123347', '#1d5b4c', 'rgba(74, 222, 128, 0.85)', 140, 260);

  ctx.save();
  // Slimmer heroic emerald shoulders
  const shirtGrad = ctx.createLinearGradient(115, 325, 395, 510);
  shirtGrad.addColorStop(0, '#4ade80');
  shirtGrad.addColorStop(0.45, '#16a34a');
  shirtGrad.addColorStop(1, '#0c4a26');
  ctx.fillStyle = shirtGrad;
  ctx.beginPath();
  ctx.moveTo(96, 512);
  ctx.quadraticCurveTo(116, 370, 186, 348);
  ctx.lineTo(326, 348);
  ctx.quadraticCurveTo(398, 370, 416, 512);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = 'rgba(10, 32, 22, 0.78)';
  ctx.lineWidth = 4;
  ctx.stroke();

  // Deep navy overalls
  const denimGrad = ctx.createLinearGradient(150, 350, 360, 512);
  denimGrad.addColorStop(0, '#2563eb');
  denimGrad.addColorStop(0.55, '#1e3a8a');
  denimGrad.addColorStop(1, '#0b1538');
  ctx.fillStyle = denimGrad;
  ctx.beginPath();
  ctx.moveTo(156, 512);
  ctx.lineTo(172, 354);
  ctx.lineTo(208, 350);
  ctx.lineTo(214, 416);
  ctx.lineTo(298, 416);
  ctx.lineTo(304, 350);
  ctx.lineTo(340, 354);
  ctx.lineTo(356, 512);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  for (const bx of [196, 316]) {
    const bg = ctx.createRadialGradient(bx - 4, 428, 2, bx, 434, 16);
    bg.addColorStop(0, '#fef9c3');
    bg.addColorStop(0.5, '#eab308');
    bg.addColorStop(1, '#713f12');
    ctx.fillStyle = bg;
    ctx.beginPath();
    ctx.arc(bx, 434, 14, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }

  // Ears & taller narrower face
  for (const dir of [-1, 1]) {
    ctx.fillStyle = '#e5a37b';
    ctx.beginPath();
    ctx.ellipse(256 + dir * 74, 248, 17, 25, dir * 0.1, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(42, 20, 14, 0.65)';
    ctx.lineWidth = 3;
    ctx.stroke();
  }

  const faceGrad = ctx.createRadialGradient(232, 232, 16, 256, 248, 114);
  faceGrad.addColorStop(0, '#ffebd4');
  faceGrad.addColorStop(0.55, '#f0b68c');
  faceGrad.addColorStop(1, '#9d593c');
  ctx.fillStyle = faceGrad;
  ctx.beginPath();
  ctx.moveTo(186, 198);
  ctx.quadraticCurveTo(180, 294, 214, 336);
  ctx.quadraticCurveTo(256, 366, 298, 336);
  ctx.quadraticCurveTo(332, 294, 326, 198);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = 'rgba(45, 20, 14, 0.72)';
  ctx.lineWidth = 3.5;
  ctx.stroke();

  // Emerald plasma rim glow on left cheek
  ctx.strokeStyle = 'rgba(110, 247, 170, 0.8)';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.arc(256, 254, 72, 2.25, 3.35);
  ctx.stroke();

  // Sharp intense Luigi eyes
  for (const dir of [-1, 1]) {
    const ex = 256 + dir * 28;
    const ey = 230;
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.ellipse(ex, ey, 14, 21, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#181210';
    ctx.lineWidth = 2.5;
    ctx.stroke();

    ctx.fillStyle = '#2563eb';
    ctx.beginPath();
    ctx.ellipse(ex + dir * -1, ey + 1, 8.5, 14, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#090b12';
    ctx.beginPath();
    ctx.ellipse(ex + dir * -1, ey + 1, 4.5, 8, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(ex - 3, ey - 6, 3.8, 0, Math.PI * 2);
    ctx.fill();

    // Intense Luigi brow (famous Luigi death stare!)
    ctx.fillStyle = '#2d150a';
    ctx.beginPath();
    ctx.moveTo(ex - dir * 16, ey - 16);
    ctx.lineTo(ex + dir * 18, ey - 26);
    ctx.lineTo(ex + dir * 16, ey - 16);
    ctx.lineTo(ex - dir * 15, ey - 9);
    ctx.closePath();
    ctx.fill();
  }

  // Sleek classic two-wing Luigi mustache
  ctx.fillStyle = '#221008';
  ctx.beginPath();
  ctx.moveTo(256, 272);
  ctx.bezierCurveTo(222, 268, 190, 282, 184, 302);
  ctx.quadraticCurveTo(222, 314, 256, 295);
  ctx.quadraticCurveTo(290, 314, 328, 302);
  ctx.bezierCurveTo(322, 282, 290, 268, 256, 272);
  ctx.closePath();
  ctx.fill();

  // Slightly longer sculpted nose
  const noseGrad = ctx.createRadialGradient(250, 252, 4, 256, 264, 32);
  noseGrad.addColorStop(0, '#fff0dc');
  noseGrad.addColorStop(0.55, '#f0ad81');
  noseGrad.addColorStop(1, '#a65a3c');
  ctx.fillStyle = noseGrad;
  ctx.beginPath();
  ctx.ellipse(256, 264, 24, 26, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = 'rgba(70, 32, 18, 0.52)';
  ctx.lineWidth = 2.4;
  ctx.stroke();

  // Tall Emerald Luigi Cap
  const capGrad = ctx.createRadialGradient(232, 118, 16, 256, 155, 145);
  capGrad.addColorStop(0, '#4ade80');
  capGrad.addColorStop(0.55, '#16a34a');
  capGrad.addColorStop(1, '#064e24');
  ctx.fillStyle = capGrad;
  ctx.beginPath();
  ctx.moveTo(164, 198);
  ctx.bezierCurveTo(156, 98, 206, 62, 256, 62);
  ctx.bezierCurveTo(306, 62, 356, 98, 348, 198);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = 'rgba(8, 30, 16, 0.8)';
  ctx.lineWidth = 4;
  ctx.stroke();

  // Cap brim
  ctx.fillStyle = '#15803d';
  ctx.beginPath();
  ctx.moveTo(154, 202);
  ctx.quadraticCurveTo(256, 166, 358, 202);
  ctx.quadraticCurveTo(256, 188, 154, 202);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // White badge & emerald 'L'
  ctx.fillStyle = '#f8fff9';
  ctx.beginPath();
  ctx.ellipse(256, 134, 32, 28, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#16a34a';
  ctx.font = '900 40px "Outfit", Impact, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('L', 256, 137);

  // Foreground crackling emerald-cyan plasma orb in raised left glove
  const gloveGrad = ctx.createRadialGradient(118, 396, 8, 118, 412, 48);
  gloveGrad.addColorStop(0, '#ffffff');
  gloveGrad.addColorStop(0.65, '#d6f5e3');
  gloveGrad.addColorStop(1, '#6c9984');
  ctx.fillStyle = gloveGrad;
  ctx.beginPath();
  ctx.ellipse(116, 412, 40, 36, 0.25, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = 'rgba(15, 45, 32, 0.72)';
  ctx.lineWidth = 3.5;
  ctx.stroke();

  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  const plasma = ctx.createRadialGradient(118, 336, 6, 118, 336, 92);
  plasma.addColorStop(0, '#ffffff');
  plasma.addColorStop(0.3, '#4ade80');
  plasma.addColorStop(0.65, '#0ea5e9');
  plasma.addColorStop(1, 'rgba(14, 165, 233, 0)');
  ctx.fillStyle = plasma;
  ctx.beginPath();
  ctx.arc(118, 336, 92, 0, Math.PI * 2);
  ctx.fill();

  // Jagged electric lightning arcs
  ctx.strokeStyle = '#bef264';
  ctx.lineWidth = 3.5;
  ctx.beginPath();
  ctx.moveTo(64, 340);
  ctx.lineTo(98, 294);
  ctx.lineTo(126, 316);
  ctx.lineTo(162, 260);
  ctx.moveTo(118, 336);
  ctx.lineTo(168, 362);
  ctx.lineTo(148, 398);
  ctx.stroke();
  ctx.restore();

  ctx.restore();
  paintEnergyRibbon(ctx, '#10b981', '#38bdf8', true);
  paintEmbersAndStars(ctx, 202, '#4ade80', '#7dd3fc', 36, true);
}

// ----------------------------------------------------------------------------
// 3. BOWSER — VOLCANIC KING OF THE KOOPAS
// ----------------------------------------------------------------------------

function paintBowserPortrait(ctx: CanvasRenderingContext2D): void {
  paintSkyBackdrop(ctx, '#180707', '#4a120c', '#b93112', 'rgba(255, 107, 43, 0.9)', 256, 320);

  ctx.save();
  // Colossal spiked emerald carapace rising behind shoulders
  const shellGrad = ctx.createRadialGradient(256, 290, 50, 256, 310, 230);
  shellGrad.addColorStop(0, '#166534');
  shellGrad.addColorStop(0.65, '#0f3f21');
  shellGrad.addColorStop(1, '#071c10');
  ctx.fillStyle = shellGrad;
  ctx.beginPath();
  ctx.ellipse(256, 345, 212, 185, 0, Math.PI, Math.PI * 2);
  ctx.lineTo(468, 512);
  ctx.lineTo(44, 512);
  ctx.closePath();
  ctx.fill();

  // Cream shell rim
  ctx.strokeStyle = '#fef3c7';
  ctx.lineWidth = 14;
  ctx.beginPath();
  ctx.ellipse(256, 345, 206, 178, 0, Math.PI * 1.04, Math.PI * 1.96);
  ctx.stroke();

  // Towering metallic-ivory shell spikes
  const spikes = [
    { x: 105, y: 210, a: -0.78, s: 44 },
    { x: 175, y: 156, a: -0.36, s: 50 },
    { x: 337, y: 156, a: 0.36, s: 50 },
    { x: 407, y: 210, a: 0.78, s: 44 },
  ];
  for (const sp of spikes) {
    ctx.save();
    ctx.translate(sp.x, sp.y);
    ctx.rotate(sp.a);
    const sg = ctx.createLinearGradient(-18, 0, 18, -sp.s);
    sg.addColorStop(0, '#c29b61');
    sg.addColorStop(0.55, '#fef9e7');
    sg.addColorStop(1, '#ffffff');
    ctx.fillStyle = sg;
    ctx.beginPath();
    ctx.moveTo(-20, 12);
    ctx.lineTo(0, -sp.s);
    ctx.lineTo(20, 12);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = '#2d1208';
    ctx.lineWidth = 3.5;
    ctx.stroke();
    ctx.restore();
  }

  // Plated golden-ochre dragon chest & muscular shoulders
  const chestGrad = ctx.createLinearGradient(120, 320, 390, 512);
  chestGrad.addColorStop(0, '#fbbf24');
  chestGrad.addColorStop(0.55, '#d97706');
  chestGrad.addColorStop(1, '#7c2d12');
  ctx.fillStyle = chestGrad;
  ctx.beginPath();
  ctx.moveTo(96, 512);
  ctx.quadraticCurveTo(122, 355, 256, 340);
  ctx.quadraticCurveTo(390, 355, 416, 512);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = 'rgba(42, 14, 6, 0.8)';
  ctx.lineWidth = 4;
  ctx.stroke();

  // Horizontal belly scale plates
  ctx.strokeStyle = 'rgba(92, 34, 10, 0.55)';
  ctx.lineWidth = 4;
  for (const py of [400, 444, 486]) {
    ctx.beginPath();
    ctx.moveTo(156, py);
    ctx.quadraticCurveTo(256, py + 16, 356, py);
    ctx.stroke();
  }

  // Heavy spiked black-iron collar around neck
  ctx.fillStyle = '#18181b';
  ctx.beginPath();
  ctx.ellipse(256, 366, 126, 28, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#f59e0b';
  ctx.lineWidth = 3;
  ctx.stroke();
  for (let i = -2; i <= 2; i++) {
    const sx = 256 + i * 44;
    ctx.fillStyle = '#f8fafc';
    ctx.beginPath();
    ctx.moveTo(sx - 10, 366);
    ctx.lineTo(sx, 392);
    ctx.lineTo(sx + 10, 366);
    ctx.closePath();
    ctx.fill();
  }

  // Twin massive curved ivory horns
  for (const dir of [-1, 1]) {
    ctx.save();
    ctx.translate(256 + dir * 74, 178);
    ctx.scale(dir, 1);
    const hg = ctx.createLinearGradient(0, 15, 78, -82);
    hg.addColorStop(0, '#9c7848');
    hg.addColorStop(0.5, '#fef3c7');
    hg.addColorStop(1, '#ffffff');
    ctx.fillStyle = hg;
    ctx.beginPath();
    ctx.moveTo(-8, 16);
    ctx.quadraticCurveTo(54, 8, 84, -74);
    ctx.quadraticCurveTo(32, -32, -16, -20);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = '#2b1208';
    ctx.lineWidth = 4;
    ctx.stroke();
    ctx.restore();
  }

  // Blazing crimson mane crest
  const maneGrad = ctx.createLinearGradient(256, 72, 256, 185);
  maneGrad.addColorStop(0, '#ff6b2b');
  maneGrad.addColorStop(0.5, '#dc2626');
  maneGrad.addColorStop(1, '#7f1d1d');
  ctx.fillStyle = maneGrad;
  ctx.beginPath();
  ctx.moveTo(190, 172);
  ctx.lineTo(175, 114);
  ctx.lineTo(222, 134);
  ctx.lineTo(256, 74);
  ctx.lineTo(290, 134);
  ctx.lineTo(337, 114);
  ctx.lineTo(322, 172);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = '#3b0909';
  ctx.lineWidth = 4;
  ctx.stroke();

  // Olive-green armored cranium
  const headGrad = ctx.createRadialGradient(256, 188, 18, 256, 220, 110);
  headGrad.addColorStop(0, '#65a30d');
  headGrad.addColorStop(0.6, '#365314');
  headGrad.addColorStop(1, '#1a2e05');
  ctx.fillStyle = headGrad;
  ctx.beginPath();
  ctx.ellipse(256, 212, 92, 74, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#1b1109';
  ctx.lineWidth = 4;
  ctx.stroke();

  // Fierce golden-ochre dragon muzzle & roaring fanged jaw
  const jawGrad = ctx.createRadialGradient(256, 266, 16, 256, 276, 110);
  jawGrad.addColorStop(0, '#fde047');
  jawGrad.addColorStop(0.55, '#d97706');
  jawGrad.addColorStop(1, '#78350f');
  ctx.fillStyle = jawGrad;
  ctx.beginPath();
  ctx.ellipse(256, 274, 98, 66, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Roaring fiery mouth cavern
  const mouthGrad = ctx.createRadialGradient(256, 298, 6, 256, 296, 68);
  mouthGrad.addColorStop(0, '#fff7cc');
  mouthGrad.addColorStop(0.35, '#ff5400');
  mouthGrad.addColorStop(0.8, '#7f1d1d');
  mouthGrad.addColorStop(1, '#260606');
  ctx.fillStyle = mouthGrad;
  ctx.beginPath();
  ctx.moveTo(184, 282);
  ctx.quadraticCurveTo(256, 260, 328, 282);
  ctx.quadraticCurveTo(316, 336, 256, 340);
  ctx.quadraticCurveTo(196, 336, 184, 282);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = '#290c06';
  ctx.lineWidth = 3.5;
  ctx.stroke();

  // Sharp ivory fangs (upper & lower)
  const fangs = [
    { x: 204, y: 280, dy: 24 },
    { x: 236, y: 274, dy: 16 },
    { x: 276, y: 274, dy: 16 },
    { x: 308, y: 280, dy: 24 },
  ];
  ctx.fillStyle = '#fffbeb';
  for (const f of fangs) {
    ctx.beginPath();
    ctx.moveTo(f.x - 9, f.y);
    ctx.lineTo(f.x, f.y + f.dy);
    ctx.lineTo(f.x + 9, f.y);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }
  for (const lx of [222, 290]) {
    ctx.beginPath();
    ctx.moveTo(lx - 8, 328);
    ctx.lineTo(lx, 308);
    ctx.lineTo(lx + 8, 328);
    ctx.closePath();
    ctx.fill();
  }

  // Nostrils
  ctx.fillStyle = '#290d06';
  ctx.beginPath();
  ctx.ellipse(234, 246, 8, 5, 0.35, 0, Math.PI * 2);
  ctx.ellipse(278, 246, 8, 5, -0.35, 0, Math.PI * 2);
  ctx.fill();

  // Glowing molten-amber eyes & blazing red eyebrows
  for (const dir of [-1, 1]) {
    const ex = 256 + dir * 42;
    const ey = 208;
    ctx.fillStyle = '#fef08a';
    ctx.beginPath();
    ctx.moveTo(ex - dir * 24, ey + 2);
    ctx.quadraticCurveTo(ex, ey - 16, ex + dir * 22, ey - 4);
    ctx.quadraticCurveTo(ex, ey + 18, ex - dir * 24, ey + 2);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = '#1f0c06';
    ctx.lineWidth = 3;
    ctx.stroke();

    ctx.fillStyle = '#dc2626';
    ctx.beginPath();
    ctx.arc(ex - dir * 2, ey + 1, 9, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#110604';
    ctx.beginPath();
    ctx.ellipse(ex - dir * 2, ey + 1, 3.5, 8, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(ex - dir * 5, ey - 3, 3, 0, Math.PI * 2);
    ctx.fill();

    // Thick fiery brows
    ctx.fillStyle = '#dc2626';
    ctx.beginPath();
    ctx.moveTo(ex - dir * 28, ey - 6);
    ctx.lineTo(ex + dir * 28, ey - 28);
    ctx.lineTo(ex + dir * 22, ey - 10);
    ctx.lineTo(ex - dir * 24, ey + 4);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }

  ctx.restore();
  paintEnergyRibbon(ctx, '#ff4500', '#fbbf24', false);
  paintEmbersAndStars(ctx, 303, '#ff6b2b', '#fde047', 46, false);
}

// ----------------------------------------------------------------------------
// 4. YOSHI — SKY-DASHING DINO WARRIOR
// ----------------------------------------------------------------------------

function paintYoshiPortrait(ctx: CanvasRenderingContext2D): void {
  paintSkyBackdrop(ctx, '#132a46', '#1e5b5e', '#d49a4c', 'rgba(134, 239, 172, 0.85)', 360, 220);

  ctx.save();
  // Jade dino torso & cream-white chest
  const bodyGrad = ctx.createLinearGradient(120, 320, 390, 512);
  bodyGrad.addColorStop(0, '#4ade80');
  bodyGrad.addColorStop(0.55, '#16a34a');
  bodyGrad.addColorStop(1, '#0c4a26');
  ctx.fillStyle = bodyGrad;
  ctx.beginPath();
  ctx.moveTo(108, 512);
  ctx.quadraticCurveTo(132, 346, 256, 336);
  ctx.quadraticCurveTo(380, 346, 404, 512);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = 'rgba(12, 42, 20, 0.74)';
  ctx.lineWidth = 4;
  ctx.stroke();

  // Cream chest plate
  const bellyGrad = ctx.createLinearGradient(190, 355, 320, 512);
  bellyGrad.addColorStop(0, '#ffffff');
  bellyGrad.addColorStop(0.7, '#eef7ee');
  bellyGrad.addColorStop(1, '#c5d9c8');
  ctx.fillStyle = bellyGrad;
  ctx.beginPath();
  ctx.moveTo(182, 512);
  ctx.quadraticCurveTo(192, 365, 256, 354);
  ctx.quadraticCurveTo(320, 365, 330, 512);
  ctx.closePath();
  ctx.fill();

  // Iconic red saddle peaking over left shoulder
  const saddleGrad = ctx.createLinearGradient(96, 345, 175, 420);
  saddleGrad.addColorStop(0, '#fb7185');
  saddleGrad.addColorStop(0.5, '#dc2626');
  saddleGrad.addColorStop(1, '#7f1d1d');
  ctx.fillStyle = saddleGrad;
  ctx.beginPath();
  ctx.ellipse(144, 378, 46, 26, -0.45, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 5;
  ctx.stroke();

  // Crimson head crest spines sweeping back-left
  const crestSpines = [
    { x: 146, y: 158, r: -0.75, s: 44 },
    { x: 126, y: 210, r: -1.1, s: 42 },
    { x: 132, y: 266, r: -1.35, s: 36 },
  ];
  for (const sp of crestSpines) {
    ctx.save();
    ctx.translate(sp.x, sp.y);
    ctx.rotate(sp.r);
    const cg = ctx.createLinearGradient(0, -sp.s, 0, 14);
    cg.addColorStop(0, '#ff7849');
    cg.addColorStop(0.55, '#ea580c');
    cg.addColorStop(1, '#9a3412');
    ctx.fillStyle = cg;
    ctx.beginPath();
    ctx.moveTo(-20, 14);
    ctx.quadraticCurveTo(0, -sp.s, 20, 14);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = 'rgba(65, 18, 6, 0.72)';
    ctx.lineWidth = 3;
    ctx.stroke();
    ctx.restore();
  }

  // Sculpted upper head / eye ridge
  const headGrad = ctx.createRadialGradient(224, 155, 12, 232, 195, 112);
  headGrad.addColorStop(0, '#86efac');
  headGrad.addColorStop(0.5, '#22c55e');
  headGrad.addColorStop(1, '#14532d');
  ctx.fillStyle = headGrad;
  ctx.beginPath();
  ctx.ellipse(222, 212, 86, 98, -0.1, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = 'rgba(12, 46, 22, 0.76)';
  ctx.lineWidth = 4;
  ctx.stroke();

  // White sculpted lower cheek sweeping into grin
  ctx.fillStyle = '#f8fff9';
  ctx.beginPath();
  ctx.ellipse(226, 286, 76, 56, 0.08, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = 'rgba(20, 62, 34, 0.45)';
  ctx.lineWidth = 3;
  ctx.stroke();

  // Iconic big rounded jade Yoshi snout pointing heroically right-front!
  const snoutGrad = ctx.createRadialGradient(304, 212, 14, 294, 238, 86);
  snoutGrad.addColorStop(0, '#bbf7d0');
  snoutGrad.addColorStop(0.45, '#22c55e');
  snoutGrad.addColorStop(1, '#15803d');
  ctx.fillStyle = snoutGrad;
  ctx.beginPath();
  ctx.ellipse(298, 240, 74, 58, 0.14, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = 'rgba(12, 52, 22, 0.76)';
  ctx.lineWidth = 4;
  ctx.stroke();

  // Warm rim light on top of snout
  ctx.strokeStyle = 'rgba(254, 240, 138, 0.75)';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.arc(296, 238, 66, -1.25, -0.15);
  ctx.stroke();

  // Nostrils on snout
  ctx.fillStyle = '#14532d';
  ctx.beginPath();
  ctx.ellipse(282, 206, 7, 11, -0.2, 0, Math.PI * 2);
  ctx.ellipse(314, 210, 7, 11, 0.15, 0, Math.PI * 2);
  ctx.fill();

  // Heroic confident smile
  ctx.strokeStyle = '#14532d';
  ctx.lineWidth = 4;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(210, 298);
  ctx.quadraticCurveTo(266, 326, 320, 296);
  ctx.stroke();

  // Expressive oversized Yoshi eyes (heroic determined gaze!)
  const eyes = [
    { x: 204, y: 158, rx: 22, ry: 34 },
    { x: 254, y: 156, rx: 21, ry: 34 },
  ];
  for (const e of eyes) {
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.ellipse(e.x, e.y, e.rx, e.ry, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#12331c';
    ctx.lineWidth = 3.5;
    ctx.stroke();

    ctx.fillStyle = '#0284c7';
    ctx.beginPath();
    ctx.ellipse(e.x + 5, e.y + 4, 11, 20, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#090b12';
    ctx.beginPath();
    ctx.ellipse(e.x + 6, e.y + 4, 6.5, 13, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(e.x + 1, e.y - 6, 5.5, 0, Math.PI * 2);
    ctx.arc(e.x + 10, e.y + 11, 2.5, 0, Math.PI * 2);
    ctx.fill();
  }

  // Radiant Floating Yoshi Egg in foreground right!
  ctx.save();
  ctx.translate(402, 362);
  ctx.rotate(0.18);
  const eggGlow = ctx.createRadialGradient(0, 0, 12, 0, 0, 82);
  eggGlow.addColorStop(0, 'rgba(253, 224, 71, 0.72)');
  eggGlow.addColorStop(0.6, 'rgba(74, 222, 128, 0.32)');
  eggGlow.addColorStop(1, 'rgba(74, 222, 128, 0)');
  ctx.fillStyle = eggGlow;
  ctx.beginPath();
  ctx.arc(0, 0, 82, 0, Math.PI * 2);
  ctx.fill();

  const eggGrad = ctx.createRadialGradient(-14, -18, 6, 0, 0, 56);
  eggGrad.addColorStop(0, '#ffffff');
  eggGrad.addColorStop(0.65, '#f0fdf4');
  eggGrad.addColorStop(1, '#bbf7d0');
  ctx.fillStyle = eggGrad;
  ctx.beginPath();
  ctx.ellipse(0, 0, 42, 52, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = 'rgba(20, 83, 45, 0.72)';
  ctx.lineWidth = 3.5;
  ctx.stroke();

  // Iconic green spots on egg
  ctx.fillStyle = '#22c55e';
  ctx.beginPath();
  ctx.ellipse(-14, -14, 12, 14, -0.3, 0, Math.PI * 2);
  ctx.ellipse(16, 4, 13, 15, 0.25, 0, Math.PI * 2);
  ctx.ellipse(-8, 26, 11, 10, 0.1, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  ctx.restore();
  paintEnergyRibbon(ctx, '#22c55e', '#fde047', false);
  paintEmbersAndStars(ctx, 404, '#fde047', '#86efac', 36, true);
}

// ----------------------------------------------------------------------------
// 5. WALUIGI — VIOLET TRICKSTER ACE
// ----------------------------------------------------------------------------

function paintWaluigiPortrait(ctx: CanvasRenderingContext2D): void {
  paintSkyBackdrop(ctx, '#140829', '#3b1261', '#6d28d9', 'rgba(250, 204, 21, 0.85)', 385, 165);

  ctx.save();
  // Ornate glowing Neon-Gold Tennis Racket angled dramatically behind his shoulder!
  ctx.save();
  ctx.translate(382, 185);
  ctx.rotate(0.55);

  // Racket handle crossing behind neck to front left
  ctx.fillStyle = '#312e81';
  ctx.strokeStyle = '#facc15';
  ctx.lineWidth = 4;
  ctx.fillRect(-10, 82, 20, 240);
  ctx.strokeRect(-10, 82, 20, 240);

  // Electric glowing tennis racket hoop
  const hoopGlow = ctx.createRadialGradient(0, -10, 15, 0, -10, 120);
  hoopGlow.addColorStop(0, 'rgba(250, 204, 21, 0.52)');
  hoopGlow.addColorStop(0.65, 'rgba(168, 85, 247, 0.28)');
  hoopGlow.addColorStop(1, 'rgba(168, 85, 247, 0)');
  ctx.fillStyle = hoopGlow;
  ctx.beginPath();
  ctx.arc(0, -10, 120, 0, Math.PI * 2);
  ctx.fill();

  // Strings grid
  ctx.save();
  ctx.beginPath();
  ctx.ellipse(0, -10, 74, 96, 0, 0, Math.PI * 2);
  ctx.clip();
  ctx.strokeStyle = 'rgba(254, 240, 138, 0.65)';
  ctx.lineWidth = 2;
  for (let gx = -70; gx <= 70; gx += 14) {
    ctx.beginPath();
    ctx.moveTo(gx, -110);
    ctx.lineTo(gx, 95);
    ctx.stroke();
  }
  for (let gy = -100; gy <= 88; gy += 14) {
    ctx.beginPath();
    ctx.moveTo(-78, gy);
    ctx.lineTo(78, gy);
    ctx.stroke();
  }
  ctx.restore();

  // Metallic violet-and-gold racket frame
  ctx.strokeStyle = '#facc15';
  ctx.lineWidth = 12;
  ctx.beginPath();
  ctx.ellipse(0, -10, 74, 96, 0, 0, Math.PI * 2);
  ctx.stroke();
  ctx.strokeStyle = '#6b21a8';
  ctx.lineWidth = 4;
  ctx.stroke();
  ctx.restore();

  // Lanky angular violet shoulders & dark charcoal overalls
  const tunicGrad = ctx.createLinearGradient(110, 330, 390, 512);
  tunicGrad.addColorStop(0, '#a855f7');
  tunicGrad.addColorStop(0.5, '#7e22ce');
  tunicGrad.addColorStop(1, '#3b0764');
  ctx.fillStyle = tunicGrad;
  ctx.beginPath();
  ctx.moveTo(98, 512);
  ctx.quadraticCurveTo(118, 368, 192, 348);
  ctx.lineTo(318, 348);
  ctx.quadraticCurveTo(392, 368, 412, 512);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = 'rgba(22, 8, 38, 0.85)';
  ctx.lineWidth = 4;
  ctx.stroke();

  const overallGrad = ctx.createLinearGradient(155, 355, 355, 512);
  overallGrad.addColorStop(0, '#312e81');
  overallGrad.addColorStop(0.6, '#1e1b4b');
  overallGrad.addColorStop(1, '#09071a');
  ctx.fillStyle = overallGrad;
  ctx.beginPath();
  ctx.moveTo(158, 512);
  ctx.lineTo(174, 354);
  ctx.lineTo(208, 350);
  ctx.lineTo(214, 416);
  ctx.lineTo(298, 416);
  ctx.lineTo(304, 350);
  ctx.lineTo(338, 354);
  ctx.lineTo(354, 512);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  for (const bx of [196, 316]) {
    ctx.fillStyle = '#facc15';
    ctx.beginPath();
    ctx.arc(bx, 434, 14, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#713f12';
    ctx.lineWidth = 2.5;
    ctx.stroke();
  }

  // Pointed ears
  for (const dir of [-1, 1]) {
    ctx.fillStyle = '#e5a784';
    ctx.beginPath();
    ctx.moveTo(256 + dir * 64, 232);
    ctx.lineTo(256 + dir * 96, 220);
    ctx.lineTo(256 + dir * 70, 266);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = 'rgba(46, 18, 34, 0.7)';
    ctx.lineWidth = 3;
    ctx.stroke();
  }

  // Sharp angular sculpted Waluigi face
  const faceGrad = ctx.createRadialGradient(272, 228, 12, 256, 250, 114);
  faceGrad.addColorStop(0, '#ffebd9');
  faceGrad.addColorStop(0.55, '#ebae87');
  faceGrad.addColorStop(1, '#8c4b3c');
  ctx.fillStyle = faceGrad;
  ctx.beginPath();
  ctx.moveTo(186, 198);
  ctx.lineTo(184, 274);
  ctx.lineTo(222, 336);
  ctx.quadraticCurveTo(256, 368, 290, 336);
  ctx.lineTo(328, 274);
  ctx.lineTo(326, 198);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = 'rgba(42, 16, 38, 0.78)';
  ctx.lineWidth = 3.5;
  ctx.stroke();

  // Mischievous sly grin showing bright teeth!
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.moveTo(212, 304);
  ctx.quadraticCurveTo(256, 340, 304, 302);
  ctx.quadraticCurveTo(256, 316, 212, 304);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = '#3b1024';
  ctx.lineWidth = 3;
  ctx.stroke();

  // Dramatic dark-ringed scheming eyes
  for (const dir of [-1, 1]) {
    const ex = 256 + dir * 30;
    const ey = 230;
    // Violet eyeshadow ring
    ctx.fillStyle = 'rgba(88, 28, 135, 0.48)';
    ctx.beginPath();
    ctx.ellipse(ex, ey + 2, 22, 17, dir * -0.2, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.moveTo(ex - dir * 20, ey + 2);
    ctx.quadraticCurveTo(ex, ey - 14, ex + dir * 20, ey - 6);
    ctx.quadraticCurveTo(ex, ey + 15, ex - dir * 20, ey + 2);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = '#1b0a24';
    ctx.lineWidth = 2.5;
    ctx.stroke();

    ctx.fillStyle = '#110618';
    ctx.beginPath();
    ctx.arc(ex - dir * 2, ey + 1, 6.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#facc15';
    ctx.beginPath();
    ctx.arc(ex - dir * 4, ey - 2, 2.8, 0, Math.PI * 2);
    ctx.fill();
  }

  // Iconic sharp zigzag Waluigi mustache!
  ctx.fillStyle = '#180c12';
  ctx.beginPath();
  ctx.moveTo(256, 276);
  ctx.lineTo(228, 286);
  ctx.lineTo(208, 272);
  ctx.lineTo(166, 294);
  ctx.lineTo(156, 274);
  ctx.lineTo(176, 308);
  ctx.lineTo(212, 294);
  ctx.lineTo(234, 304);
  ctx.lineTo(256, 292);
  ctx.lineTo(278, 304);
  ctx.lineTo(300, 294);
  ctx.lineTo(336, 308);
  ctx.lineTo(356, 274);
  ctx.lineTo(346, 294);
  ctx.lineTo(304, 272);
  ctx.lineTo(284, 286);
  ctx.closePath();
  ctx.fill();

  // Iconic pointed rose-pink nose
  const noseGrad = ctx.createRadialGradient(264, 254, 4, 256, 264, 34);
  noseGrad.addColorStop(0, '#ffc4d6');
  noseGrad.addColorStop(0.55, '#ec6d96');
  noseGrad.addColorStop(1, '#9d2b57');
  ctx.fillStyle = noseGrad;
  ctx.beginPath();
  ctx.moveTo(240, 242);
  ctx.quadraticCurveTo(256, 236, 272, 242);
  ctx.quadraticCurveTo(284, 276, 256, 288);
  ctx.quadraticCurveTo(228, 276, 240, 242);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = 'rgba(92, 22, 54, 0.6)';
  ctx.lineWidth = 2.5;
  ctx.stroke();

  // Violet Trickster Cap with golden inverted 'Γ'
  const capGrad = ctx.createRadialGradient(232, 122, 18, 256, 158, 145);
  capGrad.addColorStop(0, '#c084fc');
  capGrad.addColorStop(0.55, '#7e22ce');
  capGrad.addColorStop(1, '#3b0764');
  ctx.fillStyle = capGrad;
  ctx.beginPath();
  ctx.moveTo(158, 200);
  ctx.bezierCurveTo(150, 96, 204, 68, 256, 68);
  ctx.bezierCurveTo(308, 68, 362, 96, 354, 200);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = 'rgba(24, 6, 44, 0.85)';
  ctx.lineWidth = 4;
  ctx.stroke();

  // Cap brim
  ctx.fillStyle = '#581c87';
  ctx.beginPath();
  ctx.moveTo(150, 204);
  ctx.quadraticCurveTo(256, 166, 362, 204);
  ctx.quadraticCurveTo(256, 190, 150, 204);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Gold inverted Γ emblem
  ctx.fillStyle = '#facc15';
  ctx.font = '900 48px "Outfit", Impact, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.strokeStyle = '#3b0764';
  ctx.lineWidth = 5;
  ctx.strokeText('Γ', 256, 138);
  ctx.fillText('Γ', 256, 138);

  // Foreground gloved hand gripping racket handle
  ctx.fillStyle = '#f8f5ff';
  ctx.beginPath();
  ctx.ellipse(142, 422, 38, 32, -0.3, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = 'rgba(42, 16, 68, 0.78)';
  ctx.lineWidth = 3.5;
  ctx.stroke();

  ctx.restore();
  paintEnergyRibbon(ctx, '#a855f7', '#facc15', false);
  paintEmbersAndStars(ctx, 505, '#facc15', '#c084fc', 38, true);
}

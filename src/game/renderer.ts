// ============================================================================
// SUPER MARIO BROS. BRAWL — 2.5D CANVAS STAGE, ITEM, PROJECTILE & CINEMATIC RENDERER
// ============================================================================

import { renderFighter } from './fighterRenderer';
import { getFighterPortraitImage } from './portraits';
import { STAGE_LIST } from './stages';
import type {
  FighterState,
  FinalSmashBanner,
  GameWorld,
  KillSparkEvent,
  PlatformDef,
  Projectile,
  StageDefinition,
  StageItem,
} from './types';
import type { VFXSystem } from './vfx';

interface WorldTransform {
  scale: number;
  cx: number;
  cy: number;
  camX: number;
  camY: number;
}

export class BrawlRenderer {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private viewW = 1280;
  private viewH = 720;
  private dpr = 1;
  private stageImages = new Map<string, HTMLImageElement>();

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    const context = canvas.getContext('2d');
    if (!context) {
      throw new Error('Could not acquire 2D canvas rendering context');
    }
    this.ctx = context;
    this.resize();
  }

  public resize(): void {
    const parent = this.canvas.parentElement;
    const rect = parent ? parent.getBoundingClientRect() : null;
    const vv = window.visualViewport;
    const width = rect && rect.width > 0 ? rect.width : (vv ? vv.width : window.innerWidth);
    const height = rect && rect.height > 0 ? rect.height : (vv ? vv.height : window.innerHeight);
    this.viewW = Math.max(320, Math.round(width));
    this.viewH = Math.max(240, Math.round(height));
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);

    this.canvas.width = Math.round(this.viewW * this.dpr);
    this.canvas.height = Math.round(this.viewH * this.dpr);
    this.canvas.style.width = `${this.viewW}px`;
    this.canvas.style.height = `${this.viewH}px`;
  }

  public async preloadStageImages(): Promise<void> {
    await Promise.all(
      STAGE_LIST.map(
        (stage) =>
          new Promise<void>((resolve) => {
            if (this.stageImages.has(stage.bgUrl)) {
              resolve();
              return;
            }
            const img = new Image();
            img.onload = () => {
              this.stageImages.set(stage.bgUrl, img);
              resolve();
            };
            img.onerror = () => resolve();
            img.src = stage.bgUrl;
          }),
      ),
    );
  }

  public render(world: GameWorld, vfx: VFXSystem): void {
    const ctx = this.ctx;
    ctx.save();
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);

    // 1. Seamless extended atmospheric backdrop filling full viewport (even into blast zones)
    this.drawExtendedBackdrop(ctx, world.stage, world.frame);

    // Compute camera transform
    const xform = this.computeWorldTransform(world);

    // Enter World Space
    ctx.save();
    ctx.translate(xform.cx, xform.cy);
    ctx.scale(xform.scale, xform.scale);
    ctx.translate(-xform.camX, -xform.camY);

    // 2. Nano Banana 3 stage artwork anchored cleanly to (0, 0, 1600, 900)
    this.drawStageArtwork(ctx, world.stage);

    // 3. Stage ambient tint + ethereal platforms + subtle rim highlights + grounded contact shadows
    this.drawPlatforms(ctx, world.stage, world.frame);
    this.drawFighterShadows(ctx, world);

    // 4. Behind-fighter ambient & launch smoke VFX
    vfx.renderBehind(ctx, world);

    // 5. Stage-wide Final Smash fields (Negative Zone / Peach Blossom)
    this.drawFinalSmashFields(ctx, world);

    // 6. Detailed Stage Items
    for (let i = 0; i < world.items.length; i++) {
      this.drawItem(ctx, world.items[i], world.frame);
    }

    // 7. Articulated 2.5D Fighters
    for (let i = 0; i < world.fighters.length; i++) {
      renderFighter(ctx, world.fighters[i], world);
    }

    // 8. Stylized Projectiles
    for (let i = 0; i < world.projectiles.length; i++) {
      this.drawProjectile(ctx, world.projectiles[i], world.frame);
    }

    // 9. Front combat VFX (hit-sparks, shockwaves, KO blast-zone light pillars, damage bursts)
    vfx.renderFront(ctx, world);

    // 10. Optional Training Debug Hitboxes / Hurtboxes
    if (world.showHitboxes) {
      this.drawDebugHitboxes(ctx, world);
    }

    ctx.restore(); // Exit World Space -> Screen Space

    // 11. Screen-Space Brawl Cinematic Overlays
    this.drawScreenOverlays(ctx, world, xform);

    ctx.restore();
  }

  // --------------------------------------------------------------------------
  // CAMERA & WORLD PROJECTION
  // --------------------------------------------------------------------------

  private computeWorldTransform(world: GameWorld): WorldTransform {
    const baseScale = Math.min(this.viewW / 1520, this.viewH / 920);
    const zoom = Math.max(0.52, Math.min(1.65, world.camera.zoom || 1));
    // Bias center slightly upward when desktop bottom HUD plates are visible so stage floor never clips behind HUD
    const isShortScreen = this.viewH < 520;
    const cyRatio = isShortScreen ? 0.51 : 0.47;
    return {
      scale: baseScale * zoom,
      cx: this.viewW * 0.5,
      cy: this.viewH * cyRatio,
      camX: world.camera.x + world.camera.shakeX,
      camY: world.camera.y + world.camera.shakeY,
    };
  }

  private worldToScreen(wx: number, wy: number, xform: WorldTransform): { x: number; y: number } {
    return {
      x: (wx - xform.camX) * xform.scale + xform.cx,
      y: (wy - xform.camY) * xform.scale + xform.cy,
    };
  }

  // --------------------------------------------------------------------------
  // BACKDROP & STAGE ARTWORK
  // --------------------------------------------------------------------------

  private drawExtendedBackdrop(ctx: CanvasRenderingContext2D, stage: StageDefinition, frame: number): void {
    const grad = ctx.createLinearGradient(0, 0, 0, this.viewH);
    if (stage.theme === 'sunlit') {
      grad.addColorStop(0, '#5a7ea6');
      grad.addColorStop(0.45, '#c7a480');
      grad.addColorStop(0.82, '#e6bd8a');
      grad.addColorStop(1, '#9d7453');
    } else if (stage.theme === 'volcanic') {
      grad.addColorStop(0, '#120707');
      grad.addColorStop(0.45, '#3b1109');
      grad.addColorStop(0.82, '#7c210c');
      grad.addColorStop(1, '#c94510');
    } else {
      grad.addColorStop(0, '#070a1c');
      grad.addColorStop(0.45, '#13163b');
      grad.addColorStop(0.82, '#1f1b4d');
      grad.addColorStop(1, '#090b1f');
    }
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, this.viewW, this.viewH);

    // Subtle cosmic aurora wave or volcanic heat pulse in extended space
    if (stage.theme === 'cosmic') {
      ctx.save();
      const pulse = 0.08 + Math.sin(frame * 0.025) * 0.04;
      const aurora = ctx.createRadialGradient(
        this.viewW * 0.5,
        this.viewH * 0.25,
        40,
        this.viewW * 0.5,
        this.viewH * 0.25,
        this.viewW * 0.65,
      );
      aurora.addColorStop(0, `rgba(94, 234, 212, ${pulse})`);
      aurora.addColorStop(1, 'rgba(94, 234, 212, 0)');
      ctx.fillStyle = aurora;
      ctx.fillRect(0, 0, this.viewW, this.viewH);
      ctx.restore();
    }
  }

  private drawStageArtwork(ctx: CanvasRenderingContext2D, stage: StageDefinition): void {
    const w = stage.worldWidth;
    const h = stage.worldHeight;
    let img = this.stageImages.get(stage.bgUrl);

    if (!img) {
      // Lazy start loading if render called before preload completed
      const fresh = new Image();
      fresh.src = stage.bgUrl;
      this.stageImages.set(stage.bgUrl, fresh);
      img = fresh;
    }

    if (img.complete && img.naturalWidth > 0) {
      const nw = img.naturalWidth;
      const nh = img.naturalHeight;
      const extX = 720;
      const extY = 380;
      const edgeSampleW = Math.round(nw * 0.24);
      const edgeSampleH = Math.round(nh * 0.22);

      // Seamless mirrored outer wings so ultra-wide iPhone landscape & blast-zone pans never show a vertical seam
      ctx.save();
      ctx.globalAlpha = 0.88;
      // Left mirrored wing
      ctx.save();
      ctx.translate(0, 0);
      ctx.scale(-1, 1);
      ctx.drawImage(img, 0, 0, edgeSampleW, nh, 0, 0, extX, h);
      ctx.restore();

      // Right mirrored wing
      ctx.save();
      ctx.translate(w, 0);
      ctx.scale(-1, 1);
      ctx.drawImage(img, nw - edgeSampleW, 0, edgeSampleW, nh, -extX, 0, extX, h);
      ctx.restore();

      // Top mirrored sky band (full extended width)
      ctx.save();
      ctx.translate(0, 0);
      ctx.scale(1, -1);
      ctx.drawImage(img, 0, 0, nw, edgeSampleH, 0, 0, w, extY);
      ctx.restore();

      // Bottom mirrored abyss band
      ctx.save();
      ctx.translate(0, h);
      ctx.scale(1, -1);
      ctx.drawImage(img, 0, nh - edgeSampleH, nw, edgeSampleH, 0, -extY, w, extY);
      ctx.restore();
      ctx.restore();

      // Primary crisp Nano Banana 3 stage artwork locked to (0, 0, 1600, 900)
      ctx.drawImage(img, 0, 0, w, h);

      // Soft atmospheric mist over outer blast-zone wings so focus stays locked on the fighting arena
      const hazeColor =
        stage.theme === 'sunlit' ? 'rgba(210, 174, 134, 0.72)' :
        stage.theme === 'volcanic' ? 'rgba(34, 10, 7, 0.78)' :
        'rgba(9, 12, 32, 0.76)';

      const leftMist = ctx.createLinearGradient(-extX, 0, 48, 0);
      leftMist.addColorStop(0, hazeColor);
      leftMist.addColorStop(0.65, hazeColor.replace(/0\.\d+\)/, '0.32)'));
      leftMist.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = leftMist;
      ctx.fillRect(-extX, -extY, extX + 48, h + extY * 2);

      const rightMist = ctx.createLinearGradient(w + extX, 0, w - 48, 0);
      rightMist.addColorStop(0, hazeColor);
      rightMist.addColorStop(0.65, hazeColor.replace(/0\.\d+\)/, '0.32)'));
      rightMist.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = rightMist;
      ctx.fillRect(w - 48, -extY, extX + 48, h + extY * 2);

      const topMist = ctx.createLinearGradient(0, -extY, 0, 42);
      topMist.addColorStop(0, hazeColor);
      topMist.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = topMist;
      ctx.fillRect(-extX, -extY, w + extX * 2, extY + 42);

      const botMist = ctx.createLinearGradient(0, h + extY, 0, h - 42);
      botMist.addColorStop(0, hazeColor);
      botMist.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = botMist;
      ctx.fillRect(-extX, h - 42, w + extX * 2, extY + 42);
    } else {
      // Fallback painted horizon while image loads
      const g = ctx.createLinearGradient(0, 0, 0, h);
      g.addColorStop(0, stage.theme === 'sunlit' ? '#7fa6cc' : stage.theme === 'volcanic' ? '#360d08' : '#101438');
      g.addColorStop(1, stage.theme === 'sunlit' ? '#f3cc8c' : stage.theme === 'volcanic' ? '#b8320e' : '#261e5c');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);
    }

    // Subtle atmospheric stage tint wash
    ctx.fillStyle = stage.ambientTint;
    ctx.fillRect(0, 0, w, h);
  }

  // --------------------------------------------------------------------------
  // PLATFORMS & CONTACT SHADOWS
  // --------------------------------------------------------------------------

  private drawPlatforms(ctx: CanvasRenderingContext2D, stage: StageDefinition, frame: number): void {
    for (let i = 0; i < stage.platforms.length; i++) {
      const p = stage.platforms[i];
      if (p.renderStyle === 'ethereal') {
        this.drawEtherealPlatform(ctx, p, stage, frame);
      } else {
        this.drawBakedPlatformRim(ctx, p, stage);
      }
    }
  }

  private drawBakedPlatformRim(ctx: CanvasRenderingContext2D, p: PlatformDef, stage: StageDefinition): void {
    ctx.save();
    // Subtle top edge highlight for crystal-clear platform readability over painted art
    const rimGrad = ctx.createLinearGradient(p.x, p.y, p.x + p.width, p.y);
    rimGrad.addColorStop(0, 'rgba(255,255,255,0)');
    rimGrad.addColorStop(0.08, stage.rimLightColor);
    rimGrad.addColorStop(0.92, stage.rimLightColor);
    rimGrad.addColorStop(1, 'rgba(255,255,255,0)');

    ctx.globalAlpha = p.passThrough ? 0.36 : 0.28;
    ctx.fillStyle = rimGrad;
    ctx.fillRect(p.x, p.y - 1.5, p.width, 3);

    // Subtle glowing corner ledge markers for grabbable main ledges
    if (p.grabbableLedges) {
      ctx.globalAlpha = 0.52;
      ctx.fillStyle = stage.rimLightColor;
      ctx.beginPath();
      ctx.arc(p.x + 3, p.y + 3, 4.5, 0, Math.PI * 2);
      ctx.arc(p.x + p.width - 3, p.y + 3, 4.5, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  private drawEtherealPlatform(
    ctx: CanvasRenderingContext2D,
    p: PlatformDef,
    stage: StageDefinition,
    frame: number,
  ): void {
    const bob = Math.sin(frame * 0.05) * 1.5;
    const isCosmic = stage.theme === 'cosmic';
    const glowColor = isCosmic ? 'rgba(125, 211, 252, 0.5)' : 'rgba(255, 214, 102, 0.45)';
    const trimColor = isCosmic ? '#7dd3fc' : '#f5b942';
    const bodyTop = isCosmic ? '#263366' : '#6e5a44';
    const bodyBot = isCosmic ? '#131938' : '#3d3024';

    ctx.save();
    ctx.translate(0, bob);

    // Underside ethereal levitation glow
    const ug = ctx.createRadialGradient(
      p.x + p.width * 0.5,
      p.y + p.thickness,
      8,
      p.x + p.width * 0.5,
      p.y + p.thickness,
      p.width * 0.52,
    );
    ug.addColorStop(0, glowColor);
    ug.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = ug;
    ctx.beginPath();
    ctx.ellipse(p.x + p.width * 0.5, p.y + p.thickness + 6, p.width * 0.5, 18, 0, 0, Math.PI * 2);
    ctx.fill();

    // Sculpted beveled stone/crystal slab
    const slabGrad = ctx.createLinearGradient(0, p.y, 0, p.y + p.thickness);
    slabGrad.addColorStop(0, bodyTop);
    slabGrad.addColorStop(1, bodyBot);
    ctx.fillStyle = slabGrad;
    ctx.beginPath();
    ctx.moveTo(p.x, p.y);
    ctx.lineTo(p.x + p.width, p.y);
    ctx.lineTo(p.x + p.width - 14, p.y + p.thickness);
    ctx.lineTo(p.x + 14, p.y + p.thickness);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = 'rgba(15, 18, 28, 0.85)';
    ctx.lineWidth = 2.5;
    ctx.stroke();

    // Ornate gilded / crystal top walking surface rim
    ctx.fillStyle = trimColor;
    ctx.fillRect(p.x + 2, p.y - 1, p.width - 4, 4);

    // Center diamond crest
    const midX = p.x + p.width * 0.5;
    const midY = p.y + p.thickness * 0.55;
    ctx.fillStyle = isCosmic ? '#e0f2fe' : '#fef08a';
    ctx.beginPath();
    ctx.moveTo(midX, midY - 6);
    ctx.lineTo(midX + 9, midY);
    ctx.lineTo(midX, midY + 6);
    ctx.lineTo(midX - 9, midY);
    ctx.closePath();
    ctx.fill();

    ctx.restore();
  }

  private drawFighterShadows(ctx: CanvasRenderingContext2D, world: GameWorld): void {
    const platforms = world.stage.platforms;

    for (let i = 0; i < world.fighters.length; i++) {
      const f = world.fighters[i];
      if (f.action === 'ko' || f.action === 'respawn') continue;

      // Find nearest platform directly below fighter's X
      let bestY = Infinity;
      for (let j = 0; j < platforms.length; j++) {
        const p = platforms[j];
        if (f.x >= p.x - 10 && f.x <= p.x + p.width + 10 && p.y >= f.y - 6) {
          if (p.y < bestY) bestY = p.y;
        }
      }

      if (bestY === Infinity) continue;
      const heightAbove = Math.max(0, bestY - f.y);
      if (heightAbove > 280) continue;

      const factor = 1 - heightAbove / 280;
      const giga = f.gigaBowserTimer > 0 ? 1.5 : 1.0;
      const rx = f.def.width * 0.56 * f.scale * giga * (0.45 + 0.55 * factor);
      const ry = Math.max(3, rx * 0.24);

      ctx.save();
      ctx.globalAlpha = 0.44 * factor * factor;
      const g = ctx.createRadialGradient(f.x, bestY + 1, 2, f.x, bestY + 1, rx);
      g.addColorStop(0, 'rgba(6, 8, 16, 0.95)');
      g.addColorStop(0.65, 'rgba(6, 8, 16, 0.55)');
      g.addColorStop(1, 'rgba(6, 8, 16, 0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.ellipse(f.x, bestY + 1, rx, ry, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }

  // --------------------------------------------------------------------------
  // FINAL SMASH STAGE FIELDS (NEGATIVE ZONE / PEACH BLOSSOM)
  // --------------------------------------------------------------------------

  private drawFinalSmashFields(ctx: CanvasRenderingContext2D, world: GameWorld): void {
    for (let i = 0; i < world.fighters.length; i++) {
      const f = world.fighters[i];
      if (f.finalSmashTimer <= 0) continue;

      if (f.def.id === 'luigi') {
        // NEGATIVE ZONE psychedelic dark-emerald vortex dome!
        const r = 270 + Math.sin(world.frame * 0.25) * 22;
        const cy = f.y - f.def.height * 0.5;
        ctx.save();
        const grad = ctx.createRadialGradient(f.x, cy, 18, f.x, cy, r);
        grad.addColorStop(0, 'rgba(16, 185, 129, 0.25)');
        grad.addColorStop(0.5, 'rgba(88, 28, 135, 0.36)');
        grad.addColorStop(0.88, 'rgba(147, 51, 234, 0.52)');
        grad.addColorStop(1, 'rgba(16, 185, 129, 0)');
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(f.x, cy, r, 0, Math.PI * 2);
        ctx.fill();

        // Swirling arcane rings
        ctx.strokeStyle = 'rgba(74, 222, 128, 0.65)';
        ctx.lineWidth = 4;
        ctx.setLineDash([18, 12]);
        ctx.beginPath();
        ctx.arc(f.x, cy, r * 0.85, world.frame * 0.08, world.frame * 0.08 + Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.restore();
      } else if (f.def.id === 'peach') {
        // PEACH BLOSSOM dreamy swirling pink sakura petals & golden glow!
        const cy = f.y - f.def.height * 0.5;
        const r = 290;
        ctx.save();
        const grad = ctx.createRadialGradient(f.x, cy, 16, f.x, cy, r);
        grad.addColorStop(0, 'rgba(255, 240, 248, 0.35)');
        grad.addColorStop(0.55, 'rgba(244, 114, 182, 0.26)');
        grad.addColorStop(1, 'rgba(244, 114, 182, 0)');
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(f.x, cy, r, 0, Math.PI * 2);
        ctx.fill();

        for (let p = 0; p < 14; p++) {
          const a = (p / 14) * Math.PI * 2 + world.frame * 0.07;
          const dist = 85 + ((p * 37) % 185);
          const px = f.x + Math.cos(a) * dist;
          const py = cy + Math.sin(a) * dist * 0.72;
          ctx.save();
          ctx.translate(px, py);
          ctx.rotate(a + world.frame * 0.12);
          ctx.fillStyle = p % 2 === 0 ? '#fbcfe8' : '#f472b6';
          ctx.beginPath();
          ctx.ellipse(0, 0, 9, 4.5, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        }
        ctx.restore();
      }
    }
  }

  // --------------------------------------------------------------------------
  // DETAILED STAGE ITEMS
  // --------------------------------------------------------------------------

  private drawItem(ctx: CanvasRenderingContext2D, item: StageItem, frame: number): void {
    ctx.save();
    ctx.translate(item.x, item.y);

    switch (item.kind) {
      case 'smash_ball': {
        const r = item.radius || 26;
        const hue = (frame * 6) % 360;
        const pulse = 1 + Math.sin(frame * 0.22) * 0.08;

        // Luminous rainbow aura
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        const aura = ctx.createRadialGradient(0, 0, r * 0.3, 0, 0, r * 2.1 * pulse);
        aura.addColorStop(0, `hsla(${hue}, 100%, 76%, 0.9)`);
        aura.addColorStop(0.5, `hsla(${(hue + 100) % 360}, 100%, 60%, 0.45)`);
        aura.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = aura;
        ctx.beginPath();
        ctx.arc(0, 0, r * 2.1 * pulse, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();

        // Chromatic core sphere
        const orbGrad = ctx.createRadialGradient(-r * 0.25, -r * 0.25, 3, 0, 0, r);
        orbGrad.addColorStop(0, '#ffffff');
        orbGrad.addColorStop(0.45, `hsl(${hue}, 95%, 64%)`);
        orbGrad.addColorStop(1, `hsl(${(hue + 140) % 360}, 90%, 34%)`);
        ctx.fillStyle = orbGrad;
        ctx.beginPath();
        ctx.arc(0, 0, r, 0, Math.PI * 2);
        ctx.fill();

        // Iconic Smash Crosshairs Emblem clipped to orb!
        ctx.save();
        ctx.beginPath();
        ctx.arc(0, 0, r, 0, Math.PI * 2);
        ctx.clip();
        ctx.fillStyle = 'rgba(10, 12, 22, 0.85)';
        ctx.fillRect(-r * 0.48, -r, r * 0.28, r * 2); // thick vertical stripe
        ctx.fillRect(-r, r * 0.16, r * 2, r * 0.16);  // crisp horizontal stripe
        ctx.restore();

        // Outer metallic gold-white ring + damage crack shimmer
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.arc(0, 0, r, 0, Math.PI * 2);
        ctx.stroke();

        if (item.hp < item.maxHp * 0.65) {
          ctx.strokeStyle = '#fef08a';
          ctx.lineWidth = 2.2;
          ctx.beginPath();
          ctx.moveTo(-r * 0.6, -r * 0.4);
          ctx.lineTo(0, 0);
          ctx.lineTo(r * 0.55, -r * 0.35);
          ctx.moveTo(0, 0);
          ctx.lineTo(r * 0.2, r * 0.7);
          ctx.stroke();
        }
        break;
      }

      case 'mushroom': {
        const r = item.radius || 18;
        // Soft glow
        ctx.fillStyle = 'rgba(255, 220, 120, 0.28)';
        ctx.beginPath();
        ctx.arc(0, 0, r * 1.45, 0, Math.PI * 2);
        ctx.fill();

        // Cream stem
        ctx.fillStyle = '#fef3c7';
        ctx.strokeStyle = '#451a03';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.roundRect(-r * 0.52, 0, r * 1.04, r * 0.85, 6);
        ctx.fill();
        ctx.stroke();

        // Cute eyes on stem
        ctx.fillStyle = '#18181b';
        ctx.fillRect(-r * 0.22, r * 0.18, 2.8, 6);
        ctx.fillRect(r * 0.12, r * 0.18, 2.8, 6);

        // Glossy crimson cap
        const capGrad = ctx.createRadialGradient(-4, -r * 0.4, 2, 0, -2, r);
        capGrad.addColorStop(0, '#ff6b6b');
        capGrad.addColorStop(0.6, '#dc2626');
        capGrad.addColorStop(1, '#7f1d1d');
        ctx.fillStyle = capGrad;
        ctx.beginPath();
        ctx.arc(0, 0, r, Math.PI, Math.PI * 2);
        ctx.quadraticCurveTo(r, r * 0.28, 0, r * 0.22);
        ctx.quadraticCurveTo(-r, r * 0.28, -r, 0);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();

        // Iconic white spots
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.arc(0, -r * 0.48, r * 0.34, 0, Math.PI * 2);
        ctx.arc(-r * 0.65, -r * 0.15, r * 0.22, 0, Math.PI * 2);
        ctx.arc(r * 0.65, -r * 0.15, r * 0.22, 0, Math.PI * 2);
        ctx.fill();
        break;
      }

      case 'star': {
        const r = item.radius || 19;
        const rot = Math.sin(frame * 0.14) * 0.25;
        ctx.rotate(rot);

        // Radiant starlight aura
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        const sg = ctx.createRadialGradient(0, 0, 4, 0, 0, r * 1.9);
        sg.addColorStop(0, 'rgba(255, 250, 180, 0.85)');
        sg.addColorStop(0.6, `hsla(${(frame * 12) % 360}, 100%, 66%, 0.35)`);
        sg.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = sg;
        ctx.beginPath();
        ctx.arc(0, 0, r * 1.9, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();

        // 5-pointed Super Star
        const starGrad = ctx.createLinearGradient(0, -r, 0, r);
        starGrad.addColorStop(0, '#fffbeb');
        starGrad.addColorStop(0.45, '#facc15');
        starGrad.addColorStop(1, '#d97706');
        ctx.fillStyle = starGrad;
        ctx.strokeStyle = '#78350f';
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        for (let i = 0; i < 10; i++) {
          const rad = i % 2 === 0 ? r * 1.1 : r * 0.48;
          const a = (i * Math.PI) / 5 - Math.PI / 2;
          const px = Math.cos(a) * rad;
          const py = Math.sin(a) * rad;
          if (i === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        }
        ctx.closePath();
        ctx.fill();
        ctx.stroke();

        // Iconic eyes
        ctx.fillStyle = '#18181b';
        ctx.fillRect(-4.5, -4, 3, 7);
        ctx.fillRect(2, -4, 3, 7);
        break;
      }

      case 'bobomb': {
        const r = item.radius || 17;
        const armedFlash = item.state === 'armed' && Math.floor(frame / 4) % 2 === 0;

        // Yellow wind-up key on back
        ctx.strokeStyle = '#facc15';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(-r - 4, -2, 5, 0, Math.PI * 2);
        ctx.stroke();

        // Yellow feet
        ctx.fillStyle = '#facc15';
        ctx.beginPath();
        ctx.ellipse(-6, r * 0.85, 6, 3.8, 0, 0, Math.PI * 2);
        ctx.ellipse(6, r * 0.85, 6, 3.8, 0, 0, Math.PI * 2);
        ctx.fill();

        // Glossy midnight-blue bomb body (flashes red when armed!)
        const bg = ctx.createRadialGradient(-5, -5, 2, 0, 0, r);
        bg.addColorStop(0, armedFlash ? '#ff8a8a' : '#475569');
        bg.addColorStop(0.55, armedFlash ? '#dc2626' : '#0f172a');
        bg.addColorStop(1, '#020617');
        ctx.fillStyle = bg;
        ctx.beginPath();
        ctx.arc(0, 0, r * 0.9, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#020617';
        ctx.lineWidth = 2;
        ctx.stroke();

        // Expressive white eyes
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.ellipse(2, -2, 2.5, 5, 0, 0, Math.PI * 2);
        ctx.ellipse(8, -2, 2.5, 5, 0, 0, Math.PI * 2);
        ctx.fill();

        // Sparkling burning fuse!
        ctx.strokeStyle = '#fde68a';
        ctx.lineWidth = 2.6;
        ctx.beginPath();
        ctx.moveTo(0, -r * 0.9);
        ctx.quadraticCurveTo(4, -r * 1.45, 10, -r * 1.35);
        ctx.stroke();

        const sparkR = 5 + Math.sin(frame * 1.3) * 2.5;
        ctx.fillStyle = frame % 2 === 0 ? '#fde047' : '#ff5400';
        ctx.beginPath();
        ctx.arc(10, -r * 1.35, sparkR, 0, Math.PI * 2);
        ctx.fill();
        break;
      }

      case 'heart': {
        const r = (item.radius || 18) * (1 + Math.sin(frame * 0.16) * 0.08);
        // Healing aura
        const hg = ctx.createRadialGradient(0, 0, 2, 0, 0, r * 1.7);
        hg.addColorStop(0, 'rgba(244, 63, 94, 0.55)');
        hg.addColorStop(1, 'rgba(244, 63, 94, 0)');
        ctx.fillStyle = hg;
        ctx.beginPath();
        ctx.arc(0, 0, r * 1.7, 0, Math.PI * 2);
        ctx.fill();

        // Beveled ruby-gold Heart Container
        const heartGrad = ctx.createRadialGradient(-4, -5, 2, 0, 0, r * 1.2);
        heartGrad.addColorStop(0, '#fda4af');
        heartGrad.addColorStop(0.5, '#e11d48');
        heartGrad.addColorStop(1, '#881337');
        ctx.fillStyle = heartGrad;
        ctx.strokeStyle = '#fde047';
        ctx.lineWidth = 2.8;
        ctx.beginPath();
        ctx.moveTo(0, r * 0.85);
        ctx.bezierCurveTo(-r * 1.35, r * 0.05, -r * 1.15, -r * 1.1, 0, -r * 0.35);
        ctx.bezierCurveTo(r * 1.15, -r * 1.1, r * 1.35, r * 0.05, 0, r * 0.85);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        break;
      }
    }

    ctx.restore();
  }

  // --------------------------------------------------------------------------
  // STYLIZED PROJECTILES
  // --------------------------------------------------------------------------

  private drawProjectile(ctx: CanvasRenderingContext2D, p: Projectile, frame: number): void {
    ctx.save();
    ctx.translate(p.x, p.y);

    const speedAngle = Math.atan2(p.vy, p.vx);

    switch (p.kind) {
      case 'fireball': {
        // Fiery trail
        ctx.save();
        ctx.rotate(speedAngle);
        const tail = ctx.createLinearGradient(0, 0, -p.radius * 3.2, 0);
        tail.addColorStop(0, 'rgba(255, 145, 0, 0.85)');
        tail.addColorStop(1, 'rgba(255, 60, 0, 0)');
        ctx.fillStyle = tail;
        ctx.beginPath();
        ctx.moveTo(0, -p.radius * 0.8);
        ctx.lineTo(-p.radius * 3.2, 0);
        ctx.lineTo(0, p.radius * 0.8);
        ctx.closePath();
        ctx.fill();
        ctx.restore();

        // Spinning fiery core
        ctx.rotate(p.rotation);
        const fg = ctx.createRadialGradient(0, 0, 2, 0, 0, p.radius * 1.25);
        fg.addColorStop(0, '#ffffff');
        fg.addColorStop(0.35, '#fde047');
        fg.addColorStop(0.75, '#ff5400');
        fg.addColorStop(1, 'rgba(220, 38, 38, 0)');
        ctx.fillStyle = fg;
        ctx.beginPath();
        ctx.arc(0, 0, p.radius * 1.25, 0, Math.PI * 2);
        ctx.fill();
        break;
      }

      case 'green_fireball': {
        ctx.save();
        ctx.rotate(speedAngle);
        const tail = ctx.createLinearGradient(0, 0, -p.radius * 3.4, 0);
        tail.addColorStop(0, 'rgba(74, 222, 128, 0.85)');
        tail.addColorStop(1, 'rgba(14, 165, 233, 0)');
        ctx.fillStyle = tail;
        ctx.beginPath();
        ctx.moveTo(0, -p.radius * 0.8);
        ctx.lineTo(-p.radius * 3.4, 0);
        ctx.lineTo(0, p.radius * 0.8);
        ctx.closePath();
        ctx.fill();
        ctx.restore();

        const gg = ctx.createRadialGradient(0, 0, 2, 0, 0, p.radius * 1.3);
        gg.addColorStop(0, '#ffffff');
        gg.addColorStop(0.4, '#4ade80');
        gg.addColorStop(0.8, '#0284c7');
        gg.addColorStop(1, 'rgba(2, 132, 199, 0)');
        ctx.fillStyle = gg;
        ctx.beginPath();
        ctx.arc(0, 0, p.radius * 1.3, 0, Math.PI * 2);
        ctx.fill();
        break;
      }

      case 'flame':
      case 'dragon_flame': {
        const lifeT = p.life / Math.max(1, p.maxLife);
        const r = p.radius * (0.85 + lifeT * 0.75);
        ctx.globalAlpha = Math.max(0, 1 - lifeT * 0.7);
        const bg = ctx.createRadialGradient(0, 0, 2, 0, 0, r * 1.3);
        bg.addColorStop(0, '#fffbeb');
        bg.addColorStop(0.35, p.kind === 'dragon_flame' ? '#facc15' : '#fb923c');
        bg.addColorStop(0.75, '#dc2626');
        bg.addColorStop(1, 'rgba(185, 28, 28, 0)');
        ctx.fillStyle = bg;
        ctx.beginPath();
        ctx.arc(0, 0, r * 1.3, 0, Math.PI * 2);
        ctx.fill();
        break;
      }

      case 'mario_finale': {
        // Huge spiraling twin fire waves!
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        const waveY = Math.sin(frame * 0.4 + p.id) * p.radius * 0.55;
        for (const offset of [-waveY, waveY]) {
          const mg = ctx.createRadialGradient(0, offset, 6, 0, offset, p.radius * 1.35);
          mg.addColorStop(0, '#ffffff');
          mg.addColorStop(0.3, '#fde047');
          mg.addColorStop(0.68, '#ff5400');
          mg.addColorStop(1, 'rgba(220, 38, 38, 0)');
          ctx.fillStyle = mg;
          ctx.beginPath();
          ctx.arc(0, offset, p.radius * 1.35, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
        break;
      }

      case 'turnip': {
        ctx.rotate(p.rotation);
        // Green leaves on top
        ctx.fillStyle = '#22c55e';
        ctx.beginPath();
        ctx.ellipse(-4, -p.radius, 4, 8, -0.4, 0, Math.PI * 2);
        ctx.ellipse(4, -p.radius, 4, 8, 0.4, 0, Math.PI * 2);
        ctx.fill();

        // White-and-magenta turnip bulb
        const tg = ctx.createLinearGradient(0, -p.radius, 0, p.radius);
        tg.addColorStop(0, '#f472b6');
        tg.addColorStop(0.4, '#ffffff');
        tg.addColorStop(1, '#f8fafc');
        ctx.fillStyle = tg;
        ctx.beginPath();
        ctx.ellipse(0, 0, p.radius * 0.9, p.radius, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#831843';
        ctx.lineWidth = 2;
        ctx.stroke();

        // Cute eyes & smile
        ctx.fillStyle = '#18181b';
        ctx.beginPath();
        ctx.arc(-3.5, 0, 1.8, 0, Math.PI * 2);
        ctx.arc(3.5, 0, 1.8, 0, Math.PI * 2);
        ctx.fill();
        break;
      }

      case 'egg': {
        ctx.rotate(p.rotation);
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.ellipse(0, 0, p.radius * 0.85, p.radius * 1.05, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#14532d';
        ctx.lineWidth = 2;
        ctx.stroke();

        ctx.fillStyle = '#22c55e';
        ctx.beginPath();
        ctx.arc(-4, -4, 4, 0, Math.PI * 2);
        ctx.arc(5, 2, 4.5, 0, Math.PI * 2);
        ctx.arc(-2, 7, 3.5, 0, Math.PI * 2);
        ctx.fill();
        break;
      }

      case 'tennis_ball': {
        // Supersonic golden-violet streak
        ctx.save();
        ctx.rotate(speedAngle);
        const streak = ctx.createLinearGradient(0, 0, -p.radius * 4.5, 0);
        streak.addColorStop(0, 'rgba(250, 204, 21, 0.85)');
        streak.addColorStop(0.5, 'rgba(168, 85, 247, 0.5)');
        streak.addColorStop(1, 'rgba(168, 85, 247, 0)');
        ctx.fillStyle = streak;
        ctx.beginPath();
        ctx.moveTo(0, -p.radius * 0.9);
        ctx.lineTo(-p.radius * 4.5, 0);
        ctx.lineTo(0, p.radius * 0.9);
        ctx.closePath();
        ctx.fill();
        ctx.restore();

        ctx.rotate(p.rotation);
        ctx.fillStyle = '#d9f99d';
        ctx.beginPath();
        ctx.arc(0, 0, p.radius, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#a16207';
        ctx.lineWidth = 2;
        ctx.stroke();

        // White curved tennis seam
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        ctx.arc(-p.radius * 0.65, 0, p.radius * 0.75, -0.9, 0.9);
        ctx.stroke();
        break;
      }

      case 'wah_meteor': {
        ctx.save();
        ctx.rotate(speedAngle);
        const tail = ctx.createLinearGradient(0, 0, -p.radius * 4.2, 0);
        tail.addColorStop(0, 'rgba(250, 204, 21, 0.92)');
        tail.addColorStop(0.5, 'rgba(147, 51, 234, 0.72)');
        tail.addColorStop(1, 'rgba(88, 28, 135, 0)');
        ctx.fillStyle = tail;
        ctx.beginPath();
        ctx.moveTo(0, -p.radius);
        ctx.lineTo(-p.radius * 4.2, 0);
        ctx.lineTo(0, p.radius);
        ctx.closePath();
        ctx.fill();
        ctx.restore();

        const wg = ctx.createRadialGradient(-4, -4, 4, 0, 0, p.radius * 1.25);
        wg.addColorStop(0, '#fef08a');
        wg.addColorStop(0.5, '#9333ea');
        wg.addColorStop(1, '#3b0764');
        ctx.fillStyle = wg;
        ctx.beginPath();
        ctx.arc(0, 0, p.radius, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#facc15';
        ctx.lineWidth = 3;
        ctx.stroke();

        ctx.fillStyle = '#facc15';
        ctx.font = `900 ${Math.round(p.radius * 1.05)}px "Outfit", Impact, sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('Γ', 0, 1);
        break;
      }

      case 'bobomb_toss':
      default: {
        ctx.rotate(p.rotation);
        ctx.fillStyle = '#0f172a';
        ctx.beginPath();
        ctx.arc(0, 0, p.radius, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#facc15';
        ctx.lineWidth = 2;
        ctx.stroke();
        ctx.fillStyle = frame % 2 === 0 ? '#fde047' : '#ff5400';
        ctx.beginPath();
        ctx.arc(0, -p.radius - 4, 5, 0, Math.PI * 2);
        ctx.fill();
        break;
      }
    }

    ctx.restore();
  }

  // --------------------------------------------------------------------------
  // DEBUG HITBOX / HURTBOX OVERLAY (TRAINING MODE)
  // --------------------------------------------------------------------------

  private drawDebugHitboxes(ctx: CanvasRenderingContext2D, world: GameWorld): void {
    ctx.save();
    // Fighter hurtboxes (translucent emerald)
    for (let i = 0; i < world.fighters.length; i++) {
      const f = world.fighters[i];
      if (f.action === 'ko') continue;
      const giga = f.gigaBowserTimer > 0 ? 1.52 : 1;
      const rx = f.def.width * 0.5 * f.scale * giga;
      const ry = f.def.height * 0.5 * f.scale * giga;
      ctx.fillStyle = 'rgba(34, 197, 94, 0.24)';
      ctx.strokeStyle = '#4ade80';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.ellipse(f.x, f.y - ry, rx, ry, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }

    // Active attack hitboxes (translucent crimson)
    for (let i = 0; i < world.activeHitboxes.length; i++) {
      const hb = world.activeHitboxes[i];
      ctx.fillStyle = hb.reflector ? 'rgba(56, 189, 248, 0.34)' : 'rgba(239, 68, 68, 0.36)';
      ctx.strokeStyle = hb.reflector ? '#38bdf8' : '#ef4444';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(hb.x, hb.y, hb.radius, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }

    // Projectile hitboxes
    for (let i = 0; i < world.projectiles.length; i++) {
      const p = world.projectiles[i];
      ctx.fillStyle = 'rgba(251, 146, 60, 0.32)';
      ctx.strokeStyle = '#fb923c';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.radius, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
    ctx.restore();
  }

  // --------------------------------------------------------------------------
  // SCREEN-SPACE BRAWL CINEMATIC OVERLAYS
  // --------------------------------------------------------------------------

  private drawScreenOverlays(ctx: CanvasRenderingContext2D, world: GameWorld, xform: WorldTransform): void {
    // 1. Dark dramatic overlay dim (Final Smash / Kill Spark)
    if (world.darkOverlayAlpha > 0.005) {
      ctx.fillStyle = `rgba(6, 7, 14, ${Math.min(0.85, world.darkOverlayAlpha)})`;
      ctx.fillRect(0, 0, this.viewW, this.viewH);
    }

    // 2. Impact Screen Flash
    if (world.screenFlash > 0.01) {
      ctx.save();
      ctx.globalAlpha = Math.min(0.7, world.screenFlash);
      ctx.fillStyle = world.screenFlashColor || '#ffffff';
      ctx.fillRect(0, 0, this.viewW, this.viewH);
      ctx.restore();
    }

    // 3. Red Kill-Spark Lightning Burst
    if (world.killSpark) {
      this.drawKillSpark(ctx, world.killSpark, xform);
    }

    // 4. Final Smash Portrait Cut-in Banner
    if (world.finalSmashBanner) {
      this.drawFinalSmashBanner(ctx, world.finalSmashBanner, world.frame);
    }

    // 5. Off-Screen Magnifying Glass Bubbles
    this.drawOffscreenMagnifiers(ctx, world, xform);

    // 6. Countdown ("3", "2", "1", "BRAWL!") & "GAME!" Announcements
    if (world.countdownStage >= 0) {
      const label = world.countdownStage === 0 ? 'BRAWL!' : String(world.countdownStage);
      this.drawBigAnnouncement(ctx, label, world.countdownStage === 0 ? '#f5b942' : '#ffffff', world.countdownTimer);
    } else if (world.matchOver) {
      this.drawBigAnnouncement(ctx, 'GAME!', '#ef4444', world.matchEndTimer);
    }
  }

  private drawKillSpark(ctx: CanvasRenderingContext2D, ks: KillSparkEvent, xform: WorldTransform): void {
    const pos = this.worldToScreen(ks.x, ks.y, xform);
    const t = 1 - ks.timer / Math.max(1, ks.maxTimer);
    const alpha = Math.max(0, 1 - t * t);
    const maxR = Math.max(this.viewW, this.viewH) * 0.55;

    ctx.save();
    ctx.translate(pos.x, pos.y);
    ctx.globalAlpha = alpha;

    // Dramatic red-black speedline shock burst
    for (let i = 0; i < 18; i++) {
      const a = (i / 18) * Math.PI * 2 + ks.angle * 0.02;
      const len = maxR * (0.45 + (i % 3) * 0.25) * (0.4 + t * 0.8);
      ctx.fillStyle = i % 2 === 0 ? '#dc2626' : '#09090b';
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(Math.cos(a - 0.05) * len, Math.sin(a - 0.05) * len);
      ctx.lineTo(Math.cos(a + 0.05) * len, Math.sin(a + 0.05) * len);
      ctx.closePath();
      ctx.fill();
    }

    // Jagged crimson-white lightning bolts
    ctx.strokeStyle = '#ff2a4b';
    ctx.lineWidth = 7 * (1 - t * 0.5);
    for (let b = 0; b < 6; b++) {
      const a = (b / 6) * Math.PI * 2 + 0.3;
      ctx.save();
      ctx.rotate(a);
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(48, -14);
      ctx.lineTo(95, 18);
      ctx.lineTo(170, -10);
      ctx.lineTo(240, 8);
      ctx.stroke();
      ctx.restore();
    }

    // Blinding center flare
    const g = ctx.createRadialGradient(0, 0, 4, 0, 0, 110);
    g.addColorStop(0, '#ffffff');
    g.addColorStop(0.35, '#ff3355');
    g.addColorStop(1, 'rgba(220, 38, 38, 0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(0, 0, 110, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();
  }

  private drawFinalSmashBanner(ctx: CanvasRenderingContext2D, banner: FinalSmashBanner, frame: number): void {
    const progress = 1 - banner.timer / Math.max(1, banner.maxTimer);
    // Slide in rapidly, hold heroically, exit sharply
    const slide =
      progress < 0.16 ? progress / 0.16 :
      progress > 0.84 ? (1 - progress) / 0.16 :
      1;
    const ease = 1 - Math.pow(1 - Math.max(0, Math.min(1, slide)), 3);

    const bandH = Math.min(190, this.viewH * 0.28);
    const cy = this.viewH * 0.46;

    ctx.save();
    ctx.translate(this.viewW * 0.5, cy);
    ctx.rotate(-0.06);
    ctx.scale(1, Math.max(0.05, ease));

    const spanW = this.viewW * 1.25;
    // Slanted volcanic-crimson & metallic-gold banner bar
    const bg = ctx.createLinearGradient(-spanW * 0.5, 0, spanW * 0.5, 0);
    bg.addColorStop(0, '#090a10');
    bg.addColorStop(0.28, banner.accentColor || '#e63946');
    bg.addColorStop(0.68, '#161822');
    bg.addColorStop(1, '#090a10');
    ctx.fillStyle = bg;
    ctx.fillRect(-spanW * 0.5, -bandH * 0.5, spanW, bandH);

    // Forged gold borders
    ctx.fillStyle = '#f5b942';
    ctx.fillRect(-spanW * 0.5, -bandH * 0.5, spanW, 6);
    ctx.fillRect(-spanW * 0.5, bandH * 0.5 - 6, spanW, 6);

    // Animated anime speed-streaks inside banner
    ctx.save();
    ctx.beginPath();
    ctx.rect(-spanW * 0.5, -bandH * 0.5 + 6, spanW, bandH - 12);
    ctx.clip();
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.22)';
    ctx.lineWidth = 3;
    for (let i = 0; i < 12; i++) {
      const sx = (((frame * 42 + i * 190) % (spanW + 300)) - spanW * 0.5 - 150);
      const sy = -bandH * 0.42 + (i % 6) * (bandH * 0.16);
      ctx.beginPath();
      ctx.moveTo(sx, sy);
      ctx.lineTo(sx + 160, sy);
      ctx.stroke();
    }

    // Fighter HD Portrait cut-in on left side of slash!
    const portrait = getFighterPortraitImage(banner.fighterId);
    const pSize = bandH * 1.18;
    const pX = -Math.min(this.viewW * 0.34, 300);
    if (portrait) {
      ctx.save();
      ctx.beginPath();
      ctx.moveTo(pX - pSize * 0.5, -bandH * 0.5);
      ctx.lineTo(pX + pSize * 0.65, -bandH * 0.5);
      ctx.lineTo(pX + pSize * 0.45, bandH * 0.5);
      ctx.lineTo(pX - pSize * 0.7, bandH * 0.5);
      ctx.closePath();
      ctx.clip();
      ctx.drawImage(portrait, pX - pSize * 0.58, -pSize * 0.48, pSize * 1.18, pSize * 1.18);
      ctx.restore();
    }
    ctx.restore();

    // Metallic Move Title Typography
    const titleX = Math.min(this.viewW * 0.08, 60);
    const titleSize = Math.max(30, Math.min(64, this.viewW * 0.055));
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    ctx.font = `800 ${Math.round(titleSize * 0.34)}px "Outfit", "Rajdhani", sans-serif`;
    ctx.fillStyle = '#fde047';
    ctx.fillText(`FINAL SMASH  •  ${banner.fighterName}`, titleX, -bandH * 0.22);

    ctx.font = `900 ${Math.round(titleSize)}px "Teko", "Rajdhani", Impact, sans-serif`;
    ctx.lineWidth = 8;
    ctx.strokeStyle = '#090a10';
    ctx.strokeText(banner.moveName, titleX, bandH * 0.1);

    const txtGrad = ctx.createLinearGradient(0, -bandH * 0.1, 0, bandH * 0.35);
    txtGrad.addColorStop(0, '#ffffff');
    txtGrad.addColorStop(0.5, '#fde047');
    txtGrad.addColorStop(1, '#f97316');
    ctx.fillStyle = txtGrad;
    ctx.fillText(banner.moveName, titleX, bandH * 0.1);

    ctx.restore();
  }

  private drawOffscreenMagnifiers(ctx: CanvasRenderingContext2D, world: GameWorld, xform: WorldTransform): void {
    const pad = 44;
    const bubbleR = this.viewW < 640 ? 24 : 30;

    for (let i = 0; i < world.fighters.length; i++) {
      const f = world.fighters[i];
      if (f.action === 'ko') continue;

      const screenPos = this.worldToScreen(f.x, f.y - f.def.height * 0.5 * f.scale, xform);
      const isOff =
        screenPos.x < -12 ||
        screenPos.x > this.viewW + 12 ||
        screenPos.y < -12 ||
        screenPos.y > this.viewH + 12;

      if (!isOff) continue;

      // Clamp bubble cleanly along viewport edge
      const bx = Math.max(pad, Math.min(this.viewW - pad, screenPos.x));
      const by = Math.max(pad + 20, Math.min(this.viewH - pad - 56, screenPos.y));
      const dirAngle = Math.atan2(screenPos.y - by, screenPos.x - bx);
      const color = f.slot.playerColor || '#ef4444';

      ctx.save();
      ctx.translate(bx, by);

      // Directional outer pointer triangle pointing toward off-screen fighter
      ctx.save();
      ctx.rotate(dirAngle);
      ctx.fillStyle = color;
      ctx.strokeStyle = '#0a0b10';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.moveTo(bubbleR + 12, 0);
      ctx.lineTo(bubbleR - 2, -9);
      ctx.lineTo(bubbleR - 2, 9);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.restore();

      // Circular magnifying lens frame
      ctx.fillStyle = '#12131a';
      ctx.beginPath();
      ctx.arc(0, 0, bubbleR, 0, Math.PI * 2);
      ctx.fill();

      // Clipped fighter portrait inside magnifier
      const portrait = getFighterPortraitImage(f.def.id);
      if (portrait) {
        ctx.save();
        ctx.beginPath();
        ctx.arc(0, 0, bubbleR - 3, 0, Math.PI * 2);
        ctx.clip();
        ctx.drawImage(portrait, -bubbleR, -bubbleR, bubbleR * 2, bubbleR * 2);
        ctx.restore();
      }

      // Metallic rim ring
      ctx.strokeStyle = color;
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(0, 0, bubbleR, 0, Math.PI * 2);
      ctx.stroke();

      // Live Damage % pill right below bubble
      ctx.fillStyle = 'rgba(12, 13, 20, 0.92)';
      ctx.beginPath();
      ctx.roundRect(-24, bubbleR - 9, 48, 18, 5);
      ctx.fill();
      ctx.strokeStyle = color;
      ctx.lineWidth = 1.6;
      ctx.stroke();

      ctx.fillStyle = f.damage >= 100 ? '#f87171' : f.damage >= 50 ? '#fde047' : '#ffffff';
      ctx.font = '800 12px "Outfit", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(`${Math.floor(f.damage)}%`, 0, bubbleR);

      ctx.restore();
    }
  }

  private drawBigAnnouncement(
    ctx: CanvasRenderingContext2D,
    text: string,
    accent: string,
    timer: number,
  ): void {
    const pop = Math.min(1.18, 0.7 + (timer % 60) * 0.015);
    const fontSize = Math.max(64, Math.min(138, this.viewW * 0.12));

    ctx.save();
    ctx.translate(this.viewW * 0.5, this.viewH * 0.42);
    ctx.rotate(-0.04);
    ctx.scale(pop, pop);

    // Subtle radial dramatic sunburst behind text
    const g = ctx.createRadialGradient(0, 0, 12, 0, 0, fontSize * 1.9);
    g.addColorStop(0, `${accent}55`);
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(0, 0, fontSize * 1.9, 0, Math.PI * 2);
    ctx.fill();

    ctx.font = `900 ${Math.round(fontSize)}px "Teko", "Rajdhani", Impact, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    // Thick black drop outline
    ctx.lineWidth = 12;
    ctx.lineJoin = 'round';
    ctx.strokeStyle = '#090a10';
    ctx.strokeText(text, 0, 0);

    // Metallic gradient fill
    const grad = ctx.createLinearGradient(0, -fontSize * 0.45, 0, fontSize * 0.45);
    grad.addColorStop(0, '#ffffff');
    grad.addColorStop(0.52, accent);
    grad.addColorStop(1, '#b91c1c');
    ctx.fillStyle = grad;
    ctx.fillText(text, 0, 0);

    ctx.restore();
  }
}

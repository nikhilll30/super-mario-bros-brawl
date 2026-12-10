// ============================================================================
// SUPER MARIO BROS. BRAWL — PARTICLE & COMBAT VFX SYSTEM
// ============================================================================

import type { GameEvent, GameWorld, MoveSpec, StageDefinition } from './types';

interface SmokePuff {
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  maxRadius: number;
  life: number;
  maxLife: number;
  color: string;
}

interface SparkParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  life: number;
  maxLife: number;
  color: string;
  secondaryColor?: string;
  shape: 'streak' | 'circle' | 'star' | 'shard' | 'bolt' | 'petal';
  rotation: number;
  vRot: number;
  gravity: number;
  drag: number;
}

interface ShockwaveRing {
  x: number;
  y: number;
  radius: number;
  maxRadius: number;
  life: number;
  maxLife: number;
  color: string;
  lineWidth: number;
}

interface HitStarburst {
  x: number;
  y: number;
  radius: number;
  points: number;
  rotation: number;
  life: number;
  maxLife: number;
  coreColor: string;
  outerColor: string;
  angle: number;
  effect: MoveSpec['effect'];
}

interface KoLightPillar {
  x: number;
  y: number;
  inwardAngle: number;
  color: string;
  life: number;
  maxLife: number;
  length: number;
  width: number;
}

interface FloatingText {
  x: number;
  y: number;
  vy: number;
  text: string;
  color: string;
  scale: number;
  life: number;
  maxLife: number;
}

interface AmbientMote {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  alpha: number;
  phase: number;
  kind: 'mote' | 'cloud' | 'ember' | 'star' | 'comet';
  color: string;
}

const MAX_SPARKS = 260;
const MAX_SMOKE = 140;

const EFFECT_PALETTES: Record<MoveSpec['effect'], { core: string; outer: string; spark: string }> = {
  physical: { core: '#ffffff', outer: '#ffbe3b', spark: '#ffe082' },
  fire: { core: '#fff5c0', outer: '#ff521b', spark: '#ff9e00' },
  electric: { core: '#ffffff', outer: '#38bdf8', spark: '#7bf1a8' },
  magic: { core: '#fff0fa', outer: '#f472b6', spark: '#fde047' },
  slash: { core: '#ffffff', outer: '#ef4444', spark: '#fca5a5' },
  meteor: { core: '#ffffff', outer: '#f43f5e', spark: '#38bdf8' },
  dark: { core: '#f3e8ff', outer: '#9333ea', spark: '#c084fc' },
};

export class VFXSystem {
  private smoke: SmokePuff[] = [];
  private sparks: SparkParticle[] = [];
  private rings: ShockwaveRing[] = [];
  private bursts: HitStarburst[] = [];
  private koPillars: KoLightPillar[] = [];
  private texts: FloatingText[] = [];
  private ambient: AmbientMote[] = [];
  private ambientTheme: StageDefinition['theme'] | null = null;
  private time = 0;

  public clear(): void {
    this.smoke = [];
    this.sparks = [];
    this.rings = [];
    this.bursts = [];
    this.koPillars = [];
    this.texts = [];
    this.ambient = [];
    this.ambientTheme = null;
  }

  public update(world: GameWorld): void {
    this.time += 1 / 60;
    this.ensureAmbient(world.stage);
    this.updateAmbient(world.stage);

    // Emit launch smoke trails & ground dust for active fighters
    if (!world.paused) {
      for (let i = 0; i < world.fighters.length; i++) {
        const f = world.fighters[i];
        if (f.action === 'ko' || f.action === 'respawn') continue;

        const speed = Math.hypot(f.vx, f.vy);
        if (f.action === 'hitstun' || f.action === 'tumble' || speed > 13.5) {
          if (world.frame % 2 === 0 && this.smoke.length < MAX_SMOKE) {
            const smokeColor = f.damage > 110 ? 'rgba(255, 224, 210, 0.85)' : 'rgba(240, 244, 248, 0.82)';
            this.smoke.push({
              x: f.x + (Math.random() - 0.5) * 14,
              y: f.y - f.def.height * 0.45 * f.scale + (Math.random() - 0.5) * 14,
              vx: -f.vx * 0.08 + (Math.random() - 0.5) * 0.8,
              vy: -f.vy * 0.08 - 0.35 + (Math.random() - 0.5) * 0.6,
              radius: 7 + Math.min(10, speed * 0.45),
              maxRadius: 24 + Math.min(22, speed * 0.9),
              life: 0,
              maxLife: 24 + Math.floor(Math.random() * 10),
              color: smokeColor,
            });
          }
        } else if (f.grounded && f.action === 'run' && world.frame % 6 === 0 && this.smoke.length < MAX_SMOKE) {
          this.smoke.push({
            x: f.x - f.facing * 10,
            y: f.y - 4,
            vx: -f.facing * (1.2 + Math.random() * 1.1),
            vy: -0.6 - Math.random() * 0.6,
            radius: 4,
            maxRadius: 13,
            life: 0,
            maxLife: 16,
            color: 'rgba(235, 228, 215, 0.55)',
          });
        }

        // Blazing rainbow/gold aura sparkles when holding Final Smash
        if (f.hasFinalSmash && world.frame % 3 === 0 && this.sparks.length < MAX_SPARKS) {
          const hue = (world.frame * 9 + Math.random() * 60) % 360;
          this.sparks.push({
            x: f.x + (Math.random() - 0.5) * f.def.width * 1.2,
            y: f.y - Math.random() * f.def.height * 0.95,
            vx: (Math.random() - 0.5) * 1.6,
            vy: -1.8 - Math.random() * 2.2,
            size: 3 + Math.random() * 4,
            life: 0,
            maxLife: 20 + Math.floor(Math.random() * 12),
            color: `hsl(${hue}, 100%, 68%)`,
            shape: 'star',
            rotation: Math.random() * Math.PI * 2,
            vRot: 0.14,
            gravity: -0.02,
            drag: 0.96,
          });
        }

        // Peach float sparkles
        if (f.peachFloatTimer > 0 && world.frame % 4 === 0 && this.sparks.length < MAX_SPARKS) {
          this.sparks.push({
            x: f.x + (Math.random() - 0.5) * 30,
            y: f.y - 6,
            vx: (Math.random() - 0.5) * 1.2,
            vy: 0.6 + Math.random() * 0.8,
            size: 4 + Math.random() * 3,
            life: 0,
            maxLife: 20,
            color: Math.random() > 0.4 ? '#f9a8d4' : '#fde047',
            shape: 'star',
            rotation: Math.random() * Math.PI,
            vRot: 0.1,
            gravity: 0.01,
            drag: 0.97,
          });
        }
      }
    }

    // Update smoke
    for (let i = this.smoke.length - 1; i >= 0; i--) {
      const s = this.smoke[i];
      s.life++;
      if (s.life >= s.maxLife) {
        this.smoke.splice(i, 1);
        continue;
      }
      s.x += s.vx;
      s.y += s.vy;
      s.vx *= 0.94;
      s.vy *= 0.94;
    }

    // Update sparks
    for (let i = this.sparks.length - 1; i >= 0; i--) {
      const p = this.sparks[i];
      p.life++;
      if (p.life >= p.maxLife) {
        this.sparks.splice(i, 1);
        continue;
      }
      p.x += p.vx;
      p.y += p.vy;
      p.vx *= p.drag;
      p.vy = p.vy * p.drag + p.gravity;
      p.rotation += p.vRot;
    }

    // Update shockwave rings
    for (let i = this.rings.length - 1; i >= 0; i--) {
      const r = this.rings[i];
      r.life++;
      if (r.life >= r.maxLife) {
        this.rings.splice(i, 1);
        continue;
      }
      const t = r.life / r.maxLife;
      const eased = 1 - Math.pow(1 - t, 3);
      r.radius = r.maxRadius * eased;
    }

    // Update starbursts
    for (let i = this.bursts.length - 1; i >= 0; i--) {
      const b = this.bursts[i];
      b.life++;
      if (b.life >= b.maxLife) {
        this.bursts.splice(i, 1);
      }
    }

    // Update KO pillars
    for (let i = this.koPillars.length - 1; i >= 0; i--) {
      const k = this.koPillars[i];
      k.life++;
      if (k.life >= k.maxLife) {
        this.koPillars.splice(i, 1);
      }
    }

    // Update floating text
    for (let i = this.texts.length - 1; i >= 0; i--) {
      const ft = this.texts[i];
      ft.life++;
      if (ft.life >= ft.maxLife) {
        this.texts.splice(i, 1);
        continue;
      }
      ft.y += ft.vy;
      ft.vy *= 0.91;
    }
  }

  public ingestEvents(events: GameEvent[], world: GameWorld): void {
    for (let i = 0; i < events.length; i++) {
      const ev = events[i];
      const x = ev.x ?? world.stage.worldWidth * 0.5;
      const y = ev.y ?? world.stage.worldHeight * 0.5;

      switch (ev.type) {
        case 'hit':
          this.spawnHitVfx(x, y, ev.power ?? 10, ev.angle ?? 45, ev.effect ?? 'physical', Boolean(ev.lethal), ev.text);
          break;
        case 'ko':
          this.spawnKoExplosion(x, y, ev.color ?? '#ffd166', world.stage);
          break;
        case 'shield_hit':
          this.spawnRing(x, y, 42 + (ev.power ?? 8) * 2, 12, '#7dd3fc', 4);
          this.spawnRadialSparks(x, y, 8, '#bae6fd', 'streak', 6);
          break;
        case 'shield_break':
          this.spawnRing(x, y, 130, 22, '#f43f5e', 7);
          this.spawnRing(x, y, 90, 16, '#ffffff', 4);
          this.spawnRadialSparks(x, y, 22, '#e0f2fe', 'shard', 11);
          this.spawnFloatingText(x, y - 40, 'SHIELD BREAK!', '#f43f5e', 1.25);
          break;
        case 'jump':
          this.spawnRing(x, y - 4, 34, 11, 'rgba(255,255,255,0.75)', 3);
          for (let j = 0; j < 4; j++) {
            if (this.smoke.length < MAX_SMOKE) {
              this.smoke.push({
                x: x + (Math.random() - 0.5) * 18,
                y: y - 2,
                vx: (Math.random() - 0.5) * 3.2,
                vy: -0.4 - Math.random() * 0.9,
                radius: 5,
                maxRadius: 14,
                life: 0,
                maxLife: 14,
                color: 'rgba(255,255,255,0.58)',
              });
            }
          }
          break;
        case 'smash_charge':
          this.spawnRadialSparks(x, y - 30, 5, '#fde047', 'star', 4.5);
          break;
        case 'smash_ball_spawn':
          this.spawnRing(x, y, 140, 26, '#fde047', 5);
          this.spawnRainbowBurst(x, y, 18);
          break;
        case 'smash_ball_break':
          this.spawnRing(x, y, 220, 28, '#ffffff', 9);
          this.spawnRing(x, y, 165, 22, '#fde047', 6);
          this.spawnRainbowBurst(x, y, 42);
          this.spawnFloatingText(x, y - 34, 'FINAL SMASH READY!', '#fde047', 1.2);
          break;
        case 'final_smash':
          this.spawnRing(x, y - 32, 260, 32, ev.color ?? '#f59e0b', 10);
          this.spawnRing(x, y - 32, 180, 24, '#ffffff', 6);
          this.spawnRainbowBurst(x, y - 32, 34);
          break;
        case 'item_pickup':
          this.spawnRing(x, y, 56, 15, ev.color ?? '#fde047', 4);
          this.spawnRadialSparks(x, y, 12, ev.color ?? '#fde047', 'star', 6.5);
          break;
        case 'explosion':
          this.spawnExplosionVfx(x, y, ev.power ?? 18);
          break;
        case 'ledge_grab':
          this.spawnRing(x, y, 36, 10, '#facc15', 3);
          this.spawnRadialSparks(x, y, 6, '#fef08a', 'star', 4);
          break;
        case 'reflect':
          this.spawnRing(x, y, 72, 14, '#38bdf8', 5);
          this.spawnRadialSparks(x, y, 12, '#7dd3fc', 'shard', 7);
          this.spawnFloatingText(x, y - 36, 'REFLECT!', '#38bdf8', 1.05);
          break;
      }
    }
  }

  public renderBehind(ctx: CanvasRenderingContext2D, world: GameWorld): void {
    this.ensureAmbient(world.stage);
    ctx.save();

    // 1. Ambient stage atmosphere
    for (let i = 0; i < this.ambient.length; i++) {
      const m = this.ambient[i];
      const pulse = 0.65 + 0.35 * Math.sin(this.time * 2.6 + m.phase);
      ctx.globalAlpha = m.alpha * pulse;

      if (m.kind === 'cloud') {
        const g = ctx.createRadialGradient(m.x, m.y, m.size * 0.1, m.x, m.y, m.size);
        g.addColorStop(0, m.color);
        g.addColorStop(1, 'rgba(255, 245, 225, 0)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.ellipse(m.x, m.y, m.size * 1.9, m.size * 0.55, 0, 0, Math.PI * 2);
        ctx.fill();
      } else if (m.kind === 'comet') {
        const tailX = m.x - m.vx * 18;
        const tailY = m.y - m.vy * 18;
        const grad = ctx.createLinearGradient(m.x, m.y, tailX, tailY);
        grad.addColorStop(0, '#ffffff');
        grad.addColorStop(0.35, m.color);
        grad.addColorStop(1, 'rgba(125, 211, 252, 0)');
        ctx.strokeStyle = grad;
        ctx.lineWidth = m.size;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(m.x, m.y);
        ctx.lineTo(tailX, tailY);
        ctx.stroke();

        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.arc(m.x, m.y, m.size * 0.9, 0, Math.PI * 2);
        ctx.fill();
      } else if (m.kind === 'star') {
        ctx.fillStyle = m.color;
        this.drawFourPointStar(ctx, m.x, m.y, m.size * (0.8 + 0.4 * pulse));
      } else if (m.kind === 'ember') {
        const g = ctx.createRadialGradient(m.x, m.y, 0, m.x, m.y, m.size * 2.2);
        g.addColorStop(0, '#fff7cc');
        g.addColorStop(0.45, m.color);
        g.addColorStop(1, 'rgba(255, 70, 0, 0)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(m.x, m.y, m.size * 2.2, 0, Math.PI * 2);
        ctx.fill();
      } else {
        // sunlit golden dust mote
        const g = ctx.createRadialGradient(m.x, m.y, 0, m.x, m.y, m.size * 2);
        g.addColorStop(0, 'rgba(255, 250, 220, 0.95)');
        g.addColorStop(0.5, m.color);
        g.addColorStop(1, 'rgba(255, 210, 110, 0)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(m.x, m.y, m.size * 2, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // 2. Brawl-style launch smoke trails behind fighters
    for (let i = 0; i < this.smoke.length; i++) {
      const s = this.smoke[i];
      const t = s.life / s.maxLife;
      const r = s.radius + (s.maxRadius - s.radius) * (1 - Math.pow(1 - t, 2));
      const alpha = (1 - t) * (1 - t);

      ctx.globalAlpha = alpha * 0.72;
      const g = ctx.createRadialGradient(s.x - r * 0.2, s.y - r * 0.2, r * 0.1, s.x, s.y, r);
      g.addColorStop(0, '#ffffff');
      g.addColorStop(0.55, s.color);
      g.addColorStop(1, 'rgba(180, 190, 204, 0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(s.x, s.y, r, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.restore();
  }

  public renderFront(ctx: CanvasRenderingContext2D, _world: GameWorld): void {
    ctx.save();

    // 1. Giant KO Blast-Zone Light Pillars
    for (let i = 0; i < this.koPillars.length; i++) {
      this.drawKoPillar(ctx, this.koPillars[i]);
    }

    // 2. Shockwave rings
    for (let i = 0; i < this.rings.length; i++) {
      const r = this.rings[i];
      const t = r.life / r.maxLife;
      ctx.save();
      ctx.globalAlpha = (1 - t) * 0.9;
      ctx.strokeStyle = r.color;
      ctx.lineWidth = Math.max(1, r.lineWidth * (1 - t * 0.75));
      ctx.beginPath();
      ctx.arc(r.x, r.y, r.radius, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    // 3. Multi-pointed Smash Hit Starbursts
    for (let i = 0; i < this.bursts.length; i++) {
      this.drawHitStarburst(ctx, this.bursts[i]);
    }

    // 4. Sparks, elemental shards, lightning bolts, petals
    for (let i = 0; i < this.sparks.length; i++) {
      const p = this.sparks[i];
      const t = p.life / p.maxLife;
      const alpha = 1 - t * t;
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.translate(p.x, p.y);
      ctx.rotate(p.rotation);

      switch (p.shape) {
        case 'streak': {
          const speed = Math.hypot(p.vx, p.vy);
          const len = Math.max(p.size * 1.8, speed * 2.2);
          ctx.strokeStyle = p.color;
          ctx.lineWidth = Math.max(1.5, p.size * (1 - t * 0.6));
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.moveTo(-len * 0.6, 0);
          ctx.lineTo(len * 0.4, 0);
          ctx.stroke();
          break;
        }
        case 'bolt': {
          ctx.strokeStyle = p.color;
          ctx.lineWidth = 2.6 * (1 - t * 0.5);
          ctx.beginPath();
          ctx.moveTo(-p.size * 1.6, 0);
          ctx.lineTo(-p.size * 0.4, -p.size * 0.7);
          ctx.lineTo(p.size * 0.4, p.size * 0.65);
          ctx.lineTo(p.size * 1.7, -p.size * 0.2);
          ctx.stroke();
          break;
        }
        case 'shard': {
          const sz = p.size * (1 - t * 0.35);
          ctx.fillStyle = p.color;
          ctx.beginPath();
          ctx.moveTo(0, -sz * 1.4);
          ctx.lineTo(sz * 0.9, 0);
          ctx.lineTo(0, sz * 1.1);
          ctx.lineTo(-sz * 0.7, 0);
          ctx.closePath();
          ctx.fill();
          break;
        }
        case 'petal': {
          const sz = p.size;
          ctx.fillStyle = p.color;
          ctx.beginPath();
          ctx.ellipse(0, 0, sz * 1.2, sz * 0.55, 0, 0, Math.PI * 2);
          ctx.fill();
          break;
        }
        case 'star': {
          ctx.fillStyle = p.color;
          this.drawFourPointStar(ctx, 0, 0, p.size * (1 - t * 0.4));
          break;
        }
        case 'circle':
        default: {
          const sz = p.size * (1 - t * 0.5);
          ctx.fillStyle = p.color;
          ctx.beginPath();
          ctx.arc(0, 0, Math.max(1, sz), 0, Math.PI * 2);
          ctx.fill();
          break;
        }
      }
      ctx.restore();
    }

    // 5. Crisp Floating Damage / Callout Texts
    for (let i = 0; i < this.texts.length; i++) {
      const ft = this.texts[i];
      const t = ft.life / ft.maxLife;
      const popScale = t < 0.16 ? 0.65 + (t / 0.16) * 0.5 : 1.15 - (t - 0.16) * 0.25;
      ctx.save();
      ctx.globalAlpha = t > 0.65 ? Math.max(0, 1 - (t - 0.65) / 0.35) : 1;
      ctx.translate(ft.x, ft.y);
      ctx.scale(ft.scale * popScale, ft.scale * popScale);
      ctx.font = '900 22px "Teko", "Rajdhani", Impact, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.lineWidth = 4.5;
      ctx.strokeStyle = 'rgba(10, 12, 18, 0.92)';
      ctx.strokeText(ft.text, 0, 0);
      ctx.fillStyle = ft.color;
      ctx.fillText(ft.text, 0, 0);
      ctx.restore();
    }

    ctx.restore();
  }

  // --------------------------------------------------------------------------
  // SPAWNERS
  // --------------------------------------------------------------------------

  private spawnHitVfx(
    x: number,
    y: number,
    power: number,
    angleDeg: number,
    effect: MoveSpec['effect'],
    lethal: boolean,
    customText?: string,
  ): void {
    const palette = EFFECT_PALETTES[effect] ?? EFFECT_PALETTES.physical;
    const rad = (angleDeg * Math.PI) / 180;
    const scale = Math.max(0.65, Math.min(2.1, power / 11));

    // Starburst flash
    this.bursts.push({
      x,
      y,
      radius: 26 * scale + (lethal ? 26 : 0),
      points: lethal ? 12 : effect === 'electric' ? 10 : 8,
      rotation: Math.random() * Math.PI,
      life: 0,
      maxLife: lethal ? 16 : 11,
      coreColor: palette.core,
      outerColor: lethal ? '#ff1e42' : palette.outer,
      angle: rad,
      effect,
    });

    // Expanding shockwave
    this.spawnRing(x, y, 42 * scale + (lethal ? 60 : 0), lethal ? 18 : 12, lethal ? '#ff2a4b' : palette.outer, lethal ? 7 : 4);
    if (power >= 12 || lethal) {
      this.spawnRing(x, y, 28 * scale + (lethal ? 35 : 0), 10, '#ffffff', 3);
    }

    // Directional & radial elemental sparks
    const count = Math.min(28, Math.floor(8 + power * 0.9) + (lethal ? 10 : 0));
    const shape: SparkParticle['shape'] =
      effect === 'electric' ? 'bolt' :
      effect === 'magic' ? (Math.random() > 0.5 ? 'star' : 'petal') :
      effect === 'slash' ? 'streak' :
      effect === 'fire' ? 'circle' :
      'streak';

    for (let i = 0; i < count; i++) {
      if (this.sparks.length >= MAX_SPARKS) break;
      const spread = (Math.random() - 0.5) * (i < count * 0.6 ? 1.3 : Math.PI * 2);
      const dir = rad + spread;
      const spd = (4 + Math.random() * 9) * scale;
      const vx = Math.cos(dir) * spd;
      const vy = -Math.sin(dir) * spd;
      this.sparks.push({
        x,
        y,
        vx,
        vy,
        size: 3 + Math.random() * 4.5 * Math.min(1.5, scale),
        life: 0,
        maxLife: 12 + Math.floor(Math.random() * 14),
        color: i % 3 === 0 ? palette.core : i % 2 === 0 ? palette.outer : palette.spark,
        shape: i % 4 === 0 && effect === 'fire' ? 'streak' : shape,
        rotation: Math.atan2(vy, vx),
        vRot: shape === 'star' || shape === 'petal' ? (Math.random() - 0.5) * 0.3 : 0,
        gravity: effect === 'fire' ? -0.06 : 0.14,
        drag: 0.91,
      });
    }

    // Floating damage burst or callout
    if (customText) {
      this.spawnFloatingText(x, y - 26, customText, lethal ? '#ff3b5c' : palette.spark, lethal ? 1.3 : 1.0);
    } else if (effect === 'meteor' && power >= 10) {
      this.spawnFloatingText(x, y - 28, 'SPIKE!', '#38bdf8', 1.25);
    } else if (power >= 7) {
      this.spawnFloatingText(
        x + (Math.random() - 0.5) * 20,
        y - 24,
        `${Math.round(power)}%`,
        lethal ? '#ff3355' : power >= 16 ? '#fbbf24' : '#ffffff',
        lethal ? 1.25 : 0.92,
      );
    }
  }

  private spawnKoExplosion(x: number, y: number, color: string, stage: StageDefinition): void {
    const cx = stage.worldWidth * 0.5;
    const cy = stage.worldHeight * 0.5;
    const clampedX = Math.max(stage.blastZones.left + 30, Math.min(stage.blastZones.right - 30, x));
    const clampedY = Math.max(stage.blastZones.top + 30, Math.min(stage.blastZones.bottom - 30, y));
    const inwardAngle = Math.atan2(cy - clampedY, cx - clampedX);

    this.koPillars.push({
      x: clampedX,
      y: clampedY,
      inwardAngle,
      color,
      life: 0,
      maxLife: 48,
      length: 980,
      width: 240,
    });

    this.spawnRing(clampedX, clampedY, 310, 30, color, 12);
    this.spawnRing(clampedX, clampedY, 210, 22, '#ffffff', 8);

    // Spray bright shards inward along the blast cone
    for (let i = 0; i < 36; i++) {
      if (this.sparks.length >= MAX_SPARKS) break;
      const a = inwardAngle + (Math.random() - 0.5) * 0.85;
      const spd = 9 + Math.random() * 19;
      this.sparks.push({
        x: clampedX,
        y: clampedY,
        vx: Math.cos(a) * spd,
        vy: Math.sin(a) * spd,
        size: 5 + Math.random() * 8,
        life: 0,
        maxLife: 24 + Math.floor(Math.random() * 20),
        color: i % 3 === 0 ? '#ffffff' : i % 2 === 0 ? color : '#fde047',
        shape: i % 2 === 0 ? 'star' : 'streak',
        rotation: a,
        vRot: i % 2 === 0 ? 0.2 : 0,
        gravity: 0.04,
        drag: 0.94,
      });
    }
  }

  private spawnExplosionVfx(x: number, y: number, power: number): void {
    const r = 75 + power * 4;
    this.bursts.push({
      x,
      y,
      radius: r * 0.85,
      points: 12,
      rotation: Math.random() * Math.PI,
      life: 0,
      maxLife: 18,
      coreColor: '#ffffff',
      outerColor: '#ff521b',
      angle: 0,
      effect: 'fire',
    });
    this.spawnRing(x, y, r * 1.4, 22, '#ff6b2b', 9);
    this.spawnRing(x, y, r * 0.95, 16, '#fde047', 5);
    this.spawnRadialSparks(x, y, 26, '#ff9e00', 'streak', 12);

    for (let i = 0; i < 10; i++) {
      if (this.smoke.length < MAX_SMOKE) {
        const a = Math.random() * Math.PI * 2;
        const spd = 1.5 + Math.random() * 4.5;
        this.smoke.push({
          x: x + Math.cos(a) * 14,
          y: y + Math.sin(a) * 14,
          vx: Math.cos(a) * spd,
          vy: Math.sin(a) * spd - 1.2,
          radius: 14,
          maxRadius: 48,
          life: 0,
          maxLife: 30 + Math.floor(Math.random() * 14),
          color: 'rgba(65, 58, 56, 0.72)',
        });
      }
    }
  }

  private spawnRainbowBurst(x: number, y: number, count: number): void {
    for (let i = 0; i < count; i++) {
      if (this.sparks.length >= MAX_SPARKS) break;
      const a = (i / count) * Math.PI * 2 + Math.random() * 0.25;
      const spd = 4 + Math.random() * 12;
      const hue = (i * (360 / count)) % 360;
      this.sparks.push({
        x,
        y,
        vx: Math.cos(a) * spd,
        vy: Math.sin(a) * spd,
        size: 5 + Math.random() * 6,
        life: 0,
        maxLife: 24 + Math.floor(Math.random() * 16),
        color: `hsl(${hue}, 100%, 66%)`,
        shape: i % 2 === 0 ? 'shard' : 'star',
        rotation: Math.random() * Math.PI * 2,
        vRot: (Math.random() - 0.5) * 0.28,
        gravity: 0.08,
        drag: 0.94,
      });
    }
  }

  private spawnRadialSparks(
    x: number,
    y: number,
    count: number,
    color: string,
    shape: SparkParticle['shape'],
    maxSpeed: number,
  ): void {
    for (let i = 0; i < count; i++) {
      if (this.sparks.length >= MAX_SPARKS) break;
      const a = (i / count) * Math.PI * 2 + (Math.random() - 0.5) * 0.4;
      const spd = maxSpeed * (0.45 + Math.random() * 0.65);
      this.sparks.push({
        x,
        y,
        vx: Math.cos(a) * spd,
        vy: Math.sin(a) * spd,
        size: 3.5 + Math.random() * 4,
        life: 0,
        maxLife: 14 + Math.floor(Math.random() * 12),
        color: i % 3 === 0 ? '#ffffff' : color,
        shape,
        rotation: a,
        vRot: shape === 'shard' || shape === 'star' ? 0.2 : 0,
        gravity: 0.1,
        drag: 0.92,
      });
    }
  }

  private spawnRing(x: number, y: number, maxRadius: number, maxLife: number, color: string, lineWidth: number): void {
    this.rings.push({ x, y, radius: 6, maxRadius, life: 0, maxLife, color, lineWidth });
  }

  private spawnFloatingText(x: number, y: number, text: string, color: string, scale: number): void {
    this.texts.push({ x, y, vy: -2.4, text, color, scale, life: 0, maxLife: 34 });
  }

  // --------------------------------------------------------------------------
  // AMBIENT STAGE ATMOSPHERE
  // --------------------------------------------------------------------------

  private ensureAmbient(stage: StageDefinition): void {
    if (this.ambientTheme === stage.theme && this.ambient.length > 0) return;
    this.ambientTheme = stage.theme;
    this.ambient = [];

    const w = stage.worldWidth;
    const h = stage.worldHeight;

    if (stage.theme === 'sunlit') {
      // Drifting sunlit cloud wisps
      for (let i = 0; i < 8; i++) {
        this.ambient.push({
          x: Math.random() * (w + 400) - 200,
          y: 90 + Math.random() * (h - 240),
          vx: 0.22 + Math.random() * 0.28,
          vy: 0,
          size: 70 + Math.random() * 70,
          alpha: 0.14 + Math.random() * 0.1,
          phase: Math.random() * Math.PI * 2,
          kind: 'cloud',
          color: 'rgba(255, 244, 214, 0.65)',
        });
      }
      // Golden sunlit dust motes
      for (let i = 0; i < 34; i++) {
        this.ambient.push({
          x: Math.random() * w,
          y: Math.random() * h,
          vx: 0.18 + Math.random() * 0.32,
          vy: -0.15 - Math.random() * 0.28,
          size: 2.2 + Math.random() * 3.2,
          alpha: 0.35 + Math.random() * 0.45,
          phase: Math.random() * Math.PI * 2,
          kind: 'mote',
          color: 'rgba(255, 224, 130, 0.85)',
        });
      }
    } else if (stage.theme === 'volcanic') {
      // Rising glowing lava embers & heat sparks
      for (let i = 0; i < 48; i++) {
        this.ambient.push({
          x: Math.random() * (w + 300) - 150,
          y: Math.random() * (h + 160),
          vx: (Math.random() - 0.5) * 0.85,
          vy: -0.85 - Math.random() * 1.9,
          size: 2 + Math.random() * 3.6,
          alpha: 0.5 + Math.random() * 0.45,
          phase: Math.random() * Math.PI * 2,
          kind: 'ember',
          color: Math.random() > 0.35 ? '#ff6b2b' : '#fbbf24',
        });
      }
    } else {
      // Cosmic twinkling starfield & sweeping shooting comets
      for (let i = 0; i < 44; i++) {
        this.ambient.push({
          x: Math.random() * (w + 400) - 200,
          y: Math.random() * (h + 150) - 100,
          vx: 0,
          vy: 0,
          size: 2 + Math.random() * 4,
          alpha: 0.35 + Math.random() * 0.55,
          phase: Math.random() * Math.PI * 2,
          kind: 'star',
          color: i % 3 === 0 ? '#7dd3fc' : i % 3 === 1 ? '#fde68a' : '#e9d5ff',
        });
      }
      for (let i = 0; i < 3; i++) {
        this.ambient.push({
          x: Math.random() * w,
          y: 40 + Math.random() * 260,
          vx: 5.5 + Math.random() * 4.5,
          vy: 1.4 + Math.random() * 1.6,
          size: 2.6 + Math.random() * 1.8,
          alpha: 0.78,
          phase: Math.random() * Math.PI * 2,
          kind: 'comet',
          color: i % 2 === 0 ? '#38bdf8' : '#fde047',
        });
      }
    }
  }

  private updateAmbient(stage: StageDefinition): void {
    const w = stage.worldWidth;
    const h = stage.worldHeight;

    for (let i = 0; i < this.ambient.length; i++) {
      const m = this.ambient[i];
      if (m.kind === 'ember') {
        m.x += m.vx + Math.sin(this.time * 3 + m.phase) * 0.55;
        m.y += m.vy;
        if (m.y < -80) {
          m.y = h + 60 + Math.random() * 80;
          m.x = Math.random() * (w + 300) - 150;
        }
      } else if (m.kind === 'comet') {
        m.x += m.vx;
        m.y += m.vy;
        if (m.x > w + 420 || m.y > h + 100) {
          m.x = -260 - Math.random() * 520;
          m.y = -40 + Math.random() * 300;
        }
      } else if (m.kind === 'cloud') {
        m.x += m.vx;
        if (m.x > w + 320) m.x = -320;
      } else if (m.kind === 'mote') {
        m.x += m.vx + Math.sin(this.time * 1.5 + m.phase) * 0.22;
        m.y += m.vy;
        if (m.x > w + 120) m.x = -120;
        if (m.y < -60) m.y = h + 60;
      }
    }
  }

  // --------------------------------------------------------------------------
  // DRAWING HELPERS
  // --------------------------------------------------------------------------

  private drawHitStarburst(ctx: CanvasRenderingContext2D, b: HitStarburst): void {
    const t = b.life / b.maxLife;
    const scale = t < 0.25 ? 0.55 + (t / 0.25) * 0.7 : 1.25 - ((t - 0.25) / 0.75) * 0.45;
    const rOuter = b.radius * scale;
    const rInner = rOuter * 0.34;

    ctx.save();
    ctx.translate(b.x, b.y);
    ctx.rotate(b.rotation);
    ctx.globalAlpha = Math.max(0, 1 - t * t);

    // Outer fiery/elemental starburst
    ctx.fillStyle = b.outerColor;
    ctx.beginPath();
    for (let i = 0; i < b.points * 2; i++) {
      const r = i % 2 === 0 ? rOuter : rInner;
      const a = (i * Math.PI) / b.points;
      const px = Math.cos(a) * r;
      const py = Math.sin(a) * r;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fill();

    // Hot white inner core
    ctx.fillStyle = b.coreColor;
    ctx.beginPath();
    for (let i = 0; i < b.points * 2; i++) {
      const r = (i % 2 === 0 ? rOuter : rInner) * 0.56;
      const a = (i * Math.PI) / b.points + Math.PI / b.points;
      const px = Math.cos(a) * r;
      const py = Math.sin(a) * r;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fill();

    // Directional meteor spike cross-slash
    if (b.effect === 'meteor') {
      ctx.rotate(-b.rotation);
      ctx.strokeStyle = '#38bdf8';
      ctx.lineWidth = 4 * (1 - t);
      ctx.beginPath();
      ctx.moveTo(0, -rOuter * 1.4);
      ctx.lineTo(0, rOuter * 1.6);
      ctx.moveTo(-rOuter * 0.8, 0);
      ctx.lineTo(rOuter * 0.8, 0);
      ctx.stroke();
    }

    ctx.restore();
  }

  private drawKoPillar(ctx: CanvasRenderingContext2D, k: KoLightPillar): void {
    const t = k.life / k.maxLife;
    const expand = Math.min(1, t * 4.5);
    const fade = 1 - Math.pow(t, 1.5);
    const len = k.length * (0.45 + 0.55 * expand);
    const halfW = k.width * 0.5 * (0.3 + 0.7 * Math.sin(Math.min(1, t * 2.2) * Math.PI * 0.5)) * (1 - t * 0.45);

    ctx.save();
    ctx.translate(k.x, k.y);
    ctx.rotate(k.inwardAngle);
    ctx.globalCompositeOperation = 'lighter';

    // Wide outer chromatic cone
    const outerGrad = ctx.createLinearGradient(0, 0, len, 0);
    outerGrad.addColorStop(0, '#ffffff');
    outerGrad.addColorStop(0.18, k.color);
    outerGrad.addColorStop(0.65, k.color);
    outerGrad.addColorStop(1, 'rgba(255,255,255,0)');

    ctx.globalAlpha = fade * 0.88;
    ctx.fillStyle = outerGrad;
    ctx.beginPath();
    ctx.moveTo(-40, -halfW * 0.25);
    ctx.lineTo(len, -halfW * 1.15);
    ctx.lineTo(len, halfW * 1.15);
    ctx.lineTo(-40, halfW * 0.25);
    ctx.closePath();
    ctx.fill();

    // Blinding white core beam
    const coreGrad = ctx.createLinearGradient(0, 0, len * 0.85, 0);
    coreGrad.addColorStop(0, '#ffffff');
    coreGrad.addColorStop(0.5, 'rgba(255, 255, 255, 0.85)');
    coreGrad.addColorStop(1, 'rgba(255, 255, 255, 0)');
    ctx.globalAlpha = fade;
    ctx.fillStyle = coreGrad;
    ctx.beginPath();
    ctx.moveTo(-25, -halfW * 0.1);
    ctx.lineTo(len * 0.85, -halfW * 0.44);
    ctx.lineTo(len * 0.85, halfW * 0.44);
    ctx.lineTo(-25, halfW * 0.1);
    ctx.closePath();
    ctx.fill();

    // Plasma rings shooting along the KO beam
    for (let r = 0; r < 3; r++) {
      const dist = len * (0.14 + r * 0.2 + t * 0.35);
      const ry = halfW * (0.35 + r * 0.22);
      ctx.globalAlpha = fade * 0.72;
      ctx.strokeStyle = r === 0 ? '#ffffff' : k.color;
      ctx.lineWidth = 5 * (1 - t * 0.6);
      ctx.beginPath();
      ctx.ellipse(dist, 0, ry * 0.28, ry, 0, 0, Math.PI * 2);
      ctx.stroke();
    }

    ctx.restore();
  }

  private drawFourPointStar(ctx: CanvasRenderingContext2D, x: number, y: number, r: number): void {
    ctx.beginPath();
    ctx.moveTo(x, y - r);
    ctx.quadraticCurveTo(x, y, x + r, y);
    ctx.quadraticCurveTo(x, y, x, y + r);
    ctx.quadraticCurveTo(x, y, x - r, y);
    ctx.quadraticCurveTo(x, y, x, y - r);
    ctx.closePath();
    ctx.fill();
  }
}

// ============================================================================
// SUPER MARIO BROS. BRAWL — INPUT MANAGER (KEYBOARD + GAMEPAD + MOBILE TOUCH)
// ============================================================================

import type { InputSnapshot } from './types';

export function createEmptyInput(): InputSnapshot {
  return {
    moveX: 0,
    moveY: 0,
    jump: false,
    jumpPressed: false,
    attack: false,
    attackPressed: false,
    special: false,
    specialPressed: false,
    shield: false,
    shieldPressed: false,
    grab: false,
    grabPressed: false,
    smashFlickX: 0,
    smashFlickY: 0,
  };
}

interface RawPadState {
  moveX: number;
  moveY: number;
  jump: boolean;
  attack: boolean;
  special: boolean;
  shield: boolean;
  grab: boolean;
  pause: boolean;
}

interface FlickTracker {
  wasNeutralX: boolean;
  wasNeutralY: boolean;
  prevX: number;
  prevY: number;
  flickDirX: number;
  flickDirY: number;
  flickTimerX: number;
  flickTimerY: number;
}

const FLICK_WINDOW_FRAMES = 6;
const STICK_DEADZONE = 0.24;
const PREVENT_DEFAULT_CODES = new Set([
  'Space',
  'ArrowUp',
  'ArrowDown',
  'ArrowLeft',
  'ArrowRight',
]);

function createFlickTracker(): FlickTracker {
  return {
    wasNeutralX: true,
    wasNeutralY: true,
    prevX: 0,
    prevY: 0,
    flickDirX: 0,
    flickDirY: 0,
    flickTimerX: 0,
    flickTimerY: 0,
  };
}

function clampAxis(v: number): number {
  if (Math.abs(v) < STICK_DEADZONE) return 0;
  return Math.max(-1, Math.min(1, v));
}

export class InputManager {
  private keys = new Set<string>();
  private twoPlayerMode = false;
  private attached = false;

  private p1Snapshot: InputSnapshot = createEmptyInput();
  private p2Snapshot: InputSnapshot = createEmptyInput();

  private p1PrevHeld = {
    jump: false,
    attack: false,
    special: false,
    shield: false,
    grab: false,
  };

  private p2PrevHeld = {
    jump: false,
    attack: false,
    special: false,
    shield: false,
    grab: false,
  };

  private p1Flick: FlickTracker = createFlickTracker();
  private p2Flick: FlickTracker = createFlickTracker();

  // Touch state merged into P1
  private touchHeld: InputSnapshot = createEmptyInput();
  private touchLatchedPressed = {
    jump: false,
    attack: false,
    special: false,
    shield: false,
    grab: false,
  };

  // Pause edge state
  private prevPauseHeld = false;
  private pauseLatched = false;

  private readonly handleKeyDown = (e: KeyboardEvent): void => {
    const target = e.target as HTMLElement | null;
    if (
      target &&
      (target.tagName === 'INPUT' ||
        target.tagName === 'TEXTAREA' ||
        target.isContentEditable)
    ) {
      return;
    }

    if (PREVENT_DEFAULT_CODES.has(e.code)) {
      e.preventDefault();
    }

    if (!this.keys.has(e.code) && (e.code === 'Escape' || e.code === 'KeyP')) {
      this.pauseLatched = true;
    }

    this.keys.add(e.code);
  };

  private readonly handleKeyUp = (e: KeyboardEvent): void => {
    this.keys.delete(e.code);
  };

  private readonly handleBlur = (): void => {
    this.keys.clear();
  };

  attach(): void {
    if (this.attached || typeof window === 'undefined') return;
    window.addEventListener('keydown', this.handleKeyDown, { passive: false });
    window.addEventListener('keyup', this.handleKeyUp);
    window.addEventListener('blur', this.handleBlur);
    this.attached = true;
  }

  detach(): void {
    if (!this.attached || typeof window === 'undefined') return;
    window.removeEventListener('keydown', this.handleKeyDown);
    window.removeEventListener('keyup', this.handleKeyUp);
    window.removeEventListener('blur', this.handleBlur);
    this.keys.clear();
    this.attached = false;
  }

  setTwoPlayerMode(enabled: boolean): void {
    this.twoPlayerMode = enabled;
  }

  setTouchState(state: Partial<InputSnapshot>): void {
    if (typeof state.moveX === 'number') {
      this.touchHeld.moveX = Math.max(-1, Math.min(1, state.moveX));
    }
    if (typeof state.moveY === 'number') {
      this.touchHeld.moveY = Math.max(-1, Math.min(1, state.moveY));
    }
    if (typeof state.smashFlickX === 'number') {
      this.touchHeld.smashFlickX = Math.sign(state.smashFlickX);
    }
    if (typeof state.smashFlickY === 'number') {
      this.touchHeld.smashFlickY = Math.sign(state.smashFlickY);
    }

    const buttonKeys = ['jump', 'attack', 'special', 'shield', 'grab'] as const;
    for (const key of buttonKeys) {
      const pressedKey = `${key}Pressed` as
        | 'jumpPressed'
        | 'attackPressed'
        | 'specialPressed'
        | 'shieldPressed'
        | 'grabPressed';

      const nextVal = state[key];
      if (typeof nextVal === 'boolean') {
        if (nextVal && !this.touchHeld[key]) {
          this.touchLatchedPressed[key] = true;
        }
        this.touchHeld[key] = nextVal;
      }
      if (state[pressedKey] === true) {
        this.touchLatchedPressed[key] = true;
      }
    }
  }

  beginFrame(): void {
    const pads = this.readGamepads();
    const pad1 = pads[0] ?? null;
    const pad2 = pads[1] ?? null;

    // Pause edge detection (Escape / P / Gamepad Start)
    const pauseHeld =
      this.keys.has('Escape') ||
      this.keys.has('KeyP') ||
      Boolean(pad1?.pause) ||
      Boolean(pad2?.pause);

    if (pauseHeld && !this.prevPauseHeld) {
      this.pauseLatched = true;
    }
    this.prevPauseHeld = pauseHeld;

    // Build P1 raw input
    const p1Raw = this.readKeyboardP1();
    if (pad1) {
      this.mergePadIntoRaw(p1Raw, pad1);
    }
    this.mergeTouchIntoRaw(p1Raw);

    this.p1Snapshot = this.finalizeSnapshot(
      p1Raw,
      this.p1PrevHeld,
      this.p1Flick,
      this.touchLatchedPressed,
      this.touchHeld.smashFlickX,
      this.touchHeld.smashFlickY
    );

    // Clear latched touch edges after consuming
    this.touchLatchedPressed.jump = false;
    this.touchLatchedPressed.attack = false;
    this.touchLatchedPressed.special = false;
    this.touchLatchedPressed.shield = false;
    this.touchLatchedPressed.grab = false;

    // Build P2 raw input
    const p2Raw = this.readKeyboardP2();
    if (pad2) {
      this.mergePadIntoRaw(p2Raw, pad2);
    }

    this.p2Snapshot = this.finalizeSnapshot(
      p2Raw,
      this.p2PrevHeld,
      this.p2Flick,
      null,
      0,
      0
    );
  }

  poll(control: 'P1' | 'P2'): InputSnapshot {
    const snap = control === 'P1' ? this.p1Snapshot : this.p2Snapshot;
    return { ...snap };
  }

  consumePausePressed(): boolean {
    if (this.pauseLatched) {
      this.pauseLatched = false;
      return true;
    }
    return false;
  }

  isTouchDevice(): boolean {
    if (typeof window === 'undefined') return false;
    return (
      'ontouchstart' in window ||
      (typeof navigator !== 'undefined' && navigator.maxTouchPoints > 0) ||
      (typeof window.matchMedia === 'function' &&
        window.matchMedia('(pointer: coarse)').matches)
    );
  }

  private hasAny(...codes: string[]): boolean {
    for (const c of codes) {
      if (this.keys.has(c)) return true;
    }
    return false;
  }

  private readKeyboardP1(): RawPadState {
    if (this.twoPlayerMode) {
      const left = this.keys.has('KeyA');
      const right = this.keys.has('KeyD');
      const up = this.keys.has('KeyW');
      const down = this.keys.has('KeyS');
      return {
        moveX: (right ? 1 : 0) - (left ? 1 : 0),
        moveY: (down ? 1 : 0) - (up ? 1 : 0),
        jump: this.hasAny('Space', 'KeyW'),
        attack: this.keys.has('KeyF'),
        special: this.keys.has('KeyG'),
        shield: this.keys.has('KeyH'),
        grab: this.keys.has('KeyR'),
        pause: false,
      };
    }

    // Single-player laptop-optimized layout: WASD OR ArrowKeys
    const left = this.hasAny('KeyA', 'ArrowLeft');
    const right = this.hasAny('KeyD', 'ArrowRight');
    const up = this.hasAny('KeyW', 'ArrowUp');
    const down = this.hasAny('KeyS', 'ArrowDown');
    return {
      moveX: (right ? 1 : 0) - (left ? 1 : 0),
      moveY: (down ? 1 : 0) - (up ? 1 : 0),
      jump: this.hasAny('Space', 'KeyW', 'ArrowUp'),
      attack: this.hasAny('KeyJ', 'KeyZ'),
      special: this.hasAny('KeyK', 'KeyX'),
      shield: this.hasAny('KeyL', 'KeyC', 'ShiftLeft', 'ShiftRight'),
      grab: this.hasAny('KeyU', 'KeyV'),
      pause: false,
    };
  }

  private readKeyboardP2(): RawPadState {
    if (!this.twoPlayerMode) {
      return {
        moveX: 0,
        moveY: 0,
        jump: false,
        attack: false,
        special: false,
        shield: false,
        grab: false,
        pause: false,
      };
    }

    const left = this.keys.has('ArrowLeft');
    const right = this.keys.has('ArrowRight');
    const up = this.keys.has('ArrowUp');
    const down = this.keys.has('ArrowDown');
    return {
      moveX: (right ? 1 : 0) - (left ? 1 : 0),
      moveY: (down ? 1 : 0) - (up ? 1 : 0),
      jump: up,
      attack: this.hasAny('KeyJ', 'Comma'),
      special: this.hasAny('KeyK', 'Period'),
      shield: this.hasAny('KeyL', 'Slash'),
      grab: this.hasAny('KeyI', 'KeyM'),
      pause: false,
    };
  }

  private readGamepads(): RawPadState[] {
    if (
      typeof navigator === 'undefined' ||
      typeof navigator.getGamepads !== 'function'
    ) {
      return [];
    }

    const rawPads = navigator.getGamepads();
    const results: RawPadState[] = [];

    for (let i = 0; i < rawPads.length && results.length < 2; i++) {
      const gp = rawPads[i];
      if (!gp || !gp.connected) continue;

      const btn = (index: number): boolean => {
        const b = gp.buttons[index];
        return Boolean(b && (b.pressed || b.value > 0.45));
      };

      let mx = clampAxis(gp.axes[0] ?? 0);
      let my = clampAxis(gp.axes[1] ?? 0);

      // D-pad overrides neutral stick
      if (btn(14)) mx = -1;
      else if (btn(15)) mx = 1;
      if (btn(12)) my = -1;
      else if (btn(13)) my = 1;

      results.push({
        moveX: mx,
        moveY: my,
        // Standard mapping: A(0)/Y(3) jump, B(1) attack, X(2)/RB(5) special, LT(6)/RT(7) shield, LB(4) grab, Start(9) pause
        jump: btn(0) || btn(3),
        attack: btn(1),
        special: btn(2) || btn(5),
        shield: btn(6) || btn(7),
        grab: btn(4),
        pause: btn(9),
      });
    }

    return results;
  }

  private mergePadIntoRaw(target: RawPadState, pad: RawPadState): void {
    if (Math.abs(pad.moveX) > Math.abs(target.moveX)) target.moveX = pad.moveX;
    if (Math.abs(pad.moveY) > Math.abs(target.moveY)) target.moveY = pad.moveY;
    target.jump = target.jump || pad.jump;
    target.attack = target.attack || pad.attack;
    target.special = target.special || pad.special;
    target.shield = target.shield || pad.shield;
    target.grab = target.grab || pad.grab;
  }

  private mergeTouchIntoRaw(target: RawPadState): void {
    if (Math.abs(this.touchHeld.moveX) > Math.abs(target.moveX)) {
      target.moveX = this.touchHeld.moveX;
    }
    if (Math.abs(this.touchHeld.moveY) > Math.abs(target.moveY)) {
      target.moveY = this.touchHeld.moveY;
    }
    target.jump = target.jump || this.touchHeld.jump;
    target.attack = target.attack || this.touchHeld.attack;
    target.special = target.special || this.touchHeld.special;
    target.shield = target.shield || this.touchHeld.shield;
    target.grab = target.grab || this.touchHeld.grab;
  }

  private updateFlickAxis(
    val: number,
    prevVal: number,
    wasNeutral: boolean,
    flickDir: number,
    flickTimer: number
  ): {
    wasNeutral: boolean;
    flickDir: number;
    flickTimer: number;
    output: number;
  } {
    const absVal = Math.abs(val);
    let nextWasNeutral = wasNeutral;
    let nextDir = flickDir;
    let nextTimer = flickTimer;

    if (absVal < 0.25) {
      nextWasNeutral = true;
      nextDir = 0;
      nextTimer = 0;
    } else if (absVal >= 0.72) {
      const sign = Math.sign(val);
      const sharpReversal = prevVal * val < -0.35;
      if (wasNeutral || sharpReversal) {
        nextDir = sign;
        nextTimer = FLICK_WINDOW_FRAMES;
        nextWasNeutral = false;
      } else if (nextTimer > 0) {
        nextTimer--;
        if (nextTimer <= 0 || sign !== nextDir) {
          nextDir = 0;
          nextTimer = 0;
        }
      }
    } else {
      if (nextTimer > 0) {
        nextTimer--;
        if (nextTimer <= 0) {
          nextDir = 0;
        }
      }
    }

    return {
      wasNeutral: nextWasNeutral,
      flickDir: nextDir,
      flickTimer: nextTimer,
      output: nextTimer > 0 ? nextDir : 0,
    };
  }

  private finalizeSnapshot(
    raw: RawPadState,
    prevHeld: {
      jump: boolean;
      attack: boolean;
      special: boolean;
      shield: boolean;
      grab: boolean;
    },
    flick: FlickTracker,
    latchedTouch: {
      jump: boolean;
      attack: boolean;
      special: boolean;
      shield: boolean;
      grab: boolean;
    } | null,
    explicitFlickX: number,
    explicitFlickY: number
  ): InputSnapshot {
    const fx = this.updateFlickAxis(
      raw.moveX,
      flick.prevX,
      flick.wasNeutralX,
      flick.flickDirX,
      flick.flickTimerX
    );
    flick.wasNeutralX = fx.wasNeutral;
    flick.flickDirX = fx.flickDir;
    flick.flickTimerX = fx.flickTimer;
    flick.prevX = raw.moveX;

    const fy = this.updateFlickAxis(
      raw.moveY,
      flick.prevY,
      flick.wasNeutralY,
      flick.flickDirY,
      flick.flickTimerY
    );
    flick.wasNeutralY = fy.wasNeutral;
    flick.flickDirY = fy.flickDir;
    flick.flickTimerY = fy.flickTimer;
    flick.prevY = raw.moveY;

    const jumpPressed = (raw.jump && !prevHeld.jump) || Boolean(latchedTouch?.jump);
    const attackPressed =
      (raw.attack && !prevHeld.attack) || Boolean(latchedTouch?.attack);
    const specialPressed =
      (raw.special && !prevHeld.special) || Boolean(latchedTouch?.special);
    const shieldPressed =
      (raw.shield && !prevHeld.shield) || Boolean(latchedTouch?.shield);
    const grabPressed = (raw.grab && !prevHeld.grab) || Boolean(latchedTouch?.grab);

    prevHeld.jump = raw.jump;
    prevHeld.attack = raw.attack;
    prevHeld.special = raw.special;
    prevHeld.shield = raw.shield;
    prevHeld.grab = raw.grab;

    return {
      moveX: raw.moveX,
      moveY: raw.moveY,
      jump: raw.jump,
      jumpPressed,
      attack: raw.attack,
      attackPressed,
      special: raw.special,
      specialPressed,
      shield: raw.shield,
      shieldPressed,
      grab: raw.grab,
      grabPressed,
      smashFlickX: explicitFlickX !== 0 ? explicitFlickX : fx.output,
      smashFlickY: explicitFlickY !== 0 ? explicitFlickY : fy.output,
    };
  }
}

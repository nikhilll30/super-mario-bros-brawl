// ============================================================================
// SUPER MARIO BROS. BRAWL — MULTI-TOUCH IPHONE & MOBILE VIRTUAL CONTROLS
// ============================================================================

import type { InputSnapshot } from '../game/types';

type ButtonKind = 'attack' | 'special' | 'jump' | 'shield' | 'grab' | 'final_smash';

const STICK_DEADZONE = 0.16;
const FLICK_THRESHOLD = 0.72;
const FLICK_WINDOW_MS = 145;
const FLICK_HOLD_MS = 110;

export class TouchControls {
  private readonly container: HTMLElement;
  private readonly onInputChange: (state: Partial<InputSnapshot>) => void;
  private readonly onPause: () => void;

  private root: HTMLElement;
  private stickZone: HTMLElement;
  private stickBase: HTMLElement;
  private stickNub: HTMLElement;
  private finalSmashBtn: HTMLButtonElement;
  private buttonEls = new Map<ButtonKind, HTMLButtonElement>();

  private visible = false;
  private finalSmashReady = false;

  // Stick multi-touch tracking
  private stickPointerId: number | null = null;
  private moveX = 0;
  private moveY = 0;
  private prevMag = 0;
  private lastNeutralAt = 0;
  private smashFlickX = 0;
  private smashFlickY = 0;
  private flickClearTimer: number | null = null;

  // Right-hand multi-touch button tracking (pointerId -> ButtonKind)
  private buttonPointers = new Map<number, ButtonKind>();

  // Cleanup registry
  private cleanups: Array<() => void> = [];

  constructor(
    container: HTMLElement,
    onInputChange: (state: Partial<InputSnapshot>) => void,
    onPause: () => void
  ) {
    this.container = container;
    this.onInputChange = onInputChange;
    this.onPause = onPause;

    this.root = document.createElement('div');
    this.root.className = 'touch-controls';
    this.root.hidden = true;
    this.root.setAttribute('aria-label', 'Virtual Gamepad Controls');

    this.root.innerHTML = `
      <div class="tc-left">
        <div class="tc-stick-zone" role="application" aria-label="Movement Thumbstick">
          <div class="tc-stick-base">
            <span class="tc-stick-arrow tc-stick-arrow--up" aria-hidden="true">▲</span>
            <span class="tc-stick-arrow tc-stick-arrow--down" aria-hidden="true">▼</span>
            <span class="tc-stick-arrow tc-stick-arrow--left" aria-hidden="true">◀</span>
            <span class="tc-stick-arrow tc-stick-arrow--right" aria-hidden="true">▶</span>
            <div class="tc-stick-nub"></div>
          </div>
        </div>
      </div>

      <div class="tc-right">
        <button type="button" class="tc-btn tc-btn--final-smash" data-tc-btn="final_smash" aria-label="Final Smash">
          <span class="tc-btn__glyph" aria-hidden="true">★</span>
          <span class="tc-btn__sub">FINAL SMASH</span>
        </button>
        <button type="button" class="tc-btn tc-btn--jump" data-tc-btn="jump" aria-label="Jump">
          <span class="tc-btn__glyph">▲</span>
          <span class="tc-btn__sub">JUMP</span>
        </button>
        <button type="button" class="tc-btn tc-btn--shield" data-tc-btn="shield" aria-label="Shield and Dodge">
          <span class="tc-btn__glyph">⛨</span>
          <span class="tc-btn__sub">SHIELD</span>
        </button>
        <button type="button" class="tc-btn tc-btn--grab" data-tc-btn="grab" aria-label="Grab">
          <span class="tc-btn__glyph">GRAB</span>
        </button>
        <button type="button" class="tc-btn tc-btn--special" data-tc-btn="special" aria-label="Special Attack">
          <span class="tc-btn__glyph">B</span>
          <span class="tc-btn__sub">SPECIAL</span>
        </button>
        <button type="button" class="tc-btn tc-btn--attack" data-tc-btn="attack" aria-label="Attack and Smash">
          <span class="tc-btn__glyph">A</span>
          <span class="tc-btn__sub">ATTACK</span>
        </button>
      </div>
    `;

    this.container.replaceChildren(this.root);

    this.stickZone = this.root.querySelector('.tc-stick-zone') as HTMLElement;
    this.stickBase = this.root.querySelector('.tc-stick-base') as HTMLElement;
    this.stickNub = this.root.querySelector('.tc-stick-nub') as HTMLElement;
    this.finalSmashBtn = this.root.querySelector('[data-tc-btn="final_smash"]') as HTMLButtonElement;

    const btnNodes = this.root.querySelectorAll<HTMLButtonElement>('[data-tc-btn]');
    btnNodes.forEach((btn) => {
      const kind = btn.dataset.tcBtn as ButtonKind;
      this.buttonEls.set(kind, btn);
    });

    this.bindEvents();
  }

  public setVisible(visible: boolean): void {
    if (this.visible === visible) return;
    this.visible = visible;
    this.root.hidden = !visible;

    if (!visible) {
      this.resetAllInputs();
    }
  }

  public setFinalSmashReady(ready: boolean): void {
    if (this.finalSmashReady === ready) return;
    this.finalSmashReady = ready;
    this.finalSmashBtn.classList.toggle('is-ready', ready);
    this.finalSmashBtn.setAttribute(
      'aria-label',
      ready ? 'Unleash Final Smash' : 'Final Smash Not Ready'
    );
  }

  public destroy(): void {
    this.resetAllInputs();
    for (const cleanup of this.cleanups) {
      cleanup();
    }
    this.cleanups = [];
    this.root.remove();
  }

  // ==========================================================================
  // EVENT WIRING
  // ==========================================================================

  private addListener<K extends keyof HTMLElementEventMap>(
    el: HTMLElement | Window,
    type: K,
    handler: (ev: HTMLElementEventMap[K]) => void,
    options?: AddEventListenerOptions | boolean
  ): void {
    el.addEventListener(type, handler as EventListener, options);
    this.cleanups.push(() => {
      el.removeEventListener(type, handler as EventListener, options);
    });
  }

  private bindEvents(): void {
    // Prevent iOS callout/context menu and accidental pinch/scroll on controls
    this.addListener(this.root, 'contextmenu', (e) => {
      e.preventDefault();
    });

    // Stick pointer events
    this.addListener(this.stickZone, 'pointerdown', (e) => {
      if (!this.visible) return;
      e.preventDefault();
      if (this.stickPointerId !== null) return;

      this.stickPointerId = e.pointerId;
      this.lastNeutralAt = performance.now();
      this.prevMag = 0;
      this.stickZone.classList.add('is-active');

      try {
        this.stickZone.setPointerCapture(e.pointerId);
      } catch {
        // Synthetic events or unsupported capture
      }

      this.updateStickFromPoint(e.clientX, e.clientY);
    });

    this.addListener(this.stickZone, 'pointermove', (e) => {
      if (e.pointerId !== this.stickPointerId) return;
      e.preventDefault();
      this.updateStickFromPoint(e.clientX, e.clientY);
    });

    const endStick = (e: PointerEvent) => {
      if (e.pointerId !== this.stickPointerId) return;
      e.preventDefault();
      this.releaseStick();
    };

    this.addListener(this.stickZone, 'pointerup', endStick);
    this.addListener(this.stickZone, 'pointercancel', endStick);
    this.addListener(this.stickZone, 'lostpointercapture', endStick);

    // Prevent default touchstart on stick & buttons to block Safari double-tap zoom
    this.addListener(
      this.stickZone,
      'touchstart',
      (e) => {
        if (this.visible) e.preventDefault();
      },
      { passive: false }
    );

    // Right-hand multi-touch buttons
    this.buttonEls.forEach((btn, kind) => {
      this.addListener(
        btn,
        'touchstart',
        (e) => {
          if (this.visible) e.preventDefault();
        },
        { passive: false }
      );

      this.addListener(btn, 'pointerdown', (e) => {
        if (!this.visible) return;
        e.preventDefault();
        try {
          btn.setPointerCapture(e.pointerId);
        } catch {
          // Ignore synthetic pointer capture failure
        }
        this.buttonPointers.set(e.pointerId, kind);
        this.refreshButtonVisuals();
        this.emitState();
      });

      const releaseBtn = (e: PointerEvent) => {
        if (!this.buttonPointers.has(e.pointerId)) return;
        e.preventDefault();
        this.buttonPointers.delete(e.pointerId);
        this.refreshButtonVisuals();
        this.emitState();
      };

      this.addListener(btn, 'pointerup', releaseBtn);
      this.addListener(btn, 'pointercancel', releaseBtn);
      this.addListener(btn, 'lostpointercapture', releaseBtn);
    });

    // Safety cleanup if window loses focus mid-touch
    this.addListener(window, 'blur', () => {
      if (this.visible) {
        this.resetAllInputs();
      }
    });
  }

  private updateStickFromPoint(clientX: number, clientY: number): void {
    const rect = this.stickBase.getBoundingClientRect();
    const cx = rect.left + rect.width * 0.5;
    const cy = rect.top + rect.height * 0.5;
    const maxRadius = Math.max(24, rect.width * 0.36);

    const dx = clientX - cx;
    const dy = clientY - cy;
    const dist = Math.hypot(dx, dy);
    const clampedDist = Math.min(dist, maxRadius);
    const angle = Math.atan2(dy, dx);

    const visualX = Math.cos(angle) * clampedDist;
    const visualY = Math.sin(angle) * clampedDist;
    this.stickNub.style.transform = `translate3d(${visualX.toFixed(1)}px, ${visualY.toFixed(1)}px, 0)`;

    const rawMag = clampedDist / maxRadius;
    const now = performance.now();

    if (rawMag < 0.34) {
      this.lastNeutralAt = now;
    }

    if (rawMag < STICK_DEADZONE) {
      this.moveX = 0;
      this.moveY = 0;
      this.prevMag = rawMag;
      this.emitState();
      return;
    }

    // Smooth rescale outside deadzone (0.16..1 -> 0..1)
    const scaledMag = Math.min(1, (rawMag - STICK_DEADZONE) / (1 - STICK_DEADZONE));
    const nx = Math.cos(angle) * scaledMag;
    const ny = Math.sin(angle) * scaledMag;

    // Detect quick snap-to-edge flicks for Smash Attacks
    if (
      rawMag >= FLICK_THRESHOLD &&
      this.prevMag < FLICK_THRESHOLD &&
      now - this.lastNeutralAt <= FLICK_WINDOW_MS
    ) {
      if (Math.abs(nx) >= Math.abs(ny)) {
        this.smashFlickX = nx > 0 ? 1 : -1;
        this.smashFlickY = 0;
      } else {
        this.smashFlickX = 0;
        this.smashFlickY = ny > 0 ? 1 : -1;
      }
      this.scheduleFlickClear();
    }

    this.moveX = nx;
    this.moveY = ny;
    this.prevMag = rawMag;
    this.emitState();
  }

  private scheduleFlickClear(): void {
    if (this.flickClearTimer !== null) {
      window.clearTimeout(this.flickClearTimer);
    }
    this.flickClearTimer = window.setTimeout(() => {
      this.flickClearTimer = null;
      if (this.smashFlickX !== 0 || this.smashFlickY !== 0) {
        this.smashFlickX = 0;
        this.smashFlickY = 0;
        this.emitState();
      }
    }, FLICK_HOLD_MS);
  }

  private releaseStick(): void {
    this.stickPointerId = null;
    this.moveX = 0;
    this.moveY = 0;
    this.prevMag = 0;
    this.smashFlickX = 0;
    this.smashFlickY = 0;
    if (this.flickClearTimer !== null) {
      window.clearTimeout(this.flickClearTimer);
      this.flickClearTimer = null;
    }
    this.stickNub.style.transform = 'translate3d(0, 0, 0)';
    this.stickZone.classList.remove('is-active');
    this.emitState();
  }

  private isKindHeld(kind: ButtonKind): boolean {
    for (const held of this.buttonPointers.values()) {
      if (held === kind) return true;
    }
    return false;
  }

  private refreshButtonVisuals(): void {
    this.buttonEls.forEach((btn, kind) => {
      btn.classList.toggle('is-pressed', this.isKindHeld(kind));
    });
  }

  private emitState(): void {
    const finalSmashHeld = this.isKindHeld('final_smash');
    const attack = this.isKindHeld('attack');
    const special = this.isKindHeld('special') || finalSmashHeld;
    const jump = this.isKindHeld('jump');
    const shield = this.isKindHeld('shield');
    const grab = this.isKindHeld('grab');

    // Dedicated Final Smash button forces neutral direction + special
    // so the player reliably triggers their Final Smash even while moving!
    const outMoveX = finalSmashHeld ? 0 : this.moveX;
    const outMoveY = finalSmashHeld ? 0 : this.moveY;

    this.onInputChange({
      moveX: outMoveX,
      moveY: outMoveY,
      attack,
      special,
      jump,
      shield,
      grab,
      smashFlickX: finalSmashHeld ? 0 : this.smashFlickX,
      smashFlickY: finalSmashHeld ? 0 : this.smashFlickY,
    });
  }

  private resetAllInputs(): void {
    this.stickPointerId = null;
    this.moveX = 0;
    this.moveY = 0;
    this.prevMag = 0;
    this.smashFlickX = 0;
    this.smashFlickY = 0;
    if (this.flickClearTimer !== null) {
      window.clearTimeout(this.flickClearTimer);
      this.flickClearTimer = null;
    }
    this.stickNub.style.transform = 'translate3d(0, 0, 0)';
    this.stickZone.classList.remove('is-active');
    this.buttonPointers.clear();
    this.refreshButtonVisuals();

    this.onInputChange({
      moveX: 0,
      moveY: 0,
      attack: false,
      special: false,
      jump: false,
      shield: false,
      grab: false,
      smashFlickX: 0,
      smashFlickY: 0,
    });
  }

  // Expose pause callback trigger if invoked externally
  public triggerPause(): void {
    this.onPause();
  }
}

// ============================================================================
// SUPER MARIO BROS. BRAWL — MAIN APPLICATION BOOTSTRAP & 60HZ GAME LOOP
// ============================================================================

import './style.css';
import { InputManager } from './game/input';
import {
  createGameWorld,
  resetTrainingDamage,
  stepGameWorld,
  triggerTrainingSmashBall,
} from './game/engine';
import { SoundEngine } from './game/audio';
import { VFXSystem } from './game/vfx';
import { preloadPortraits } from './game/portraits';
import { BrawlRenderer } from './game/renderer';
import { TouchControls } from './ui/touchControls';
import { ScreensController, type TouchPreference } from './ui/screens';
import type { GameWorld, MatchConfig, ScreenState } from './game/types';

const FIXED_DT_MS = 1000 / 60;
const MAX_FRAME_DELTA_MS = 100;
const MAX_SUBSTEPS = 4;

function bootstrap(): void {
  const canvas = document.getElementById('game-canvas') as HTMLCanvasElement;
  const touchMount = document.getElementById('touch-controls-mount') as HTMLElement;

  const inputManager = new InputManager();
  inputManager.attach();

  const sound = new SoundEngine();
  const vfx = new VFXSystem();
  const renderer = new BrawlRenderer(canvas);

  let world: GameWorld | null = null;
  let lastMatchConfig: MatchConfig | null = null;
  let rafId: number | null = null;
  let lastFrameTime = 0;
  let accumulator = 0;
  let audioUnlocked = false;
  let currentBgmTrack: 'menu' | 'battle' | 'results' | null = null;
  let touchPref: TouchPreference = 'auto';

  const isTouchActive = (): boolean => {
    if (touchPref === 'on') return true;
    if (touchPref === 'off') return false;
    return inputManager.isTouchDevice();
  };

  const syncBgmForScreen = (screen: ScreenState): void => {
    const desired: 'menu' | 'battle' | 'results' =
      screen === 'battle' ? 'battle' : screen === 'results' ? 'results' : 'menu';
    if (!audioUnlocked) {
      currentBgmTrack = desired;
      return;
    }
    if (currentBgmTrack !== desired) {
      currentBgmTrack = desired;
      sound.startBGM(desired);
    }
  };

  const unlockAudioOnce = (): void => {
    if (audioUnlocked) return;
    audioUnlocked = true;
    sound.unlock();
    const target = currentBgmTrack ?? 'menu';
    sound.startBGM(target);
  };

  window.addEventListener('pointerdown', unlockAudioOnce, { passive: true });
  window.addEventListener('keydown', unlockAudioOnce, { passive: true });

  const stopBattleLoop = (): void => {
    if (rafId !== null) {
      window.cancelAnimationFrame(rafId);
      rafId = null;
    }
    accumulator = 0;
  };

  const pauseMatch = (): void => {
    if (!world || world.matchOver || screens.getCurrentScreen() !== 'battle') return;
    world.paused = true;
    touchControls.setVisible(false);
    screens.openPauseDialog(world);
  };

  const resumeMatch = (): void => {
    if (!world || screens.getCurrentScreen() !== 'battle') return;
    world.paused = false;
    // Flush any queued Escape/Start press so closing the modal doesn't re-pause
    inputManager.beginFrame();
    inputManager.consumePausePressed();
    lastFrameTime = performance.now();
    accumulator = 0;
    touchControls.setVisible(isTouchActive());
    screens.syncTouchButtons();
  };

  const touchControls = new TouchControls(
    touchMount,
    (state) => {
      inputManager.setTouchState(state);
    },
    () => {
      pauseMatch();
    }
  );

  const startMatch = (config: MatchConfig): void => {
    stopBattleLoop();
    lastMatchConfig = config;

    const hasP2 = config.slots.some((s) => s.control === 'P2');
    inputManager.setTwoPlayerMode(hasP2);

    vfx.clear();
    world = createGameWorld(config);

    screens.showScreen('battle');
    renderer.resize();
    screens.initBattleHud(world);

    touchControls.setFinalSmashReady(false);
    touchControls.setVisible(isTouchActive());
    screens.syncTouchButtons();

    // Flush stale pause inputs before battle starts
    inputManager.beginFrame();
    inputManager.consumePausePressed();

    lastFrameTime = performance.now();
    accumulator = 0;
    rafId = window.requestAnimationFrame(battleTick);
  };

  const battleTick = (now: number): void => {
    if (!world || screens.getCurrentScreen() !== 'battle') {
      rafId = null;
      return;
    }

    const delta = Math.min(MAX_FRAME_DELTA_MS, Math.max(0, now - lastFrameTime));
    lastFrameTime = now;

    const isPaused = document.hidden || world.paused || screens.isAnyDialogOpen();

    if (!isPaused) {
      accumulator += delta;
      let steps = 0;

      while (accumulator >= FIXED_DT_MS && steps < MAX_SUBSTEPS) {
        inputManager.beginFrame();

        if (!world.matchOver && inputManager.consumePausePressed()) {
          pauseMatch();
          break;
        }

        stepGameWorld(world, inputManager);

        if (world.events.length > 0) {
          vfx.ingestEvents(world.events, world);
          sound.processEvents(world.events);
          world.events.length = 0;
        }

        vfx.update(world);

        accumulator -= FIXED_DT_MS;
        steps++;

        if (world.matchOver && world.stats && world.matchEndTimer <= 0) {
          const finalStats = world.stats;
          stopBattleLoop();
          touchControls.setVisible(false);
          touchControls.setFinalSmashReady(false);
          screens.showResults(finalStats);
          return;
        }
      }
    }

    renderer.render(world, vfx);
    screens.updateBattleHud(world);

    const p1Fighter =
      world.fighters.find((f) => f.slot.control === 'P1') ?? world.fighters[0];
    touchControls.setFinalSmashReady(Boolean(p1Fighter && p1Fighter.hasFinalSmash));

    rafId = window.requestAnimationFrame(battleTick);
  };

  const screens = new ScreensController({
    onPlaySfx: (kind) => {
      unlockAudioOnce();
      sound.playUISfx(kind);
    },
    onScreenChange: (screen) => {
      if (screen !== 'battle') {
        stopBattleLoop();
        touchControls.setVisible(false);
        touchControls.setFinalSmashReady(false);
        if (screen !== 'results') {
          world = null;
          vfx.clear();
        }
      }
      syncBgmForScreen(screen);
    },
    onStartMatch: (config) => {
      startMatch(config);
    },
    onToggleMute: () => {
      unlockAudioOnce();
      const nextMuted = !sound.isMuted();
      sound.setMuted(nextMuted);
      return nextMuted;
    },
    onTouchPrefChange: (pref) => {
      touchPref = pref;
      const inBattleUnpaused =
        screens.getCurrentScreen() === 'battle' &&
        world !== null &&
        !world.paused &&
        !screens.isAnyDialogOpen();
      touchControls.setVisible(inBattleUnpaused && isTouchActive());
    },
    onPauseRequest: () => {
      pauseMatch();
    },
    onResumeRequest: () => {
      resumeMatch();
    },
    onRematchRequest: () => {
      const cfg = lastMatchConfig ?? screens.getMatchConfig();
      startMatch(cfg);
    },
    onToggleHitboxes: () => {
      if (!world) return false;
      world.showHitboxes = !world.showHitboxes;
      return world.showHitboxes;
    },
    onTrainingSmashBall: () => {
      if (!world) return;
      triggerTrainingSmashBall(world);
    },
    onTrainingResetDamage: () => {
      if (!world) return;
      resetTrainingDamage(world);
    },
    isMuted: () => sound.isMuted(),
    isTouchActive,
  });

  // Auto-pause when tab is backgrounded during battle
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && screens.getCurrentScreen() === 'battle' && world && !world.matchOver) {
      pauseMatch();
    }
  });

  // Sync --vvh to real visible viewport height (fixes iPhone Safari bottom bar & laptop short viewports)
  const syncViewportHeight = (): void => {
    const vv = window.visualViewport;
    const h = Math.round(vv ? vv.height : window.innerHeight);
    if (h > 0) {
      document.documentElement.style.setProperty('--vvh', `${h}px`);
    }
  };
  syncViewportHeight();

  // Keep renderer crisp across laptop resizes & iPhone orientation / toolbar switches
  let resizeQueued = false;
  const scheduleResize = (): void => {
    syncViewportHeight();
    if (resizeQueued) return;
    resizeQueued = true;
    window.requestAnimationFrame(() => {
      resizeQueued = false;
      syncViewportHeight();
      renderer.resize();
      screens.syncTouchButtons();
    });
  };
  window.addEventListener('resize', scheduleResize);
  window.addEventListener('orientationchange', scheduleResize);
  window.visualViewport?.addEventListener('resize', scheduleResize);
  window.visualViewport?.addEventListener('scroll', scheduleResize);

  // Menu keyboard shortcuts (Enter/Space on Title & VS, Escape to back out of CSS/Stage)
  window.addEventListener('keydown', (e) => {
    if (screens.isAnyDialogOpen()) return;

    const screen = screens.getCurrentScreen();
    const targetTag = (e.target as HTMLElement | null)?.tagName;
    const isInteractiveFocus =
      targetTag === 'BUTTON' || targetTag === 'INPUT' || targetTag === 'SELECT';

    if (screen === 'title' && (e.key === 'Enter' || e.key === ' ') && !isInteractiveFocus) {
      e.preventDefault();
      unlockAudioOnce();
      sound.playUISfx('confirm');
      screens.applyModePresetAndOpenCss('1p');
    } else if (screen === 'vs' && (e.key === 'Enter' || e.key === ' ')) {
      e.preventDefault();
      screens.launchBattleNow();
    } else if (screen === 'css' && e.key === 'Escape') {
      e.preventDefault();
      sound.playUISfx('back');
      screens.showScreen('title');
    } else if (screen === 'stage' && e.key === 'Escape') {
      e.preventDefault();
      sound.playUISfx('back');
      screens.showScreen('css');
    }
  });

  // Preload HD portraits and Nano Banana 3 stage artwork non-blockingly
  void Promise.allSettled([preloadPortraits(), renderer.preloadStageImages()]).then(() => {
    screens.refreshPortraits();
  });
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', bootstrap, { once: true });
} else {
  bootstrap();
}

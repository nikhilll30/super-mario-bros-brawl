// ============================================================================
// SUPER MARIO BROS. BRAWL — UI SCREENS, BATTLE HUD & MODAL CONTROLLERS
// ============================================================================

import { FIGHTER_LIST, FIGHTER_ROSTER, PLAYER_SLOT_COLORS } from '../game/roster';
import { STAGE_LIST, STAGES } from '../game/stages';
import { getFighterPortraitUrl } from '../game/portraits';
import type {
  FighterDefinition,
  FighterId,
  GameWorld,
  MatchConfig,
  MatchStats,
  ScreenState,
  SlotConfig,
  SlotControl,
  StageId,
} from '../game/types';

export type GameModePreset = '1p' | '2p' | '4p' | 'training';
export type TouchPreference = 'auto' | 'on' | 'off';

export interface ScreenCallbacks {
  onPlaySfx: (kind: 'hover' | 'confirm' | 'back' | 'select' | 'start') => void;
  onScreenChange: (screen: ScreenState) => void;
  onStartMatch: (config: MatchConfig) => void;
  onToggleMute: () => boolean;
  onTouchPrefChange: (pref: TouchPreference) => void;
  onPauseRequest: () => void;
  onResumeRequest: () => void;
  onRematchRequest: () => void;
  onToggleHitboxes: () => boolean;
  onTrainingSmashBall: () => void;
  onTrainingResetDamage: () => void;
  isMuted: () => boolean;
  isTouchActive: () => boolean;
}

interface HudPlateCache {
  fighterId: number;
  plateEl: HTMLElement;
  pctEl: HTMLElement;
  symEl: HTMLElement;
  stocksEl: HTMLElement;
  lastDamage: number;
  lastStocks: number;
  lastHasFS: boolean;
  lastDamagedTime: number;
  lastKo: boolean;
  shakeTimer: number | null;
}

const TIME_OPTIONS = [120, 180, 300];
const DEFAULT_FIGHTERS: FighterId[] = ['mario', 'bowser', 'peach', 'waluigi'];

function formatClock(seconds: number): string {
  const clamped = Math.max(0, Math.ceil(seconds));
  const mins = Math.floor(clamped / 60);
  const secs = clamped % 60;
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}

function getDamageStyle(pct: number): { color: string; glow: string } {
  if (pct < 40) {
    return { color: '#f8fafc', glow: 'transparent' };
  }
  if (pct < 80) {
    return { color: '#fde07a', glow: 'rgba(245, 185, 66, 0.35)' };
  }
  if (pct < 120) {
    return { color: '#fb923c', glow: 'rgba(249, 115, 22, 0.45)' };
  }
  if (pct < 170) {
    return { color: '#ef4444', glow: 'rgba(239, 68, 68, 0.55)' };
  }
  return { color: '#dc2626', glow: 'rgba(220, 38, 38, 0.85)' };
}

function createInitialConfig(): MatchConfig {
  const slots: SlotConfig[] = [0, 1, 2, 3].map((idx) => ({
    slotIndex: idx,
    control: idx === 0 ? 'P1' : idx === 1 ? 'CPU' : 'OFF',
    fighterId: DEFAULT_FIGHTERS[idx],
    cpuLevel: idx === 1 ? 5 : 5,
    playerColor: PLAYER_SLOT_COLORS[idx],
    label: idx === 0 ? 'P1' : idx === 1 ? 'CPU 2' : `SLOT ${idx + 1}`,
  }));

  return {
    mode: 'stock',
    stocks: 3,
    timeSeconds: 180,
    itemsEnabled: true,
    stageId: 'battlefield',
    slots,
    trainingMode: false,
  };
}

function slotTagLabel(slot: SlotConfig): string {
  if (slot.control === 'P1') return 'P1';
  if (slot.control === 'P2') return 'P2';
  if (slot.control === 'CPU') return `CPU Lv.${slot.cpuLevel}`;
  return 'OFF';
}

function refreshSlotLabels(slots: SlotConfig[]): void {
  for (const slot of slots) {
    if (slot.control === 'P1') slot.label = 'P1';
    else if (slot.control === 'P2') slot.label = 'P2';
    else if (slot.control === 'CPU') slot.label = `CPU ${slot.slotIndex + 1}`;
    else slot.label = `OFF`;
  }
}

export class ScreensController {
  private readonly callbacks: ScreenCallbacks;

  private currentScreen: ScreenState = 'title';
  private activePreset: GameModePreset = '1p';
  private config: MatchConfig = createInitialConfig();
  private selectedSlotIndex = 0;
  private previewFighterId: FighterId = 'mario';
  private touchPref: TouchPreference = 'auto';
  private vsTimer: number | null = null;
  private suppressPauseCloseCallback = false;

  // Screen elements
  private appEl: HTMLElement;
  private screenEls: Record<ScreenState, HTMLElement>;

  // CSS elements
  private cssModeBadge: HTMLElement;
  private ruleModeVal: HTMLElement;
  private ruleLimitVal: HTMLElement;
  private btnRuleItems: HTMLButtonElement;
  private ruleItemsVal: HTMLElement;
  private ruleTouchVal: HTMLElement;
  private cssActiveSlotPill: HTMLElement;
  private rosterGrid: HTMLElement;
  private fighterDetailPanel: HTMLElement;
  private slotBar: HTMLElement;

  // Stage elements
  private stageRulesetSummary: HTMLElement;
  private stageGrid: HTMLElement;
  private stageSelectedInfo: HTMLElement;

  // VS elements
  private vsPanels: HTMLElement;
  private vsStageSub: HTMLElement;
  private vsStageTitle: HTMLElement;

  // Battle HUD elements
  private battleScreen: HTMLElement;
  private trainingToolbar: HTMLElement;
  private btnTrainHitbox: HTMLButtonElement;
  private hudTimerEl: HTMLElement;
  private btnHudMute: HTMLButtonElement;
  private btnHudTouch: HTMLButtonElement;
  private hudPlatesEl: HTMLElement;
  private plateCaches: HudPlateCache[] = [];
  private lastTimerText = '';
  private lastTimerUrgent = false;

  // Results elements
  private resultsKicker: HTMLElement;
  private resultsHeadline: HTMLElement;
  private resultsWinnerImg: HTMLImageElement;
  private resultsWinnerTag: HTMLElement;
  private resultsWinnerName: HTMLElement;
  private resultsWinnerTitle: HTMLElement;
  private resultsTbody: HTMLElement;

  // Dialogs
  private pauseDialog: HTMLDialogElement;
  private controlsDialog: HTMLDialogElement;
  private pauseMuteBtn: HTMLButtonElement;
  private pauseMuteState: HTMLElement;
  private pauseTouchBtn: HTMLButtonElement;
  private pauseTouchState: HTMLElement;
  private pauseHitboxBtn: HTMLButtonElement;
  private pauseHitboxState: HTMLElement;
  private pauseTrainingSection: HTMLElement;

  constructor(callbacks: ScreenCallbacks) {
    this.callbacks = callbacks;

    this.appEl = document.getElementById('app') as HTMLElement;
    this.screenEls = {
      title: document.getElementById('title-screen') as HTMLElement,
      css: document.getElementById('css-screen') as HTMLElement,
      stage: document.getElementById('stage-screen') as HTMLElement,
      vs: document.getElementById('vs-screen') as HTMLElement,
      battle: document.getElementById('battle-screen') as HTMLElement,
      results: document.getElementById('results-screen') as HTMLElement,
    };

    this.cssModeBadge = document.getElementById('css-mode-badge') as HTMLElement;
    this.ruleModeVal = document.getElementById('rule-mode-val') as HTMLElement;
    this.ruleLimitVal = document.getElementById('rule-limit-val') as HTMLElement;
    this.btnRuleItems = document.getElementById('btn-rule-items') as HTMLButtonElement;
    this.ruleItemsVal = document.getElementById('rule-items-val') as HTMLElement;
    this.ruleTouchVal = document.getElementById('rule-touch-val') as HTMLElement;
    this.cssActiveSlotPill = document.getElementById('css-active-slot-pill') as HTMLElement;
    this.rosterGrid = document.getElementById('roster-grid') as HTMLElement;
    this.fighterDetailPanel = document.getElementById('fighter-detail-panel') as HTMLElement;
    this.slotBar = document.getElementById('slot-bar') as HTMLElement;

    this.stageRulesetSummary = document.getElementById('stage-ruleset-summary') as HTMLElement;
    this.stageGrid = document.getElementById('stage-grid') as HTMLElement;
    this.stageSelectedInfo = document.getElementById('stage-selected-info') as HTMLElement;

    this.vsPanels = document.getElementById('vs-panels') as HTMLElement;
    this.vsStageSub = document.getElementById('vs-stage-sub') as HTMLElement;
    this.vsStageTitle = document.getElementById('vs-stage-title') as HTMLElement;

    this.battleScreen = this.screenEls.battle;
    this.trainingToolbar = document.getElementById('training-toolbar') as HTMLElement;
    this.btnTrainHitbox = document.getElementById('btn-train-hitbox') as HTMLButtonElement;
    this.hudTimerEl = document.getElementById('hud-timer') as HTMLElement;
    this.btnHudMute = document.getElementById('btn-hud-mute') as HTMLButtonElement;
    this.btnHudTouch = document.getElementById('btn-hud-touch') as HTMLButtonElement;
    this.hudPlatesEl = document.getElementById('hud-plates') as HTMLElement;

    this.resultsKicker = document.getElementById('results-kicker') as HTMLElement;
    this.resultsHeadline = document.getElementById('results-headline') as HTMLElement;
    this.resultsWinnerImg = document.getElementById('results-winner-img') as HTMLImageElement;
    this.resultsWinnerTag = document.getElementById('results-winner-tag') as HTMLElement;
    this.resultsWinnerName = document.getElementById('results-winner-name') as HTMLElement;
    this.resultsWinnerTitle = document.getElementById('results-winner-title') as HTMLElement;
    this.resultsTbody = document.getElementById('results-tbody') as HTMLElement;

    this.pauseDialog = document.getElementById('pause-dialog') as HTMLDialogElement;
    this.controlsDialog = document.getElementById('controls-dialog') as HTMLDialogElement;
    this.pauseMuteBtn = document.getElementById('btn-pause-mute') as HTMLButtonElement;
    this.pauseMuteState = document.getElementById('pause-mute-state') as HTMLElement;
    this.pauseTouchBtn = document.getElementById('btn-pause-touch') as HTMLButtonElement;
    this.pauseTouchState = document.getElementById('pause-touch-state') as HTMLElement;
    this.pauseHitboxBtn = document.getElementById('btn-pause-hitbox') as HTMLButtonElement;
    this.pauseHitboxState = document.getElementById('pause-hitbox-state') as HTMLElement;
    this.pauseTrainingSection = document.getElementById('pause-training-section') as HTMLElement;

    this.bindTitleEvents();
    this.bindCssEvents();
    this.bindStageEvents();
    this.bindVsEvents();
    this.bindBattleHudEvents();
    this.bindResultsEvents();
    this.bindDialogEvents();

    this.renderCss();
    this.renderStageSelect();
    this.syncAudioButtons();
    this.syncTouchButtons();
  }

  // ==========================================================================
  // PUBLIC API
  // ==========================================================================

  public getCurrentScreen(): ScreenState {
    return this.currentScreen;
  }

  public getMatchConfig(): MatchConfig {
    return this.cloneConfig();
  }

  public getTouchPref(): TouchPreference {
    return this.touchPref;
  }

  public isAnyDialogOpen(): boolean {
    return this.pauseDialog.open || this.controlsDialog.open;
  }

  public isPauseDialogOpen(): boolean {
    return this.pauseDialog.open;
  }

  public showScreen(screen: ScreenState): void {
    if (this.vsTimer !== null) {
      window.clearTimeout(this.vsTimer);
      this.vsTimer = null;
    }

    this.currentScreen = screen;
    this.appEl.dataset.screen = screen;

    (Object.keys(this.screenEls) as ScreenState[]).forEach((key) => {
      const active = key === screen;
      this.screenEls[key].hidden = !active;
      this.screenEls[key].classList.toggle('is-active', active);
    });

    if (screen === 'css') {
      this.renderCss();
    } else if (screen === 'stage') {
      this.renderStageSelect();
    } else if (screen === 'vs') {
      this.renderVsSplash();
    }

    window.scrollTo(0, 0);
    this.callbacks.onScreenChange(screen);
  }

  public applyModePresetAndOpenCss(preset: GameModePreset): void {
    this.activePreset = preset;
    this.config.trainingMode = preset === 'training';

    if (preset === '1p') {
      this.config.mode = 'stock';
      this.config.stocks = 3;
      this.config.itemsEnabled = true;
      this.setSlotControls(['P1', 'CPU', 'OFF', 'OFF'], ['mario', 'bowser', 'peach', 'waluigi'], [5, 5, 5, 5]);
    } else if (preset === '2p') {
      this.config.mode = 'stock';
      this.config.stocks = 3;
      this.config.itemsEnabled = true;
      this.setSlotControls(['P1', 'P2', 'OFF', 'OFF'], ['mario', 'luigi', 'bowser', 'peach'], [5, 5, 5, 5]);
    } else if (preset === '4p') {
      this.config.mode = 'stock';
      this.config.stocks = 3;
      this.config.itemsEnabled = true;
      this.setSlotControls(['P1', 'CPU', 'CPU', 'CPU'], ['mario', 'bowser', 'peach', 'waluigi'], [5, 5, 5, 6]);
    } else {
      this.config.mode = 'time';
      this.config.stocks = 99;
      this.config.timeSeconds = 300;
      this.config.itemsEnabled = false;
      this.setSlotControls(['P1', 'CPU', 'OFF', 'OFF'], ['mario', 'bowser', 'peach', 'waluigi'], [1, 1, 1, 1]);
    }

    this.selectedSlotIndex = 0;
    this.previewFighterId = this.config.slots[0].fighterId;
    this.showScreen('css');
  }

  public refreshPortraits(): void {
    if (this.currentScreen === 'css') {
      this.renderCss();
    } else if (this.currentScreen === 'vs') {
      this.renderVsSplash();
    }
  }

  public openPauseDialog(world: GameWorld): void {
    if (this.pauseDialog.open) return;
    this.pauseTrainingSection.hidden = !world.config.trainingMode;
    this.syncAudioButtons();
    this.syncTouchButtons();
    this.syncHitboxButtons(world.showHitboxes);
    this.pauseDialog.showModal();
  }

  public closePauseDialog(suppressCallback = false): void {
    if (!this.pauseDialog.open) return;
    this.suppressPauseCloseCallback = suppressCallback;
    this.pauseDialog.close('resume');
  }

  public openControlsDialog(initialTab?: '1p' | '2p' | 'touch' | 'gamepad'): void {
    if (initialTab) {
      this.selectControlsTab(initialTab);
    } else if (this.callbacks.isTouchActive()) {
      this.selectControlsTab('touch');
    } else if (this.config.slots.some((s) => s.control === 'P2')) {
      this.selectControlsTab('2p');
    } else {
      this.selectControlsTab('1p');
    }

    if (!this.controlsDialog.open) {
      this.controlsDialog.showModal();
    }
  }

  public syncAudioButtons(): void {
    const muted = this.callbacks.isMuted();
    document.querySelectorAll<HTMLElement>('[data-audio-icon]').forEach((el) => {
      el.textContent = muted ? '🔇' : '🔊';
    });
    document.querySelectorAll<HTMLElement>('[data-audio-label]').forEach((el) => {
      el.textContent = muted ? 'SFX OFF' : 'SFX ON';
    });
    this.btnHudMute.setAttribute('aria-pressed', String(muted));
    this.pauseMuteBtn.setAttribute('aria-pressed', String(!muted));
    this.pauseMuteState.textContent = muted ? 'MUTED' : 'ON';
  }

  public syncTouchButtons(): void {
    const active = this.callbacks.isTouchActive();
    const label = this.touchPref.toUpperCase();
    this.ruleTouchVal.textContent = label;
    this.pauseTouchState.textContent = label;
    this.pauseTouchBtn.setAttribute('aria-pressed', String(active));
    this.btnHudTouch.setAttribute('aria-pressed', String(active));
    this.battleScreen.classList.toggle('has-touch-controls', active);
  }

  public syncHitboxButtons(enabled: boolean): void {
    this.btnTrainHitbox.setAttribute('aria-pressed', String(enabled));
    this.pauseHitboxBtn.setAttribute('aria-pressed', String(enabled));
    this.pauseHitboxState.textContent = enabled ? 'ON' : 'OFF';
  }

  // ==========================================================================
  // BATTLE HUD MANAGEMENT (HIGH-PERFORMANCE DIFFING)
  // ==========================================================================

  public initBattleHud(world: GameWorld): void {
    // Clear any pending shake timers
    for (const c of this.plateCaches) {
      if (c.shakeTimer !== null) window.clearTimeout(c.shakeTimer);
    }
    this.plateCaches = [];
    this.hudPlatesEl.innerHTML = '';
    this.lastTimerText = '';
    this.lastTimerUrgent = false;

    this.trainingToolbar.hidden = !world.config.trainingMode;
    this.syncHitboxButtons(world.showHitboxes);
    this.syncTouchButtons();
    this.syncAudioButtons();

    for (const fighter of world.fighters) {
      const plate = document.createElement('div');
      plate.className = 'damage-plate';
      plate.style.setProperty('--slot-color', fighter.slot.playerColor);

      const portraitUrl = getFighterPortraitUrl(fighter.def.id);
      const tag = fighter.slot.control === 'CPU' ? 'CPU' : fighter.slot.control;

      plate.innerHTML = `
        <span class="damage-plate__fs-badge">★ FINAL SMASH</span>
        <div class="damage-plate__portrait-wrap">
          <img class="damage-plate__portrait" src="${portraitUrl}" alt="${fighter.def.name}" />
          <span class="damage-plate__tag">${tag}</span>
        </div>
        <div class="damage-plate__body">
          <div class="damage-plate__top">
            <span class="damage-plate__name">${fighter.def.name}</span>
            <div class="damage-plate__stocks" aria-label="Stocks"></div>
          </div>
          <div class="damage-plate__pct-row">
            <span class="damage-plate__pct">0</span>
            <span class="damage-plate__sym">%</span>
          </div>
        </div>
      `;

      this.hudPlatesEl.appendChild(plate);

      const cache: HudPlateCache = {
        fighterId: fighter.id,
        plateEl: plate,
        pctEl: plate.querySelector('.damage-plate__pct') as HTMLElement,
        symEl: plate.querySelector('.damage-plate__sym') as HTMLElement,
        stocksEl: plate.querySelector('.damage-plate__stocks') as HTMLElement,
        lastDamage: -1,
        lastStocks: -1,
        lastHasFS: false,
        lastDamagedTime: fighter.lastDamagedTime,
        lastKo: false,
        shakeTimer: null,
      };
      this.plateCaches.push(cache);
    }

    this.updateBattleHud(world);
  }

  public updateBattleHud(world: GameWorld): void {
    // 1. Update Timer only when text changes
    const timerText = world.config.trainingMode
      ? '∞ LAB'
      : formatClock(world.timeRemaining);
    const isUrgent = !world.config.trainingMode && world.timeRemaining <= 15 && world.timeRemaining > 0;

    if (timerText !== this.lastTimerText) {
      this.lastTimerText = timerText;
      this.hudTimerEl.textContent = timerText;
    }
    if (isUrgent !== this.lastTimerUrgent) {
      this.lastTimerUrgent = isUrgent;
      this.hudTimerEl.classList.toggle('is-urgent', isUrgent);
    }

    // 2. Update each damage plate only on changed values
    for (let i = 0; i < this.plateCaches.length; i++) {
      const cache = this.plateCaches[i];
      const fighter = world.fighters[i];
      if (!fighter) continue;

      const roundedDmg = Math.min(999, Math.max(0, Math.round(fighter.damage)));
      if (roundedDmg !== cache.lastDamage) {
        cache.lastDamage = roundedDmg;
        cache.pctEl.textContent = String(roundedDmg);
        const { color, glow } = getDamageStyle(roundedDmg);
        cache.plateEl.style.setProperty('--dmg-color', color);
        cache.plateEl.style.setProperty('--dmg-glow', glow);
      }

      if (fighter.lastDamagedTime !== cache.lastDamagedTime && fighter.lastDamagedTime > 0) {
        cache.lastDamagedTime = fighter.lastDamagedTime;
        cache.plateEl.classList.remove('is-damaged');
        // Force animation restart cleanly without layout thrash across sibling elements
        void cache.plateEl.offsetWidth;
        cache.plateEl.classList.add('is-damaged');
        if (cache.shakeTimer !== null) window.clearTimeout(cache.shakeTimer);
        cache.shakeTimer = window.setTimeout(() => {
          cache.plateEl.classList.remove('is-damaged');
          cache.shakeTimer = null;
        }, 280);
      }

      const stocksVal = world.config.trainingMode
        ? -99
        : world.config.mode === 'time'
          ? fighter.kos
          : fighter.stocks;

      if (stocksVal !== cache.lastStocks) {
        cache.lastStocks = stocksVal;
        if (world.config.trainingMode) {
          cache.stocksEl.innerHTML = `<span class="stock-pip--infinite">∞</span>`;
        } else if (world.config.mode === 'time') {
          cache.stocksEl.innerHTML = `<span class="stock-pip--infinite">KO ${fighter.kos}</span>`;
        } else {
          const pips = Math.max(0, Math.min(5, fighter.stocks));
          let html = '';
          for (let s = 0; s < pips; s++) {
            html += `<span class="stock-pip" aria-hidden="true"></span>`;
          }
          cache.stocksEl.innerHTML = html;
        }
      }

      if (fighter.hasFinalSmash !== cache.lastHasFS) {
        cache.lastHasFS = fighter.hasFinalSmash;
        cache.plateEl.classList.toggle('has-final-smash', fighter.hasFinalSmash);
      }

      const isEliminated =
        !world.config.trainingMode && world.config.mode === 'stock' && fighter.stocks <= 0;
      if (isEliminated !== cache.lastKo) {
        cache.lastKo = isEliminated;
        cache.plateEl.classList.toggle('is-ko', isEliminated);
      }
    }
  }

  // ==========================================================================
  // RESULTS SCREEN
  // ==========================================================================

  public showResults(stats: MatchStats): void {
    const top = stats.placements[0];
    const winnerDef = top ? FIGHTER_ROSTER[top.slot.fighterId] : FIGHTER_ROSTER.mario;

    this.resultsKicker.textContent = stats.isDraw
      ? 'SUDDEN STALEMATE'
      : `${STAGES[this.config.stageId].name} · ${formatClock(stats.durationSeconds)}`;
    this.resultsHeadline.textContent = stats.isDraw ? 'DRAW GAME!' : 'VICTORY!';

    this.resultsWinnerImg.src = getFighterPortraitUrl(winnerDef.id);
    this.resultsWinnerImg.alt = winnerDef.name;
    this.resultsWinnerTag.textContent = top ? slotTagLabel(top.slot) : 'P1';
    this.resultsWinnerTag.style.setProperty(
      '--winner-slot-color',
      top ? top.slot.playerColor : PLAYER_SLOT_COLORS[0]
    );
    this.resultsWinnerName.textContent = winnerDef.name;
    this.resultsWinnerTitle.textContent = winnerDef.title;

    this.resultsTbody.innerHTML = stats.placements
      .map((row, idx) => {
        const def = FIGHTER_ROSTER[row.slot.fighterId];
        const portrait = getFighterPortraitUrl(def.id);
        const rankLabel = idx === 0 ? '1ST' : idx === 1 ? '2ND' : idx === 2 ? '3RD' : `${idx + 1}TH`;
        return `
          <tr class="${idx === 0 && !stats.isDraw ? 'is-winner' : ''}">
            <td class="res-rank">${rankLabel}</td>
            <td>
              <div class="res-fighter-cell" style="--row-color: ${row.slot.playerColor}">
                <img class="res-fighter-thumb" src="${portrait}" alt="${def.name}" />
                <div class="res-fighter-name">
                  <strong>${def.name}</strong>
                  <small>${slotTagLabel(row.slot)}</small>
                </div>
              </div>
            </td>
            <td>${row.kos}</td>
            <td>${row.falls}</td>
            <td>${Math.round(row.damageDealt)}%</td>
            <td>${Math.round(row.maxLaunchSpeed * 10)} km/h</td>
            <td>${row.finalSmashesUsed}</td>
          </tr>
        `;
      })
      .join('');

    this.showScreen('results');
  }

  // ==========================================================================
  // PRIVATE RENDERERS (CSS, STAGE, VS)
  // ==========================================================================

  private renderCss(): void {
    const modeNames: Record<GameModePreset, string> = {
      '1p': '1P BRAWL',
      '2p': '2P VERSUS',
      '4p': '4P CHAOS',
      training: 'TRAINING LAB',
    };
    this.cssModeBadge.textContent = modeNames[this.activePreset];

    // Ruleset bar
    this.ruleModeVal.textContent = this.config.trainingMode
      ? 'TRAINING'
      : this.config.mode.toUpperCase();
    this.ruleLimitVal.textContent = this.config.trainingMode
      ? '∞ FREE'
      : this.config.mode === 'stock'
        ? `${this.config.stocks} STOCK`
        : formatClock(this.config.timeSeconds);

    this.btnRuleItems.classList.toggle('is-on', this.config.itemsEnabled);
    this.btnRuleItems.setAttribute('aria-pressed', String(this.config.itemsEnabled));
    this.ruleItemsVal.textContent = this.config.itemsEnabled ? 'ON' : 'OFF';
    this.ruleTouchVal.textContent = this.touchPref.toUpperCase();

    // Ensure selectedSlotIndex points to an active slot if possible
    const activeSlot = this.config.slots[this.selectedSlotIndex] ?? this.config.slots[0];
    this.cssActiveSlotPill.textContent = `SLOT ${activeSlot.slotIndex + 1} · ${slotTagLabel(activeSlot)}`;
    this.cssActiveSlotPill.style.setProperty('--slot-color', activeSlot.playerColor);

    // Render 6-fighter portrait grid
    this.rosterGrid.innerHTML = FIGHTER_LIST.map((fighter) => {
      const holders = this.config.slots.filter(
        (s) => s.control !== 'OFF' && s.fighterId === fighter.id
      );
      const isSelected = activeSlot.fighterId === fighter.id;
      const portrait = getFighterPortraitUrl(fighter.id);

      const chipsHtml = holders
        .map(
          (s) =>
            `<span class="slot-chip" style="--chip-color: ${s.playerColor}">${
              s.control === 'CPU' ? `C${s.slotIndex + 1}` : s.control
            }</span>`
        )
        .join('');

      return `
        <button
          type="button"
          class="fighter-card ${isSelected ? 'is-selected' : ''}"
          style="--fighter-accent: ${fighter.accentColor}"
          data-fighter-id="${fighter.id}"
          role="option"
          aria-selected="${isSelected}"
        >
          <img class="fighter-card__img" src="${portrait}" alt="${fighter.name}" decoding="async" />
          <div class="fighter-card__scrim" aria-hidden="true"></div>
          <span class="fighter-card__emblem" aria-hidden="true">${fighter.emblem}</span>
          <div class="fighter-card__chips">${chipsHtml}</div>
          <div class="fighter-card__footer">
            <span class="fighter-card__name">${fighter.name}</span>
            <span class="fighter-card__role">${fighter.title}</span>
          </div>
        </button>
      `;
    }).join('');

    // Render Fighter Details panel
    const detailFighter = FIGHTER_ROSTER[this.previewFighterId] ?? FIGHTER_ROSTER[activeSlot.fighterId];
    this.renderFighterDetail(detailFighter);

    // Render 4-slot bar
    this.slotBar.innerHTML = this.config.slots
      .map((slot) => {
        const def = FIGHTER_ROSTER[slot.fighterId];
        const isOff = slot.control === 'OFF';
        const isActive = slot.slotIndex === this.selectedSlotIndex;
        const portrait = getFighterPortraitUrl(def.id);

        return `
          <div
            class="slot-card ${isOff ? 'is-off' : ''} ${isActive ? 'is-active' : ''}"
            style="--slot-color: ${slot.playerColor}"
            data-slot-select="${slot.slotIndex}"
            tabindex="0"
            role="button"
            aria-label="Slot ${slot.slotIndex + 1}: ${slotTagLabel(slot)} ${isOff ? '' : def.name}"
          >
            <div class="slot-card__top">
              <button
                type="button"
                class="slot-ctrl-btn"
                data-slot-cycle="${slot.slotIndex}"
                title="Cycle P1 / P2 / CPU / OFF"
              >
                ${slotTagLabel(slot)}
              </button>
              ${
                slot.control === 'CPU'
                  ? `<div class="slot-cpu-lvl">
                      <button type="button" class="cpu-step-btn" data-cpu-dec="${slot.slotIndex}" aria-label="Decrease CPU level">−</button>
                      <span>Lv.${slot.cpuLevel}</span>
                      <button type="button" class="cpu-step-btn" data-cpu-inc="${slot.slotIndex}" aria-label="Increase CPU level">+</button>
                    </div>`
                  : `<span class="slot-card__hint">${isOff ? 'Click badge to join' : 'Tap fighter'}</span>`
              }
            </div>
            <div class="slot-card__fighter">
              ${
                isOff
                  ? `<span class="slot-card__hint">EMPTY SLOT</span>`
                  : `<img class="slot-card__avatar" src="${portrait}" alt="${def.name}" />
                     <span class="slot-card__fname">${def.name}</span>`
              }
            </div>
          </div>
        `;
      })
      .join('');
  }

  private renderFighterDetail(fighter: FighterDefinition): void {
    const portrait = getFighterPortraitUrl(fighter.id);
    const statRow = (label: string, val: number) => `
      <div class="stat-row">
        <div class="stat-row__meta"><span>${label}</span><strong>${val}/10</strong></div>
        <div class="stat-track"><div class="stat-fill" style="inline-size: ${val * 10}%"></div></div>
      </div>
    `;

    this.fighterDetailPanel.style.setProperty('--fighter-accent', fighter.accentColor);
    this.fighterDetailPanel.innerHTML = `
      <div class="fighter-detail__hero">
        <div class="fighter-detail__thumb">
          <img src="${portrait}" alt="${fighter.name}" />
        </div>
        <div>
          <span class="fighter-detail__title">${fighter.title}</span>
          <h3 class="fighter-detail__name">${fighter.name}</h3>
          <p class="fighter-detail__tagline">${fighter.tagline}</p>
        </div>
      </div>

      <div class="stat-bars">
        ${statRow('POWER', fighter.stats.power)}
        ${statRow('SPEED', fighter.stats.speed)}
        ${statRow('WEIGHT', fighter.stats.weight)}
        ${statRow('RECOVERY', fighter.stats.recovery)}
      </div>

      <div class="specials-list">
        <div class="special-item">
          <span class="special-item__key">NEUTRAL B</span>
          <span class="special-item__name">${fighter.specialNames.neutral}</span>
        </div>
        <div class="special-item">
          <span class="special-item__key">SIDE B</span>
          <span class="special-item__name">${fighter.specialNames.side}</span>
        </div>
        <div class="special-item">
          <span class="special-item__key">UP B</span>
          <span class="special-item__name">${fighter.specialNames.up}</span>
        </div>
        <div class="special-item">
          <span class="special-item__key">DOWN B</span>
          <span class="special-item__name">${fighter.specialNames.down}</span>
        </div>
        <div class="special-item special-item--final">
          <span class="special-item__key">★ FINAL SMASH</span>
          <span class="special-item__name">${fighter.specialNames.finalSmash}</span>
        </div>
      </div>
    `;
  }

  private renderStageSelect(): void {
    const activeCount = this.config.slots.filter((s) => s.control !== 'OFF').length;
    const ruleSummary = this.config.trainingMode
      ? `TRAINING LAB · ${activeCount} FIGHTERS`
      : `${this.config.mode === 'stock' ? `${this.config.stocks} STOCK` : formatClock(this.config.timeSeconds)} · ${
          this.config.itemsEnabled ? 'ITEMS ON' : 'ITEMS OFF'
        } · ${activeCount} FIGHTERS`;
    this.stageRulesetSummary.textContent = ruleSummary;

    this.stageGrid.innerHTML = STAGE_LIST.map((stage) => {
      const selected = stage.id === this.config.stageId;
      const gravityBadge =
        stage.gravityScale < 0.95
          ? 'LOW GRAVITY'
          : stage.gravityScale > 1.02
            ? 'HEAVY ARENA'
            : 'CLASSIC TRI-PLAT';
      return `
        <button
          type="button"
          class="stage-card ${selected ? 'is-selected' : ''}"
          data-stage-id="${stage.id}"
          role="radio"
          aria-checked="${selected}"
        >
          <img class="stage-card__img" src="${stage.bgUrl}" alt="${stage.name}" decoding="async" />
          <div class="stage-card__scrim" aria-hidden="true"></div>
          <span class="stage-card__badge">${gravityBadge}</span>
          <div class="stage-card__content">
            <span class="stage-card__sub">${stage.subtitle}</span>
            <h3 class="stage-card__name">${stage.name}</h3>
            <p class="stage-card__desc">${stage.description}</p>
          </div>
        </button>
      `;
    }).join('');

    const currentStage = STAGES[this.config.stageId];
    this.stageSelectedInfo.innerHTML = `
      <strong>${currentStage.name}</strong>
      <span>${currentStage.subtitle} — ${currentStage.platforms.length} Platforms</span>
    `;
  }

  private renderVsSplash(): void {
    const activeSlots = this.config.slots.filter((s) => s.control !== 'OFF');
    const stage = STAGES[this.config.stageId];

    this.vsStageSub.textContent = stage.subtitle.toUpperCase();
    this.vsStageTitle.textContent = stage.name;

    this.vsPanels.innerHTML = activeSlots
      .map((slot, i) => {
        const def = FIGHTER_ROSTER[slot.fighterId];
        const portrait = getFighterPortraitUrl(def.id);
        return `
          <div
            class="vs-panel"
            style="--panel-accent: ${def.accentColor}; --slot-color: ${slot.playerColor}; animation-delay: ${i * 70}ms"
          >
            <img class="vs-panel__img" src="${portrait}" alt="${def.name}" />
            <div class="vs-panel__scrim" aria-hidden="true"></div>
            <div class="vs-panel__meta">
              <span class="vs-panel__tag">${slotTagLabel(slot)}</span>
              <span class="vs-panel__name">${def.name}</span>
            </div>
          </div>
        `;
      })
      .join('');

    this.vsTimer = window.setTimeout(() => {
      this.vsTimer = null;
      this.launchBattleNow();
    }, 1850);
  }

  public launchBattleNow(): void {
    if (this.vsTimer !== null) {
      window.clearTimeout(this.vsTimer);
      this.vsTimer = null;
    }
    this.callbacks.onStartMatch(this.cloneConfig());
  }

  // ==========================================================================
  // EVENT BINDINGS
  // ==========================================================================

  private bindTitleEvents(): void {
    document.querySelectorAll<HTMLButtonElement>('.mode-card[data-mode]').forEach((btn) => {
      btn.addEventListener('pointerenter', () => this.callbacks.onPlaySfx('hover'));
      btn.addEventListener('click', () => {
        this.callbacks.onPlaySfx('confirm');
        const mode = btn.dataset.mode as GameModePreset;
        this.applyModePresetAndOpenCss(mode);
      });
    });

    document.getElementById('btn-title-controls')?.addEventListener('click', () => {
      this.callbacks.onPlaySfx('select');
      this.openControlsDialog();
    });

    document.getElementById('btn-title-audio')?.addEventListener('click', () => {
      this.callbacks.onToggleMute();
      this.syncAudioButtons();
    });
  }

  private bindCssEvents(): void {
    document.getElementById('btn-css-back')?.addEventListener('click', () => {
      this.callbacks.onPlaySfx('back');
      this.showScreen('title');
    });

    document.getElementById('btn-css-controls')?.addEventListener('click', () => {
      this.callbacks.onPlaySfx('select');
      this.openControlsDialog();
    });

    document.getElementById('btn-css-audio')?.addEventListener('click', () => {
      this.callbacks.onToggleMute();
      this.syncAudioButtons();
    });

    document.getElementById('btn-rule-mode')?.addEventListener('click', () => {
      if (this.config.trainingMode) return;
      this.callbacks.onPlaySfx('select');
      this.config.mode = this.config.mode === 'stock' ? 'time' : 'stock';
      this.renderCss();
    });

    document.getElementById('btn-rule-dec')?.addEventListener('click', () => {
      if (this.config.trainingMode) return;
      this.callbacks.onPlaySfx('select');
      if (this.config.mode === 'stock') {
        this.config.stocks = Math.max(1, this.config.stocks - 1);
      } else {
        const idx = TIME_OPTIONS.indexOf(this.config.timeSeconds);
        const nextIdx = Math.max(0, (idx === -1 ? 1 : idx) - 1);
        this.config.timeSeconds = TIME_OPTIONS[nextIdx];
      }
      this.renderCss();
    });

    document.getElementById('btn-rule-inc')?.addEventListener('click', () => {
      if (this.config.trainingMode) return;
      this.callbacks.onPlaySfx('select');
      if (this.config.mode === 'stock') {
        this.config.stocks = Math.min(5, this.config.stocks + 1);
      } else {
        const idx = TIME_OPTIONS.indexOf(this.config.timeSeconds);
        const nextIdx = Math.min(TIME_OPTIONS.length - 1, (idx === -1 ? 1 : idx) + 1);
        this.config.timeSeconds = TIME_OPTIONS[nextIdx];
      }
      this.renderCss();
    });

    this.btnRuleItems.addEventListener('click', () => {
      this.callbacks.onPlaySfx('select');
      this.config.itemsEnabled = !this.config.itemsEnabled;
      this.renderCss();
    });

    document.getElementById('btn-rule-touch')?.addEventListener('click', () => {
      this.callbacks.onPlaySfx('select');
      this.cycleTouchPref();
    });

    // Delegated roster grid interactions
    this.rosterGrid.addEventListener('pointerover', (e) => {
      const card = (e.target as HTMLElement).closest<HTMLElement>('[data-fighter-id]');
      if (!card) return;
      const fid = card.dataset.fighterId as FighterId;
      if (fid && fid !== this.previewFighterId) {
        this.previewFighterId = fid;
        this.renderFighterDetail(FIGHTER_ROSTER[fid]);
      }
    });

    this.rosterGrid.addEventListener('click', (e) => {
      const card = (e.target as HTMLElement).closest<HTMLElement>('[data-fighter-id]');
      if (!card) return;
      const fid = card.dataset.fighterId as FighterId;
      if (!fid) return;

      const slot = this.config.slots[this.selectedSlotIndex];
      if (slot) {
        if (slot.control === 'OFF') {
          slot.control = 'CPU';
          refreshSlotLabels(this.config.slots);
        }
        slot.fighterId = fid;
        this.previewFighterId = fid;
        this.callbacks.onPlaySfx('select');
        this.renderCss();
      }
    });

    // Delegated 4-slot bar interactions
    this.slotBar.addEventListener('click', (e) => {
      const target = e.target as HTMLElement;

      const decBtn = target.closest<HTMLElement>('[data-cpu-dec]');
      if (decBtn) {
        e.stopPropagation();
        const idx = Number(decBtn.dataset.cpuDec);
        const slot = this.config.slots[idx];
        if (slot) {
          slot.cpuLevel = Math.max(1, slot.cpuLevel - 1);
          this.callbacks.onPlaySfx('select');
          this.renderCss();
        }
        return;
      }

      const incBtn = target.closest<HTMLElement>('[data-cpu-inc]');
      if (incBtn) {
        e.stopPropagation();
        const idx = Number(incBtn.dataset.cpuInc);
        const slot = this.config.slots[idx];
        if (slot) {
          slot.cpuLevel = Math.min(9, slot.cpuLevel + 1);
          this.callbacks.onPlaySfx('select');
          this.renderCss();
        }
        return;
      }

      const cycleBtn = target.closest<HTMLElement>('[data-slot-cycle]');
      if (cycleBtn) {
        e.stopPropagation();
        const idx = Number(cycleBtn.dataset.slotCycle);
        this.cycleSlotControl(idx);
        this.callbacks.onPlaySfx('select');
        this.renderCss();
        return;
      }

      const slotCard = target.closest<HTMLElement>('[data-slot-select]');
      if (slotCard) {
        const idx = Number(slotCard.dataset.slotSelect);
        this.selectedSlotIndex = idx;
        const slot = this.config.slots[idx];
        if (slot) {
          if (slot.control === 'OFF') {
            slot.control = 'CPU';
            refreshSlotLabels(this.config.slots);
          }
          this.previewFighterId = slot.fighterId;
        }
        this.callbacks.onPlaySfx('hover');
        this.renderCss();
      }
    });

    document.getElementById('btn-to-stage')?.addEventListener('click', () => {
      this.ensureAtLeastTwoFighters();
      this.callbacks.onPlaySfx('confirm');
      this.showScreen('stage');
    });
  }

  private bindStageEvents(): void {
    document.getElementById('btn-stage-back')?.addEventListener('click', () => {
      this.callbacks.onPlaySfx('back');
      this.showScreen('css');
    });

    document.getElementById('btn-stage-audio')?.addEventListener('click', () => {
      this.callbacks.onToggleMute();
      this.syncAudioButtons();
    });

    this.stageGrid.addEventListener('click', (e) => {
      const card = (e.target as HTMLElement).closest<HTMLElement>('[data-stage-id]');
      if (!card) return;
      const stageId = card.dataset.stageId as StageId;
      if (!stageId) return;
      this.config.stageId = stageId;
      this.callbacks.onPlaySfx('select');
      this.renderStageSelect();
    });

    document.getElementById('btn-launch-brawl')?.addEventListener('click', () => {
      this.ensureAtLeastTwoFighters();
      this.callbacks.onPlaySfx('start');
      this.showScreen('vs');
    });
  }

  private bindVsEvents(): void {
    this.screenEls.vs.addEventListener('click', () => {
      if (this.currentScreen === 'vs') {
        this.launchBattleNow();
      }
    });
  }

  private bindBattleHudEvents(): void {
    this.btnHudMute.addEventListener('click', () => {
      this.callbacks.onToggleMute();
      this.syncAudioButtons();
    });

    this.btnHudTouch.addEventListener('click', () => {
      this.callbacks.onPlaySfx('select');
      this.toggleTouchInBattle();
    });

    document.getElementById('btn-hud-pause')?.addEventListener('click', () => {
      this.callbacks.onPlaySfx('select');
      this.callbacks.onPauseRequest();
    });

    document.getElementById('btn-train-smash')?.addEventListener('click', () => {
      this.callbacks.onPlaySfx('confirm');
      this.callbacks.onTrainingSmashBall();
    });

    document.getElementById('btn-train-reset')?.addEventListener('click', () => {
      this.callbacks.onPlaySfx('select');
      this.callbacks.onTrainingResetDamage();
    });

    this.btnTrainHitbox.addEventListener('click', () => {
      this.callbacks.onPlaySfx('select');
      const enabled = this.callbacks.onToggleHitboxes();
      this.syncHitboxButtons(enabled);
    });
  }

  private bindResultsEvents(): void {
    document.getElementById('btn-results-rematch')?.addEventListener('click', () => {
      this.callbacks.onPlaySfx('start');
      this.callbacks.onRematchRequest();
    });

    document.getElementById('btn-results-css')?.addEventListener('click', () => {
      this.callbacks.onPlaySfx('confirm');
      this.showScreen('css');
    });

    document.getElementById('btn-results-title')?.addEventListener('click', () => {
      this.callbacks.onPlaySfx('back');
      this.showScreen('title');
    });
  }

  private bindDialogEvents(): void {
    // Pause Dialog actions
    document.getElementById('btn-pause-resume')?.addEventListener('click', () => {
      this.callbacks.onPlaySfx('confirm');
      this.closePauseDialog(false);
    });

    document.getElementById('btn-pause-rematch')?.addEventListener('click', () => {
      this.callbacks.onPlaySfx('start');
      this.closePauseDialog(true);
      this.callbacks.onRematchRequest();
    });

    document.getElementById('btn-pause-css')?.addEventListener('click', () => {
      this.callbacks.onPlaySfx('back');
      this.closePauseDialog(true);
      this.showScreen('css');
    });

    document.getElementById('btn-pause-stage')?.addEventListener('click', () => {
      this.callbacks.onPlaySfx('back');
      this.closePauseDialog(true);
      this.showScreen('stage');
    });

    document.getElementById('btn-pause-title')?.addEventListener('click', () => {
      this.callbacks.onPlaySfx('back');
      this.closePauseDialog(true);
      this.showScreen('title');
    });

    this.pauseMuteBtn.addEventListener('click', () => {
      this.callbacks.onToggleMute();
      this.syncAudioButtons();
    });

    this.pauseTouchBtn.addEventListener('click', () => {
      this.callbacks.onPlaySfx('select');
      this.cycleTouchPref();
    });

    this.pauseHitboxBtn.addEventListener('click', () => {
      this.callbacks.onPlaySfx('select');
      const enabled = this.callbacks.onToggleHitboxes();
      this.syncHitboxButtons(enabled);
    });

    document.getElementById('btn-pause-smashball')?.addEventListener('click', () => {
      this.callbacks.onPlaySfx('confirm');
      this.callbacks.onTrainingSmashBall();
      this.closePauseDialog(false);
    });

    document.getElementById('btn-pause-resetdmg')?.addEventListener('click', () => {
      this.callbacks.onPlaySfx('select');
      this.callbacks.onTrainingResetDamage();
    });

    document.getElementById('btn-pause-full-controls')?.addEventListener('click', () => {
      this.callbacks.onPlaySfx('select');
      this.openControlsDialog();
    });

    // Native <dialog> close event (handles Esc, Close button, and Resume button uniformly)
    this.pauseDialog.addEventListener('close', () => {
      this.pauseDialog.returnValue = '';
      if (this.suppressPauseCloseCallback) {
        this.suppressPauseCloseCallback = false;
        return;
      }
      if (this.currentScreen === 'battle') {
        this.callbacks.onResumeRequest();
      }
    });

    this.controlsDialog.addEventListener('close', () => {
      this.controlsDialog.returnValue = '';
    });

    // Controls Guide tabs
    this.controlsDialog.querySelectorAll<HTMLButtonElement>('[data-ctrl-tab]').forEach((tab) => {
      tab.addEventListener('click', () => {
        const key = tab.dataset.ctrlTab as '1p' | '2p' | 'touch' | 'gamepad';
        this.callbacks.onPlaySfx('select');
        this.selectControlsTab(key);
      });
    });

    // Modern Web Guidance Safari fallback for <dialog closedby="any">
    if (!('closedBy' in HTMLDialogElement.prototype)) {
      const outside = (e: PointerEvent, dialog: HTMLDialogElement) => {
        const r = dialog.getBoundingClientRect();
        return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
      };
      let pressedOutside = false;
      this.controlsDialog.addEventListener('pointerdown', (e) => {
        pressedOutside = outside(e, this.controlsDialog);
      });
      this.controlsDialog.addEventListener('pointerup', (e) => {
        if (pressedOutside && outside(e, this.controlsDialog)) {
          this.controlsDialog.close();
        }
      });
    }
  }

  private selectControlsTab(key: '1p' | '2p' | 'touch' | 'gamepad'): void {
    this.controlsDialog.querySelectorAll<HTMLButtonElement>('[data-ctrl-tab]').forEach((tab) => {
      const active = tab.dataset.ctrlTab === key;
      tab.classList.toggle('is-active', active);
      tab.setAttribute('aria-selected', String(active));
    });
    this.controlsDialog.querySelectorAll<HTMLElement>('[data-ctrl-panel]').forEach((panel) => {
      const active = panel.dataset.ctrlPanel === key;
      panel.hidden = !active;
      panel.classList.toggle('is-active', active);
    });
  }

  // ==========================================================================
  // SLOT & PREFERENCE HELPERS
  // ==========================================================================

  private setSlotControls(
    controls: SlotControl[],
    fighters: FighterId[],
    levels: number[]
  ): void {
    for (let i = 0; i < 4; i++) {
      this.config.slots[i].control = controls[i];
      this.config.slots[i].fighterId = fighters[i];
      this.config.slots[i].cpuLevel = levels[i];
    }
    refreshSlotLabels(this.config.slots);
  }

  private cycleSlotControl(slotIndex: number): void {
    const slot = this.config.slots[slotIndex];
    if (!slot) return;

    const order: SlotControl[] = ['P1', 'P2', 'CPU', 'OFF'];
    const currentIdx = order.indexOf(slot.control);
    let nextControl = order[(currentIdx + 1) % order.length];

    // Prevent turning off the last active fighter
    const activeCount = this.config.slots.filter((s) => s.control !== 'OFF').length;
    if (nextControl === 'OFF' && activeCount <= 2) {
      nextControl = 'P1';
    }

    // Keep P1 and P2 unique across slots
    if (nextControl === 'P1' || nextControl === 'P2') {
      for (const other of this.config.slots) {
        if (other.slotIndex !== slotIndex && other.control === nextControl) {
          other.control = 'CPU';
        }
      }
    }

    slot.control = nextControl;
    refreshSlotLabels(this.config.slots);

    if (slot.control !== 'OFF') {
      this.selectedSlotIndex = slotIndex;
      this.previewFighterId = slot.fighterId;
    }
  }

  private ensureAtLeastTwoFighters(): void {
    const active = this.config.slots.filter((s) => s.control !== 'OFF');
    if (active.length < 2) {
      for (const slot of this.config.slots) {
        if (slot.control === 'OFF') {
          slot.control = 'CPU';
          if (this.config.slots.filter((s) => s.control !== 'OFF').length >= 2) break;
        }
      }
      refreshSlotLabels(this.config.slots);
    }
  }

  private cycleTouchPref(): void {
    const next: TouchPreference =
      this.touchPref === 'auto' ? 'on' : this.touchPref === 'on' ? 'off' : 'auto';
    this.touchPref = next;
    this.callbacks.onTouchPrefChange(next);
    this.syncTouchButtons();
  }

  private toggleTouchInBattle(): void {
    const currentlyActive = this.callbacks.isTouchActive();
    this.touchPref = currentlyActive ? 'off' : 'on';
    this.callbacks.onTouchPrefChange(this.touchPref);
    this.syncTouchButtons();
  }

  private cloneConfig(): MatchConfig {
    return {
      ...this.config,
      slots: this.config.slots.map((s) => ({ ...s })),
    };
  }
}

// ============================================================================
// SUPER MARIO BROS. BRAWL — WEB AUDIO SYNTHESIZER & BGM ENGINE
// ============================================================================

import type { GameEvent, MoveSpec } from './types';

type BgmTrack = 'menu' | 'battle' | 'results';
type UiSfxKind = 'hover' | 'confirm' | 'back' | 'select' | 'start';

interface SafariWindow extends Window {
  webkitAudioContext?: typeof AudioContext;
}

const MIDI_BASE = 440;
function midiToFreq(midi: number): number {
  return MIDI_BASE * Math.pow(2, (midi - 69) / 12);
}

// Note constants (MIDI numbers)
const D2 = 38, E2 = 40, F2 = 41, G2 = 43, A2 = 45, Bb2 = 46, C3 = 48;
const D3 = 50, E3 = 52, F3 = 53, G3 = 55, A3 = 57, Bb3 = 58, C4 = 60;
const D4 = 62, E4 = 64, F4 = 65, G4 = 67, A4 = 69, Bb4 = 70, C5 = 72;
const D5 = 74, E5 = 76, F5 = 77, G5 = 79, A5 = 81;

// Heroic Brawl-inspired battle theme (32 eighth-note steps @ 144 BPM in D minor / F major)
const BATTLE_LEAD: Array<number | null> = [
  D4, null, A4, null, Bb4, A4, G4, F4,
  G4, null, A4, null, F4, null, D4, null,
  D5, null, C5, null, Bb4, A4, G4, A4,
  Bb4, null, A4, G4, A4, null, null, null,
  D5, null, F5, null, E5, D5, C5, A4,
  Bb4, null, C5, null, D5, null, A4, null,
  G4, A4, Bb4, C5, D5, null, E5, null,
  F5, null, E5, D5, A4, null, null, null,
];

const BATTLE_BASS: Array<number | null> = [
  D2, D2, D3, D2, D2, D2, A2, D2,
  Bb2, Bb2, F2, Bb2, C3, C3, G2, C3,
  D2, D2, D3, D2, G2, G2, D3, G2,
  Bb2, Bb2, G2, G2, A2, A2, E2, A2,
  D2, D2, D3, D2, F2, F2, C3, F2,
  G2, G2, D3, G2, Bb2, Bb2, F2, Bb2,
  C3, C3, G2, C3, Bb2, Bb2, F2, Bb2,
  A2, A2, E2, A2, A2, null, E2, A2,
];

const BATTLE_CHORDS: Array<number[]> = [
  [D3, F3, A3], // bar 1: Dm
  [Bb2, D3, F3], // bar 2: Bb
  [D3, F3, A3], // bar 3: Dm
  [A2, E3, A3], // bar 4: A
  [D3, F3, A3], // bar 5: Dm
  [G2, Bb2, D3], // bar 6: Gm
  [C3, E3, G3], // bar 7: C
  [A2, E3, G3], // bar 8: A7
];

// Majestic Menu theme (32 quarter/eighth steps @ 106 BPM)
const MENU_LEAD: Array<number | null> = [
  D4, null, null, A4, G4, null, F4, null,
  E4, null, F4, G4, A4, null, null, null,
  Bb4, null, null, A4, G4, null, F4, E4,
  F4, null, G4, A4, D4, null, null, null,
];

const MENU_ARP: Array<number | null> = [
  D4, F4, A4, D5, A4, F4, D4, A4,
  C4, E4, G4, C5, G4, E4, C4, G4,
  Bb3, D4, F4, Bb4, F4, D4, Bb3, F4,
  A3, D4, E4, A4, A4, E4, D4, A3,
];

const MENU_CHORDS: Array<number[]> = [
  [D3, A3, D4],
  [C3, G3, C4],
  [Bb2, F3, Bb3],
  [A2, E3, A3],
];

// Triumphant Results fanfare loop (32 steps @ 126 BPM in F major)
const RESULTS_LEAD: Array<number | null> = [
  F4, null, A4, null, C5, null, F5, null,
  E5, null, D5, C5, D5, null, null, null,
  G4, null, Bb4, null, D5, null, G5, null,
  F5, null, E5, D5, C5, null, null, null,
];

const RESULTS_BASS: Array<number | null> = [
  F2, null, C3, null, F2, null, C3, null,
  Bb2, null, F2, null, Bb2, null, F2, null,
  G2, null, D3, null, G2, null, D3, null,
  C3, null, G2, null, C3, G2, C3, null,
];

export class SoundEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private bgmGain: GainNode | null = null;
  private sfxGain: GainNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;

  private muted = false;
  private currentTrack: BgmTrack | null = null;
  private pendingTrack: BgmTrack | null = null;
  private schedulerId: number | null = null;
  private nextStepTime = 0;
  private stepIndex = 0;

  private lastChargeSfxTime = 0;
  private lastJumpSfxTime = 0;

  public unlock(): void {
    try {
      if (!this.ctx) {
        const AudioCtx = window.AudioContext || (window as unknown as SafariWindow).webkitAudioContext;
        if (!AudioCtx) return;

        const ctx = new AudioCtx();
        const compressor = ctx.createDynamicsCompressor();
        compressor.threshold.setValueAtTime(-12, ctx.currentTime);
        compressor.knee.setValueAtTime(18, ctx.currentTime);
        compressor.ratio.setValueAtTime(6, ctx.currentTime);
        compressor.attack.setValueAtTime(0.004, ctx.currentTime);
        compressor.release.setValueAtTime(0.16, ctx.currentTime);

        const master = ctx.createGain();
        master.gain.setValueAtTime(this.muted ? 0 : 0.88, ctx.currentTime);

        const bgm = ctx.createGain();
        bgm.gain.setValueAtTime(0.24, ctx.currentTime);

        const sfx = ctx.createGain();
        sfx.gain.setValueAtTime(0.82, ctx.currentTime);

        bgm.connect(master);
        sfx.connect(master);
        master.connect(compressor);
        compressor.connect(ctx.destination);

        this.ctx = ctx;
        this.masterGain = master;
        this.bgmGain = bgm;
        this.sfxGain = sfx;
        this.noiseBuffer = this.createNoiseBuffer(ctx);
      }

      if (this.ctx.state === 'suspended') {
        void this.ctx.resume().then(() => {
          if (this.pendingTrack && !this.currentTrack) {
            this.startBGM(this.pendingTrack);
          }
        });
      }

      // Play a silent 1-sample buffer to ensure iOS Safari unlocks hardware audio cleanly
      const silentBuf = this.ctx.createBuffer(1, 1, this.ctx.sampleRate);
      const src = this.ctx.createBufferSource();
      src.buffer = silentBuf;
      src.connect(this.ctx.destination);
      src.start(0);

      if (this.pendingTrack && this.currentTrack !== this.pendingTrack) {
        const track = this.pendingTrack;
        this.pendingTrack = null;
        this.startBGM(track);
      }
    } catch {
      // Ignore audio errors on locked/restricted environments
    }
  }

  public setMuted(muted: boolean): void {
    this.muted = muted;
    if (this.ctx && this.masterGain) {
      const now = this.ctx.currentTime;
      this.masterGain.gain.cancelScheduledValues(now);
      this.masterGain.gain.setTargetAtTime(muted ? 0 : 0.88, now, 0.02);
    }
  }

  public isMuted(): boolean {
    return this.muted;
  }

  public startBGM(track: BgmTrack): void {
    this.pendingTrack = track;
    if (!this.ctx || !this.bgmGain) {
      return;
    }
    if (this.currentTrack === track && this.schedulerId !== null) {
      return;
    }

    this.stopBGM();
    this.currentTrack = track;
    this.pendingTrack = null;
    this.stepIndex = 0;
    this.nextStepTime = this.ctx.currentTime + 0.06;

    // Gentle fade-in on track switch
    const now = this.ctx.currentTime;
    this.bgmGain.gain.cancelScheduledValues(now);
    this.bgmGain.gain.setValueAtTime(0.001, now);
    this.bgmGain.gain.linearRampToValueAtTime(track === 'battle' ? 0.25 : 0.21, now + 0.35);

    this.schedulerId = window.setInterval(() => {
      this.scheduleBgmWindow();
    }, 55);
  }

  public stopBGM(): void {
    if (this.schedulerId !== null) {
      window.clearInterval(this.schedulerId);
      this.schedulerId = null;
    }
    this.currentTrack = null;
  }

  public playUISfx(kind: UiSfxKind): void {
    if (this.muted || !this.ctx || !this.sfxGain || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;

    switch (kind) {
      case 'hover': {
        this.playTone('triangle', 920, 1180, now, 0.045, 0.14, this.sfxGain);
        break;
      }
      case 'select': {
        this.playTone('triangle', midiToFreq(F5), midiToFreq(F5), now, 0.12, 0.2, this.sfxGain);
        this.playTone('sine', midiToFreq(A5), midiToFreq(A5), now + 0.025, 0.14, 0.16, this.sfxGain);
        this.playTone('sine', midiToFreq(C5 + 12), midiToFreq(C5 + 12), now + 0.05, 0.16, 0.14, this.sfxGain);
        break;
      }
      case 'confirm': {
        this.playBrassNote(midiToFreq(A4), now, 0.12, 0.22, this.sfxGain);
        this.playBrassNote(midiToFreq(D5), now + 0.08, 0.24, 0.28, this.sfxGain);
        this.playTone('sine', midiToFreq(A5), midiToFreq(A5), now + 0.08, 0.22, 0.14, this.sfxGain);
        break;
      }
      case 'back': {
        this.playTone('triangle', 540, 290, now, 0.11, 0.2, this.sfxGain);
        break;
      }
      case 'start': {
        // Dramatic Brawl match-launch brass stab + shimmer
        this.playBrassNote(midiToFreq(D3), now, 0.45, 0.28, this.sfxGain);
        this.playBrassNote(midiToFreq(A3), now + 0.02, 0.45, 0.24, this.sfxGain);
        this.playBrassNote(midiToFreq(D4), now + 0.04, 0.55, 0.3, this.sfxGain);
        this.playBrassNote(midiToFreq(F4), now + 0.06, 0.55, 0.24, this.sfxGain);
        this.playFilteredNoise(now, 0.42, 3200, 'highpass', 0.16, this.sfxGain);
        this.playSubDrop(130, 42, now, 0.36, 0.42);
        break;
      }
    }
  }

  public processEvents(events: GameEvent[]): void {
    if (this.muted || !this.ctx || !this.sfxGain || this.ctx.state !== 'running') return;
    if (!events.length) return;

    const now = this.ctx.currentTime;
    for (let i = 0; i < events.length; i++) {
      const ev = events[i];
      switch (ev.type) {
        case 'hit':
          this.playHitSfx(now, ev.power ?? 10, ev.effect ?? 'physical', Boolean(ev.lethal));
          break;
        case 'ko':
          this.playKoExplosionAndCrowd(now);
          break;
        case 'shield_hit':
          this.playShieldHit(now, ev.power ?? 8);
          break;
        case 'shield_break':
          this.playShieldBreak(now);
          break;
        case 'jump':
          if (now - this.lastJumpSfxTime > 0.04) {
            this.lastJumpSfxTime = now;
            this.playJumpSfx(now);
          }
          break;
        case 'smash_charge':
          if (now - this.lastChargeSfxTime > 0.18) {
            this.lastChargeSfxTime = now;
            this.playTone('sine', 520, 980, now, 0.14, 0.12, this.sfxGain);
            this.playTone('triangle', 1040, 1480, now + 0.02, 0.12, 0.08, this.sfxGain);
          }
          break;
        case 'smash_ball_spawn':
          this.playSmashBallSpawn(now);
          break;
        case 'smash_ball_break':
          this.playSmashBallBreak(now);
          break;
        case 'final_smash':
          this.playFinalSmashDrop(now);
          break;
        case 'item_pickup':
          this.playItemPickup(now);
          break;
        case 'explosion':
          this.playBombExplosion(now);
          break;
        case 'countdown':
          this.playCountdownChime(now, ev.text ?? '3');
          break;
        case 'go':
          this.playBrawlFanfare(now);
          break;
        case 'game_end':
          this.playGameEndFanfare(now);
          break;
        case 'ledge_grab':
          this.playTone('triangle', 210, 120, now, 0.07, 0.22, this.sfxGain);
          this.playFilteredNoise(now, 0.05, 1100, 'bandpass', 0.15, this.sfxGain);
          break;
        case 'reflect':
          this.playReflectSfx(now);
          break;
      }
    }
  }

  // --------------------------------------------------------------------------
  // BGM LOOKAHEAD SCHEDULER
  // --------------------------------------------------------------------------

  private scheduleBgmWindow(): void {
    if (!this.ctx || !this.bgmGain || !this.currentTrack || this.ctx.state !== 'running') return;

    const lookAhead = 0.18;
    const stepDuration = this.getStepDuration(this.currentTrack);

    // Prevent runaway catch-up if tab was backgrounded
    if (this.nextStepTime < this.ctx.currentTime - 0.5) {
      this.nextStepTime = this.ctx.currentTime + 0.04;
    }

    while (this.nextStepTime < this.ctx.currentTime + lookAhead) {
      if (this.currentTrack === 'battle') {
        this.scheduleBattleStep(this.stepIndex, this.nextStepTime, stepDuration);
      } else if (this.currentTrack === 'menu') {
        this.scheduleMenuStep(this.stepIndex, this.nextStepTime, stepDuration);
      } else if (this.currentTrack === 'results') {
        this.scheduleResultsStep(this.stepIndex, this.nextStepTime, stepDuration);
      }
      this.nextStepTime += stepDuration;
      this.stepIndex = (this.stepIndex + 1) % 64;
    }
  }

  private getStepDuration(track: BgmTrack): number {
    // Eighth-note step duration
    if (track === 'battle') return 60 / 144 / 2; // ~0.208s
    if (track === 'menu') return 60 / 106 / 2;   // ~0.283s
    return 60 / 126 / 2;                         // ~0.238s
  }

  private scheduleBattleStep(step: number, time: number, dur: number): void {
    if (!this.bgmGain) return;
    const idx = step % BATTLE_LEAD.length;

    // Heroic Brass Lead
    const leadMidi = BATTLE_LEAD[idx];
    if (leadMidi !== null) {
      // Sustain slightly longer if next step is null
      const nextIsRest = BATTLE_LEAD[(idx + 1) % BATTLE_LEAD.length] === null;
      const noteLen = nextIsRest ? dur * 1.85 : dur * 0.92;
      this.playBrassNote(midiToFreq(leadMidi), time, noteLen, 0.28, this.bgmGain);
    }

    // Driving Bassline
    const bassMidi = BATTLE_BASS[idx];
    if (bassMidi !== null) {
      this.playBassNote(midiToFreq(bassMidi), time, dur * 0.82, 0.28, this.bgmGain);
    }

    // Orchestral String Pad every 8 steps (every bar)
    if (idx % 8 === 0) {
      const chordIdx = Math.floor(idx / 8) % BATTLE_CHORDS.length;
      const chord = BATTLE_CHORDS[chordIdx];
      for (const midi of chord) {
        this.playStringPad(midiToFreq(midi), time, dur * 7.8, 0.085, this.bgmGain);
      }
    }

    // Timpani & Snare Percussion Ostinato
    const barPos = idx % 8;
    if (barPos === 0 || barPos === 3 || barPos === 6) {
      this.playTimpani(time, barPos === 0 ? 73.4 : 55.0, barPos === 0 ? 0.34 : 0.22, this.bgmGain);
    }
    if (barPos === 2 || barPos === 6) {
      this.playSnare(time, 0.14, this.bgmGain);
    } else if (barPos === 7 && idx % 16 === 15) {
      // Dramatic fill roll at end of 2-bar phrase
      this.playSnare(time, 0.12, this.bgmGain);
      this.playSnare(time + dur * 0.5, 0.15, this.bgmGain);
    }
  }

  private scheduleMenuStep(step: number, time: number, dur: number): void {
    if (!this.bgmGain) return;
    const idx = step % MENU_LEAD.length;

    const leadMidi = MENU_LEAD[idx];
    if (leadMidi !== null) {
      this.playBrassNote(midiToFreq(leadMidi), time, dur * 2.1, 0.22, this.bgmGain);
    }

    const arpMidi = MENU_ARP[idx];
    if (arpMidi !== null) {
      this.playTone('sine', midiToFreq(arpMidi), midiToFreq(arpMidi), time, dur * 1.4, 0.09, this.bgmGain);
    }

    if (idx % 8 === 0) {
      const chord = MENU_CHORDS[Math.floor(idx / 8) % MENU_CHORDS.length];
      for (const midi of chord) {
        this.playStringPad(midiToFreq(midi), time, dur * 7.9, 0.095, this.bgmGain);
      }
      this.playTimpani(time, 73.4, 0.18, this.bgmGain);
    }
  }

  private scheduleResultsStep(step: number, time: number, dur: number): void {
    if (!this.bgmGain) return;
    const idx = step % RESULTS_LEAD.length;

    const leadMidi = RESULTS_LEAD[idx];
    if (leadMidi !== null) {
      this.playBrassNote(midiToFreq(leadMidi), time, dur * 1.65, 0.24, this.bgmGain);
      this.playTone('sine', midiToFreq(leadMidi + 12), midiToFreq(leadMidi + 12), time, dur * 0.8, 0.06, this.bgmGain);
    }

    const bassMidi = RESULTS_BASS[idx];
    if (bassMidi !== null) {
      this.playBassNote(midiToFreq(bassMidi), time, dur * 1.5, 0.22, this.bgmGain);
    }

    if (idx % 4 === 0) {
      this.playTimpani(time, idx % 8 === 0 ? 87.3 : 65.4, 0.2, this.bgmGain);
    }
    if (idx % 4 === 2) {
      this.playSnare(time, 0.1, this.bgmGain);
    }
  }

  // --------------------------------------------------------------------------
  // INSTRUMENT SYNTHESIS HELPERS
  // --------------------------------------------------------------------------

  private playBrassNote(freq: number, time: number, duration: number, peakGain: number, dest: AudioNode): void {
    if (!this.ctx) return;
    const osc1 = this.ctx.createOscillator();
    const osc2 = this.ctx.createOscillator();
    const filter = this.ctx.createBiquadFilter();
    const gain = this.ctx.createGain();

    osc1.type = 'sawtooth';
    osc2.type = 'triangle';
    osc1.frequency.setValueAtTime(freq, time);
    osc2.frequency.setValueAtTime(freq * 1.004, time); // slight heroic ensemble detune

    filter.type = 'lowpass';
    filter.Q.setValueAtTime(2.2, time);
    filter.frequency.setValueAtTime(Math.min(freq * 1.6, 900), time);
    filter.frequency.linearRampToValueAtTime(Math.min(freq * 5.2, 3400), time + 0.045);
    filter.frequency.exponentialRampToValueAtTime(Math.min(freq * 2.4, 1800), time + duration);

    gain.gain.setValueAtTime(0.0001, time);
    gain.gain.linearRampToValueAtTime(peakGain, time + 0.025);
    gain.gain.setValueAtTime(peakGain * 0.85, time + Math.max(0.03, duration * 0.72));
    gain.gain.exponentialRampToValueAtTime(0.0001, time + duration + 0.05);

    osc1.connect(filter);
    osc2.connect(filter);
    filter.connect(gain);
    gain.connect(dest);

    osc1.start(time);
    osc2.start(time);
    osc1.stop(time + duration + 0.06);
    osc2.stop(time + duration + 0.06);
  }

  private playBassNote(freq: number, time: number, duration: number, peakGain: number, dest: AudioNode): void {
    if (!this.ctx) return;
    const osc = this.ctx.createOscillator();
    const filter = this.ctx.createBiquadFilter();
    const gain = this.ctx.createGain();

    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(freq, time);

    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(340, time);
    filter.frequency.exponentialRampToValueAtTime(140, time + duration);

    gain.gain.setValueAtTime(0.0001, time);
    gain.gain.linearRampToValueAtTime(peakGain, time + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, time + duration + 0.03);

    osc.connect(filter);
    filter.connect(gain);
    gain.connect(dest);

    osc.start(time);
    osc.stop(time + duration + 0.04);
  }

  private playStringPad(freq: number, time: number, duration: number, peakGain: number, dest: AudioNode): void {
    if (!this.ctx) return;
    const osc = this.ctx.createOscillator();
    const filter = this.ctx.createBiquadFilter();
    const gain = this.ctx.createGain();

    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(freq, time);

    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(1100, time);

    gain.gain.setValueAtTime(0.0001, time);
    gain.gain.linearRampToValueAtTime(peakGain, time + 0.25);
    gain.gain.setValueAtTime(peakGain * 0.9, time + Math.max(0.3, duration - 0.25));
    gain.gain.exponentialRampToValueAtTime(0.0001, time + duration + 0.08);

    osc.connect(filter);
    filter.connect(gain);
    gain.connect(dest);

    osc.start(time);
    osc.stop(time + duration + 0.1);
  }

  private playTimpani(time: number, freq: number, peakGain: number, dest: AudioNode): void {
    if (!this.ctx) return;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();

    osc.type = 'sine';
    osc.frequency.setValueAtTime(freq * 1.45, time);
    osc.frequency.exponentialRampToValueAtTime(freq, time + 0.07);
    osc.frequency.exponentialRampToValueAtTime(freq * 0.88, time + 0.28);

    gain.gain.setValueAtTime(0.0001, time);
    gain.gain.linearRampToValueAtTime(peakGain, time + 0.006);
    gain.gain.exponentialRampToValueAtTime(0.0001, time + 0.3);

    osc.connect(gain);
    gain.connect(dest);

    osc.start(time);
    osc.stop(time + 0.32);
  }

  private playSnare(time: number, peakGain: number, dest: AudioNode): void {
    this.playFilteredNoise(time, 0.11, 2200, 'bandpass', peakGain, dest);
    this.playTone('triangle', 210, 115, time, 0.06, peakGain * 0.7, dest);
  }

  // --------------------------------------------------------------------------
  // COMBAT & BRAWL SFX SYNTHESIS
  // --------------------------------------------------------------------------

  private playHitSfx(now: number, power: number, effect: MoveSpec['effect'], lethal: boolean): void {
    if (!this.ctx || !this.sfxGain) return;
    const intensity = Math.max(0.3, Math.min(1.6, power / 15));

    // Core impact smack (sub punch + noise crack)
    this.playSubDrop(185 + intensity * 40, 44, now, 0.11 + intensity * 0.07, 0.36 * Math.min(1.2, intensity));
    this.playFilteredNoise(now, 0.06 + intensity * 0.04, 1500 + intensity * 700, 'bandpass', 0.34 * Math.min(1.2, intensity), this.sfxGain);

    // Elemental layer
    switch (effect) {
      case 'fire':
        this.playFilteredNoise(now, 0.18 + intensity * 0.06, 650, 'lowpass', 0.32, this.sfxGain);
        this.playTone('sawtooth', 260, 95, now, 0.16, 0.16, this.sfxGain);
        break;
      case 'electric':
        this.playElectricZap(now, 0.15 + intensity * 0.04);
        break;
      case 'magic':
        this.playTone('sine', 880, 1760, now, 0.14, 0.18, this.sfxGain);
        this.playTone('triangle', 1320, 2640, now + 0.025, 0.16, 0.14, this.sfxGain);
        break;
      case 'slash':
        this.playFilteredNoise(now, 0.11, 3600, 'highpass', 0.24, this.sfxGain);
        this.playTone('sawtooth', 1650, 420, now, 0.09, 0.16, this.sfxGain);
        break;
      case 'meteor':
        // Deep anvil meteor spike boom!
        this.playSubDrop(240, 32, now, 0.28, 0.55);
        this.playTone('square', 380, 72, now, 0.18, 0.22, this.sfxGain);
        break;
      case 'dark':
        this.playTone('sawtooth', 140, 58, now, 0.24, 0.24, this.sfxGain);
        this.playTone('sine', 196, 82, now + 0.02, 0.24, 0.18, this.sfxGain);
        break;
      case 'physical':
      default:
        this.playTone('triangle', 320, 105, now, 0.08, 0.25, this.sfxGain);
        break;
    }

    // Iconic Smash Lethal Red-Spark Bat-Crack Ping!
    if (lethal) {
      this.playFilteredNoise(now, 0.09, 2800, 'highpass', 0.45, this.sfxGain);
      this.playTone('sine', 2480, 2240, now, 0.38, 0.32, this.sfxGain);
      this.playTone('triangle', 3720, 3360, now + 0.01, 0.3, 0.2, this.sfxGain);
      this.playSubDrop(220, 34, now, 0.32, 0.58);
    }
  }

  private playElectricZap(now: number, duration: number): void {
    if (!this.ctx || !this.sfxGain) return;
    const osc = this.ctx.createOscillator();
    const lfo = this.ctx.createOscillator();
    const lfoGain = this.ctx.createGain();
    const gain = this.ctx.createGain();

    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(1120, now);
    osc.frequency.exponentialRampToValueAtTime(240, now + duration);

    lfo.type = 'square';
    lfo.frequency.setValueAtTime(58, now);
    lfoGain.gain.setValueAtTime(260, now);

    gain.gain.setValueAtTime(0.24, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    lfo.connect(lfoGain);
    lfoGain.connect(osc.frequency);
    osc.connect(gain);
    gain.connect(this.sfxGain);

    osc.start(now);
    lfo.start(now);
    osc.stop(now + duration + 0.02);
    lfo.stop(now + duration + 0.02);
  }

  private playKoExplosionAndCrowd(now: number): void {
    if (!this.ctx || !this.sfxGain) return;
    // Giant blast-zone beam explosion
    this.playSubDrop(195, 28, now, 0.55, 0.65);
    this.playFilteredNoise(now, 0.62, 520, 'lowpass', 0.55, this.sfxGain);
    this.playTone('sawtooth', 880, 110, now, 0.38, 0.24, this.sfxGain);
    this.playTone('sine', 1560, 420, now + 0.02, 0.32, 0.16, this.sfxGain);

    // Synthesized stadium crowd gasp & cheer swell!
    if (this.noiseBuffer) {
      const crowdSrc = this.ctx.createBufferSource();
      crowdSrc.buffer = this.noiseBuffer;

      const f1 = this.ctx.createBiquadFilter();
      f1.type = 'bandpass';
      f1.frequency.setValueAtTime(750, now + 0.12);
      f1.frequency.linearRampToValueAtTime(1350, now + 0.55);
      f1.Q.setValueAtTime(2.6, now + 0.12);

      const crowdGain = this.ctx.createGain();
      crowdGain.gain.setValueAtTime(0.0001, now + 0.1);
      crowdGain.gain.linearRampToValueAtTime(0.26, now + 0.34);
      crowdGain.gain.setValueAtTime(0.22, now + 0.85);
      crowdGain.gain.exponentialRampToValueAtTime(0.0001, now + 1.45);

      crowdSrc.connect(f1);
      f1.connect(crowdGain);
      crowdGain.connect(this.sfxGain);

      crowdSrc.start(now + 0.1);
      crowdSrc.stop(now + 1.5);
    }
  }

  private playShieldHit(now: number, power: number): void {
    if (!this.sfxGain) return;
    const freq = 640 + Math.min(400, power * 18);
    this.playTone('triangle', freq, freq * 0.72, now, 0.09, 0.28, this.sfxGain);
    this.playTone('sine', freq * 1.9, freq * 1.5, now, 0.07, 0.16, this.sfxGain);
    this.playFilteredNoise(now, 0.05, 2400, 'bandpass', 0.15, this.sfxGain);
  }

  private playShieldBreak(now: number): void {
    if (!this.sfxGain) return;
    // Shattering crystal shards + dizzy descending warble
    this.playFilteredNoise(now, 0.32, 4200, 'highpass', 0.42, this.sfxGain);
    for (let i = 0; i < 5; i++) {
      this.playTone('sine', 1800 + i * 380, 900 + i * 190, now + i * 0.025, 0.14, 0.14, this.sfxGain);
    }
    this.playTone('triangle', 680, 220, now + 0.12, 0.48, 0.24, this.sfxGain);
  }

  private playJumpSfx(now: number): void {
    if (!this.sfxGain) return;
    this.playTone('sine', 240, 560, now, 0.1, 0.16, this.sfxGain);
    this.playFilteredNoise(now, 0.07, 1600, 'bandpass', 0.08, this.sfxGain);
  }

  private playSmashBallSpawn(now: number): void {
    if (!this.sfxGain) return;
    const notes = [D5, F5, A5, D5 + 12];
    notes.forEach((m, i) => {
      this.playTone('sine', midiToFreq(m), midiToFreq(m), now + i * 0.06, 0.35, 0.18, this.sfxGain!);
    });
  }

  private playSmashBallBreak(now: number): void {
    if (!this.sfxGain) return;
    this.playFilteredNoise(now, 0.35, 3400, 'highpass', 0.36, this.sfxGain);
    this.playSubDrop(160, 38, now, 0.35, 0.45);
    const chord = [D4, F4, A4, D5, A5];
    chord.forEach((m, i) => {
      this.playTone('triangle', midiToFreq(m), midiToFreq(m) * 1.02, now + i * 0.03, 0.55, 0.18, this.sfxGain!);
    });
  }

  private playFinalSmashDrop(now: number): void {
    if (!this.sfxGain) return;
    // Dramatic bass drop + epic Brawl brass chord + metallic shimmer
    this.playSubDrop(120, 28, now, 0.75, 0.72);
    this.playFilteredNoise(now, 0.55, 900, 'bandpass', 0.34, this.sfxGain);
    this.playBrassNote(midiToFreq(D3), now + 0.05, 0.7, 0.34, this.sfxGain);
    this.playBrassNote(midiToFreq(A3), now + 0.07, 0.7, 0.28, this.sfxGain);
    this.playBrassNote(midiToFreq(D4), now + 0.09, 0.75, 0.36, this.sfxGain);
    this.playBrassNote(midiToFreq(F4), now + 0.11, 0.75, 0.28, this.sfxGain);
    this.playTone('sine', 1760, 2640, now + 0.05, 0.45, 0.16, this.sfxGain);
  }

  private playItemPickup(now: number): void {
    if (!this.sfxGain) return;
    this.playTone('triangle', midiToFreq(C5), midiToFreq(C5), now, 0.09, 0.2, this.sfxGain);
    this.playTone('triangle', midiToFreq(E5), midiToFreq(E5), now + 0.06, 0.09, 0.2, this.sfxGain);
    this.playTone('sine', midiToFreq(G5), midiToFreq(G5), now + 0.12, 0.18, 0.22, this.sfxGain);
  }

  private playBombExplosion(now: number): void {
    if (!this.sfxGain) return;
    this.playSubDrop(150, 26, now, 0.48, 0.6);
    this.playFilteredNoise(now, 0.5, 420, 'lowpass', 0.52, this.sfxGain);
    this.playFilteredNoise(now + 0.04, 0.24, 1800, 'bandpass', 0.28, this.sfxGain);
  }

  private playCountdownChime(now: number, label: string): void {
    if (!this.sfxGain) return;
    const midi = label === '1' ? A4 : label === '2' ? G4 : F4;
    this.playBrassNote(midiToFreq(midi), now, 0.24, 0.3, this.sfxGain);
    this.playTone('sine', midiToFreq(midi + 12), midiToFreq(midi + 12), now, 0.32, 0.22, this.sfxGain);
    this.playTimpani(now, 73.4, 0.35, this.sfxGain);
  }

  private playBrawlFanfare(now: number): void {
    if (!this.sfxGain) return;
    this.playBrassNote(midiToFreq(D4), now, 0.55, 0.34, this.sfxGain);
    this.playBrassNote(midiToFreq(A4), now + 0.02, 0.55, 0.3, this.sfxGain);
    this.playBrassNote(midiToFreq(D5), now + 0.05, 0.65, 0.38, this.sfxGain);
    this.playBrassNote(midiToFreq(F5), now + 0.08, 0.65, 0.3, this.sfxGain);
    this.playTimpani(now, 73.4, 0.45, this.sfxGain);
    this.playFilteredNoise(now, 0.5, 4200, 'highpass', 0.24, this.sfxGain);
  }

  private playGameEndFanfare(now: number): void {
    if (!this.sfxGain) return;
    this.playSubDrop(130, 36, now, 0.6, 0.55);
    this.playBrassNote(midiToFreq(F4), now, 0.35, 0.32, this.sfxGain);
    this.playBrassNote(midiToFreq(A4), now + 0.14, 0.35, 0.32, this.sfxGain);
    this.playBrassNote(midiToFreq(C5), now + 0.28, 0.75, 0.38, this.sfxGain);
    this.playBrassNote(midiToFreq(F5), now + 0.28, 0.85, 0.34, this.sfxGain);
    this.playFilteredNoise(now + 0.28, 0.65, 3600, 'highpass', 0.22, this.sfxGain);
  }

  private playReflectSfx(now: number): void {
    if (!this.sfxGain) return;
    this.playTone('sine', 780, 1860, now, 0.16, 0.24, this.sfxGain);
    this.playTone('triangle', 1240, 2480, now + 0.03, 0.14, 0.16, this.sfxGain);
  }

  // --------------------------------------------------------------------------
  // LOW-LEVEL PRIMITIVES
  // --------------------------------------------------------------------------

  private playTone(
    type: OscillatorType,
    startFreq: number,
    endFreq: number,
    time: number,
    duration: number,
    peakGain: number,
    dest: AudioNode,
  ): void {
    if (!this.ctx) return;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(Math.max(20, startFreq), time);
    if (endFreq !== startFreq) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), time + duration);
    }

    gain.gain.setValueAtTime(0.0001, time);
    gain.gain.linearRampToValueAtTime(peakGain, time + Math.min(0.012, duration * 0.25));
    gain.gain.exponentialRampToValueAtTime(0.0001, time + duration + 0.015);

    osc.connect(gain);
    gain.connect(dest);
    osc.start(time);
    osc.stop(time + duration + 0.025);
  }

  private playSubDrop(startFreq: number, endFreq: number, time: number, duration: number, peakGain: number): void {
    if (!this.ctx || !this.sfxGain) return;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(startFreq, time);
    osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), time + duration);

    gain.gain.setValueAtTime(0.0001, time);
    gain.gain.linearRampToValueAtTime(peakGain, time + 0.006);
    gain.gain.exponentialRampToValueAtTime(0.0001, time + duration + 0.02);

    osc.connect(gain);
    gain.connect(this.sfxGain);
    osc.start(time);
    osc.stop(time + duration + 0.03);
  }

  private playFilteredNoise(
    time: number,
    duration: number,
    freq: number,
    filterType: BiquadFilterType,
    peakGain: number,
    dest: AudioNode,
  ): void {
    if (!this.ctx || !this.noiseBuffer) return;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;

    const filter = this.ctx.createBiquadFilter();
    filter.type = filterType;
    filter.frequency.setValueAtTime(freq, time);
    if (filterType === 'bandpass') {
      filter.Q.setValueAtTime(1.4, time);
    }

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.0001, time);
    gain.gain.linearRampToValueAtTime(peakGain, time + 0.006);
    gain.gain.exponentialRampToValueAtTime(0.0001, time + duration);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(dest);

    src.start(time, Math.random() * 0.8, duration + 0.02);
  }

  private createNoiseBuffer(ctx: AudioContext): AudioBuffer {
    const length = Math.floor(ctx.sampleRate * 2);
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    return buffer;
  }
}

// ============================================================================
// SUPER MARIO BROS. BRAWL — SHARED TYPES & CONTRACTS
// ============================================================================

export type FighterId = 'mario' | 'luigi' | 'bowser' | 'peach' | 'yoshi' | 'waluigi';

export type StageId = 'battlefield' | 'bowser_keep' | 'starlight';

export type ScreenState = 'title' | 'css' | 'stage' | 'vs' | 'battle' | 'results';

export type SlotControl = 'P1' | 'P2' | 'CPU' | 'OFF';

export type MatchMode = 'stock' | 'time';

export type FighterAction =
  | 'idle'
  | 'walk'
  | 'run'
  | 'jump_squat'
  | 'airborne'
  | 'fall'
  | 'fast_fall'
  | 'land'
  | 'crouch'
  | 'shield'
  | 'shield_stun'
  | 'shield_break'
  | 'roll'
  | 'spot_dodge'
  | 'air_dodge'
  | 'ledge_hang'
  | 'grab'
  | 'grab_hold'
  | 'grabbed'
  | 'throw'
  | 'attack'
  | 'smash_charge'
  | 'special'
  | 'final_smash'
  | 'hitstun'
  | 'tumble'
  | 'respawn'
  | 'ko';

export type MoveKind =
  | 'jab1'
  | 'jab2'
  | 'jab3'
  | 'ftilt'
  | 'utilt'
  | 'dtilt'
  | 'dash_attack'
  | 'fsmash'
  | 'usmash'
  | 'dsmash'
  | 'nair'
  | 'fair'
  | 'bair'
  | 'uair'
  | 'dair'
  | 'neutral_b'
  | 'side_b'
  | 'up_b'
  | 'down_b'
  | 'grab'
  | 'fthrow'
  | 'bthrow'
  | 'uthrow'
  | 'dthrow'
  | 'final_smash';

export interface MoveSpec {
  kind: MoveKind;
  name: string;
  startup: number;       // frames before active hitbox
  active: number;        // active hitbox frames
  recovery: number;      // endlag frames
  damage: number;        // base percent damage
  baseKnockback: number; // BKB
  knockbackGrowth: number; // KBG (0.5 - 1.6)
  angle: number;         // launch angle in degrees (0 = forward, 90 = up, 270 = meteor spike)
  hitboxOffset: { x: number; y: number };
  hitboxRadius: number;
  hitlag?: number;       // freeze frames on hit
  effect: 'physical' | 'fire' | 'electric' | 'magic' | 'slash' | 'meteor' | 'dark';
  chargeable?: boolean;
  projectile?: boolean;
  reflector?: boolean;
  armor?: boolean;
  velocityBoost?: { x: number; y: number };
}

export interface FighterDefinition {
  id: FighterId;
  name: string;
  title: string;
  tagline: string;
  emblem: string;
  accentColor: string;
  secondaryColor: string;
  auraColor: string;
  portraitUrl?: string; // optional Nano Banana 3 generated portrait
  // Physics stats
  weight: number;        // 75 (light) to 135 (Bowser heavy)
  walkSpeed: number;
  runSpeed: number;
  airSpeed: number;
  jumpForce: number;
  doubleJumpForce: number;
  maxJumps: number;
  gravity: number;
  fallSpeed: number;
  fastFallSpeed: number;
  traction: number;
  width: number;
  height: number;
  // UI ratings (1-10)
  stats: {
    power: number;
    speed: number;
    weight: number;
    recovery: number;
  };
  specialNames: {
    neutral: string;
    side: string;
    up: string;
    down: string;
    finalSmash: string;
  };
  moves: Record<MoveKind, MoveSpec>;
}

export interface PlatformDef {
  id: string;
  x: number;         // left edge in world units (stage centered at x=800, y=450 in 1600x900)
  y: number;         // top surface Y
  width: number;
  thickness: number;
  passThrough: boolean; // true = soft floating platform you can jump up / drop down through
  grabbableLedges?: boolean; // true for main solid deck
  renderStyle?: 'baked' | 'ethereal'; // 'baked' aligns with Nano Banana 3 art, 'ethereal' draws painted platform
}

export interface StageDefinition {
  id: StageId;
  name: string;
  subtitle: string;
  description: string;
  bgUrl: string;
  theme: 'sunlit' | 'volcanic' | 'cosmic';
  ambientTint: string;
  rimLightColor: string;
  gravityScale: number;
  worldWidth: number;    // 1600 reference artwork width
  worldHeight: number;   // 900 reference artwork height
  blastZones: {
    left: number;
    right: number;
    top: number;
    bottom: number;
  };
  spawns: Array<{ x: number; y: number; facing: 1 | -1 }>;
  platforms: PlatformDef[];
}

export interface SlotConfig {
  slotIndex: number; // 0..3
  control: SlotControl;
  fighterId: FighterId;
  cpuLevel: number; // 1..9
  playerColor: string;
  label: string;
}

export interface MatchConfig {
  mode: MatchMode;
  stocks: number;        // 1..5
  timeSeconds: number;   // 120, 180, 300
  itemsEnabled: boolean;
  stageId: StageId;
  slots: SlotConfig[];
  trainingMode: boolean;
}

export interface InputSnapshot {
  moveX: number;         // -1..1
  moveY: number;         // -1..1 (negative = up, positive = down)
  jump: boolean;
  jumpPressed: boolean;
  attack: boolean;
  attackPressed: boolean;
  special: boolean;
  specialPressed: boolean;
  shield: boolean;
  shieldPressed: boolean;
  grab: boolean;
  grabPressed: boolean;
  smashFlickX: number;   // -1, 0, 1 on quick flick or dash
  smashFlickY: number;   // -1, 0, 1
}

export interface ActiveHitbox {
  id: number;
  ownerId: number;
  x: number;
  y: number;
  radius: number;
  damage: number;
  baseKnockback: number;
  knockbackGrowth: number;
  angle: number;
  effect: MoveSpec['effect'];
  hitlag: number;
  hitTargets: Set<number>;
  reflector?: boolean;
}

export interface Projectile {
  id: number;
  ownerId: number;
  fighterId: FighterId;
  kind: 'fireball' | 'green_fireball' | 'flame' | 'turnip' | 'egg' | 'tennis_ball' | 'bobomb_toss' | 'mario_finale' | 'wah_meteor' | 'dragon_flame';
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  damage: number;
  baseKnockback: number;
  knockbackGrowth: number;
  angle: number;
  life: number;
  maxLife: number;
  bounces: number;
  gravity: number;
  effect: MoveSpec['effect'];
  color: string;
  hitTargets: Set<number>;
  rotation: number;
}

export type ItemKind = 'smash_ball' | 'mushroom' | 'star' | 'bobomb' | 'heart';

export interface StageItem {
  id: number;
  kind: ItemKind;
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  hp: number;            // used for Smash Ball
  maxHp: number;
  life: number;
  grounded: boolean;
  state: 'floating' | 'active' | 'armed' | 'exploding';
  phase: number;
  lastHitterId: number | null;
}

export interface FighterState {
  id: number; // slotIndex 0..3
  slot: SlotConfig;
  def: FighterDefinition;
  x: number;
  y: number;
  vx: number;
  vy: number;
  facing: 1 | -1;
  grounded: boolean;
  onPlatformId: string | null;
  jumpsRemaining: number;
  action: FighterAction;
  actionFrame: number;
  currentMove: MoveKind | null;
  moveHitIds: Set<number>;
  smashCharge: number;     // 0..60 frames
  damage: number;          // 0..999%
  stocks: number;
  kos: number;
  falls: number;
  damageDealt: number;
  maxLaunchSpeed: number;
  finalSmashesUsed: number;
  hitstunFrames: number;
  hitlagFrames: number;
  invincibleFrames: number;
  respawnPlatformFrames: number;
  shieldHp: number;        // 0..100
  shieldActive: boolean;
  ledgeCooldown: number;
  ledgeSide: 'left' | 'right' | null;
  ledgePlatformId: string | null;
  grabTargetId: number | null;
  grabbedById: number | null;
  grabTimer: number;
  // Powerups & Final Smash
  hasFinalSmash: boolean;
  finalSmashTimer: number;
  giantTimer: number;      // Super Mushroom
  starTimer: number;       // Super Star invincibility
  gigaBowserTimer: number; // Bowser Final Smash transform
  superDragonTimer: number;// Yoshi Final Smash transform
  peachFloatTimer: number; // Peach hover
  upBUsed: boolean;
  dropThroughTimer: number;
  comboCount: number;
  jabStep: number;
  // Visual animation state
  animTime: number;
  squashX: number;
  squashY: number;
  hitFlash: number;
  lastDamagedTime: number;
  scale: number;
  // Last input snapshot for renderer/AI
  lastInput: InputSnapshot;
}

export interface CameraState {
  x: number;
  y: number;
  zoom: number;
  targetX: number;
  targetY: number;
  targetZoom: number;
  shakeMagnitude: number;
  shakeX: number;
  shakeY: number;
}

export interface KillSparkEvent {
  x: number;
  y: number;
  angle: number;
  timer: number;
  maxTimer: number;
}

export interface FinalSmashBanner {
  fighterId: FighterId;
  fighterName: string;
  moveName: string;
  accentColor: string;
  timer: number;
  maxTimer: number;
}

export interface GameEvent {
  type:
    | 'hit'
    | 'ko'
    | 'shield_hit'
    | 'shield_break'
    | 'jump'
    | 'smash_charge'
    | 'smash_ball_spawn'
    | 'smash_ball_break'
    | 'final_smash'
    | 'item_pickup'
    | 'explosion'
    | 'countdown'
    | 'go'
    | 'game_end'
    | 'ledge_grab'
    | 'reflect';
  x?: number;
  y?: number;
  power?: number;
  angle?: number;
  effect?: MoveSpec['effect'];
  fighterId?: FighterId;
  slotId?: number;
  color?: string;
  text?: string;
  lethal?: boolean;
}

export interface MatchStats {
  winnerSlotId: number;
  isDraw: boolean;
  durationSeconds: number;
  placements: Array<{
    slot: SlotConfig;
    fighterName: string;
    stocksLeft: number;
    kos: number;
    falls: number;
    damageDealt: number;
    maxLaunchSpeed: number;
    finalSmashesUsed: number;
    score: number;
  }>;
}

export interface GameWorld {
  config: MatchConfig;
  stage: StageDefinition;
  fighters: FighterState[];
  projectiles: Projectile[];
  items: StageItem[];
  activeHitboxes: ActiveHitbox[];
  camera: CameraState;
  frame: number;
  timeRemaining: number; // in seconds
  countdownTimer: number; // > 0 during 3..2..1..BRAWL!
  countdownStage: number; // 3, 2, 1, 0 (BRAWL), -1 (active)
  globalHitlag: number;
  slowMoTimer: number;
  paused: boolean;
  matchOver: boolean;
  matchEndTimer: number;
  showHitboxes: boolean;
  killSpark: KillSparkEvent | null;
  finalSmashBanner: FinalSmashBanner | null;
  screenFlash: number;
  screenFlashColor: string;
  darkOverlayAlpha: number;
  events: GameEvent[];
  nextEntityId: number;
  stats: MatchStats | null;
}

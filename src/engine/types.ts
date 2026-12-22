import type { BiomeId, EnemyKind, RelicId } from "@/data/worldMap";
import type { ElementAffix, WeaponRarity } from "@/data/weapons";
import type { EnemyAnimPhase, EnemyAttackMove, TelegraphType } from "./enemyAnimations";
import type { AnimState, BonePose } from "./playerAnimations";

export type PingKind = "secret" | "loot" | "heal" | "boss";

export type JumpPhase = "none" | "launch" | "apex" | "flip" | "fall" | "land";

export type PvpMode = "coop" | "sparring" | "duel";

export type AttackMoveDir = "forward" | "up" | "down" | "slide_uppercut" | "dash_lunge";

export interface ClashEvent {
  id: number;
  x: number;
  y: number;
  timer: number;
}

export interface DuelState {
  round: number;
  p1Score: number;
  p2Score: number;
  bestOf: number;
  arenaBiome: BiomeId;
  phase: "fighting" | "ko_freeze" | "round_end" | "match_over";
  phaseTimer: number;
  lastRoundWinner: 1 | 2 | null;
  matchWinner: 1 | 2 | null;
  returnRoomId: string;
}

export interface PlayerInput {
  seq: number;
  moveX: number; // -1..1 (analog magnitude: 0.15..0.72 = walk/jog, >=0.72 = full sprint)
  moveY: number; // -1..1 (down > 0.5 for pogo / drop-through / sun-slam / slide; up < -0.5 for up-slash)
  sprintHeld?: boolean;
  jumpHeld: boolean;
  jumpPressed: boolean;
  dashPressed: boolean;
  slidePressed?: boolean;
  parryPressed?: boolean;
  atk1Pressed: boolean;
  atk2Pressed: boolean;
  grapplePressed: boolean;
  interactHeld: boolean;
  interactPressed: boolean;
  healPressed: boolean;
  dropPressed: boolean;
  warpPressed: boolean;
  ping: PingKind | null;
}

export function emptyInput(): PlayerInput {
  return {
    seq: 0,
    moveX: 0,
    moveY: 0,
    sprintHeld: false,
    jumpHeld: false,
    jumpPressed: false,
    dashPressed: false,
    slidePressed: false,
    parryPressed: false,
    atk1Pressed: false,
    atk2Pressed: false,
    grapplePressed: false,
    interactHeld: false,
    interactPressed: false,
    healPressed: false,
    dropPressed: false,
    warpPressed: false,
    ping: null,
  };
}

export interface EquippedWeapon {
  id: string;
  rarity: WeaponRarity;
}

export interface Afterimage {
  x: number;
  y: number;
  facing: 1 | -1;
  alpha: number;
  color: string;
  pose?: BonePose;
  weaponId?: string;
}

export interface PlayerState {
  id: 1 | 2;
  active: boolean;
  name: string;
  x: number;
  y: number; // feet bottom-center y
  vx: number;
  vy: number;
  facing: 1 | -1;
  onGround: boolean;
  onWall: -1 | 0 | 1;
  coyoteTimer: number;
  wallCoyoteTimer: number;
  lastWallDir: -1 | 0 | 1;
  jumpBufferTimer: number;
  dashBufferTimer: number;
  slideBufferTimer: number;
  atkBufferTimer: number;
  parryBufferTimer: number;
  dropThroughTimer: number;
  dashTimer: number;
  dashCooldown: number;
  isSliding: boolean;
  slideTimer: number;
  slideCooldown: number;
  crouchUnderCeiling: boolean;
  airHangTimer: number;
  invulnTimer: number;
  parryTimer: number;
  parryCooldown: number;
  pvpStaggerTimer: number;
  pvpComboHitsTaken: number;
  pvpComboDecayTimer: number;
  activeMeleeTimer: number;
  activeMeleeId: number;
  activeMeleeBox?: { x: number; y: number; w: number; h: number };
  grappleActive: boolean;
  grappleTargetX: number;
  grappleTargetY: number;
  slamActive: boolean;
  atkCooldown: number;
  secCooldown: number;
  atkAnimTimer: number;
  atkAnimDuration: number;
  atkDir: "front" | "down" | "up";
  attackDir: AttackMoveDir;
  comboStep: 0 | 1 | 2 | 3 | 4;
  comboWindowTimer: number;
  flurryHitsLeft?: number;
  flurryTimer?: number;
  downwardTransitionLock: number;
  animState: AnimState;
  animProgress: number;
  isSprinting: boolean;
  jumpPhase: JumpPhase;
  launchTimer: number;
  flipTimer: number;
  skidTimer: number;
  airJumpsLeft: number;
  sprintRampTimer: number;
  landTimer: number;
  mantleTimer: number;
  rangedAnimTimer: number;
  healAnimTimer: number;
  aimAngle: number;
  activeWeaponDisplay: string;
  hp: number;
  maxHp: number;
  gourdCharges: number;
  maxGourdCharges: number;
  downed: boolean;
  reviveProgress: number; // 0..1
  primary: EquippedWeapon;
  secondary: EquippedWeapon;
  hurtFlash: number;
  squashX: number;
  squashY: number;
  runCycle: number;
  prevFootSin: number;
  stillTimer: number;
  afterimages: Afterimage[];
  interactHint: string | null;
}

export interface StatusEffect {
  affix: ElementAffix;
  timer: number;
  tickAccum: number;
  sourcePlayer: 1 | 2;
}

export interface EnemyState {
  id: string;
  kind: EnemyKind;
  isBoss: boolean;
  bossTitle?: string;
  x: number;
  y: number;
  vx: number;
  vy: number;
  w: number;
  h: number;
  facing: 1 | -1;
  hp: number;
  maxHp: number;
  state: "patrol" | "chase" | "telegraph" | "attack" | "recover" | "stunned";
  stateTimer: number;
  telegraphMax: number;
  attackKind: "melee" | "ranged" | "leap" | "nova";
  animPhase: EnemyAnimPhase;
  phaseProgress: number;
  phaseDuration: number;
  telegraphType: TelegraphType;
  activeMoveId?: string;
  activeMoveKind?: EnemyAttackMove["kind"];
  moveIndex?: number;
  attackHitDealt?: boolean;
  bossPhase: 1 | 2;
  hurtFlash: number;
  statuses: StatusEffect[];
  patrolOriginX: number;
  dead: boolean;
  floating: boolean;
  animTime: number;
}

export interface ProjectileState {
  id: number;
  owner: "p1" | "p2" | "enemy";
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  damage: number;
  affix: ElementAffix;
  color: string;
  life: number;
  maxLife: number;
  pierce: boolean;
  boomerang: boolean;
  ricochet: boolean;
  aoeRadius?: number;
  originX: number;
  originY: number;
  hitIds: string[];
  bounces: number;
}

export interface WorldDrop {
  id: string;
  x: number;
  y: number;
  vy: number;
  weaponId: string;
  rarity: WeaponRarity;
  droppedBy?: 1 | 2;
  bobPhase: number;
}

export interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  color: string;
  life: number;
  maxLife: number;
  gravity: number;
  glow?: boolean;
}

export interface SlashArc {
  x: number;
  y: number;
  facing: 1 | -1;
  dir: "front" | "down" | "up";
  attackDir?: AttackMoveDir;
  radius: number;
  color: string;
  glowColor: string;
  timer: number;
  maxTimer: number;
  comboStep?: 0 | 1 | 2 | 3 | 4;
  weaponId?: string;
  weaponStyle?: "cleave" | "thrust" | "heavy" | "flurry" | "ranged" | "bow";
  vfxKind?:
    | "default"
    | "polearm_sweep"
    | "polearm_360"
    | "polearm_slam"
    | "macuahuitl_chop"
    | "macuahuitl_rip"
    | "macuahuitl_exec"
    | "iklwa_thrust"
    | "iklwa_flurry"
    | "iklwa_lunge"
    | "dagger_fast"
    | "dagger_cross"
    | "dagger_spindash"
    | "shango_cleave"
    | "shango_thunder"
    | "mambele_arc"
    | "mambele_throw";
  isPogo?: boolean;
  isEnemy?: boolean;
}

export interface ImpactStarburst {
  x: number;
  y: number;
  color: string;
  coreColor: string;
  radius: number;
  rot: number;
  timer: number;
  maxTimer: number;
}

export interface RingBurst {
  x: number;
  y: number;
  color: string;
  radius: number;
  maxRadius: number;
  flatY: number; // 0.35 for grounded dust/wind rings, 1.0 for aerial burst
  timer: number;
  maxTimer: number;
  kind: "launch" | "double_jump" | "pogo" | "slam_crack" | "clash" | "parry_ring";
}

export interface FloatingText {
  id: number;
  x: number;
  y: number;
  vy: number;
  text: string;
  color: string;
  scale: number;
  life: number;
  maxLife: number;
}

export interface WorldPing {
  id: number;
  playerId: 1 | 2;
  kind: PingKind;
  label: string;
  x: number;
  y: number;
  timer: number;
}

export interface DiscoveryToast {
  id: number;
  kind: "artifact" | "lore" | "relic" | "weapon" | "synergy" | "boss";
  title: string;
  subtitle: string;
  icon?: string;
  artifactId?: string;
  loreId?: string;
  timer: number;
}

export interface WorldSnapshot {
  tick: number;
  roomId: string;
  biome: BiomeId;
  pvpMode: PvpMode;
  duelState: DuelState;
  clashEvent: ClashEvent | null;
  players: [PlayerState, PlayerState];
  enemies: EnemyState[];
  projectiles: ProjectileState[];
  drops: WorldDrop[];
  openedChests: string[];
  brokenTiles: string[];
  collectedArtifacts: string[];
  discoveredLore: string[];
  unlockedRelics: RelicId[];
  discoveredRooms: string[];
  defeatedBosses: string[];
  pings: WorldPing[];
  gold: number;
  activeBoss: { title: string; hp: number; maxHp: number } | null;
}

/**
 * Ultra-compact (<1.2 KB) 20 Hz realtime wire format — integer coordinates, zero visual/bone/tile bloat.
 * Sent over unordered, unreliable WebRTC DataChannel with bufferedAmount backpressure guard.
 */
export interface CompactPlayer {
  id: 1 | 2;
  a: 0 | 1; // active
  x: number; // integer px
  y: number;
  vx: number;
  vy: number;
  hp: number;
  mhp: number;
  f: 1 | -1; // facing
  st: AnimState; // animState
  ap: number; // animProgress (0..100 integer)
  cs: 0 | 1 | 2 | 3 | 4; // comboStep (1-4 for weapon-specific combo trees)
  sl: 0 | 1; // isSliding
  sp: 0 | 1; // isSprinting
  dn: 0 | 1; // downed
  jp: JumpPhase; // jumpPhase
  ad: AttackMoveDir; // attackDir
  w: string; // activeWeaponDisplay / primary id
  w2: string; // secondary id
  g: number; // gourdCharges
  pt: 0 | 1; // parrying active
  ps: 0 | 1; // pvpStaggered
  hf: 0 | 1; // hurtFlash
  ga?: [number, number]; // grapple target [x, y] if grappling
}

export interface CompactEnemy {
  id: string;
  k: EnemyKind;
  b?: 1; // isBoss
  x: number;
  y: number;
  vx: number;
  vy: number;
  hp: number;
  mhp: number;
  f: 1 | -1;
  s: EnemyState["state"];
  ap: EnemyAnimPhase;
  pp: number; // phaseProgress 0..100
  tt: TelegraphType;
  bp: 1 | 2; // bossPhase
  hf: 0 | 1;
}

export interface CompactProjectile {
  id: number;
  o: "p1" | "p2" | "enemy";
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
  c: string;
}

export interface CompactSnapshot {
  t: number; // tick
  ts: number; // host ms timestamp for interpolation
  rm: string; // roomId
  bi: BiomeId;
  pm: PvpMode;
  ds: [
    number, // round
    number, // p1Score
    number, // p2Score
    DuelState["phase"],
    1 | 2 | 0, // lastRoundWinner
    1 | 2 | 0, // matchWinner
    BiomeId // arenaBiome
  ];
  cl?: [number, number, number]; // clashEvent [id, x, y]
  p: [CompactPlayer, CompactPlayer];
  e: CompactEnemy[]; // ONLY active enemies within 1.3x viewport!
  pr?: CompactProjectile[];
  ab?: [string, number, number]; // activeBoss [title, hp, maxHp]
  gd: number; // gold
}

export interface CompactInput {
  q: number; // seq
  x: number; // moveX (-100..100)
  y: number; // moveY (-100..100)
  b: number; // bitmask of held/pressed flags
  pg?: PingKind;
}

export type DiscreteNetEvent =
  | {
      kind: "PROGRESS_SYNC";
      roomId: string;
      biome: BiomeId;
      pvpMode: PvpMode;
      duelState: DuelState;
      openedChests: string[];
      brokenTiles: string[];
      collectedArtifacts: string[];
      discoveredLore: string[];
      unlockedRelics: RelicId[];
      discoveredRooms: string[];
      defeatedBosses: string[];
      drops: WorldDrop[];
      pings: WorldPing[];
      gold: number;
    }
  | { kind: "DUEL_KO"; winner: 1 | 2; p1Score: number; p2Score: number; round: number }
  | { kind: "ARTIFACT_FOUND"; artifactId: string }
  | { kind: "WEAPON_DROP"; drops: WorldDrop[] }
  | { kind: "MODE_CHANGE"; pvpMode: PvpMode; duelState: DuelState; roomId: string; biome: BiomeId };

export interface NetTelemetry {
  fps: number;
  minFps: number;
  pingMs: number;
  kbps: number;
  avgSnapBytes: number;
  lastSnapBytes: number;
  bufferedAmount: number;
  maxBufferedAmount: number;
  droppedFrames: number;
  transport: "none" | "webrtc" | "relay";
}

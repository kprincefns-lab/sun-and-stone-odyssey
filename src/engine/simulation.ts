import {
  BIOMES,
  DUEL_ARENA_ROOM_ID,
  ROOM_ROWS,
  START_ROOM_ID,
  TILE_SIZE,
  WORLD_ROOMS,
  type BiomeId,
  type EnemyKind,
  type RelicId,
  type RoomDef,
} from "@/data/worldMap";
import {
  AFFIX_META,
  WEAPONS,
  checkElementalSynergy,
  getWeaponDamage,
  type ElementAffix,
  type WeaponRarity,
} from "@/data/weapons";
import { ARTIFACTS, LORE_TABLETS } from "@/data/artifactsLore";
import { soundEngine } from "./audio";
import { getEnemyMoveset } from "./enemyRigs";
import {
  applyCeilingPopUpBoost,
  computeCeilingPopUpEntry,
  detectPlayerRoomExit,
  findVerticalShaftSpan,
} from "./roomTransition";
import { loadProgress, saveProgress, type SavedProgress } from "./saveSystem";
import { getWeaponAnimStyle } from "./skeletonRig";
import { getWeaponComboHit, getWeaponComboTree, type ComboStepNum } from "./weaponCombos";
import {
  emptyInput,
  type AttackMoveDir,
  type ClashEvent,
  type CompactEnemy,
  type CompactPlayer,
  type CompactProjectile,
  type CompactSnapshot,
  type DiscoveryToast,
  type DiscreteNetEvent,
  type DuelState,
  type EnemyState,
  type FloatingText,
  type ImpactStarburst,
  type Particle,
  type PingKind,
  type PlayerInput,
  type PlayerState,
  type ProjectileState,
  type PvpMode,
  type RingBurst,
  type SlashArc,
  type WorldDrop,
  type WorldPing,
  type WorldSnapshot,
} from "./types";

export const FIXED_DT = 1 / 60;

const GRAVITY = 1680;
const MAX_FALL = 780;
const WALK_SPEED = 245;
const SPRINT_SPEED = Math.round(WALK_SPEED * 1.35); // 331 px/s (1.35x base walk speed)
const JUMP_VEL = -685;
const DOUBLE_JUMP_VEL = -605;
const WALL_SLIDE_MAX = 135;
const COYOTE_TIME = 0.1;
const WALL_COYOTE_TIME = 0.1;
const JUMP_BUFFER_TIME = 0.12;
const ACTION_BUFFER_TIME = 0.12;
const SLIDE_DURATION = 0.38;
const SLIDE_SPEED = 490;
const SLIDE_COOLDOWN = 0.3;
const PLAYER_W = 28;
const PLAYER_H = 54;
const SLIDE_H = 27; // Exact 50% hurtbox height reduction during tactical slide!

const PING_LABELS: Record<PingKind, string> = {
  secret: "Secret Here!",
  loot: "Loot!",
  heal: "Heal!",
  boss: "Boss!",
};

export class MetroidvaniaEngine {
  public tick = 0;
  public roomId: string = START_ROOM_ID;
  public pvpMode: PvpMode = "coop";
  public duelState: DuelState = {
    round: 1,
    p1Score: 0,
    p2Score: 0,
    bestOf: 5,
    arenaBiome: "tenochtitlan",
    phase: "fighting",
    phaseTimer: 0,
    lastRoundWinner: null,
    matchWinner: null,
    returnRoomId: START_ROOM_ID,
  };
  public clashEvent: ClashEvent | null = null;
  public players: [PlayerState, PlayerState];
  public enemies: EnemyState[] = [];
  public projectiles: ProjectileState[] = [];
  public drops: WorldDrop[] = [];
  public particles: Particle[] = [];
  private particlePool: Particle[] = [];
  public slashArcs: SlashArc[] = [];
  public impactStarbursts: ImpactStarburst[] = [];
  public ringBursts: RingBurst[] = [];
  public floatingTexts: FloatingText[] = [];
  public pings: WorldPing[] = [];
  public toasts: DiscoveryToast[] = [];

  public progress: SavedProgress;
  public hitStopTimer = 0;
  public shakeTimer = 0;
  public shakeIntensity = 0;
  public cameraPunchX = 0;
  public cameraPunchY = 0;
  public roomTransitionFlash = 0;
  public cameraX = 0;
  public cameraY = 0;
  public isGuestMode = false;

  // Guest 60ms interpolation buffer & authoritative reconciliation state
  private guestSnapBuffer: Array<{ recvMs: number; snap: CompactSnapshot }> = [];
  private latestAuthP2: CompactPlayer | null = null;
  private prevGuestAnim: [string, string] = ["IDLE", "IDLE"];
  private lastProgressSig = "";

  private nextProjId = 1;
  private nextTextId = 1;
  private nextPingId = 1;
  private nextToastId = 1;
  private nextClashId = 1;
  private nextMeleeId = 1;
  private lastGuestClashId = 0;
  private pendingPvpMeleeHits: Array<{
    attackerId: 1 | 2;
    meleeId: number;
    dmg: number;
    affix: ElementAffix;
    attackDir: AttackMoveDir;
    isFinisher: boolean;
    isPogo: boolean;
    box: { x: number; y: number; w: number; h: number };
  }> = [];
  private saveCooldown = 0;
  private onLoreOpen?: (loreId: string) => void;
  private onArtifactOpen?: (artifactId: string) => void;
  private onDiscreteNetEvent?: (ev: DiscreteNetEvent) => void;

  constructor(callbacks?: {
    onLoreOpen?: (loreId: string) => void;
    onArtifactOpen?: (artifactId: string) => void;
    onDiscreteNetEvent?: (ev: DiscreteNetEvent) => void;
  }) {
    this.onLoreOpen = callbacks?.onLoreOpen;
    this.onArtifactOpen = callbacks?.onArtifactOpen;
    this.onDiscreteNetEvent = callbacks?.onDiscreteNetEvent;
    this.progress = loadProgress();
    if (!WORLD_ROOMS[this.progress.currentRoomId] || this.progress.currentRoomId === DUEL_ARENA_ROOM_ID) {
      this.progress.currentRoomId = START_ROOM_ID;
    }
    this.roomId = this.progress.currentRoomId;
    this.players = [
      this.createPlayer(1, true, 180, 14 * TILE_SIZE),
      this.createPlayer(2, false, 230, 14 * TILE_SIZE),
    ];
    this.syncPlayerStatsFromArtifacts();
    this.loadRoom(this.roomId, 180, 14 * TILE_SIZE, false);
  }

  private createPlayer(id: 1 | 2, active: boolean, x: number, y: number): PlayerState {
    const isP1 = id === 1;
    return {
      id,
      active,
      name: isP1 ? "Tonatiuh (P1)" : "Kandake (P2)",
      x,
      y,
      vx: 0,
      vy: 0,
      facing: 1,
      onGround: false,
      onWall: 0,
      coyoteTimer: 0,
      wallCoyoteTimer: 0,
      lastWallDir: 0,
      jumpBufferTimer: 0,
      dashBufferTimer: 0,
      slideBufferTimer: 0,
      atkBufferTimer: 0,
      parryBufferTimer: 0,
      dropThroughTimer: 0,
      dashTimer: 0,
      dashCooldown: 0,
      isSliding: false,
      slideTimer: 0,
      slideCooldown: 0,
      crouchUnderCeiling: false,
      airHangTimer: 0,
      invulnTimer: 0,
      parryTimer: 0,
      parryCooldown: 0,
      pvpStaggerTimer: 0,
      pvpComboHitsTaken: 0,
      pvpComboDecayTimer: 0,
      activeMeleeTimer: 0,
      activeMeleeId: 0,
      grappleActive: false,
      grappleTargetX: 0,
      grappleTargetY: 0,
      slamActive: false,
      atkCooldown: 0,
      secCooldown: 0,
      atkAnimTimer: 0,
      atkAnimDuration: 0.22,
      atkDir: "front",
      attackDir: "forward",
      comboStep: 0,
      comboWindowTimer: 0,
      downwardTransitionLock: 0,
      animState: "IDLE",
      animProgress: 0,
      isSprinting: false,
      jumpPhase: "none",
      launchTimer: 0,
      flipTimer: 0,
      skidTimer: 0,
      airJumpsLeft: 1,
      sprintRampTimer: 0,
      landTimer: 0,
      mantleTimer: 0,
      rangedAnimTimer: 0,
      healAnimTimer: 0,
      aimAngle: 0,
      activeWeaponDisplay: isP1 ? this.progress.p1Primary.id : this.progress.p2Primary.id,
      hp: 100,
      maxHp: 100,
      gourdCharges: 3,
      maxGourdCharges: 3,
      downed: false,
      reviveProgress: 0,
      primary: isP1 ? { ...this.progress.p1Primary } : { ...this.progress.p2Primary },
      secondary: isP1 ? { ...this.progress.p1Secondary } : { ...this.progress.p2Secondary },
      hurtFlash: 0,
      squashX: 1,
      squashY: 1,
      runCycle: 0,
      prevFootSin: 0,
      stillTimer: 0,
      afterimages: [],
      interactHint: null,
    };
  }

  public getActiveBiome(): BiomeId {
    if (this.roomId === DUEL_ARENA_ROOM_ID) {
      return this.duelState.arenaBiome;
    }
    return this.getRoom().biome;
  }

  public getPlayerHeight(p: PlayerState): number {
    return p.isSliding || p.crouchUnderCeiling ? SLIDE_H : PLAYER_H;
  }

  public hasStandingHeadroom(p: PlayerState): boolean {
    const halfW = PLAYER_W / 2 - 3;
    const leftCol = Math.floor((p.x - halfW) / TILE_SIZE);
    const rightCol = Math.floor((p.x + halfW) / TILE_SIZE);
    const standTopRow = Math.floor((p.y - PLAYER_H + 3) / TILE_SIZE);
    const slideTopRow = Math.floor((p.y - SLIDE_H - 1) / TILE_SIZE);
    for (let r = standTopRow; r <= slideTopRow; r++) {
      for (let c = leftCol; c <= rightCol; c++) {
        if (this.isSolidTile(c, r)) return false;
      }
    }
    return true;
  }

  public setPvpMode(mode: PvpMode, arenaBiome?: BiomeId) {
    if (arenaBiome) {
      this.duelState.arenaBiome = arenaBiome;
    }
    const prevMode = this.pvpMode;
    this.pvpMode = mode;

    if (mode === "duel") {
      if (this.roomId !== DUEL_ARENA_ROOM_ID) {
        this.duelState.returnRoomId = this.roomId || START_ROOM_ID;
      }
      this.duelState.round = 1;
      this.duelState.p1Score = 0;
      this.duelState.p2Score = 0;
      this.duelState.bestOf = 5;
      this.duelState.phase = "fighting";
      this.duelState.phaseTimer = 0;
      this.duelState.lastRoundWinner = null;
      this.duelState.matchWinner = null;

      this.players[1].active = true;
      this.loadRoom(DUEL_ARENA_ROOM_ID, 5.5 * TILE_SIZE, 10 * TILE_SIZE, true);
      this.resetDuelRoundPositions();
      this.addFloatingText(14 * TILE_SIZE, 6 * TILE_SIZE, "1v1 DUEL — ROUND 1!", "#fde047", 1.45);
    } else {
      if (prevMode === "duel" || this.roomId === DUEL_ARENA_ROOM_ID) {
        const retId = WORLD_ROOMS[this.duelState.returnRoomId] ? this.duelState.returnRoomId : START_ROOM_ID;
        this.loadRoom(retId, 180, 14 * TILE_SIZE, true);
      }
      const label = mode === "sparring" ? "FREE-FOR-ALL SPARRING PvP ON!" : "CO-OP MODE ENABLED";
      this.addFloatingText(this.players[0].x, this.players[0].y - 72, label, mode === "sparring" ? "#fb7185" : "#2dd4bf", 1.25);
    }

    this.onDiscreteNetEvent?.({
      kind: "MODE_CHANGE",
      pvpMode: this.pvpMode,
      duelState: { ...this.duelState },
      roomId: this.roomId,
      biome: this.getActiveBiome(),
    });
    this.emitProgressSync(true);
  }

  public rematchDuel(arenaBiome?: BiomeId) {
    if (arenaBiome) this.duelState.arenaBiome = arenaBiome;
    this.pvpMode = "duel";
    this.duelState.round = 1;
    this.duelState.p1Score = 0;
    this.duelState.p2Score = 0;
    this.duelState.phase = "fighting";
    this.duelState.phaseTimer = 0;
    this.duelState.lastRoundWinner = null;
    this.duelState.matchWinner = null;
    this.players[1].active = true;
    if (this.roomId !== DUEL_ARENA_ROOM_ID) {
      this.loadRoom(DUEL_ARENA_ROOM_ID, 5.5 * TILE_SIZE, 10 * TILE_SIZE, true);
    }
    this.resetDuelRoundPositions();
    this.addFloatingText(14 * TILE_SIZE, 6 * TILE_SIZE, "REMATCH — ROUND 1!", "#fde047", 1.45);
    this.onDiscreteNetEvent?.({
      kind: "MODE_CHANGE",
      pvpMode: this.pvpMode,
      duelState: { ...this.duelState },
      roomId: this.roomId,
      biome: this.getActiveBiome(),
    });
    this.emitProgressSync(true);
  }

  private resetDuelRoundPositions() {
    this.projectiles = [];
    this.slashArcs = [];
    this.clashEvent = null;
    this.pendingPvpMeleeHits = [];

    const [p1, p2] = this.players;
    const setups: Array<[PlayerState, number, 1 | -1]> = [
      [p1, 5.5 * TILE_SIZE, 1],
      [p2, 22.5 * TILE_SIZE, -1],
    ];
    for (const [p, sx, face] of setups) {
      p.active = true;
      p.x = sx;
      p.y = 10 * TILE_SIZE;
      p.vx = 0;
      p.vy = 0;
      p.facing = face;
      p.hp = p.maxHp;
      p.gourdCharges = p.maxGourdCharges;
      p.downed = false;
      p.reviveProgress = 0;
      p.invulnTimer = 0.5;
      p.hurtFlash = 0;
      p.isSliding = false;
      p.slideTimer = 0;
      p.crouchUnderCeiling = false;
      p.dashTimer = 0;
      p.dashCooldown = 0;
      p.parryTimer = 0;
      p.pvpStaggerTimer = 0;
      p.pvpComboHitsTaken = 0;
      p.activeMeleeTimer = 0;
      p.grappleActive = false;
      p.slamActive = false;
      p.atkAnimTimer = 0;
      p.atkCooldown = 0;
      p.interactHint = null;
      p.afterimages = [];
    }
    this.spawnBurst(p1.x, p1.y - 26, "#2dd4bf", 16);
    this.spawnBurst(p2.x, p2.y - 26, "#fb7185", 16);
    soundEngine.setBiomeAudio(this.getActiveBiome(), "boss");
  }

  public hasPerk(perkKey: (typeof ARTIFACTS)[number]["perkKey"]): boolean {
    return this.progress.equippedArtifacts.some((aid) => {
      const a = ARTIFACTS.find((x) => x.id === aid);
      return a?.perkKey === perkKey;
    });
  }

  public syncPlayerStatsFromArtifacts() {
    const vitality = this.hasPerk("vitality");
    const maxHp = vitality ? 130 : 100;
    const maxGourd = vitality ? 4 : 3;
    for (const p of this.players) {
      const diff = maxHp - p.maxHp;
      p.maxHp = maxHp;
      if (diff > 0) p.hp = Math.min(p.maxHp, p.hp + diff);
      p.hp = Math.min(p.hp, p.maxHp);
      p.maxGourdCharges = maxGourd;
      p.gourdCharges = Math.min(p.gourdCharges, p.maxGourdCharges);
    }
  }

  public toggleEquipArtifact(artifactId: string) {
    if (!this.progress.collectedArtifacts.includes(artifactId)) return;
    const eq = this.progress.equippedArtifacts;
    const idx = eq.indexOf(artifactId);
    if (idx >= 0) {
      eq.splice(idx, 1);
    } else if (eq.length < 3) {
      eq.push(artifactId);
    } else {
      eq.shift();
      eq.push(artifactId);
    }
    this.syncPlayerStatsFromArtifacts();
    this.persistNow();
  }

  public setPlayer2Active(active: boolean) {
    const p1 = this.players[0];
    const p2 = this.players[1];
    p2.active = active;
    if (active) {
      if (this.pvpMode === "duel" && this.roomId === DUEL_ARENA_ROOM_ID) {
        this.resetDuelRoundPositions();
      } else {
        p2.x = p1.x + 42 * (p1.facing === 1 ? -1 : 1);
        p2.y = p1.y;
        p2.vx = 0;
        p2.vy = 0;
        p2.hp = p2.maxHp;
        p2.downed = false;
      }
      this.spawnBurst(p2.x, p2.y - 26, "#fbbf24", 22);
      this.addFloatingText(p2.x, p2.y - 60, "PLAYER 2 JOINED!", "#fde047", 1.25);
    }
  }

  public getRoom(): RoomDef {
    return WORLD_ROOMS[this.roomId] ?? WORLD_ROOMS[START_ROOM_ID];
  }

  public getTile(col: number, row: number): string {
    const room = this.getRoom();
    if (col >= room.cols) {
      if (row >= 0 && row < ROOM_ROWS && room.grid[row][room.cols - 1] === ".") return ".";
      return "#";
    }
    if (col < 0) {
      if (row >= 0 && row < ROOM_ROWS && room.grid[row][0] === ".") return ".";
      return "#";
    }
    if (row < 0) {
      if (col >= 0 && col < room.cols && room.grid[0][col] === ".") return ".";
      return "#";
    }
    if (row >= ROOM_ROWS) {
      if (col >= 0 && col < room.cols && room.grid[ROOM_ROWS - 1][col] === ".") return ".";
      return "#";
    }
    const ch = room.grid[row][col];
    if ((ch === "B" || ch === "C") && this.progress.brokenTiles.includes(`${room.id}:${col}:${row}`)) {
      return ".";
    }
    return ch;
  }

  public isSolidTile(col: number, row: number): boolean {
    const ch = this.getTile(col, row);
    return ch === "#" || ch === "B" || ch === "C";
  }

  public loadRoom(targetRoomId: string, spawnX: number, spawnY: number, playAudio = true) {
    const room = WORLD_ROOMS[targetRoomId];
    if (!room) return;
    this.roomId = room.id;
    if (room.id !== DUEL_ARENA_ROOM_ID) {
      this.progress.currentRoomId = room.id;
      if (!this.progress.discoveredRooms.includes(room.id)) {
        this.progress.discoveredRooms.push(room.id);
      }
    }

    this.roomTransitionFlash = 0.25;
    this.projectiles = [];
    this.drops = [];
    this.slashArcs = [];
    this.pings = [];
    this.pendingPvpMeleeHits = [];

    // Place active players cleanly
    const p1 = this.players[0];
    const p2 = this.players[1];
    p1.x = spawnX;
    p1.y = spawnY;
    p1.vx = 0;
    p1.vy = 0;
    p1.grappleActive = false;
    p1.slamActive = false;
    p1.isSliding = false;
    p1.crouchUnderCeiling = false;
    p1.interactHint = null;
    if (p2.active) {
      p2.x = Math.max(52, Math.min(room.cols * TILE_SIZE - 52, spawnX + 36));
      p2.y = spawnY;
      p2.vx = 0;
      p2.vy = 0;
      p2.grappleActive = false;
      p2.slamActive = false;
      p2.isSliding = false;
      p2.crouchUnderCeiling = false;
      p2.interactHint = null;
    }

    // Spawn enemies (skip defeated bosses)
    this.enemies = [];
    for (const sp of room.enemies) {
      if (sp.isBoss && this.progress.defeatedBosses.includes(sp.id)) continue;
      this.enemies.push(this.createEnemy(sp.id, sp.kind, sp.x, sp.y, !!sp.isBoss, sp.bossTitle));
    }

    if (playAudio) {
      const biome = BIOMES[this.getActiveBiome()];
      soundEngine.playBgm(
        this.pvpMode === "duel" || this.enemies.some((e) => e.isBoss) ? "sanctum_boss" : biome.bgmTrack
      );
    }

    if (room.id !== DUEL_ARENA_ROOM_ID) {
      this.persistNow();
    }
  }

  private createEnemy(
    id: string,
    kind: EnemyKind,
    x: number,
    y: number,
    isBoss: boolean,
    bossTitle?: string
  ): EnemyState {
    const stats: Record<EnemyKind, { hp: number; w: number; h: number; floating: boolean }> = {
      jaguar_warrior: { hp: 82, w: 46, h: 48, floating: false },
      cenote_stalker: { hp: 62, w: 40, h: 46, floating: true },
      granite_sentinel: { hp: 92, w: 42, h: 52, floating: false },
      bronze_leopard: { hp: 105, w: 46, h: 66, floating: false },
      sand_wraith: { hp: 90, w: 42, h: 64, floating: false },
      inkanyamba: { hp: 96, w: 54, h: 52, floating: true },
      boss_jaguar: { hp: 420, w: 74, h: 94, floating: false },
      boss_serpent: { hp: 480, w: 84, h: 92, floating: true },
      boss_sentinel: { hp: 520, w: 82, h: 98, floating: false },
      boss_lion: { hp: 560, w: 82, h: 98, floating: false },
      boss_leopard: { hp: 550, w: 80, h: 96, floating: false },
      boss_eclipse: { hp: 780, w: 88, h: 104, floating: true },
    };
    const s = stats[kind];
    return {
      id,
      kind,
      isBoss,
      bossTitle,
      x,
      y,
      vx: 0,
      vy: 0,
      w: s.w,
      h: s.h,
      facing: -1,
      hp: s.hp,
      maxHp: s.hp,
      state: "patrol",
      stateTimer: 0.6,
      telegraphMax: 0.42,
      attackKind: kind === "cenote_stalker" || kind === "boss_serpent" || kind === "inkanyamba" ? "ranged" : "melee",
      animPhase: "IDLE",
      phaseProgress: 0,
      phaseDuration: 0.6,
      telegraphType: "none",
      moveIndex: 0,
      attackHitDealt: false,
      bossPhase: 1,
      hurtFlash: 0,
      statuses: [],
      patrolOriginX: x,
      dead: false,
      floating: s.floating,
      animTime: Math.random() * 5,
    };
  }

  public fastTravelToRoom(roomId: string) {
    const room = WORLD_ROOMS[roomId];
    if (!room || !this.progress.discoveredRooms.includes(roomId)) return;
    if (this.pvpMode === "duel") this.pvpMode = "coop";
    const sx = room.shrine ? room.shrine.x + 28 : 140;
    const sy = room.shrine ? room.shrine.y : 14 * TILE_SIZE;
    this.loadRoom(roomId, sx, sy, true);
    this.addFloatingText(sx, sy - 64, `WARPED: ${room.name.toUpperCase()}`, "#fbbf24", 1.15);
  }

  public step(p1Input: PlayerInput, p2Input: PlayerInput) {
    if (this.isGuestMode) {
      // Guest runs local 60 FPS client-side prediction for P2 + smooth 60ms interpolation for P1 & enemies, completely decoupled from network!
      this.stepGuestFrame(p2Input, FIXED_DT);
      return;
    }

    this.tick++;
    const dt = FIXED_DT;

    // Hit-stop freeze frames for crisp Dead Cells impact / Blade Clashes / Parries
    if (this.hitStopTimer > 0) {
      this.hitStopTimer = Math.max(0, this.hitStopTimer - dt);
      this.stepVisualsOnly(dt * 0.25);
      return;
    }

    // 1v1 Duel Round / KO Slow-Mo State Machine
    if (this.pvpMode === "duel" && this.duelState.phase !== "fighting") {
      this.duelState.phaseTimer = Math.max(0, this.duelState.phaseTimer - dt);
      const visualScale = this.duelState.phase === "ko_freeze" ? 0.22 : 1.0;
      this.stepVisualsOnly(dt * visualScale);
      if (this.duelState.phase === "ko_freeze" && this.duelState.phaseTimer <= 0) {
        const winner = this.duelState.lastRoundWinner;
        if (winner === 1) this.duelState.p1Score++;
        else if (winner === 2) this.duelState.p2Score++;
        const winsNeeded = Math.ceil(this.duelState.bestOf / 2);
        if (this.duelState.p1Score >= winsNeeded || this.duelState.p2Score >= winsNeeded) {
          this.duelState.phase = "match_over";
          this.duelState.matchWinner = this.duelState.p1Score >= winsNeeded ? 1 : 2;
          this.duelState.phaseTimer = 0;
          soundEngine.playSfx("artifact", 0.9);
        } else {
          this.duelState.phase = "round_end";
          this.duelState.phaseTimer = 2.0; // Auto-start next round after 2 seconds
        }
        if (winner) {
          this.onDiscreteNetEvent?.({
            kind: "DUEL_KO",
            winner,
            p1Score: this.duelState.p1Score,
            p2Score: this.duelState.p2Score,
            round: this.duelState.round,
          });
          this.emitProgressSync(true);
        }
      } else if (this.duelState.phase === "round_end" && this.duelState.phaseTimer <= 0) {
        this.duelState.round++;
        this.duelState.phase = "fighting";
        this.duelState.lastRoundWinner = null;
        this.resetDuelRoundPositions();
        this.addFloatingText(14 * TILE_SIZE, 6 * TILE_SIZE, `ROUND ${this.duelState.round} — FIGHT!`, "#fde047", 1.45);
        this.emitProgressSync(true);
      }
      return;
    }

    const inputs: [PlayerInput, PlayerInput] = [p1Input, this.players[1].active ? p2Input : emptyInput()];
    this.pendingPvpMeleeHits = [];

    for (let i = 0; i < 2; i++) {
      const p = this.players[i];
      if (!p.active) continue;
      this.stepPlayer(p, inputs[i], dt);
    }

    // Resolve PvP Blade-on-Blade Clashes & PvP melee hits deterministically after both players step!
    if (this.pvpMode !== "coop" && this.players[0].active && this.players[1].active) {
      this.resolvePvpMeleeAndClashes();
    }

    this.stepEnemies(dt);
    this.stepProjectiles(dt);
    this.stepDrops(dt);
    this.stepVisualsOnly(dt);
    if (this.pvpMode !== "duel") {
      this.checkRoomExits();
      this.checkBothDowned();
    }

    if (this.tick % 10 === 0) {
      this.emitProgressSync(false);
    }

    if (this.tick % 20 === 0) {
      this.updateDynamicBiomeAudio();
    }

    this.saveCooldown -= dt;
    if (this.saveCooldown <= 0) {
      this.saveCooldown = 4.0;
      this.persistNow();
    }
  }

  public updateDynamicBiomeAudio() {
    const activeBiome = this.getActiveBiome();
    const hasLiveBoss = this.pvpMode === "duel" || this.enemies.some((e) => e.isBoss && !e.dead);
    if (hasLiveBoss) {
      soundEngine.setBiomeAudio(activeBiome, "boss");
      return;
    }
    const activePlayers = this.players.filter((p) => p.active && !p.downed);
    const inCombat = this.enemies.some((e) => {
      if (e.dead) return false;
      if (e.state === "telegraph" || e.state === "attack" || e.state === "stunned") return true;
      return activePlayers.some((p) => Math.hypot(p.x - e.x, p.y - e.y) < 360);
    });
    soundEngine.setBiomeAudio(activeBiome, inCombat ? "combat" : "explore");
  }

  private stepVisualsOnly(dt: number) {
    if (this.roomTransitionFlash > 0) this.roomTransitionFlash = Math.max(0, this.roomTransitionFlash - dt);
    if (this.shakeTimer > 0) this.shakeTimer = Math.max(0, this.shakeTimer - dt);
    if (this.clashEvent) {
      this.clashEvent.timer -= dt;
      if (this.clashEvent.timer <= 0) this.clashEvent = null;
    }
    this.cameraPunchX *= Math.pow(0.015, dt);
    this.cameraPunchY *= Math.pow(0.015, dt);
    if (Math.abs(this.cameraPunchX) < 0.08) this.cameraPunchX = 0;
    if (Math.abs(this.cameraPunchY) < 0.08) this.cameraPunchY = 0;

    // O(1) swap-remove + object pool recycling for particles (zero per-frame GC spikes!)
    const pts = this.particles;
    for (let i = pts.length - 1; i >= 0; i--) {
      const pt = pts[i];
      pt.life -= dt;
      if (pt.life <= 0) {
        const lastIdx = pts.length - 1;
        if (i !== lastIdx) pts[i] = pts[lastIdx];
        pts.pop();
        if (this.particlePool.length < 400) this.particlePool.push(pt);
        continue;
      }
      pt.vy += pt.gravity * dt;
      pt.x += pt.vx * dt;
      pt.y += pt.vy * dt;
    }

    for (let i = this.slashArcs.length - 1; i >= 0; i--) {
      this.slashArcs[i].timer -= dt;
      if (this.slashArcs[i].timer <= 0) this.slashArcs.splice(i, 1);
    }

    for (let i = this.impactStarbursts.length - 1; i >= 0; i--) {
      this.impactStarbursts[i].timer -= dt;
      if (this.impactStarbursts[i].timer <= 0) this.impactStarbursts.splice(i, 1);
    }

    for (let i = this.ringBursts.length - 1; i >= 0; i--) {
      this.ringBursts[i].timer -= dt;
      if (this.ringBursts[i].timer <= 0) this.ringBursts.splice(i, 1);
    }

    for (let i = this.floatingTexts.length - 1; i >= 0; i--) {
      const ft = this.floatingTexts[i];
      ft.life -= dt;
      ft.y += ft.vy * dt;
      ft.vy *= 0.94;
      if (ft.life <= 0) this.floatingTexts.splice(i, 1);
    }

    for (let i = this.pings.length - 1; i >= 0; i--) {
      this.pings[i].timer -= dt;
      if (this.pings[i].timer <= 0) this.pings.splice(i, 1);
    }

    for (let i = this.toasts.length - 1; i >= 0; i--) {
      this.toasts[i].timer -= dt;
      if (this.toasts[i].timer <= 0) this.toasts.splice(i, 1);
    }

    for (const p of this.players) {
      for (let i = p.afterimages.length - 1; i >= 0; i--) {
        p.afterimages[i].alpha -= dt * 3.8;
        if (p.afterimages[i].alpha <= 0) p.afterimages.splice(i, 1);
      }
    }
  }

  private stepPlayer(p: PlayerState, inp: PlayerInput, dt: number) {
    // Cooldowns & timers
    if (p.coyoteTimer > 0) p.coyoteTimer = Math.max(0, p.coyoteTimer - dt);
    if (p.wallCoyoteTimer > 0) p.wallCoyoteTimer = Math.max(0, p.wallCoyoteTimer - dt);
    if (p.jumpBufferTimer > 0) p.jumpBufferTimer = Math.max(0, p.jumpBufferTimer - dt);
    if (p.dashBufferTimer > 0) p.dashBufferTimer = Math.max(0, p.dashBufferTimer - dt);
    if (p.slideBufferTimer > 0) p.slideBufferTimer = Math.max(0, p.slideBufferTimer - dt);
    if (p.atkBufferTimer > 0) p.atkBufferTimer = Math.max(0, p.atkBufferTimer - dt);
    if (p.parryBufferTimer > 0) p.parryBufferTimer = Math.max(0, p.parryBufferTimer - dt);
    if (p.dropThroughTimer > 0) p.dropThroughTimer = Math.max(0, p.dropThroughTimer - dt);
    if (p.downwardTransitionLock > 0) p.downwardTransitionLock = Math.max(0, p.downwardTransitionLock - dt);
    if (p.dashCooldown > 0) p.dashCooldown = Math.max(0, p.dashCooldown - dt);
    if (p.slideCooldown > 0) p.slideCooldown = Math.max(0, p.slideCooldown - dt);
    if (p.airHangTimer > 0) p.airHangTimer = Math.max(0, p.airHangTimer - dt);
    if (p.invulnTimer > 0) p.invulnTimer = Math.max(0, p.invulnTimer - dt);
    if (p.parryTimer > 0) p.parryTimer = Math.max(0, p.parryTimer - dt);
    if (p.parryCooldown > 0) p.parryCooldown = Math.max(0, p.parryCooldown - dt);
    if (p.pvpStaggerTimer > 0) p.pvpStaggerTimer = Math.max(0, p.pvpStaggerTimer - dt);
    if (p.pvpComboDecayTimer > 0) {
      p.pvpComboDecayTimer = Math.max(0, p.pvpComboDecayTimer - dt);
      if (p.pvpComboDecayTimer === 0) p.pvpComboHitsTaken = 0;
    }
    if (p.activeMeleeTimer > 0) {
      p.activeMeleeTimer = Math.max(0, p.activeMeleeTimer - dt);
      if (p.activeMeleeTimer === 0) p.activeMeleeBox = undefined;
    }
    if (p.atkCooldown > 0) p.atkCooldown = Math.max(0, p.atkCooldown - dt);
    if (p.secCooldown > 0) p.secCooldown = Math.max(0, p.secCooldown - dt);
    if (p.atkAnimTimer > 0) p.atkAnimTimer = Math.max(0, p.atkAnimTimer - dt);
    if (p.comboWindowTimer > 0) {
      p.comboWindowTimer = Math.max(0, p.comboWindowTimer - dt);
      if (p.comboWindowTimer === 0) p.comboStep = 0;
    }
    // Zulu Iklwa Hit 2: rapid 3-hit triple-jab flurry (fires 2 extra micro-jabs over 220ms pushing enemies back)
    if ((p.flurryHitsLeft ?? 0) > 0) {
      p.flurryTimer = (p.flurryTimer ?? 0) - dt;
      if (p.flurryTimer <= 0) {
        p.flurryHitsLeft = (p.flurryHitsLeft ?? 1) - 1;
        p.flurryTimer = 0.072;
        const fw = WEAPONS[p.primary.id] ?? WEAPONS.zulu_iklwa;
        const jabDmg = Math.max(6, Math.round(getWeaponDamage(fw, p.primary.rarity) * 0.44));
        const jabX = p.x + p.facing * (fw.range * 0.65);
        const jabY = p.y - 28;
        p.vx += p.facing * 55;
        soundEngine.playSfx("slash_spear", 0.44);
        this.spawnBurst(jabX + p.facing * 14, jabY + (Math.random() - 0.5) * 14, "#FFE27A", 5);
        for (const e of this.enemies) {
          if (e.dead) continue;
          if (Math.abs(e.x - jabX) < fw.range * 0.78 + e.w * 0.4 && Math.abs(e.y - e.h * 0.5 - jabY) < 48 + e.h * 0.4) {
            this.damageEnemy(e, jabDmg, fw.affix, p.id, p.x, false);
            if (!e.isBoss) e.vx = p.facing * 235;
            this.impactStarbursts.push({
              x: (p.x + e.x) * 0.5 + p.facing * 10,
              y: e.y - e.h * 0.5 + (Math.random() - 0.5) * 16,
              color: "#FFE27A",
              coreColor: "#FFFFFF",
              radius: 20,
              rot: Math.random() * Math.PI,
              timer: 0.1,
              maxTimer: 0.1,
            });
          }
        }
      }
    }
    if (p.launchTimer > 0) p.launchTimer = Math.max(0, p.launchTimer - dt);
    if (p.flipTimer > 0) p.flipTimer = Math.max(0, p.flipTimer - dt);
    if (p.skidTimer > 0) p.skidTimer = Math.max(0, p.skidTimer - dt);
    if (p.landTimer > 0) p.landTimer = Math.max(0, p.landTimer - dt);
    if (p.mantleTimer > 0) p.mantleTimer = Math.max(0, p.mantleTimer - dt);
    if (p.rangedAnimTimer > 0) {
      p.rangedAnimTimer = Math.max(0, p.rangedAnimTimer - dt);
      if (p.rangedAnimTimer === 0) p.activeWeaponDisplay = p.primary.id;
    } else {
      p.activeWeaponDisplay = p.primary.id;
    }
    if (p.healAnimTimer > 0) p.healAnimTimer = Math.max(0, p.healAnimTimer - dt);
    if (p.hurtFlash > 0) p.hurtFlash = Math.max(0, p.hurtFlash - dt);

    p.squashX += (1 - p.squashX) * Math.min(1, dt * 16);
    p.squashY += (1 - p.squashY) * Math.min(1, dt * 16);

    // Quick emote ping
    if (inp.ping) {
      this.pings.push({
        id: this.nextPingId++,
        playerId: p.id,
        kind: inp.ping,
        label: PING_LABELS[inp.ping],
        x: p.x,
        y: p.y - 72,
        timer: 3.4,
      });
      this.spawnBurst(p.x, p.y - 54, "#38bdf8", 10);
    }

    // Downed spirit state (Co-op revive)
    if (p.downed) {
      p.vx *= 0.85;
      p.vy = Math.min(MAX_FALL, p.vy + GRAVITY * dt);
      this.moveAndCollidePlayer(p, dt);
      p.animState = "DOWNED_KNEEL";
      p.animProgress = 0;
      p.interactHint = "Waiting for Partner Revive...";
      return;
    }

    // PvP Perfect-Parry Stagger Lock (0.65s punish window)
    if (p.pvpStaggerTimer > 0) {
      p.vx *= 0.86;
      p.vy = Math.min(MAX_FALL, p.vy + GRAVITY * dt);
      p.isSliding = false;
      p.dashTimer = 0;
      this.moveAndCollidePlayer(p, dt);
      p.animState = "PVP_STAGGERED";
      p.animProgress = 1 - p.pvpStaggerTimer / 0.65;
      return;
    }

    // Lalibela Cross stillness HP regen (disabled in 1v1 Duel for pure fairness)
    if (this.pvpMode !== "duel" && this.hasPerk("stone_regen") && Math.abs(p.vx) < 10 && p.onGround && p.hp < p.maxHp) {
      p.stillTimer += dt;
      if (p.stillTimer >= 1.0) {
        p.stillTimer = 0;
        p.hp = Math.min(p.maxHp, p.hp + 2);
      }
    } else {
      p.stillTimer = 0;
    }

    // Warp to Partner (co-op/sparring exploration only)
    if (inp.warpPressed && this.pvpMode !== "duel") {
      const partner = this.players[p.id === 1 ? 1 : 0];
      if (partner.active) {
        this.spawnBurst(p.x, p.y - 26, "#fbbf24", 16);
        p.x = partner.x + (partner.facing === 1 ? -32 : 32);
        p.y = partner.y;
        p.vx = 0;
        p.vy = 0;
        p.grappleActive = false;
        p.slamActive = false;
        p.isSliding = false;
        p.crouchUnderCeiling = false;
        this.spawnBurst(p.x, p.y - 26, "#38bdf8", 18);
        this.addFloatingText(p.x, p.y - 60, "WARPED TO PARTNER!", "#7dd3fc", 1.05);
      }
    }

    // Weapon Drop & Trade
    if (inp.dropPressed && this.pvpMode !== "duel") {
      this.drops.push({
        id: `drop_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        x: p.x + p.facing * 26,
        y: p.y - 22,
        vy: -180,
        weaponId: p.secondary.id,
        rarity: p.secondary.rarity,
        droppedBy: p.id,
        bobPhase: 0,
      });
      this.addFloatingText(p.x, p.y - 58, "SHARED WEAPON!", "#fbbf24", 1.0);
      this.spawnBurst(p.x + p.facing * 24, p.y - 24, "#fbbf24", 10);
      this.onDiscreteNetEvent?.({ kind: "WEAPON_DROP", drops: [...this.drops] });
      this.emitProgressSync(true);
    }

    // Healing Gourd
    if (inp.healPressed && p.gourdCharges > 0 && p.hp < p.maxHp) {
      p.gourdCharges--;
      p.healAnimTimer = 0.36;
      const healAmt = Math.round(p.maxHp * 0.45);
      p.hp = Math.min(p.maxHp, p.hp + healAmt);
      this.spawnBurst(p.x, p.y - 26, "#34d399", 18);
      this.addFloatingText(p.x, p.y - 60, `+${healAmt} HP`, "#4ade80", 1.15);
      soundEngine.playSfx("artifact", 0.45);
    }

    // Facing
    if (Math.abs(inp.moveX) > 0.15 && p.dashTimer <= 0 && !p.grappleActive && !p.isSliding) {
      p.facing = inp.moveX > 0 ? 1 : -1;
    }

    // -------------------------------------------------------------------------
    // 120ms ACTION INPUT BUFFERS (JUMP / DASH / SLIDE / STRIKE / PARRY)
    // -------------------------------------------------------------------------
    if (inp.jumpPressed) {
      if (inp.moveY > 0.55 && p.onGround && !p.isSliding) {
        // Snappy Platform Drop-Through
        p.dropThroughTimer = 0.22;
        p.onGround = false;
        p.y += 4;
      } else {
        p.jumpBufferTimer = JUMP_BUFFER_TIME;
      }
    }
    if (inp.slidePressed || (inp.dashPressed && inp.moveY > 0.45 && p.onGround)) {
      if (Math.abs(inp.moveX) > 0.15) p.facing = inp.moveX > 0 ? 1 : -1;
      p.slideBufferTimer = ACTION_BUFFER_TIME;
    } else if (inp.dashPressed) {
      p.dashBufferTimer = ACTION_BUFFER_TIME;
    }
    if (inp.atk1Pressed) {
      p.atkBufferTimer = ACTION_BUFFER_TIME;
    }
    if (inp.parryPressed) {
      p.parryBufferTimer = ACTION_BUFFER_TIME;
    }

    // -------------------------------------------------------------------------
    // RECOVERY-FRAME CANCELING (Dead Cells / Silksong Zero-Sluggishness Cancel!)
    // Once active hit frames finish (remaining < 62% of attack anim), allow instant
    // cancel into DASH, SLIDE, JUMP, or PARRY!
    // -------------------------------------------------------------------------
    const inRecoveryCancelWindow =
      p.atkAnimTimer > 0 && p.atkAnimTimer < p.atkAnimDuration * 0.62;
    if (
      inRecoveryCancelWindow &&
      (p.dashBufferTimer > 0 || p.slideBufferTimer > 0 || p.jumpBufferTimer > 0 || p.parryBufferTimer > 0)
    ) {
      p.atkAnimTimer = 0;
      p.atkCooldown = 0;
      p.activeMeleeTimer = 0;
    }

    // Dedicated Perfect Parry (180ms active window!)
    if (p.parryBufferTimer > 0 && p.parryCooldown <= 0 && !p.isSliding) {
      const primaryW = WEAPONS[p.primary.id];
      const parryBonus = (primaryW?.parryCapable ? 0.06 : 0) + (this.hasPerk("parry_master") ? 0.08 : 0);
      p.parryTimer = 0.18 + parryBonus;
      p.parryCooldown = 0.48;
      p.parryBufferTimer = 0;
      p.atkAnimTimer = 0;
      this.spawnBurst(p.x + p.facing * 14, p.y - 30, "#fde047", 6);
    }

    // -------------------------------------------------------------------------
    // TACTICAL SLIDE START (50% hurtbox height, 0.38s duration, ducks projectiles & 1-tile tunnels)
    // -------------------------------------------------------------------------
    if (
      p.slideBufferTimer > 0 &&
      p.onGround &&
      p.slideCooldown <= 0 &&
      !p.isSliding &&
      !p.grappleActive &&
      p.dashTimer <= 0
    ) {
      p.isSliding = true;
      p.crouchUnderCeiling = false;
      p.slideTimer = SLIDE_DURATION;
      p.slideCooldown = SLIDE_COOLDOWN;
      p.slideBufferTimer = 0;
      p.dashBufferTimer = 0;
      p.landTimer = 0;
      p.skidTimer = 0;
      p.atkAnimTimer = 0;
      p.vx = p.facing * SLIDE_SPEED;
      p.squashX = 1.24;
      p.squashY = 0.76;
      soundEngine.playSfx("dash", 0.48);
      this.spawnDust(p.x - p.facing * 8, p.y, 7);
    }

    // Jaguar Wind-Dash (always usable as crisp dodge-roll, upgraded by relic!)
    const hasDashRelic = this.progress.unlockedRelics.includes("dash");
    if (
      p.dashBufferTimer > 0 &&
      p.dashCooldown <= 0 &&
      !p.grappleActive &&
      (!p.isSliding || this.hasStandingHeadroom(p))
    ) {
      const dashBoost = this.hasPerk("dash_boost");
      p.isSliding = false;
      p.crouchUnderCeiling = false;
      p.slideTimer = 0;
      p.dashBufferTimer = 0;
      p.dashTimer = (hasDashRelic ? 0.17 : 0.13) * (dashBoost ? 1.18 : 1.0);
      p.dashCooldown = (hasDashRelic ? 0.5 : 0.68) * (dashBoost ? 0.8 : 1.0);
      p.invulnTimer = Math.max(p.invulnTimer, hasDashRelic ? 0.24 : 0.17);
      p.vx = p.facing * (hasDashRelic ? 780 : 620);
      p.vy = 0;
      p.slamActive = false;
      p.squashX = 1.32;
      p.squashY = 0.72;
      soundEngine.playSfx("dash", 0.55);
      this.spawnBurst(p.x, p.y - 26, hasDashRelic ? "#2dd4bf" : "#fbbf24", 12);
    }

    // Grapple / Sun-Slam skill button
    if (inp.grapplePressed) {
      if (inp.moveY > 0.5 && !p.onGround && this.progress.unlockedRelics.includes("slam")) {
        // Apedemak Sun-Slam
        p.slamActive = true;
        p.grappleActive = false;
        p.dashTimer = 0;
        p.isSliding = false;
        p.vx = 0;
        p.vy = 960;
        soundEngine.playSfx("dash", 0.6);
      } else {
        // Obsidian Silk-Grapple
        const maxRange = this.progress.unlockedRelics.includes("grapple") || this.pvpMode === "duel" ? 380 : 210;
        const target = this.findBestGrappleTarget(p, maxRange);
        if (target) {
          p.grappleActive = true;
          p.grappleTargetX = target.x;
          p.grappleTargetY = target.y;
          p.dashTimer = 0;
          p.isSliding = false;
          p.crouchUnderCeiling = false;
          p.slamActive = false;
          if (target.x !== p.x) p.facing = target.x >= p.x ? 1 : -1;
          soundEngine.playSfx("grapple", 0.6);
          this.spawnBurst(target.x, target.y, "#fbbf24", 12);
        } else if (!this.progress.unlockedRelics.includes("grapple")) {
          this.addFloatingText(p.x, p.y - 62, "Need Silk-Grapple Relic!", "#94a3b8", 0.9);
        }
      }
    }

    // -------------------------------------------------------------------------
    // MOVEMENT STATE MACHINE
    // -------------------------------------------------------------------------
    let triggeredSpecialStrike: AttackMoveDir | null = null;

    if (p.grappleActive) {
      const dx = p.grappleTargetX - p.x;
      const dy = p.grappleTargetY - (p.y - 26);
      const dist = Math.hypot(dx, dy);
      p.aimAngle = Math.atan2(dy, Math.abs(dx) + 1);
      // Grapple Slingshot: pressing JUMP near anchor or mid-zip preserves upward + forward momentum!
      if (dist < 42 || p.jumpBufferTimer > 0) {
        const slingshot = p.jumpBufferTimer > 0 || inp.jumpHeld;
        p.grappleActive = false;
        p.jumpBufferTimer = 0;
        p.dashCooldown = 0;
        p.airJumpsLeft = 1;
        if (slingshot) {
          p.vx = p.facing * Math.max(Math.abs(p.vx) * 0.72, 460);
          p.vy = -565;
          p.launchTimer = 0.12;
          soundEngine.playSfx("jump", 0.58);
          this.spawnBurst(p.x, p.y - 24, "#2dd4bf", 14);
          this.ringBursts.push({
            x: p.x,
            y: p.y - 16,
            color: "#2dd4bf",
            radius: 12,
            maxRadius: 42,
            flatY: 0.45,
            timer: 0.25,
            maxTimer: 0.25,
            kind: "double_jump",
          });
        } else {
          p.vy = -440;
        }
      } else {
        const speed = 880;
        p.vx = (dx / dist) * speed;
        p.vy = (dy / dist) * speed;
        if (this.tick % 2 === 0) {
          p.afterimages.push({
            x: p.x,
            y: p.y,
            facing: p.facing,
            alpha: 0.65,
            color: "#fbbf24",
            weaponId: p.activeWeaponDisplay,
          });
        }
      }
    } else if (p.dashTimer > 0) {
      // Dash-Strike / Piercing Lunge cancel!
      if (p.atkBufferTimer > 0 && p.atkCooldown <= 0) {
        p.dashTimer = 0;
        p.atkBufferTimer = 0;
        p.vx = p.facing * 520;
        triggeredSpecialStrike = "dash_lunge";
      } else {
        p.dashTimer -= dt;
        p.vy = 0;
        if (this.tick % 2 === 0) {
          p.afterimages.push({
            x: p.x,
            y: p.y,
            facing: p.facing,
            alpha: 0.72,
            color: hasDashRelic ? "#2dd4bf" : "#fbbf24",
            weaponId: p.activeWeaponDisplay,
          });
        }
      }
    } else if (p.isSliding) {
      // Active Tactical Slide / 1-Tile Tunnel Crawl
      p.slideTimer = Math.max(0, p.slideTimer - dt);
      const headroom = this.hasStandingHeadroom(p);

      // 1. Slide-Uppercut Launcher Cancel (STRIKE mid-slide!)
      if (p.atkBufferTimer > 0 && headroom) {
        p.isSliding = false;
        p.crouchUnderCeiling = false;
        p.slideTimer = 0;
        p.atkBufferTimer = 0;
        p.vx = p.facing * 260;
        p.vy = -310;
        p.onGround = false;
        triggeredSpecialStrike = "slide_uppercut";
      }
      // 2. Slide-Jump ("Wave-Dash" Boost — 1.25x horizontal leap!)
      else if (p.jumpBufferTimer > 0 && headroom) {
        p.isSliding = false;
        p.crouchUnderCeiling = false;
        p.slideTimer = 0;
        p.jumpBufferTimer = 0;
        p.onGround = false;
        p.coyoteTimer = 0;
        p.vx = p.facing * Math.round(SPRINT_SPEED * 1.25); // 414 px/s Wave-Dash boost!
        p.vy = Math.round(JUMP_VEL * 0.88);
        p.launchTimer = 0.12;
        p.isSprinting = true;
        p.sprintRampTimer = 0.18;
        p.squashX = 1.18;
        p.squashY = 0.86;
        soundEngine.playSfx("jump", 0.56);
        this.spawnBurst(p.x - p.facing * 10, p.y - 6, "#38bdf8", 12);
        this.ringBursts.push({
          x: p.x,
          y: p.y - 4,
          color: "#38bdf8",
          radius: 12,
          maxRadius: 44,
          flatY: 0.34,
          timer: 0.24,
          maxTimer: 0.24,
          kind: "double_jump",
        });
      } else {
        if (p.slideTimer > 0) {
          // High-momentum tactical slide deceleration curve
          const tFrac = p.slideTimer / SLIDE_DURATION;
          p.vx = p.facing * (SLIDE_SPEED * (0.68 + 0.32 * tFrac));
        } else if (!headroom) {
          // Auto-maintain low slide/crawl under 1-tile stone tunnels until ceiling clears!
          p.crouchUnderCeiling = true;
          if (Math.abs(inp.moveX) > 0.15) {
            p.facing = inp.moveX > 0 ? 1 : -1;
            p.vx = p.facing * 260;
          } else {
            p.vx = p.facing * 175;
          }
        } else {
          // Clean stand-up exit
          p.isSliding = false;
          p.crouchUnderCeiling = false;
        }

        // Apply gravity even during slide (so sliding off ledges smoothly drops)
        p.vy = Math.min(MAX_FALL, p.vy + GRAVITY * dt);

        // Continuous ground friction sparks & dust kicking off the trailing boot!
        if (p.onGround && this.tick % 2 === 0) {
          this.particles.push({
            x: p.x - p.facing * 12,
            y: p.y - 2,
            vx: -p.facing * (120 + Math.random() * 140),
            vy: -30 - Math.random() * 75,
            size: 2.5 + Math.random() * 2.4,
            color: this.tick % 4 === 0 ? "#fde047" : "#e2e8f0",
            life: 0.2 + Math.random() * 0.14,
            maxLife: 0.34,
            gravity: 340,
            glow: this.tick % 4 === 0,
          });
        }

        // Slide-Sweep: sliding into light enemies trips/staggers them (breaks shields!)
        if (p.slideTimer > 0.06) {
          for (const e of this.enemies) {
            if (e.dead || e.isBoss || e.floating || e.state === "stunned") continue;
            if (Math.abs(e.x - p.x) < e.w * 0.5 + 22 && Math.abs(e.y - p.y) < 34) {
              this.damageEnemy(e, 12, "bleed", p.id, p.x, false);
              e.state = "stunned";
              e.animPhase = "STAGGERED";
              e.stateTimer = 0.85;
              e.phaseDuration = 0.85;
              e.vy = -185;
              e.vx = p.facing * 190;
              this.addFloatingText(e.x, e.y - e.h - 10, "TRIPPED!", "#fbbf24", 1.05);
            }
          }
        }
      }
    } else if (p.slamActive) {
      p.vx *= 0.85;
      p.vy = 980;
      if (this.tick % 2 === 0) {
        this.particles.push({
          x: p.x + (Math.random() - 0.5) * 18,
          y: p.y - 24,
          vx: (Math.random() - 0.5) * 60,
          vy: -120,
          size: 5,
          color: "#f59e0b",
          life: 0.25,
          maxLife: 0.25,
          gravity: 0,
          glow: true,
        });
      }
    } else {
      const speedMult = this.hasPerk("swift_step") ? 1.16 : 1.0;
      const absMove = Math.abs(inp.moveX);
      const inputDir = absMove > 0.15 ? (inp.moveX > 0 ? 1 : -1) : 0;

      // Analog Walk -> Full Sprint gear detection:
      // 0.15 < |stickX| < 0.72 => upright WALK / JOG gear
      // |stickX| >= 0.72 (or Shift / double-tap sprintHeld) => FULL SPRINT (1.35x walk speed)
      const wantsSprint =
        absMove >= 0.72 || (!!inp.sprintHeld && absMove > 0.15);

      // Skid-Turn (TURN_SKID, 120ms) when abruptly reversing direction out of Full Sprint!
      if (
        p.onGround &&
        p.isSprinting &&
        Math.abs(p.vx) > WALK_SPEED * 0.92 &&
        inputDir !== 0 &&
        inputDir !== Math.sign(p.vx)
      ) {
        p.skidTimer = 0.12;
        p.isSprinting = false;
        p.sprintRampTimer = 0;
        for (let k = 0; k < 7; k++) {
          this.particles.push({
            x: p.x + Math.sign(p.vx) * 8,
            y: p.y - 3,
            vx: Math.sign(p.vx) * (90 + Math.random() * 140),
            vy: -35 - Math.random() * 85,
            size: 2.8 + Math.random() * 2.5,
            color: k % 2 === 0 ? "#fde047" : "#e2e8f0",
            life: 0.22 + Math.random() * 0.14,
            maxLife: 0.36,
            gravity: 340,
            glow: k % 2 === 0,
          });
        }
      }

      if (wantsSprint) {
        p.sprintRampTimer = Math.min(0.18, p.sprintRampTimer + dt);
      } else {
        p.sprintRampTimer = Math.max(0, p.sprintRampTimer - dt * 2.5);
      }

      const rampT = p.sprintRampTimer / 0.18;
      const topSpeed = (WALK_SPEED + (SPRINT_SPEED - WALK_SPEED) * rampT) * speedMult;
      const analogFrac = wantsSprint ? Math.sign(inp.moveX) : Math.max(-1, Math.min(1, inp.moveX / 0.72));
      const targetVx = absMove > 0.15 ? analogFrac * topSpeed : 0;

      // Preserve Wave-Dash / Slide-Jump horizontal momentum AND Silksong Ceiling Pop-Up landing arc cleanly in mid-air!
      const preservingCeilingPopUp = !p.onGround && p.downwardTransitionLock > 0 && absMove <= 0.15;
      const preservingWaveDash = !p.onGround && Math.abs(p.vx) > topSpeed && Math.sign(p.vx) === inputDir;
      if (!preservingCeilingPopUp) {
        const accel = p.skidTimer > 0 ? 3200 : p.onGround ? 2700 : preservingWaveDash ? 260 : 1880;
        if (p.vx < targetVx) p.vx = Math.min(targetVx, p.vx + accel * dt);
        else if (p.vx > targetVx) p.vx = Math.max(targetVx, p.vx - accel * dt);
      }

      p.isSprinting = wantsSprint && Math.abs(p.vx) >= WALK_SPEED * 1.06 && p.skidTimer <= 0;

      // Cancel land squash immediately if player sprints, slashes, or dashes
      if (p.landTimer > 0 && (p.isSprinting || inp.atk1Pressed || inp.dashPressed)) {
        p.landTimer = 0;
      }

      // Gravity + Aerial Hang-Time (70% damp for 180ms on mid-air hits) + Fast-Fall (1.35x holding Down)
      const isFastFall = !p.onGround && inp.moveY > 0.55 && p.vy > -40 && p.airHangTimer <= 0;
      const gravScale = p.airHangTimer > 0 ? 0.3 : isFastFall ? 1.35 : 1.0;
      const maxFall = isFastFall ? MAX_FALL * 1.35 : MAX_FALL;
      p.vy = Math.min(maxFall, p.vy + GRAVITY * gravScale * dt);

      // Wall Slide
      if (!p.onGround && p.onWall !== 0 && p.vy > 0 && Math.sign(inp.moveX) === p.onWall) {
        p.vy = Math.min(p.vy, WALL_SLIDE_MAX);
        if (this.tick % 4 === 0) {
          this.particles.push({
            x: p.x + p.onWall * (PLAYER_W / 2),
            y: p.y - 26,
            vx: -p.onWall * 30,
            vy: -25,
            size: 3.5,
            color: "#e2e8f0",
            life: 0.28,
            maxLife: 0.28,
            gravity: 60,
          });
        }
      }

      // Variable jump height cut (never damp knockback / uppercut launcher pops / ceiling pop-up boosts!)
      if (
        !inp.jumpHeld &&
        p.vy < -180 &&
        p.airHangTimer <= 0 &&
        p.hurtFlash <= 0 &&
        p.downwardTransitionLock <= 0
      ) {
        p.vy *= 0.55;
      }

      // Execute buffered jump (Ground / Coyote / Wall-Kick + 100ms Wall-Coyote / Double-Jump 360 Somersault!)
      if (p.jumpBufferTimer > 0) {
        const wallDir = p.onWall !== 0 ? p.onWall : p.wallCoyoteTimer > 0 ? p.lastWallDir : 0;
        if (p.onGround || p.coyoteTimer > 0) {
          p.vy = JUMP_VEL;
          p.onGround = false;
          p.coyoteTimer = 0;
          p.jumpBufferTimer = 0;
          p.launchTimer = 0.11;
          p.landTimer = 0;
          p.skidTimer = 0;
          p.squashX = 0.88;
          p.squashY = 1.16;
          soundEngine.playSfx("jump", 0.45);
          this.spawnDust(p.x, p.y, 7);
          this.ringBursts.push({
            x: p.x,
            y: p.y - 2,
            color: "rgba(226, 232, 240, 0.85)",
            radius: 10,
            maxRadius: 34,
            flatY: 0.32,
            timer: 0.22,
            maxTimer: 0.22,
            kind: "launch",
          });
        } else if (wallDir !== 0) {
          const wBoost = this.hasPerk("swift_step") ? 1.08 : 1.0;
          p.vx = -wallDir * 395;
          p.vy = -605 * wBoost;
          p.facing = (-wallDir) as 1 | -1;
          p.onWall = 0;
          p.wallCoyoteTimer = 0;
          p.lastWallDir = 0;
          p.jumpBufferTimer = 0;
          p.launchTimer = 0.11;
          p.airJumpsLeft = 1;
          p.squashX = 0.86;
          p.squashY = 1.16;
          soundEngine.playSfx("jump", 0.5);
          // Crisp directional wall-kick dust burst!
          for (let k = 0; k < 8; k++) {
            this.particles.push({
              x: p.x + wallDir * 12,
              y: p.y - 24 + (Math.random() - 0.5) * 18,
              vx: -wallDir * (90 + Math.random() * 140),
              vy: -50 - Math.random() * 90,
              size: 3 + Math.random() * 2.5,
              color: k % 2 === 0 ? "#fde68a" : "#e2e8f0",
              life: 0.24 + Math.random() * 0.14,
              maxLife: 0.38,
              gravity: 160,
            });
          }
        } else if (p.airJumpsLeft > 0) {
          p.airJumpsLeft--;
          p.vy = DOUBLE_JUMP_VEL;
          p.jumpBufferTimer = 0;
          p.flipTimer = 0.32;
          p.launchTimer = 0;
          p.squashX = 1.04;
          p.squashY = 0.96;
          soundEngine.playSfx("dash", 0.48);
          this.spawnBurst(p.x, p.y - 8, p.id === 1 ? "#2dd4bf" : "#fbbf24", 12);
          this.ringBursts.push({
            x: p.x,
            y: p.y - 6,
            color: p.id === 1 ? "#2dd4bf" : "#fde047",
            radius: 12,
            maxRadius: 42,
            flatY: 0.34,
            timer: 0.28,
            maxTimer: 0.28,
            kind: "double_jump",
          });
        }
      }
    }

    const wasOnGround = p.onGround;
    const preLandVy = p.vy;
    this.moveAndCollidePlayer(p, dt);

    // Track 100ms wall-coyote grace window
    if (!p.onGround && p.onWall !== 0) {
      p.wallCoyoteTimer = WALL_COYOTE_TIME;
      p.lastWallDir = p.onWall;
    }

    if (p.onGround) {
      p.coyoteTimer = COYOTE_TIME;
      p.wallCoyoteTimer = 0;
      p.lastWallDir = 0;
      p.airJumpsLeft = 1;
      p.flipTimer = 0;
      p.airHangTimer = 0;
      if (!wasOnGround) {
        p.landTimer = 0.11;
        p.launchTimer = 0;
        p.squashX = 1.18;
        p.squashY = 0.82;
        for (const side of [-1, 1]) {
          for (let k = 0; k < 4; k++) {
            this.particles.push({
              x: p.x + side * (6 + Math.random() * 6),
              y: p.y - 2,
              vx: side * (65 + Math.random() * 95),
              vy: -18 - Math.random() * 45,
              size: 3 + Math.random() * 2.5,
              color: "#cbd5e1",
              life: 0.24 + Math.random() * 0.14,
              maxLife: 0.38,
              gravity: 90,
            });
          }
        }
        if (p.slamActive) {
          p.slamActive = false;
          this.triggerSunSlamImpact(p);
        } else if (preLandVy > 140) {
          soundEngine.playSfx("land_stone", Math.min(0.62, 0.28 + preLandVy / 1400));
        }
      }
      if (!p.isSliding && Math.abs(p.vx) > 36) {
        p.runCycle += dt * (p.isSprinting ? 15.2 : 9.2);
        const curSin = Math.sin(p.runCycle);
        if ((p.prevFootSin < 0 && curSin >= 0) || (p.prevFootSin > 0 && curSin <= 0)) {
          if (p.isSprinting) {
            for (let k = 0; k < 4; k++) {
              this.particles.push({
                x: p.x - p.facing * 10,
                y: p.y - 2,
                vx: -p.facing * (110 + Math.random() * 120),
                vy: -25 - Math.random() * 55,
                size: 2.8 + Math.random() * 2.5,
                color: k === 0 ? "#fde68a" : "#e2e8f0",
                life: 0.22 + Math.random() * 0.12,
                maxLife: 0.34,
                gravity: 110,
              });
            }
          } else {
            this.spawnDust(p.x - p.facing * 6, p.y, 2);
          }
          soundEngine.playSfx("footstep_stone", p.isSprinting ? 0.38 : 0.26);
        }
        p.prevFootSin = curSin;
      }
    } else if (p.onWall !== 0 && p.vy > 45 && this.tick % 16 === 0) {
      soundEngine.playSfx("wall_slide", 0.24);
    }

    // Update canonical jumpPhase for 2P WebRTC sync & Verlet cape physics
    if (!p.onGround) {
      if (p.flipTimer > 0) p.jumpPhase = "flip";
      else if (p.launchTimer > 0 || p.vy <= -120) p.jumpPhase = "launch";
      else if (Math.abs(p.vy) < 120) p.jumpPhase = "apex";
      else p.jumpPhase = "fall";
    } else if (p.landTimer > 0 && !p.isSliding) {
      p.jumpPhase = "land";
    } else {
      p.jumpPhase = "none";
    }

    // Combat: Primary Melee Attack (Slide-Uppercut / Dash-Lunge / 4-Way Up-Slash / Down Pogo / 3-Hit Combo!)
    if (triggeredSpecialStrike) {
      this.performPrimaryAttack(p, inp, triggeredSpecialStrike);
    } else if (p.atkBufferTimer > 0 && p.atkCooldown <= 0 && !p.isSliding) {
      p.atkBufferTimer = 0;
      this.performPrimaryAttack(p, inp);
    }

    // Combat: Secondary Ranged / Shield Parry
    if (inp.atk2Pressed && p.secCooldown <= 0 && !p.isSliding) {
      this.performSecondaryAction(p, inp);
    }

    // Spike hazard check
    this.checkPlayerSpikes(p);

    // Context-sensitive Interactions (Chests, Shrines, Lore Tablets, Relics, Artifacts, Drops, Partner Revive)
    if (this.pvpMode !== "duel") {
      this.handlePlayerInteractions(p, inp, dt);
    }

    // Resolve canonical AnimState & progress for skeletal renderer + WebRTC snapshot sync
    this.resolvePlayerAnimState(p, inp);
  }

  private resolvePlayerAnimState(p: PlayerState, inp: PlayerInput) {
    if (p.downed) {
      p.animState = "DOWNED_KNEEL";
      p.animProgress = 0;
    } else if (p.pvpStaggerTimer > 0) {
      p.animState = "PVP_STAGGERED";
      p.animProgress = 1 - p.pvpStaggerTimer / 0.65;
    } else if (p.hurtFlash > 0.1) {
      p.animState = "HURT_RECOIL";
      p.animProgress = 1 - p.hurtFlash / 0.25;
    } else if (p.isSliding) {
      p.animState = "SLIDE";
      p.animProgress = 1 - p.slideTimer / SLIDE_DURATION;
    } else if (p.dashTimer > 0) {
      p.animState = "DASH";
      p.animProgress = 0;
    } else if (p.grappleActive) {
      p.animState = "GRAPPLE_ZIP";
      p.animProgress = 0;
    } else if (p.atkAnimTimer > 0) {
      p.animProgress = 1 - p.atkAnimTimer / Math.max(0.01, p.atkAnimDuration);
      if (p.attackDir === "slide_uppercut") {
        p.animState = "SLIDE_UPPERCUT";
      } else if (p.attackDir === "dash_lunge") {
        p.animState = "DASH_LUNGE";
      } else if (p.attackDir === "up") {
        p.animState = "UP_SLASH";
      } else if (p.atkDir === "down" || p.attackDir === "down") {
        p.animState = "AERIAL_POGO";
      } else if (p.comboStep === 4) {
        p.animState = "COMBO_4";
      } else if (p.comboStep === 3) {
        p.animState = "COMBO_3";
      } else if (!p.onGround && p.comboStep === 0) {
        p.animState = "AERIAL_SLASH";
      } else if (p.comboStep === 2) {
        p.animState = "COMBO_2";
      } else if (!p.onGround) {
        p.animState = "AERIAL_SLASH";
      } else {
        p.animState = "COMBO_1";
      }
    } else if (p.rangedAnimTimer > 0) {
      p.animState = "RANGED_SHOT";
      p.animProgress = 1 - p.rangedAnimTimer / 0.24;
    } else if (p.parryTimer > 0) {
      p.animState = "PARRY_STANCE";
      p.animProgress = 0;
    } else if (p.healAnimTimer > 0) {
      p.animState = "HEAL_GOURD";
      p.animProgress = 1 - p.healAnimTimer / 0.36;
    } else if (p.mantleTimer > 0) {
      p.animState = "LEDGE_MANTLE";
      p.animProgress = 1 - p.mantleTimer / 0.18;
    } else if (!p.onGround && p.onWall !== 0 && p.vy > 0 && Math.sign(inp.moveX) === p.onWall) {
      p.animState = "WALL_SLIDE";
      p.animProgress = 0;
    } else if (!p.onGround) {
      if (p.flipTimer > 0) {
        p.animState = "DOUBLE_JUMP_FLIP";
        p.animProgress = 1 - p.flipTimer / 0.32;
      } else if (p.launchTimer > 0) {
        p.animState = "JUMP_LAUNCH";
        p.animProgress = 1 - p.launchTimer / 0.11;
      } else if (Math.abs(p.vy) < 120) {
        p.animState = "JUMP_APEX";
        p.animProgress = 0;
      } else if (p.vy > 180) {
        p.animState = "FALL_FAST";
        p.animProgress = 0;
      } else {
        p.animState = p.vy < 0 ? "JUMP_LAUNCH" : "FALL";
        p.animProgress = 0.5;
      }
    } else if (p.landTimer > 0 && !p.isSprinting) {
      p.animState = "LAND_SQUASH";
      p.animProgress = 1 - p.landTimer / 0.11;
    } else if (p.skidTimer > 0) {
      p.animState = "TURN_SKID";
      p.animProgress = 1 - p.skidTimer / 0.12;
    } else if (Math.abs(p.vx) > 35) {
      p.animState = p.isSprinting ? "SPRINT" : "WALK";
      p.animProgress = 0;
    } else {
      p.animState = "IDLE";
      p.animProgress = 0;
    }
  }

  private moveAndCollidePlayer(p: PlayerState, dt: number) {
    const room = this.getRoom();
    const halfW = PLAYER_W / 2;
    const curH = this.getPlayerHeight(p); // 27px when sliding (fits 40px 1-tile tunnels!), 54px standing

    // Horizontal move
    p.x += p.vx * dt;
    p.onWall = 0;

    const topRow = Math.floor((p.y - curH + 4) / TILE_SIZE);
    const botRow = Math.floor((p.y - 4) / TILE_SIZE);

    if (p.vx > 0) {
      const rightCol = Math.floor((p.x + halfW) / TILE_SIZE);
      for (let r = topRow; r <= botRow; r++) {
        if (this.isSolidTile(rightCol, r)) {
          // Auto-ledge mantling check!
          const ledgeTopY = r * TILE_SIZE;
          if (!p.onGround && !p.isSliding && p.y - ledgeTopY <= 18 && !this.isSolidTile(rightCol, r - 1) && !this.isSolidTile(rightCol, r - 2)) {
            p.y = ledgeTopY;
            p.vy = Math.min(p.vy, -120);
            p.mantleTimer = 0.18;
            p.squashX = 1.15;
            p.squashY = 0.88;
            break;
          }
          p.x = rightCol * TILE_SIZE - halfW - 0.01;
          p.vx = 0;
          p.onWall = 1;
          break;
        }
      }
    } else if (p.vx < 0) {
      const leftCol = Math.floor((p.x - halfW) / TILE_SIZE);
      for (let r = topRow; r <= botRow; r++) {
        if (this.isSolidTile(leftCol, r)) {
          const ledgeTopY = r * TILE_SIZE;
          if (!p.onGround && !p.isSliding && p.y - ledgeTopY <= 18 && !this.isSolidTile(leftCol, r - 1) && !this.isSolidTile(leftCol, r - 2)) {
            p.y = ledgeTopY;
            p.vy = Math.min(p.vy, -120);
            p.mantleTimer = 0.18;
            p.squashX = 1.15;
            p.squashY = 0.88;
            break;
          }
          p.x = (leftCol + 1) * TILE_SIZE + halfW + 0.01;
          p.vx = 0;
          p.onWall = -1;
          break;
        }
      }
    }

    // Vertical move
    const prevY = p.y;
    p.y += p.vy * dt;
    p.onGround = false;

    const leftCol = Math.floor((p.x - halfW + 3) / TILE_SIZE);
    const rightCol = Math.floor((p.x + halfW - 3) / TILE_SIZE);

    if (p.vy >= 0) {
      const footRow = Math.floor(p.y / TILE_SIZE);
      for (let c = leftCol; c <= rightCol; c++) {
        const ch = this.getTile(c, footRow);
        if (ch === "#" || ch === "B" || ch === "C") {
          p.y = footRow * TILE_SIZE;
          p.vy = 0;
          p.onGround = true;
          break;
        }
        if (ch === "=" && p.dropThroughTimer <= 0 && prevY <= footRow * TILE_SIZE + 8) {
          p.y = footRow * TILE_SIZE;
          p.vy = 0;
          p.onGround = true;
          break;
        }
      }
    } else {
      const headRow = Math.floor((p.y - curH) / TILE_SIZE);
      for (let c = leftCol; c <= rightCol; c++) {
        if (this.isSolidTile(c, headRow)) {
          p.y = (headRow + 1) * TILE_SIZE + curH;
          p.vy = 0;
          break;
        }
      }
    }

    // Clamp to room bounds except open exits
    const maxW = room.cols * TILE_SIZE;
    if (p.x < 12 && !room.exits.some((e) => e.dir === "left")) p.x = 12;
    if (p.x > maxW - 12 && !room.exits.some((e) => e.dir === "right")) p.x = maxW - 12;
  }

  private findBestGrappleTarget(p: PlayerState, maxRange: number): { x: number; y: number } | null {
    const room = this.getRoom();
    let best: { x: number; y: number } | null = null;
    let bestScore = Infinity;

    for (const r of room.grappleRings) {
      const d = Math.hypot(r.x - p.x, r.y - (p.y - 28));
      if (d <= maxRange && d > 36) {
        const dirBonus = Math.sign(r.x - p.x) === p.facing ? 0.75 : 1.0;
        if (d * dirBonus < bestScore) {
          bestScore = d * dirBonus;
          best = r;
        }
      }
    }
    for (const e of this.enemies) {
      if (e.dead) continue;
      const d = Math.hypot(e.x - p.x, e.y - e.h * 0.5 - (p.y - 28));
      if (d <= maxRange * 0.85 && d > 55) {
        if (d * 1.15 < bestScore) {
          bestScore = d * 1.15;
          best = { x: e.x, y: e.y - e.h * 0.5 };
        }
      }
    }
    return best;
  }

  private triggerSunSlamImpact(p: PlayerState) {
    soundEngine.playSfx("slam", 0.75);
    this.shakeTimer = 0.28;
    this.shakeIntensity = 9;
    this.spawnBurst(p.x, p.y - 8, "#f59e0b", 28);
    this.addFloatingText(p.x, p.y - 54, "SUN SLAM!", "#fbbf24", 1.2);

    // Shatter cracked floors ('C') beneath player
    const room = this.getRoom();
    const footRow = Math.floor((p.y + 4) / TILE_SIZE);
    const centerCol = Math.floor(p.x / TILE_SIZE);
    for (let c = centerCol - 2; c <= centerCol + 2; c++) {
      for (let r = footRow - 1; r <= footRow + 1; r++) {
        if (this.getTile(c, r) === "C") {
          this.breakTile(room.id, c, r);
        }
      }
    }

    // Shockwave damage to nearby enemies
    for (const e of this.enemies) {
      if (e.dead) continue;
      if (Math.hypot(e.x - p.x, e.y - p.y) < 160) {
        this.damageEnemy(e, 46, "solar", p.id, p.x, true);
      }
    }
  }

  private breakTile(roomId: string, col: number, row: number) {
    const key = `${roomId}:${col}:${row}`;
    if (this.progress.brokenTiles.includes(key)) return;
    this.progress.brokenTiles.push(key);
    const wx = col * TILE_SIZE + TILE_SIZE / 2;
    const wy = row * TILE_SIZE + TILE_SIZE / 2;
    this.spawnBurst(wx, wy, "#d97706", 16);
    this.addFloatingText(wx, wy - 18, "SECRET UNCOVERED!", "#fde047", 1.05);
    soundEngine.playSfx("hit", 0.65);
    this.persistNow();
  }

  private performPrimaryAttack(
    p: PlayerState,
    inp: PlayerInput,
    forcedMove?: AttackMoveDir
  ) {
    const weapon = WEAPONS[p.primary.id] ?? WEAPONS.macuahuitl;
    const isPogo = !forcedMove && !p.onGround && inp.moveY > 0.45;
    const isUpSlash = forcedMove === "up" || (!forcedMove && !isPogo && inp.moveY < -0.5);
    const isSlideUppercut = forcedMove === "slide_uppercut";
    const isDashLunge = forcedMove === "dash_lunge";

    const attackDir: AttackMoveDir = isSlideUppercut
      ? "slide_uppercut"
      : isDashLunge
        ? "dash_lunge"
        : isPogo
          ? "down"
          : isUpSlash
            ? "up"
            : "forward";
    const dir: "front" | "down" | "up" =
      isPogo ? "down" : isUpSlash || isSlideUppercut ? "up" : "front";

    p.atkDir = dir;
    p.attackDir = attackDir;
    p.activeWeaponDisplay = p.primary.id;

    // Weapon-specific combo tree sequencing (2-hit, 3-hit, or 4-hit) + Slide-Uppercut / Dash-Lunge / Up-Slash
    let comboMult = 1.0;
    let isFinisher = false;
    let isUpwardLift = isSlideUppercut || isUpSlash;
    let hitDef: ReturnType<typeof getWeaponComboHit> | null = null;

    if (isSlideUppercut) {
      p.comboStep = 2;
      p.comboWindowTimer = 0.72;
      p.atkAnimDuration = 0.28;
      p.atkAnimTimer = 0.28;
      p.atkCooldown = Math.max(0.22, weapon.cooldown * 0.85);
      comboMult = 1.3;
    } else if (isDashLunge) {
      p.comboStep = 1;
      p.comboWindowTimer = 0.72;
      p.atkAnimDuration = 0.26;
      p.atkAnimTimer = 0.26;
      p.atkCooldown = Math.max(0.22, weapon.cooldown * 0.85);
      comboMult = 1.25;
    } else if (p.onGround && attackDir === "forward") {
      const tree = getWeaponComboTree(weapon.id);
      const nextStep = (p.comboWindowTimer > 0 ? (p.comboStep % tree.maxHits) + 1 : 1) as ComboStepNum;
      hitDef = getWeaponComboHit(weapon.id, nextStep);
      p.comboStep = nextStep;
      p.comboWindowTimer = nextStep === tree.maxHits ? 0.38 : tree.comboWindow;
      p.atkAnimDuration = hitDef.duration;
      p.atkAnimTimer = hitDef.duration;
      p.atkCooldown = hitDef.cooldown;
      p.vx += p.facing * hitDef.forwardMomentum;
      if (hitDef.verticalLift) {
        p.vy = hitDef.verticalLift;
        p.onGround = false;
      }
      comboMult = hitDef.damageMult;
      isFinisher = nextStep === tree.maxHits;
      isUpwardLift = hitDef.vfxKind === "macuahuitl_rip" || (hitDef.vfxKind === "mambele_arc" && hitDef.step === 2);

      // Zulu Iklwa Hit 2: schedule 2 follow-up rapid jabs for 3-hit flurry in 220ms!
      if (hitDef.flurryCount && hitDef.flurryCount > 1) {
        p.flurryHitsLeft = hitDef.flurryCount - 1;
        p.flurryTimer = 0.072;
      }
      // Jade Cenote Twin-Daggers Hit 4: acrobatic spin-dash slicing THROUGH enemies to land behind them!
      if (hitDef.dashThrough) {
        p.invulnTimer = Math.max(p.invulnTimer, 0.22);
        p.vx = p.facing * 490;
        for (let g = 0; g < 3; g++) {
          p.afterimages.push({
            x: p.x - p.facing * g * 14,
            y: p.y,
            facing: p.facing,
            alpha: 0.7 - g * 0.16,
            color: "#2EE8C8",
          });
        }
      }
    } else {
      p.comboStep = 0;
      p.atkAnimDuration = Math.max(0.2, weapon.cooldown * 0.85);
      p.atkAnimTimer = p.atkAnimDuration;
      p.atkCooldown = weapon.cooldown;
    }

    const slashSfx =
      hitDef?.lightningStrike
        ? "slam"
        : isFinisher || isSlideUppercut
          ? "slash_heavy"
          : weapon.id === "jade_daggers"
            ? "slash_dagger"
            : weapon.id === "zulu_iklwa" || isDashLunge
              ? "slash_spear"
              : weapon.id === "shango_oshe" || weapon.id === "benin_halberd" || weapon.id === "lalibela_glaive"
                ? "slash_heavy"
                : "slash_macuahuitl";
    soundEngine.playSfx(slashSfx, isFinisher || isSlideUppercut ? 0.72 : 0.56);

    const reachMult = hitDef
      ? hitDef.rangeMult
      : isFinisher
        ? 1.25
        : isDashLunge
          ? 1.32
          : isSlideUppercut
            ? 1.15
            : 1.0;
    const hitBothSides = !!hitDef?.hitBothSides;
    const cx = hitBothSides
      ? p.x
      : p.x +
        (attackDir === "down"
          ? 0
          : attackDir === "up"
            ? p.facing * 14
            : p.facing * (weapon.range * (isDashLunge ? 0.64 : isFinisher ? 0.58 : 0.48) * Math.min(1.3, reachMult)));
    const cy =
      p.y -
      28 +
      (attackDir === "down"
        ? 34
        : attackDir === "up"
          ? -38
          : attackDir === "slide_uppercut"
            ? -22
            : 0);

    const boxHalfW = hitBothSides ? weapon.range * reachMult : weapon.range * 0.65 * reachMult;
    const boxHalfH = attackDir === "forward" || attackDir === "dash_lunge" ? 48 : weapon.range * 0.68;
    const meleeId = this.nextMeleeId++;
    p.activeMeleeTimer = 0.14; // 140ms clash/active blade window for crisp PvP Blade Clashes!
    p.activeMeleeId = meleeId;
    p.activeMeleeBox = {
      x: cx - boxHalfW,
      y: cy - boxHalfH,
      w: boxHalfW * 2,
      h: boxHalfH * 2,
    };

    const wStyle = getWeaponAnimStyle(weapon.id);
    const vfxColor = hitDef ? hitDef.accentColor : isFinisher || isSlideUppercut ? "#FF8C1A" : weapon.arcColor;
    const vfxGlow = hitDef ? hitDef.coreColor : isFinisher || isSlideUppercut ? "#FFF8E7" : weapon.glowColor;
    const vfxDur = hitDef ? hitDef.vfxDuration : isFinisher || isSlideUppercut ? 0.27 : 0.21;
    this.slashArcs.push({
      x: p.x,
      y: p.y - 28,
      facing: p.facing,
      dir: isUpwardLift ? "up" : dir,
      attackDir,
      radius: weapon.range * (hitDef ? hitDef.arcRadiusMult : isFinisher ? 1.4 : isDashLunge ? 1.28 : isSlideUppercut ? 1.18 : 1.0),
      color: vfxColor,
      glowColor: vfxGlow,
      timer: vfxDur,
      maxTimer: vfxDur,
      comboStep: p.comboStep,
      weaponId: weapon.id,
      weaponStyle: isDashLunge ? "thrust" : wStyle,
      vfxKind: hitDef?.vfxKind,
      isPogo,
      isEnemy: false,
    });

    // Mambele Hit 3: Boomerang Spin-Throw (220px forward slice + slight inward pull on return catch!)
    if (hitDef?.boomerangThrow) {
      const boomDmg = Math.round(getWeaponDamage(weapon, p.primary.rarity) * hitDef.damageMult * 0.9);
      this.projectiles.push({
        id: this.nextProjId++,
        owner: p.id === 1 ? "p1" : "p2",
        x: p.x + p.facing * 24,
        y: p.y - 30,
        vx: p.facing * 610, // reaches ~220px at turnaround (~0.36s)
        vy: 0,
        radius: 15,
        damage: boomDmg,
        affix: weapon.affix,
        color: hitDef.accentColor,
        life: 0.72,
        maxLife: 0.72,
        pierce: true,
        boomerang: true,
        ricochet: false,
        originX: p.x,
        originY: p.y - 30,
        hitIds: [],
        bounces: 0,
      });
      soundEngine.playSfx("ranged", 0.65);
      this.spawnBurst(p.x + p.facing * 26, p.y - 30, hitDef.accentColor, 10);
    }

    // Ground Shockwave / Shango Thunder-Slam VFX & AoE!
    if (hitDef?.groundShockwave || (isFinisher && !hitDef)) {
      const impactX = p.x + p.facing * (hitDef?.lightningStrike ? 58 : 52);
      const shockColor = hitDef?.lightningStrike ? "#38bdf8" : vfxColor;
      this.ringBursts.push({
        x: impactX,
        y: p.y - 2,
        color: shockColor,
        radius: 14,
        maxRadius: hitDef?.lightningStrike ? 92 : 68,
        flatY: 0.28,
        timer: 0.36,
        maxTimer: 0.36,
        kind: "slam_crack",
      });
      for (let k = 0; k < (hitDef?.lightningStrike ? 24 : 18); k++) {
        this.particles.push({
          x: impactX + (Math.random() - 0.5) * 32,
          y: p.y - 4 - (hitDef?.lightningStrike && k % 3 === 0 ? Math.random() * 140 : 0),
          vx: (Math.random() - 0.5) * 230 + p.facing * 60,
          vy: -170 - Math.random() * 250,
          size: 2.5 + Math.random() * 3.4,
          color: k % 3 === 0 ? "#FFF8E7" : k % 2 === 0 ? shockColor : "#fbbf24",
          life: 0.3 + Math.random() * 0.24,
          maxLife: 0.54,
          gravity: hitDef?.lightningStrike ? 380 : 560,
          glow: true,
        });
      }
      this.shakeTimer = Math.max(this.shakeTimer, hitDef?.lightningStrike ? 0.26 : 0.2);
      this.shakeIntensity = Math.max(this.shakeIntensity, hitDef?.lightningStrike ? 9 : 7);
      this.cameraPunchX = p.facing * 4.8;
      this.cameraPunchY = 2.4;

      // Shango Axe Hit 2: crackling cyan lightning strike + ground AoE shockwave!
      if (hitDef?.lightningStrike) {
        soundEngine.playSfx("synergy", 0.72);
        const thunderDmg = Math.round(getWeaponDamage(weapon, p.primary.rarity) * 0.85);
        for (const other of this.enemies) {
          if (other.dead) continue;
          if (Math.hypot(other.x - impactX, other.y - p.y) < 155) {
            this.damageEnemy(other, thunderDmg, "shock", p.id, impactX, true);
            if (!other.isBoss && !other.floating) other.vy = -260;
          }
        }
      }
    } else if (hitDef?.hitBothSides) {
      // Benin Halberd / Glaive Hit 2: 360-degree bronze wind-ring spark trail!
      for (let k = 0; k < 14; k++) {
        const ang = (k / 14) * Math.PI * 2;
        this.particles.push({
          x: p.x + Math.cos(ang) * 48,
          y: p.y - 28 + Math.sin(ang) * 18,
          vx: Math.cos(ang) * 150,
          vy: Math.sin(ang) * 70 - 30,
          size: 2.4 + Math.random() * 2.2,
          color: k % 2 === 0 ? "#FFFBEB" : "#fbbf24",
          life: 0.24,
          maxLife: 0.24,
          gravity: 120,
          glow: true,
        });
      }
    } else if (isSlideUppercut || isUpwardLift) {
      // Rising blazing spark plume on Slide-Uppercut / Up-Slash / Hit 2!
      const sparkCount = isSlideUppercut ? 14 : 7;
      for (let k = 0; k < sparkCount; k++) {
        this.particles.push({
          x: p.x + p.facing * (22 + Math.random() * 30),
          y: p.y - 16 - Math.random() * 28,
          vx: p.facing * (45 + Math.random() * 105),
          vy: -200 - Math.random() * 180,
          size: 2.4 + Math.random() * 2.5,
          color: k % 2 === 0 ? "#FFF8E7" : isSlideUppercut ? "#FF8C1A" : vfxColor,
          life: 0.24 + Math.random() * 0.18,
          maxLife: 0.42,
          gravity: 220,
          glow: true,
        });
      }
    } else if (isDashLunge || hitDef?.dashThrough) {
      for (let k = 0; k < 12; k++) {
        this.particles.push({
          x: p.x + p.facing * (16 + Math.random() * 44),
          y: p.y - 28 + (Math.random() - 0.5) * 20,
          vx: p.facing * (180 + Math.random() * 180),
          vy: (Math.random() - 0.5) * 40,
          size: 2.5 + Math.random() * 2,
          color: k % 2 === 0 ? "#FFF8E7" : "#2EE8C8",
          life: 0.22,
          maxLife: 0.22,
          gravity: 0,
          glow: true,
        });
      }
    }

    // Check breakable walls ('B') & pogo spikes
    const room = this.getRoom();
    const minC = Math.floor((cx - boxHalfW) / TILE_SIZE);
    const maxC = Math.floor((cx + boxHalfW) / TILE_SIZE);
    const minR = Math.floor((cy - 36) / TILE_SIZE);
    const maxR = Math.floor((cy + 36) / TILE_SIZE);
    let pogoHit = false;
    let landedAirMelee = false;

    for (let r = minR; r <= maxR; r++) {
      for (let c = minC; c <= maxC; c++) {
        const ch = this.getTile(c, r);
        if (ch === "B") {
          this.breakTile(room.id, c, r);
        }
        if (isPogo && ch === "^") {
          pogoHit = true;
        }
      }
    }

    // Compute damage with rarity + artifact perks + combo multiplier
    let dmg = Math.round(getWeaponDamage(weapon, p.primary.rarity) * comboMult);
    if (this.hasPerk("solar_dmg") && this.pvpMode !== "duel") dmg = Math.round(dmg * 1.2);
    if (isPogo) {
      dmg = Math.round(dmg * (weapon.pogoBonus ?? 1.15) * (this.hasPerk("pogo_master") ? 1.25 : 1.0));
    }
    const isCrit =
      isFinisher || (this.pvpMode !== "duel" && Math.random() < (this.hasPerk("crit_magnet") ? 0.34 : 0.12));
    if (isCrit && !isFinisher) dmg = Math.round(dmg * 1.5);

    // Queue PvP melee hit check (resolved right after both players step so Blade-on-Blade Clashes fire first!)
    if (this.pvpMode !== "coop" && p.activeMeleeBox) {
      this.pendingPvpMeleeHits.push({
        attackerId: p.id,
        meleeId,
        dmg: Math.max(12, Math.round(dmg * 0.65)),
        affix: weapon.affix,
        attackDir,
        isFinisher,
        isPogo,
        box: { ...p.activeMeleeBox },
      });
    }

    for (const e of this.enemies) {
      if (e.dead) continue;
      const ex = e.x;
      const ey = e.y - e.h * 0.5;
      const hitX = Math.abs(ex - cx) < boxHalfW + e.w * 0.45;
      const hitY = Math.abs(ey - cy) < boxHalfH + e.h * 0.45;
      if (hitX && hitY) {
        const isArmored =
          e.isBoss ||
          e.kind === "granite_sentinel" ||
          e.kind === "bronze_leopard";
        const finalHitDmg =
          hitDef?.armorPierce && isArmored ? Math.round(dmg * (1 + hitDef.armorPierce)) : dmg;

        this.damageEnemy(
          e,
          finalHitDmg,
          weapon.affix,
          p.id,
          p.x,
          isFinisher || isSlideUppercut || isCrit || weapon.damage >= 34
        );
        this.impactStarbursts.push({
          x: (p.x + ex) * 0.5 + (ex >= p.x ? 10 : -10),
          y: ey + (Math.random() - 0.5) * 14,
          color: vfxColor,
          coreColor: "#FFF8E7",
          radius: isFinisher || isSlideUppercut ? 34 : 23,
          rot: Math.random() * Math.PI,
          timer: isFinisher ? 0.16 : 0.12,
          maxTimer: isFinisher ? 0.16 : 0.12,
        });
        const kbDir = hitBothSides ? (ex >= p.x ? 1 : -1) : p.facing;
        if (isSlideUppercut && !e.isBoss && !e.floating) {
          e.vy = -510; // Pops enemy high into the air for aerial juggle follow-up!
          e.vx = kbDir * 145;
          this.addFloatingText(e.x, e.y - e.h - 14, "LAUNCHED!", "#fde047", 1.15);
        } else if (isUpwardLift && !e.isBoss && !e.floating) {
          e.vy = isUpSlash ? -340 : -240;
        }
        const hitStopSec = hitDef ? hitDef.hitStop : isFinisher ? 0.055 : 0.035;
        this.hitStopTimer = Math.max(this.hitStopTimer, hitStopSec);
        if (isFinisher) {
          this.cameraPunchX = kbDir * 4.5;
          if (!e.isBoss) e.vx = kbDir * Math.round(280 * (hitDef?.knockbackMult ?? 1.25));
        } else {
          this.cameraPunchX = kbDir * 2.2;
          if (!e.isBoss && hitDef && hitDef.knockbackMult > 1.2) {
            e.vx = kbDir * Math.round(190 * hitDef.knockbackMult);
          }
        }
        if (isPogo) pogoHit = true;
        else if (!p.onGround) landedAirMelee = true;

        if (weapon.aoeRadius && !hitDef?.lightningStrike) {
          this.spawnBurst(ex, ey, "#38bdf8", 16);
          for (const other of this.enemies) {
            if (other.dead || other.id === e.id) continue;
            if (Math.hypot(other.x - ex, other.y - e.y) < weapon.aoeRadius + 70) {
              this.damageEnemy(other, Math.round(finalHitDmg * 0.6), weapon.affix, p.id, ex, false);
            }
          }
        }
      }
    }

    // Silksong Aerial Hang-Time: mid-air melee hits damp downward gravity by 70% for 180ms for 2-3 hit air combos!
    if (landedAirMelee && !pogoHit) {
      p.airHangTimer = 0.18;
      if (p.vy > 0) p.vy *= 0.3;
    }

    // Downward Aerial Pogo Bounce + Bright Bounce-Ring Burst!
    if (pogoHit) {
      this.triggerPogoBounce(p);
    }
  }

  private triggerPogoBounce(p: PlayerState) {
    p.vy = -545;
    p.dashCooldown = 0;
    p.airJumpsLeft = 1;
    p.launchTimer = 0.1;
    p.squashX = 0.84;
    p.squashY = 1.18;
    soundEngine.playSfx("pogo_ping", 0.68);
    this.spawnBurst(p.x, p.y + 4, "#fde047", 12);
    this.ringBursts.push({
      x: p.x,
      y: p.y + 6,
      color: "#FFF8E7",
      radius: 10,
      maxRadius: 38,
      flatY: 0.42,
      timer: 0.24,
      maxTimer: 0.24,
      kind: "pogo",
    });
  }

  private rectsOverlap(
    a: { x: number; y: number; w: number; h: number },
    b: { x: number; y: number; w: number; h: number }
  ): boolean {
    return a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
  }

  private resolvePvpMeleeAndClashes() {
    const p1 = this.players[0];
    const p2 = this.players[1];
    if (p1.downed || p2.downed || p1.hp <= 0 || p2.hp <= 0) return;

    // 1. BLADE-ON-BLADE CLASH CHECK:
    // If both P1 & P2 have active melee hitboxes that intersect, cancel damage for both!
    if (
      p1.activeMeleeTimer > 0 &&
      p2.activeMeleeTimer > 0 &&
      p1.activeMeleeBox &&
      p2.activeMeleeBox &&
      this.rectsOverlap(p1.activeMeleeBox, p2.activeMeleeBox)
    ) {
      const midX = (p1.x + p2.x) * 0.5;
      const midY = (p1.y + p2.y) * 0.5 - 30;
      const pushDir = p2.x >= p1.x ? 1 : -1;

      p1.activeMeleeTimer = 0;
      p2.activeMeleeTimer = 0;
      p1.activeMeleeBox = undefined;
      p2.activeMeleeBox = undefined;
      p1.vx = -pushDir * 330;
      p2.vx = pushDir * 330;
      p1.vy = Math.min(p1.vy, -170);
      p2.vy = Math.min(p2.vy, -170);
      p1.invulnTimer = Math.max(p1.invulnTimer, 0.14);
      p2.invulnTimer = Math.max(p2.invulnTimer, 0.14);

      this.hitStopTimer = 0.06; // 60ms crisp clash freeze-frame!
      this.shakeTimer = 0.22;
      this.shakeIntensity = 8;
      this.clashEvent = { id: this.nextClashId++, x: midX, y: midY, timer: 0.45 };
      this.spawnBladeClashVfx(midX, midY);
      soundEngine.playSfx("parry", 0.92);
      this.pendingPvpMeleeHits = [];
      return;
    }

    // 2. RESOLVE INDIVIDUAL PvP MELEE HITS (Parry, Pogo-Bounce, Launchers, Anti-Stunlock)
    for (const hit of this.pendingPvpMeleeHits) {
      const attacker = this.players[hit.attackerId - 1];
      const defender = this.players[hit.attackerId === 1 ? 1 : 0];
      if (!attacker.active || !defender.active || defender.downed || defender.hp <= 0) continue;

      const defH = this.getPlayerHeight(defender);
      const defBox = {
        x: defender.x - PLAYER_W * 0.5,
        y: defender.y - defH,
        w: PLAYER_W,
        h: defH,
      };

      // High horizontal swings whiff cleanly over a low-profile sliding defender!
      if (
        defender.isSliding &&
        hit.attackDir === "forward" &&
        !hit.isFinisher &&
        hit.box.y + hit.box.h < defender.y - SLIDE_H + 14
      ) {
        continue;
      }

      if (!this.rectsOverlap(hit.box, defBox)) continue;

      // Perfect Parry against opponent's melee swing!
      if (defender.parryTimer > 0) {
        defender.parryTimer = 0;
        defender.invulnTimer = 0.35;
        defender.dashCooldown = 0; // Reset DASH cooldown instantly on Perfect Parry!
        attacker.pvpStaggerTimer = 0.65; // 0.65s punish window!
        attacker.activeMeleeTimer = 0;
        attacker.vx = (Math.sign(attacker.x - defender.x) || 1) * 260;
        this.hitStopTimer = 0.07; // 70ms Perfect Parry freeze-frame!
        this.shakeTimer = 0.2;
        this.shakeIntensity = 7;
        soundEngine.playSfx("parry", 0.88);
        this.spawnPerfectParryVfx(defender.x + defender.facing * 16, defender.y - 30);
        this.addFloatingText(defender.x, defender.y - 72, "PERFECT PARRY!", "#fde047", 1.38);
        this.addFloatingText(attacker.x, attacker.y - 70, "STAGGERED!", "#fb7185", 1.15);
        continue;
      }

      // Apply PvP hit with 350ms anti-stunlock i-frames & diminishing knockback!
      const landed = this.damagePlayerPvp(
        defender,
        attacker,
        hit.dmg,
        hit.attackDir,
        hit.isFinisher
      );
      if (landed) {
        if (hit.isPogo) {
          this.triggerPogoBounce(attacker);
          this.addFloatingText(attacker.x, attacker.y - 68, "HEAD POGO!", "#fde047", 1.15);
        } else if (!attacker.onGround) {
          // Aerial Hang-Time on mid-air PvP juggle hit!
          attacker.airHangTimer = 0.18;
          if (attacker.vy > 0) attacker.vy *= 0.3;
        }
      }
    }
  }

  private spawnBladeClashVfx(x: number, y: number) {
    this.impactStarbursts.push({
      x,
      y,
      color: "#fde047",
      coreColor: "#ffffff",
      radius: 46,
      rot: Math.PI / 4,
      timer: 0.22,
      maxTimer: 0.22,
    });
    this.ringBursts.push({
      x,
      y,
      color: "#FFF8E7",
      radius: 14,
      maxRadius: 74,
      flatY: 1.0,
      timer: 0.32,
      maxTimer: 0.32,
      kind: "clash",
    });
    this.spawnBurst(x, y, "#fde047", 24);
    this.spawnBurst(x, y, "#ffffff", 12);
    this.addFloatingText(x, y - 34, "BLADE CLASH!", "#FFF8E7", 1.45);
  }

  private spawnPerfectParryVfx(x: number, y: number) {
    this.impactStarbursts.push({
      x,
      y,
      color: "#fbbf24",
      coreColor: "#FFF8E7",
      radius: 36,
      rot: 0,
      timer: 0.18,
      maxTimer: 0.18,
    });
    this.ringBursts.push({
      x,
      y,
      color: "#fde047",
      radius: 12,
      maxRadius: 62,
      flatY: 1.0,
      timer: 0.28,
      maxTimer: 0.28,
      kind: "parry_ring",
    });
    this.spawnBurst(x, y, "#fde047", 22);
  }

  private damagePlayerPvp(
    defender: PlayerState,
    attacker: PlayerState,
    amount: number,
    attackDir: AttackMoveDir,
    heavy: boolean
  ): boolean {
    if (defender.invulnTimer > 0 || defender.downed || defender.hp <= 0) return false;

    const dmg = defender.pvpStaggerTimer > 0 ? Math.round(amount * 1.35) : amount;
    defender.hp = Math.max(0, defender.hp - dmg);
    // PvP Anti-Stunlock: 350ms i-frames + diminishing knockback/stun scaling!
    defender.invulnTimer = 0.35;
    defender.hurtFlash = 0.22;
    defender.pvpComboHitsTaken++;
    defender.pvpComboDecayTimer = 1.6;
    const diminish = Math.max(0.45, 1 - (defender.pvpComboHitsTaken - 1) * 0.2);

    const kbDir = Math.sign(defender.x - attacker.x) || attacker.facing;
    if (attackDir === "slide_uppercut") {
      defender.vx = kbDir * 195 * diminish;
      defender.vy = -515 * diminish; // High launcher for aerial juggle follow-up!
      defender.onGround = false;
      this.addFloatingText(defender.x, defender.y - 72, "LAUNCHED!", "#FF8C1A", 1.2);
    } else if (attackDir === "up") {
      defender.vx = kbDir * 155 * diminish;
      defender.vy = -370 * diminish;
      defender.onGround = false;
    } else {
      defender.vx = kbDir * (heavy ? 320 : 225) * diminish;
      defender.vy = (heavy ? -260 : -190) * diminish;
    }

    this.impactStarbursts.push({
      x: (attacker.x + defender.x) * 0.5,
      y: defender.y - 28,
      color: heavy || attackDir === "slide_uppercut" ? "#FF8C1A" : "#fb7185",
      coreColor: "#FFF8E7",
      radius: heavy ? 32 : 22,
      rot: Math.random() * Math.PI,
      timer: 0.14,
      maxTimer: 0.14,
    });
    this.hitStopTimer = Math.max(this.hitStopTimer, heavy ? 0.05 : 0.032);
    this.shakeTimer = Math.max(this.shakeTimer, heavy ? 0.18 : 0.11);
    this.shakeIntensity = Math.max(this.shakeIntensity, heavy ? 6.5 : 4.2);
    soundEngine.playSfx("hit", heavy ? 0.72 : 0.54);
    this.spawnBurst(defender.x, defender.y - 28, "#fb7185", heavy ? 16 : 10);
    this.addFloatingText(defender.x, defender.y - 58, `-${dmg}`, "#fb7185", heavy ? 1.3 : 1.12);

    if (defender.hp <= 0) {
      this.handlePvpPlayerZeroHp(defender, attacker.id);
    }
    return true;
  }

  private handlePvpPlayerZeroHp(defeated: PlayerState, winnerId: 1 | 2) {
    if (this.pvpMode === "duel") {
      if (this.duelState.phase !== "fighting") return;
      defeated.downed = true;
      this.duelState.phase = "ko_freeze";
      this.duelState.phaseTimer = 0.42; // Dramatic slow-mo KO freeze!
      this.duelState.lastRoundWinner = winnerId;
      this.hitStopTimer = 0.14;
      this.shakeTimer = 0.38;
      this.shakeIntensity = 11;
      soundEngine.playSfx("boss_shatter", 0.85);
      this.spawnBurst(defeated.x, defeated.y - 28, "#fde047", 36);
      this.spawnBurst(defeated.x, defeated.y - 28, "#fb7185", 24);
      this.ringBursts.push({
        x: defeated.x,
        y: defeated.y - 28,
        color: "#fde047",
        radius: 16,
        maxRadius: 96,
        flatY: 1.0,
        timer: 0.42,
        maxTimer: 0.42,
        kind: "clash",
      });
      this.addFloatingText(defeated.x, defeated.y - 76, `K.O.! P${winnerId} WINS ROUND!`, "#fde047", 1.55);
    } else {
      // Open-world Sparring PvP: quick playful respawn at full HP!
      defeated.hp = defeated.maxHp;
      defeated.invulnTimer = 1.4;
      defeated.vy = -340;
      this.spawnBurst(defeated.x, defeated.y - 28, "#fde047", 24);
      this.addFloatingText(defeated.x, defeated.y - 72, `P${winnerId} SCORED A KO!`, "#fde047", 1.3);
    }
  }

  private performSecondaryAction(p: PlayerState, inp: PlayerInput) {
    const primaryW = WEAPONS[p.primary.id];
    const secW = WEAPONS[p.secondary.id] ?? WEAPONS.mayan_atlatl;

    // Activate 180ms Perfect Parry window alongside secondary (extended with Zulu Shield or Queen Idia Mask)
    const parryBonus = (primaryW?.parryCapable ? 0.06 : 0) + (this.hasPerk("parry_master") ? 0.08 : 0);
    if (p.parryCooldown <= 0) {
      p.parryTimer = 0.18 + parryBonus;
      p.parryCooldown = 0.5;
    }

    p.rangedAnimTimer = 0.24;
    p.activeWeaponDisplay = secW.id;
    p.aimAngle = Math.max(-0.55, Math.min(0.45, inp.moveY * 0.45));

    const rangedMult = this.hasPerk("ranged_amp") ? 1.25 : 1.0;
    p.secCooldown = secW.cooldown / rangedMult;

    const dmg = Math.round(getWeaponDamage(secW, p.secondary.rarity) * rangedMult);
    const speed = (secW.projectileSpeed ?? 620) * rangedMult;

    this.projectiles.push({
      id: this.nextProjId++,
      owner: p.id === 1 ? "p1" : "p2",
      x: p.x + p.facing * 20,
      y: p.y - 36, // Mid-chest height so low-profile sliding players cleanly duck underneath!
      vx: p.facing * Math.cos(p.aimAngle) * speed,
      vy: secW.id === "obsidian_sling" ? -160 : Math.sin(p.aimAngle) * speed,
      radius: secW.boomerang || secW.ricochet ? 12 : 8,
      damage: dmg,
      affix: secW.affix,
      color: secW.arcColor,
      life: secW.boomerang ? 1.15 : 0.95,
      maxLife: secW.boomerang ? 1.15 : 0.95,
      pierce: !!secW.pierce,
      boomerang: !!secW.boomerang,
      ricochet: !!secW.ricochet,
      aoeRadius: secW.aoeRadius,
      originX: p.x,
      originY: p.y - 36,
      hitIds: [],
      bounces: 0,
    });

    soundEngine.playSfx("ranged", 0.52);
    this.spawnBurst(p.x + p.facing * 22, p.y - 36, secW.arcColor, 6);
  }

  private damageEnemy(
    e: EnemyState,
    amount: number,
    affix: ElementAffix,
    sourcePlayer: 1 | 2,
    sourceX: number,
    heavy: boolean
  ) {
    if (e.dead) return;
    // Staggered enemies take 1.5x critical damage!
    const isStaggered = e.animPhase === "STAGGERED" || e.state === "stunned";
    const finalAmt = isStaggered ? Math.round(amount * 1.5) : amount;

    e.hp -= finalAmt;
    e.hurtFlash = 0.16;
    const kb = Math.sign(e.x - sourceX) || 1;
    if (!e.isBoss) {
      e.vx = kb * (heavy ? 240 : 145);
      if (!e.floating) e.vy = -120;
      // 3rd-hit heavy finishers stagger non-bosses cleanly
      if (heavy && e.state !== "stunned") {
        e.state = "stunned";
        e.animPhase = "STAGGERED";
        e.stateTimer = 1.2;
        e.phaseDuration = 1.2;
        e.telegraphType = "none";
      }
    }

    soundEngine.playSfx("hit", heavy || isStaggered ? 0.68 : 0.45);
    this.spawnBurst(e.x, e.y - e.h * 0.5, isStaggered ? "#fde047" : AFFIX_META[affix].color, heavy ? 16 : 8);
    this.addFloatingText(
      e.x + (Math.random() - 0.5) * 18,
      e.y - e.h - 6,
      isStaggered ? `${finalAmt} CRIT!` : heavy ? `${finalAmt}!` : `${finalAmt}`,
      isStaggered || heavy ? "#fde047" : "#f8fafc",
      isStaggered ? 1.32 : heavy ? 1.22 : 1.0
    );

    if (heavy) {
      this.hitStopTimer = Math.max(this.hitStopTimer, 0.042);
      this.shakeTimer = Math.max(this.shakeTimer, 0.14);
      this.shakeIntensity = Math.max(this.shakeIntensity, 5);
    }

    // Check 50% HP Phase 2 Boss Enrage Transformation!
    if (e.isBoss && e.bossPhase === 1 && e.hp > 0 && e.hp <= e.maxHp * 0.5) {
      e.bossPhase = 2;
      e.state = "recover";
      e.animPhase = "PHASE_ROAR";
      e.stateTimer = 0.65;
      e.phaseDuration = 0.65;
      e.telegraphType = "none";
      this.hitStopTimer = 0.06;
      this.shakeTimer = 0.35;
      this.shakeIntensity = 9;
      soundEngine.playSfx("slam", 0.8);
      this.spawnBurst(e.x, e.y - e.h * 0.5, "#f97316", 34);
      this.addFloatingText(e.x, e.y - e.h - 24, "PHASE II ENRAGE!", "#fb923c", 1.4);
    }

    // Check Elemental Synergies!
    const activeAffixes = e.statuses.map((s) => s.affix);
    const synergy = checkElementalSynergy(activeAffixes, affix);
    if (synergy) {
      const synAmp = this.hasPerk("synergy_amp") ? 1.28 : 1.0;
      const bonus = Math.round(synergy.bonusDamage * synAmp);
      e.hp -= bonus;
      e.state = "stunned";
      e.animPhase = "STAGGERED";
      e.stateTimer = synergy.stunDuration;
      e.phaseDuration = synergy.stunDuration;
      e.telegraphType = "none";
      e.statuses = [];
      this.hitStopTimer = 0.05;
      this.shakeTimer = 0.25;
      this.shakeIntensity = 8;
      soundEngine.playSfx("synergy", 0.72);
      this.spawnBurst(e.x, e.y - e.h * 0.5, synergy.color, 26);
      this.addFloatingText(e.x, e.y - e.h - 28, `${synergy.name}! +${bonus}`, synergy.color, 1.35);
      this.pushToast({
        kind: "synergy",
        title: synergy.name,
        subtitle: synergy.description,
      });
    } else {
      const existing = e.statuses.find((s) => s.affix === affix);
      if (existing) {
        existing.timer = 4.0;
      } else {
        e.statuses.push({ affix, timer: 4.0, tickAccum: 0, sourcePlayer });
      }
    }

    if (e.hp <= 0) {
      e.hp = 0;
      e.dead = true;
      e.animPhase = "DEATH";
      this.progress.gold += e.isBoss ? 250 : 25;
      // Dramatic 0.4s slow-motion boss death shatter into cultural embers & stone shards!
      if (e.isBoss) {
        this.hitStopTimer = 0.4;
        this.shakeTimer = 0.55;
        this.shakeIntensity = 12;
        this.spawnBurst(e.x, e.y - e.h * 0.5, "#fde047", 40);
        this.spawnBurst(e.x, e.y - e.h * 0.4, "#f97316", 28);
        this.spawnBurst(e.x, e.y - e.h * 0.6, "#2dd4bf", 20);
        this.addFloatingText(e.x, e.y - e.h - 10, "BOSS VANQUISHED!", "#fde047", 1.55);

        // Drop a celebratory Relic weapon from the vanquished boss!
        const bossLoot: Record<string, string> = {
          boss_jaguar: "macuahuitl",
          boss_serpent: "jade_daggers",
          boss_sentinel: "zimbabwe_chakram",
          boss_lion: "nubian_bow",
          boss_leopard: "shango_oshe",
          boss_eclipse: "lalibela_glaive",
        };
        const dropWpn = bossLoot[e.kind];
        if (dropWpn) {
          this.drops.push({
            id: `boss_drop_${e.id}_${Date.now()}`,
            x: e.x,
            y: e.y - 36,
            vy: -240,
            weaponId: dropWpn,
            rarity: "Relic",
            bobPhase: 0,
          });
        }

        if (!this.progress.defeatedBosses.includes(e.id)) {
          this.progress.defeatedBosses.push(e.id);
        }
        soundEngine.playSfx("boss_shatter", 0.9);
        soundEngine.playSfx("artifact", 0.8);
        this.pushToast({
          kind: "boss",
          title: `${e.bossTitle ?? "GUARDIAN"} DEFEATED`,
          subtitle: "Shattered into ancient embers — Relic weapon dropped!",
        });
        this.persistNow();
      } else {
        this.spawnBurst(e.x, e.y - e.h * 0.5, "#fbbf24", 20);
        this.addFloatingText(e.x, e.y - e.h, "+25 GOLD", "#fde047", 1.0);
      }
    }
  }

  private damagePlayer(
    p: PlayerState,
    amount: number,
    sourceX: number,
    attacker?: EnemyState,
    unparryable = false
  ) {
    if (p.invulnTimer > 0 || p.downed) return;

    // Gold/Yellow Parryable vs Crimson/Red Unparryable check!
    if (p.parryTimer > 0) {
      if (unparryable) {
        p.parryTimer = 0;
        this.addFloatingText(p.x, p.y - 72, "UNPARRYABLE! DASH!", "#ef4444", 1.15);
      } else {
        p.parryTimer = 0;
        p.invulnTimer = 0.42;
        p.dashCooldown = 0; // Reset DASH cooldown instantly on Perfect Parry!
        this.hitStopTimer = 0.07; // 70ms crisp Perfect Parry freeze-frame!
        this.shakeTimer = 0.2;
        this.shakeIntensity = 7;
        soundEngine.playSfx("parry", 0.85);
        this.spawnPerfectParryVfx(p.x + p.facing * 20, p.y - 30);
        this.addFloatingText(p.x, p.y - 68, "PERFECT PARRY!", "#fde047", 1.38);
        if (attacker) {
          attacker.state = "stunned";
          attacker.animPhase = "STAGGERED";
          attacker.stateTimer = 1.45;
          attacker.phaseDuration = 1.45;
          attacker.telegraphType = "none";
          const counterDmg = this.hasPerk("parry_master") ? 38 : 24;
          this.damageEnemy(attacker, counterDmg, "shock", p.id, p.x, true);
        }
        return;
      }
    }

    const reduced = this.hasPerk("stone_regen") ? Math.round(amount * 0.85) : amount;
    p.hp = Math.max(0, p.hp - reduced);
    p.invulnTimer = 0.85;
    p.hurtFlash = 0.25;
    p.vx = (Math.sign(p.x - sourceX) || 1) * 260;
    p.vy = -260;
    this.shakeTimer = 0.18;
    this.shakeIntensity = 6;
    soundEngine.playSfx("hit", 0.6);
    this.addFloatingText(p.x, p.y - 56, `-${reduced}`, "#fb7185", 1.15);

    if (p.hp <= 0) {
      const partner = this.players[p.id === 1 ? 1 : 0];
      if (partner.active && !partner.downed) {
        p.downed = true;
        p.reviveProgress = 0;
        this.addFloatingText(p.x, p.y - 72, "DOWNED! HOLD INTERACT TO REVIVE", "#fb7185", 1.05);
      } else {
        this.respawnAtShrine();
      }
    }
  }

  private checkBothDowned() {
    const active = this.players.filter((p) => p.active);
    if (active.length > 0 && active.every((p) => p.downed || p.hp <= 0)) {
      this.respawnAtShrine();
    }
  }

  private respawnAtShrine() {
    const room = this.getRoom();
    const sx = room.shrine ? room.shrine.x + 24 : 160;
    const sy = room.shrine ? room.shrine.y : 14 * TILE_SIZE;
    for (const p of this.players) {
      if (!p.active) continue;
      p.hp = p.maxHp;
      p.gourdCharges = p.maxGourdCharges;
      p.downed = false;
      p.reviveProgress = 0;
      p.x = sx + (p.id === 2 ? 36 : 0);
      p.y = sy;
      p.vx = 0;
      p.vy = 0;
      p.invulnTimer = 1.5;
    }
    this.spawnBurst(sx, sy - 28, "#fbbf24", 24);
    this.addFloatingText(sx, sy - 66, "RESTORED AT SOLAR LEY-GATE", "#fde047", 1.2);
  }

  private checkPlayerSpikes(p: PlayerState) {
    const c = Math.floor(p.x / TILE_SIZE);
    const r = Math.floor((p.y - 4) / TILE_SIZE);
    if (this.getTile(c, r) === "^") {
      this.damagePlayer(p, 16, p.x);
      p.vy = -420;
    }
  }

  private handlePlayerInteractions(p: PlayerState, inp: PlayerInput, dt: number) {
    const room = this.getRoom();
    p.interactHint = null;

    // 1. Partner Revive (hold INTERACT within 72px of downed partner)
    const partner = this.players[p.id === 1 ? 1 : 0];
    if (partner.active && partner.downed && Math.hypot(partner.x - p.x, partner.y - p.y) < 76) {
      p.interactHint = "Hold INTERACT to Revive Partner";
      if (inp.interactHeld) {
        const rate = this.hasPerk("quick_revive") ? 1.0 : 0.5;
        partner.reviveProgress = Math.min(1, partner.reviveProgress + dt * rate);
        if (partner.reviveProgress >= 1) {
          partner.downed = false;
          partner.reviveProgress = 0;
          const pct = this.hasPerk("quick_revive") ? 0.75 : 0.5;
          partner.hp = Math.round(partner.maxHp * pct);
          partner.invulnTimer = 1.5;
          this.spawnBurst(partner.x, partner.y - 26, "#34d399", 26);
          this.addFloatingText(partner.x, partner.y - 64, "PARTNER REVIVED!", "#4ade80", 1.3);
          soundEngine.playSfx("artifact", 0.7);
        }
      } else {
        partner.reviveProgress = Math.max(0, partner.reviveProgress - dt * 0.4);
      }
      return;
    }

    // 2. Auto-pickup Artifacts on touch
    for (const art of room.artifacts) {
      if (this.progress.collectedArtifacts.includes(art.artifactId)) continue;
      if (Math.hypot(art.x - p.x, art.y - 24 - (p.y - 26)) < 54) {
        this.collectArtifact(art.artifactId, art.x, art.y);
      }
    }

    // 3. Auto-unlock Traversal Relic Pedestal on touch or interact
    if (room.relicPedestal && !this.progress.unlockedRelics.includes(room.relicPedestal.relic)) {
      const rp = room.relicPedestal;
      if (Math.hypot(rp.x - p.x, rp.y - 24 - (p.y - 26)) < 58) {
        this.progress.unlockedRelics.push(rp.relic);
        soundEngine.playSfx("artifact", 0.8);
        this.spawnBurst(rp.x, rp.y - 26, "#2dd4bf", 34);
        this.addFloatingText(rp.x, rp.y - 68, `UNLOCKED: ${rp.name.toUpperCase()}!`, "#2dd4bf", 1.35);
        this.pushToast({
          kind: "relic",
          title: `RELIC UNLOCKED: ${rp.name}`,
          subtitle: rp.subtitle,
        });
        this.persistNow();
      }
    }

    // 4. Solar Ley-Gate Shrine (heal + refill gourds)
    if (room.shrine && Math.hypot(room.shrine.x - p.x, room.shrine.y - p.y) < 68) {
      p.interactHint = "INTERACT: Rest at Solar Ley-Gate";
      if (inp.interactPressed) {
        for (const pl of this.players) {
          if (!pl.active) continue;
          pl.hp = pl.maxHp;
          pl.gourdCharges = pl.maxGourdCharges;
        }
        soundEngine.playSfx("artifact", 0.65);
        this.spawnBurst(room.shrine.x, room.shrine.y - 44, "#fbbf24", 24);
        this.addFloatingText(room.shrine.x, room.shrine.y - 84, "HP & GOURDS RESTORED", "#fde047", 1.15);
      }
      return;
    }

    // 5. Weapon Chests
    for (const ch of room.chests) {
      if (this.progress.openedChests.includes(ch.id)) continue;
      if (Math.hypot(ch.x - p.x, ch.y - p.y) < 66) {
        p.interactHint = "INTERACT: Open Weapon Chest";
        if (inp.interactPressed) {
          this.progress.openedChests.push(ch.id);
          const w = WEAPONS[ch.weaponId];
          if (w) {
            this.equipWeaponOnPlayer(p, w.id, ch.rarity);
            soundEngine.playSfx("artifact", 0.72);
            this.spawnBurst(ch.x, ch.y - 26, "#fbbf24", 26);
            this.addFloatingText(ch.x, ch.y - 64, `${ch.rarity.toUpperCase()} ${w.name}!`, "#fde047", 1.2);
            this.pushToast({
              kind: "weapon",
              title: `${w.name} (${ch.rarity})`,
              subtitle: w.description,
            });
          }
          this.persistNow();
        }
        return;
      }
    }

    // 6. Dropped weapons (Co-op trade & boss relic loot)
    for (let i = 0; i < this.drops.length; i++) {
      const d = this.drops[i];
      if (Math.hypot(d.x - p.x, d.y - (p.y - 24)) < 56) {
        const w = WEAPONS[d.weaponId];
        p.interactHint = `INTERACT: Equip ${w?.name ?? "Weapon"}`;
        if (inp.interactPressed && w) {
          this.equipWeaponOnPlayer(p, w.id, d.rarity);
          this.drops.splice(i, 1);
          soundEngine.playSfx("artifact", 0.55);
          this.addFloatingText(p.x, p.y - 60, `EQUIPPED ${w.name}`, "#38bdf8", 1.1);
        }
        return;
      }
    }

    // 7. Carved Lore Tablet
    const lt = room.loreTablet;
    if (Math.hypot(lt.x - p.x, lt.y - p.y) < 66) {
      p.interactHint = "INTERACT: Read Carved Lore Tablet";
      if (inp.interactPressed) {
        const tablet = LORE_TABLETS.find((t) => t.id === lt.loreId);
        if (tablet) {
          if (!this.progress.discoveredLore.includes(tablet.id)) {
            this.progress.discoveredLore.push(tablet.id);
            this.persistNow();
          }
          soundEngine.playSfx("artifact", 0.6);
          this.spawnBurst(lt.x, lt.y - 34, "#2dd4bf", 18);
          this.pushToast({
            kind: "lore",
            title: `LORE: ${tablet.title}`,
            subtitle: tablet.civilization,
            loreId: tablet.id,
          });
          this.onLoreOpen?.(tablet.id);
        }
      }
    }
  }

  private collectArtifact(artifactId: string, x: number, y: number) {
    const art = ARTIFACTS.find((a) => a.id === artifactId);
    if (!art) return;
    this.progress.collectedArtifacts.push(artifactId);
    if (this.progress.equippedArtifacts.length < 3) {
      this.progress.equippedArtifacts.push(artifactId);
    }
    this.syncPlayerStatsFromArtifacts();
    soundEngine.playSfx("artifact", 0.85);
    this.spawnBurst(x, y - 24, "#fde047", 36);
    this.addFloatingText(x, y - 66, `ARTIFACT: ${art.name}`, "#fde047", 1.3);
    this.pushToast({
      kind: "artifact",
      title: art.name,
      subtitle: `${art.civilization} • ${art.perkLabel}`,
      icon: art.icon,
      artifactId: art.id,
    });
    this.onArtifactOpen?.(art.id);
    this.onDiscreteNetEvent?.({ kind: "ARTIFACT_FOUND", artifactId: art.id });
    this.emitProgressSync(true);
    this.persistNow();
  }

  private equipWeaponOnPlayer(p: PlayerState, weaponId: string, rarity: WeaponRarity) {
    const w = WEAPONS[weaponId];
    if (!w) return;
    if (w.slot === "primary") {
      p.primary = { id: w.id, rarity };
      if (p.id === 1) this.progress.p1Primary = { id: w.id, rarity };
      else this.progress.p2Primary = { id: w.id, rarity };
    } else {
      p.secondary = { id: w.id, rarity };
      if (p.id === 1) this.progress.p1Secondary = { id: w.id, rarity };
      else this.progress.p2Secondary = { id: w.id, rarity };
    }
  }

  private stepEnemies(dt: number) {
    const activePlayers = this.players.filter((p) => p.active && !p.downed);
    const room = this.getRoom();

    for (const e of this.enemies) {
      if (e.dead) continue;
      e.animTime += dt;
      if (e.hurtFlash > 0) e.hurtFlash = Math.max(0, e.hurtFlash - dt);

      // Tick status effects (Bleed / Venom / Solar Burn / Shock)
      for (let i = e.statuses.length - 1; i >= 0; i--) {
        const st = e.statuses[i];
        st.timer -= dt;
        st.tickAccum += dt;
        if (st.tickAccum >= 0.75) {
          st.tickAccum = 0;
          const dot = st.affix === "solar" ? 7 : st.affix === "bleed" ? 6 : 5;
          e.hp -= dot;
          this.addFloatingText(e.x, e.y - e.h - 4, `${dot}`, AFFIX_META[st.affix].color, 0.85);
          if (e.hp <= 0) {
            this.damageEnemy(e, 1, st.affix, st.sourcePlayer, e.x, false);
            break;
          }
        }
        if (st.timer <= 0) e.statuses.splice(i, 1);
      }
      if (e.dead) continue;

      // Nearest target
      let target: PlayerState | null = null;
      let bestDist = Infinity;
      for (const p of activePlayers) {
        const d = Math.hypot(p.x - e.x, p.y - e.y);
        if (d < bestDist) {
          bestDist = d;
          target = p;
        }
      }

      e.stateTimer -= dt;
      const dur = Math.max(0.01, e.phaseDuration || 0.4);
      e.phaseProgress = Math.max(0, Math.min(1, 1 - e.stateTimer / dur));
      const slowed = e.statuses.some((s) => s.affix === "venom") ? 0.65 : 1.0;
      const phase2Spd = e.bossPhase === 2 ? 1.26 : 1.0;
      const moveset = getEnemyMoveset(e.kind);
      const activeMove = moveset[(e.moveIndex ?? 0) % moveset.length];

      // 4-PHASE COMBAT STATE MACHINE: WINDUP -> ACTIVE_STRIKE -> RECOVERY -> STAGGERED
      if (e.state === "stunned") {
        e.animPhase = "STAGGERED";
        e.telegraphType = "none";
        e.vx *= 0.85;
        if (e.stateTimer <= 0) {
          e.state = "patrol";
          e.animPhase = "IDLE";
          e.stateTimer = 0.35;
          e.phaseDuration = 0.35;
        }
      } else if (e.animPhase === "PHASE_ROAR") {
        e.vx *= 0.8;
        if (e.stateTimer <= 0) {
          e.state = "patrol";
          e.animPhase = "IDLE";
          e.stateTimer = 0.25;
          e.phaseDuration = 0.25;
        }
      } else if (e.state === "telegraph") {
        // PHASE 1: WINDUP (Gold Parryable / Crimson Unparryable)
        e.animPhase = "WINDUP";
        e.vx *= 0.82;
        if (e.stateTimer <= 0) {
          e.state = "attack";
          e.animPhase = "ACTIVE_STRIKE";
          e.phaseDuration = activeMove.strikeDur;
          e.stateTimer = activeMove.strikeDur;
          e.attackHitDealt = false;
          this.executeEnemyAttack(e, activeMove, target);
        }
      } else if (e.state === "attack") {
        // PHASE 2: ACTIVE_STRIKE (Snap through arc + continuous lunge hitbox)
        e.animPhase = "ACTIVE_STRIKE";
        e.telegraphType = "none";
        e.vx *= 0.94;
        if (!e.attackHitDealt && activeMove.kind !== "ranged_burst") {
          this.checkEnemyActiveStrikeHit(e, activeMove);
        }
        if (e.stateTimer <= 0) {
          e.state = "recover";
          e.animPhase = "RECOVERY";
          const rec = activeMove.recoveryDur / phase2Spd;
          e.phaseDuration = rec;
          e.stateTimer = rec;
        }
      } else if (e.state === "recover") {
        // PHASE 3: RECOVERY (Clear punish window!)
        e.animPhase = "RECOVERY";
        e.telegraphType = "none";
        e.vx *= 0.85;
        if (e.stateTimer <= 0) {
          e.state = "patrol";
          e.animPhase = "IDLE";
          e.moveIndex = ((e.moveIndex ?? 0) + 1) % moveset.length;
          e.stateTimer = e.isBoss ? (e.bossPhase === 2 ? 0.28 : 0.45) : 0.5;
          e.phaseDuration = e.stateTimer;
        }
      } else {
        // Patrol or chase toward nearest player
        const aggroRange = e.isBoss ? 640 : 380;
        if (target && bestDist < aggroRange) {
          e.facing = target.x >= e.x ? 1 : -1;
          if (bestDist <= activeMove.range && e.stateTimer <= 0) {
            e.state = "telegraph";
            e.animPhase = "WINDUP";
            const wu = activeMove.windupDur / phase2Spd;
            e.telegraphMax = wu;
            e.phaseDuration = wu;
            e.stateTimer = wu;
            e.telegraphType = activeMove.telegraph;
            e.activeMoveId = activeMove.id;
            e.activeMoveKind = activeMove.kind;
            e.attackKind = activeMove.kind === "ranged_burst" ? "ranged" : "melee";
            if (activeMove.telegraph === "unparryable") {
              soundEngine.playSfx("telegraph_red", e.isBoss ? 0.65 : 0.44);
            } else if (activeMove.telegraph === "parryable") {
              soundEngine.playSfx("telegraph_gold", e.isBoss ? 0.58 : 0.36);
            }
          } else {
            const moveSpd = (e.isBoss ? 155 : 130) * slowed * phase2Spd;
            e.animPhase = "MOVE";
            if (e.floating) {
              const dy = target.y - 105 - e.y;
              e.vx = e.facing * moveSpd;
              e.vy = Math.max(-130, Math.min(130, dy * 1.7));
            } else {
              e.vx = e.facing * moveSpd;
            }
          }
        } else {
          if (Math.abs(e.x - e.patrolOriginX) > 110) {
            e.facing = e.x > e.patrolOriginX ? -1 : 1;
          }
          e.vx = e.facing * 62 * slowed;
          e.animPhase = Math.abs(e.vx) > 15 ? "MOVE" : "IDLE";
          if (e.floating) e.vy = Math.sin(e.animTime * 2.4) * 35;
        }
      }

      // Physics for enemy
      if (!e.floating) {
        e.vy = Math.min(MAX_FALL, e.vy + GRAVITY * dt);
      }
      e.x += e.vx * dt;
      e.y += e.vy * dt;

      if (!e.floating) {
        const footRow = Math.floor(e.y / TILE_SIZE);
        const col = Math.floor(e.x / TILE_SIZE);
        if (this.isSolidTile(col, footRow) || this.getTile(col, footRow) === "=") {
          e.y = footRow * TILE_SIZE;
          e.vy = 0;
        }
      } else {
        e.y = Math.max(125, Math.min(ROOM_ROWS * TILE_SIZE - 76, e.y));
      }
      const maxW = room.cols * TILE_SIZE - 54;
      if (e.x < 54) {
        e.x = 54;
        e.facing = 1;
      } else if (e.x > maxW) {
        e.x = maxW;
        e.facing = -1;
      }

      // Gentle contact damage only when NOT staggered, roaring, or telegraphing WINDUP (Dead Cells readability)
      if (e.state !== "stunned" && e.state !== "telegraph" && e.animPhase !== "PHASE_ROAR") {
        for (const p of activePlayers) {
          if (
            Math.abs(p.x - e.x) < (e.w + PLAYER_W) * 0.36 &&
            Math.abs(p.y - 26 - (e.y - e.h * 0.5)) < (e.h + PLAYER_H) * 0.38
          ) {
            this.damagePlayer(p, e.isBoss ? 14 : 9, e.x, e, false);
          }
        }
      }
    }
  }

  private executeEnemyAttack(
    e: EnemyState,
    move: import("./enemyAnimations").EnemyAttackMove,
    target: PlayerState | null
  ) {
    if (move.kind === "ranged_burst") {
      const tx = target ? target.x : e.x + e.facing * 220;
      const ty = target ? target.y - 28 : e.y - 44;
      const dx = tx - e.x;
      const dy = ty - (e.y - e.h * 0.55);
      const spd = e.isBoss ? (e.bossPhase === 2 ? 470 : 410) : 365;
      const count = (move.projectileCount ?? 1) + (e.isBoss && e.bossPhase === 2 ? 1 : 0);
      for (let i = 0; i < count; i++) {
        const spread = (i - (count - 1) / 2) * 0.18;
        const ang = Math.atan2(dy, dx) + spread;
        this.projectiles.push({
          id: this.nextProjId++,
          owner: "enemy",
          x: e.x + e.facing * 26,
          y: e.y - e.h * 0.55,
          vx: Math.cos(ang) * spd,
          vy: Math.sin(ang) * spd,
          radius: e.isBoss ? 11 : 8,
          damage: move.damage,
          affix: e.kind === "boss_serpent" || e.kind === "cenote_stalker" ? "venom" : "solar",
          color: move.projectileColor ?? "#f97316",
          life: 1.7,
          maxLife: 1.7,
          pierce: false,
          boomerang: false,
          ricochet: false,
          originX: e.x,
          originY: e.y - e.h * 0.55,
          hitIds: [],
          bounces: 0,
        });
      }
      soundEngine.playSfx("ranged", 0.55);
      return;
    }

    // Melee / Lunge / Swoop / Shockwave Slam
    e.vx = e.facing * (move.lungeSpeed ?? (e.isBoss ? 360 : 280));
    if (move.kind === "swoop_dive" && target) {
      e.vy = Math.max(-180, Math.min(280, (target.y - e.y) * 2.2));
    }
    const isUnparryable = move.telegraph === "unparryable";
    soundEngine.playSfx(move.kind === "shockwave_slam" ? "slam" : "slash", 0.62);

    this.slashArcs.push({
      x: e.x,
      y: e.y - e.h * 0.52,
      facing: e.facing,
      dir: move.kind === "shockwave_slam" ? "down" : "front",
      radius: e.isBoss ? 102 : 68,
      color: isUnparryable ? "#ef4444" : "#fde047",
      glowColor: isUnparryable ? "#dc2626" : "#f59e0b",
      timer: 0.22,
      maxTimer: 0.22,
      isEnemy: true,
    });

    if (move.kind === "shockwave_slam") {
      this.shakeTimer = 0.24;
      this.shakeIntensity = 8;
      this.spawnBurst(e.x + e.facing * 45, e.y - 8, "#f97316", 24);
    }

    this.checkEnemyActiveStrikeHit(e, move);
  }

  private checkEnemyActiveStrikeHit(
    e: EnemyState,
    move: import("./enemyAnimations").EnemyAttackMove
  ) {
    const reach = e.isBoss ? 128 : 88;
    const isUnparryable = move.telegraph === "unparryable";
    for (const p of this.players) {
      if (!p.active || p.downed) continue;
      // Low-profile Tactical Slide cleanly ducks underneath high horizontal enemy swings!
      if (p.isSliding && move.kind !== "shockwave_slam" && move.kind !== "swoop_dive") {
        continue;
      }
      if (Math.abs(p.x - (e.x + e.facing * 42)) < reach && Math.abs(p.y - e.y) < 86) {
        e.attackHitDealt = true;
        this.damagePlayer(p, move.damage, e.x, e, isUnparryable);
      }
    }
  }

  private stepProjectiles(dt: number) {
    const room = this.getRoom();
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const pr = this.projectiles[i];
      pr.life -= dt;
      if (pr.life <= 0) {
        this.projectiles.splice(i, 1);
        continue;
      }

      if (pr.boomerang && pr.life < pr.maxLife * 0.52) {
        if (!pr.hitIds.includes("__return__")) {
          pr.hitIds = ["__return__"];
        }
        const ownerP = pr.owner === "p1" ? this.players[0] : this.players[1];
        const dx = ownerP.x - pr.x;
        const dy = ownerP.y - 28 - pr.y;
        const dist = Math.max(1, Math.hypot(dx, dy));
        pr.vx += (dx / dist) * 2150 * dt;
        pr.vy += (dy / dist) * 2150 * dt;
        if (dist < 28) {
          this.projectiles.splice(i, 1);
          continue;
        }
      } else if (pr.aoeRadius) {
        pr.vy += 580 * dt; // sling arc
      }

      pr.x += pr.vx * dt;
      pr.y += pr.vy * dt;

      // Tile collision
      const c = Math.floor(pr.x / TILE_SIZE);
      const r = Math.floor(pr.y / TILE_SIZE);
      const ch = this.getTile(c, r);
      if (ch === "B" && pr.owner !== "enemy") {
        this.breakTile(room.id, c, r);
      }
      if (ch === "#" || ch === "B" || ch === "C") {
        if (pr.ricochet && pr.bounces < 3) {
          pr.bounces++;
          pr.vx = -pr.vx;
          pr.vy = (Math.random() - 0.5) * 180;
          this.spawnBurst(pr.x, pr.y, pr.color, 6);
        } else {
          if (pr.aoeRadius) this.explodeProjectile(pr);
          this.spawnBurst(pr.x, pr.y, pr.color, 8);
          this.projectiles.splice(i, 1);
          continue;
        }
      }

      // Helper: exact player hurtbox check using dynamic 50% height during Tactical Slide!
      const hitsPlayerBox = (p: PlayerState): boolean => {
        const curH = this.getPlayerHeight(p);
        const topY = p.y - curH;
        const botY = p.y;
        const halfW = PLAYER_W * 0.5 + pr.radius;
        return (
          Math.abs(p.x - pr.x) <= halfW &&
          pr.y + pr.radius >= topY &&
          pr.y - pr.radius <= botY
        );
      };

      // Hit checks
      if (pr.owner === "enemy") {
        for (const p of this.players) {
          if (!p.active || p.downed) continue;
          if (hitsPlayerBox(p)) {
            if (p.parryTimer > 0) {
              // Perfect Parry reflects projectile back at 1.5x speed + 70ms freeze + resets dashCooldown!
              pr.owner = p.id === 1 ? "p1" : "p2";
              pr.vx = -pr.vx * 1.5;
              pr.vy = -pr.vy * 1.5;
              pr.damage = Math.round(pr.damage * 1.8);
              pr.color = "#fde047";
              p.parryTimer = 0;
              p.dashCooldown = 0;
              this.hitStopTimer = 0.07;
              soundEngine.playSfx("parry", 0.85);
              this.spawnPerfectParryVfx(pr.x, pr.y);
              this.addFloatingText(p.x, p.y - 64, "REFLECTED 1.5x!", "#fde047", 1.28);
            } else {
              this.damagePlayer(p, pr.damage, pr.x);
              this.projectiles.splice(i, 1);
            }
            break;
          }
        }
      } else {
        const srcP = pr.owner === "p1" ? 1 : 2;
        let removed = false;

        // PvP Projectile Check (Sparring & 1v1 Duel) — Sliding cleanly ducks under mid-height shots!
        if (this.pvpMode !== "coop") {
          const opp = this.players[srcP === 1 ? 1 : 0];
          const oppKey = `p${opp.id}`;
          if (opp.active && !opp.downed && opp.hp > 0 && !pr.hitIds.includes(oppKey) && hitsPlayerBox(opp)) {
            if (opp.parryTimer > 0) {
              // Perfect Parry reflects PvP projectile straight back at 1.5x speed!
              pr.owner = opp.id === 1 ? "p1" : "p2";
              pr.vx = -pr.vx * 1.5;
              pr.vy = -pr.vy * 1.5;
              pr.damage = Math.round(pr.damage * 1.4);
              pr.color = "#fde047";
              pr.hitIds = [];
              opp.parryTimer = 0;
              opp.dashCooldown = 0;
              this.hitStopTimer = 0.07;
              soundEngine.playSfx("parry", 0.85);
              this.spawnPerfectParryVfx(pr.x, pr.y);
              this.addFloatingText(opp.x, opp.y - 66, "REFLECTED!", "#fde047", 1.3);
              continue;
            } else {
              pr.hitIds.push(oppKey);
              this.damagePlayerPvp(
                opp,
                this.players[srcP - 1],
                Math.max(10, Math.round(pr.damage * 0.65)),
                "forward",
                false
              );
              if (!pr.pierce) {
                this.projectiles.splice(i, 1);
                continue;
              }
            }
          }
        }

        for (const e of this.enemies) {
          if (e.dead || pr.hitIds.includes(e.id)) continue;
          if (Math.abs(e.x - pr.x) < e.w * 0.5 + pr.radius && Math.abs(e.y - e.h * 0.5 - pr.y) < e.h * 0.5 + pr.radius) {
            pr.hitIds.push(e.id);
            this.damageEnemy(e, pr.damage, pr.affix, srcP, pr.x, false);
            if (pr.boomerang && pr.hitIds.includes("__return__") && !e.isBoss) {
              const ownerP = this.players[srcP - 1];
              e.vx = Math.sign(ownerP.x - e.x) * 195;
            }
            if (pr.aoeRadius) this.explodeProjectile(pr);
            if (!pr.pierce) {
              this.projectiles.splice(i, 1);
              removed = true;
              break;
            }
          }
        }
        if (removed) continue;
      }
    }
  }

  private explodeProjectile(pr: ProjectileState) {
    const srcP = pr.owner === "p1" ? 1 : 2;
    this.spawnBurst(pr.x, pr.y, "#f97316", 18);
    for (const e of this.enemies) {
      if (e.dead || pr.hitIds.includes(e.id)) continue;
      if (Math.hypot(e.x - pr.x, e.y - e.h * 0.5 - pr.y) < (pr.aoeRadius ?? 70)) {
        this.damageEnemy(e, Math.round(pr.damage * 0.75), pr.affix, srcP, pr.x, false);
      }
    }
  }

  private stepDrops(dt: number) {
    for (const d of this.drops) {
      d.bobPhase += dt * 4;
      d.vy = Math.min(500, d.vy + GRAVITY * 0.7 * dt);
      d.y += d.vy * dt;
      const r = Math.floor((d.y + 12) / TILE_SIZE);
      const c = Math.floor(d.x / TILE_SIZE);
      if (this.isSolidTile(c, r) || this.getTile(c, r) === "=") {
        d.y = r * TILE_SIZE - 12;
        d.vy = 0;
      }
    }
  }

  private checkRoomExits() {
    const room = this.getRoom();

    for (const p of this.players) {
      const ex = detectPlayerRoomExit(room, p);
      if (!ex) continue;

      const targetRoom = WORLD_ROOMS[ex.targetRoom];
      if (!targetRoom) return;

      if (ex.dir === "up") {
        // Silksong / Dead Cells "Ceiling Pop-Up" Boost onto nearest safe upper landing ledge!
        const entry = computeCeilingPopUpEntry(targetRoom, ex);
        this.loadRoom(ex.targetRoom, entry.spawnX, entry.spawnY, true);

        // If the upper room's shaft had unbroken cracked tiles ('C') at the bottom, shatter them cleanly
        const shaft = findVerticalShaftSpan(targetRoom, "down", entry.spawnX);
        for (let c = shaft.startCol; c <= shaft.endCol; c++) {
          if (this.getTile(c, ROOM_ROWS - 2) === "C") {
            this.breakTile(targetRoom.id, c, ROOM_ROWS - 2);
          }
        }

        applyCeilingPopUpBoost(this.players, entry.nudgeDir);
        this.spawnBurst(entry.spawnX, entry.spawnY, "#fde047", 14);
        this.ringBursts.push({
          x: entry.spawnX,
          y: entry.spawnY,
          color: "#fde047",
          radius: 10,
          maxRadius: 42,
          flatY: 0.35,
          timer: 0.24,
          maxTimer: 0.24,
          kind: "launch",
        });
        soundEngine.playSfx("jump", 0.55);
        this.emitProgressSync(true);
        return;
      }

      if (ex.dir === "down") {
        const entryShaft = findVerticalShaftSpan(targetRoom, "up", ex.spawnX);
        this.loadRoom(ex.targetRoom, entryShaft.centerX, TILE_SIZE * 2, true);
        for (const pl of this.players) {
          if (!pl.active) continue;
          pl.vy = Math.min(240, Math.max(80, pl.vy));
          pl.downwardTransitionLock = 0.2;
        }
        this.emitProgressSync(true);
        return;
      }

      this.loadRoom(ex.targetRoom, ex.spawnX, ex.spawnY, true);
      this.emitProgressSync(true);
      return;
    }
  }

  private allocParticle(
    x: number,
    y: number,
    vx: number,
    vy: number,
    size: number,
    color: string,
    life: number,
    maxLife: number,
    gravity: number,
    glow = false
  ) {
    if (this.particles.length >= 220) return;
    const pt = this.particlePool.pop();
    if (pt) {
      pt.x = x;
      pt.y = y;
      pt.vx = vx;
      pt.vy = vy;
      pt.size = size;
      pt.color = color;
      pt.life = life;
      pt.maxLife = maxLife;
      pt.gravity = gravity;
      pt.glow = glow;
      this.particles.push(pt);
    } else {
      this.particles.push({ x, y, vx, vy, size, color, life, maxLife, gravity, glow });
    }
  }

  public spawnBurst(x: number, y: number, color: string, count: number) {
    for (let i = 0; i < count; i++) {
      const ang = Math.random() * Math.PI * 2;
      const spd = 70 + Math.random() * 240;
      const life = 0.28 + Math.random() * 0.28;
      this.allocParticle(
        x,
        y,
        Math.cos(ang) * spd,
        Math.sin(ang) * spd - 45,
        2.5 + Math.random() * 4,
        color,
        life,
        0.56,
        420,
        true
      );
    }
  }

  private spawnDust(x: number, y: number, count: number) {
    for (let i = 0; i < count; i++) {
      const life = 0.25 + Math.random() * 0.18;
      this.allocParticle(
        x + (Math.random() - 0.5) * 18,
        y - 3,
        (Math.random() - 0.5) * 110,
        -20 - Math.random() * 55,
        3 + Math.random() * 3,
        "#cbd5e1",
        life,
        0.43,
        80,
        false
      );
    }
  }

  public addFloatingText(x: number, y: number, text: string, color: string, scale = 1) {
    this.floatingTexts.push({
      id: this.nextTextId++,
      x,
      y,
      vy: -56,
      text,
      color,
      scale,
      life: 1.05,
      maxLife: 1.05,
    });
  }

  public pushToast(toast: Omit<DiscoveryToast, "id" | "timer">) {
    const existing = this.toasts.find((t) => t.title === toast.title);
    if (existing) {
      existing.timer = 4.2;
      return;
    }
    this.toasts.push({
      ...toast,
      id: this.nextToastId++,
      timer: 4.5,
    });
    if (this.toasts.length > 2) this.toasts.shift();
  }

  public persistNow() {
    if (this.isGuestMode) return;
    saveProgress(this.progress);
  }

  public getProgressSyncEvent(): DiscreteNetEvent {
    return {
      kind: "PROGRESS_SYNC",
      roomId: this.roomId,
      biome: this.getActiveBiome(),
      pvpMode: this.pvpMode,
      duelState: { ...this.duelState },
      openedChests: [...this.progress.openedChests],
      brokenTiles: [...this.progress.brokenTiles],
      collectedArtifacts: [...this.progress.collectedArtifacts],
      discoveredLore: [...this.progress.discoveredLore],
      unlockedRelics: [...this.progress.unlockedRelics],
      discoveredRooms: [...this.progress.discoveredRooms],
      defeatedBosses: [...this.progress.defeatedBosses],
      drops: this.drops.map((d) => ({ ...d, x: Math.round(d.x), y: Math.round(d.y) })),
      pings: this.pings.map((pg) => ({ ...pg, x: Math.round(pg.x), y: Math.round(pg.y) })),
      gold: this.progress.gold,
    };
  }

  public emitProgressSync(force = false) {
    if (this.isGuestMode || !this.onDiscreteNetEvent) return;
    const sig = `${this.roomId}|${this.pvpMode}|${this.duelState.arenaBiome}|${this.duelState.round}|${this.duelState.p1Score}-${this.duelState.p2Score}|${this.duelState.phase}|${this.progress.openedChests.length}|${this.progress.brokenTiles.length}|${this.progress.collectedArtifacts.length}|${this.progress.discoveredLore.length}|${this.progress.unlockedRelics.length}|${this.progress.discoveredRooms.length}|${this.progress.defeatedBosses.length}|${this.drops.length}|${this.pings.length}`;
    if (!force && sig === this.lastProgressSig) return;
    this.lastProgressSig = sig;
    this.onDiscreteNetEvent(this.getProgressSyncEvent());
  }

  /**
   * Ultra-compact (<1.2 KB) 20 Hz realtime snapshot:
   * - Integer coordinates & velocities only
   * - Active enemies strictly culled to 1.3x viewport width (~960px) around either player
   * - Zero tile grids, particles, afterimages, cape nodes, or bone poses!
   */
  public getCompactSnapshot(): CompactSnapshot {
    const packP = (p: PlayerState): CompactPlayer => {
      const cp: CompactPlayer = {
        id: p.id,
        a: p.active ? 1 : 0,
        x: Math.round(p.x),
        y: Math.round(p.y),
        vx: Math.round(p.vx),
        vy: Math.round(p.vy),
        hp: Math.round(p.hp),
        mhp: Math.round(p.maxHp),
        f: p.facing,
        st: p.animState,
        ap: Math.round(Math.max(0, Math.min(1, p.animProgress)) * 100),
        cs: p.comboStep,
        sl: p.isSliding ? 1 : 0,
        sp: p.isSprinting ? 1 : 0,
        dn: p.downed ? 1 : 0,
        jp: p.jumpPhase,
        ad: p.attackDir,
        w: p.activeWeaponDisplay || p.primary.id,
        w2: p.secondary.id,
        g: p.gourdCharges,
        pt: p.parryTimer > 0 ? 1 : 0,
        ps: p.pvpStaggerTimer > 0 ? 1 : 0,
        hf: p.hurtFlash > 0 ? 1 : 0,
      };
      if (p.grappleActive) {
        cp.ga = [Math.round(p.grappleTargetX), Math.round(p.grappleTargetY)];
      }
      return cp;
    };

    const p1 = this.players[0];
    const p2 = this.players[1];
    const cullHalfW = 960; // ~1.3x mobile landscape virtual viewport width
    const enemiesOut: CompactEnemy[] = [];
    let boss: EnemyState | null = null;

    for (const e of this.enemies) {
      if (e.dead) continue;
      if (e.isBoss) boss = e;
      const nearP1 = Math.abs(e.x - p1.x) <= cullHalfW;
      const nearP2 = p2.active && Math.abs(e.x - p2.x) <= cullHalfW;
      if (!e.isBoss && !nearP1 && !nearP2) continue;
      const ce: CompactEnemy = {
        id: e.id,
        k: e.kind,
        x: Math.round(e.x),
        y: Math.round(e.y),
        vx: Math.round(e.vx),
        vy: Math.round(e.vy),
        hp: Math.round(e.hp),
        mhp: Math.round(e.maxHp),
        f: e.facing,
        s: e.state,
        ap: e.animPhase,
        pp: Math.round(Math.max(0, Math.min(1, e.phaseProgress)) * 100),
        tt: e.telegraphType,
        bp: e.bossPhase,
        hf: e.hurtFlash > 0 ? 1 : 0,
      };
      if (e.isBoss) ce.b = 1;
      enemiesOut.push(ce);
    }

    const ds = this.duelState;
    const snap: CompactSnapshot = {
      t: this.tick,
      ts: Math.round(performance.now()),
      rm: this.roomId,
      bi: this.getActiveBiome(),
      pm: this.pvpMode,
      ds: [
        ds.round,
        ds.p1Score,
        ds.p2Score,
        ds.phase,
        ds.lastRoundWinner ?? 0,
        ds.matchWinner ?? 0,
        ds.arenaBiome,
      ],
      p: [packP(p1), packP(p2)],
      e: enemiesOut,
      gd: this.progress.gold,
    };

    if (this.clashEvent) {
      snap.cl = [this.clashEvent.id, Math.round(this.clashEvent.x), Math.round(this.clashEvent.y)];
    }
    if (this.projectiles.length > 0) {
      const prs: CompactProjectile[] = [];
      for (let i = 0; i < Math.min(this.projectiles.length, 10); i++) {
        const pr = this.projectiles[i];
        prs.push({
          id: pr.id,
          o: pr.owner,
          x: Math.round(pr.x),
          y: Math.round(pr.y),
          vx: Math.round(pr.vx),
          vy: Math.round(pr.vy),
          r: Math.round(pr.radius),
          c: pr.color,
        });
      }
      snap.pr = prs;
    }
    if (boss) {
      snap.ab = [boss.bossTitle ?? "GUARDIAN", Math.round(boss.hp), Math.round(boss.maxHp)];
    }

    return snap;
  }

  public applyDiscreteEvent(ev: DiscreteNetEvent) {
    this.isGuestMode = true;
    if (ev.kind === "PROGRESS_SYNC") {
      const changedRoom = this.roomId !== ev.roomId;
      this.roomId = ev.roomId;
      this.pvpMode = ev.pvpMode;
      this.duelState = { ...ev.duelState };
      this.progress.openedChests = ev.openedChests;
      this.progress.brokenTiles = ev.brokenTiles;
      this.progress.collectedArtifacts = ev.collectedArtifacts;
      this.progress.discoveredLore = ev.discoveredLore;
      this.progress.unlockedRelics = ev.unlockedRelics;
      this.progress.discoveredRooms = ev.discoveredRooms;
      this.progress.defeatedBosses = ev.defeatedBosses;
      this.drops = ev.drops;
      this.pings = ev.pings;
      this.progress.gold = ev.gold;
      if (changedRoom) {
        this.roomTransitionFlash = 0.22;
        soundEngine.setBiomeAudio(ev.biome, ev.pvpMode === "duel" ? "boss" : "explore");
      }
    } else if (ev.kind === "DUEL_KO") {
      this.duelState.p1Score = ev.p1Score;
      this.duelState.p2Score = ev.p2Score;
      this.duelState.round = ev.round;
      this.duelState.lastRoundWinner = ev.winner;
      soundEngine.playSfx("boss_shatter", 0.8);
    } else if (ev.kind === "ARTIFACT_FOUND") {
      if (!this.progress.collectedArtifacts.includes(ev.artifactId)) {
        this.progress.collectedArtifacts.push(ev.artifactId);
        soundEngine.playSfx("artifact", 0.8);
      }
    } else if (ev.kind === "WEAPON_DROP") {
      this.drops = ev.drops;
    } else if (ev.kind === "MODE_CHANGE") {
      this.pvpMode = ev.pvpMode;
      this.duelState = { ...ev.duelState };
      this.roomId = ev.roomId;
      this.roomTransitionFlash = 0.22;
      soundEngine.setBiomeAudio(ev.biome, ev.pvpMode === "duel" ? "boss" : "explore");
    }
  }

  public applyCompactSnapshot(snap: CompactSnapshot) {
    this.isGuestMode = true;
    const nowMs = performance.now();
    const changedRoom = this.roomId !== snap.rm;
    this.tick = snap.t;
    this.roomId = snap.rm;
    this.pvpMode = snap.pm;
    this.progress.gold = snap.gd;

    // Unpack compact duelState tuple
    const [round, p1Score, p2Score, phase, lastW, matchW, arenaBiome] = snap.ds;
    this.duelState.round = round;
    this.duelState.p1Score = p1Score;
    this.duelState.p2Score = p2Score;
    this.duelState.phase = phase;
    this.duelState.lastRoundWinner = lastW === 0 ? null : lastW;
    this.duelState.matchWinner = matchW === 0 ? null : matchW;
    this.duelState.arenaBiome = arenaBiome;

    // Mirror Blade-on-Blade Clash VFX & SFX cleanly on Guest phone!
    if (snap.cl) {
      const [cid, cx, cy] = snap.cl;
      this.clashEvent = { id: cid, x: cx, y: cy, timer: 0.45 };
      if (cid !== this.lastGuestClashId) {
        this.lastGuestClashId = cid;
        this.spawnBladeClashVfx(cx, cy);
        soundEngine.playSfx("parry", 0.85);
      }
    } else {
      this.clashEvent = null;
    }

    if (changedRoom) {
      this.guestSnapBuffer.length = 0;
      this.roomTransitionFlash = 0.22;
      this.cameraX = Math.max(0, snap.p[1].x - 420);
      this.cameraY = Math.max(0, snap.p[1].y - 220);
      soundEngine.setBiomeAudio(snap.bi, snap.pm === "duel" || !!snap.ab ? "boss" : "explore");
    } else if (snap.t % 20 === 0) {
      this.updateDynamicBiomeAudio();
    }

    // Store snapshot in lightweight 60ms interpolation buffer (max 4 entries, zero bloat)
    this.guestSnapBuffer.push({ recvMs: nowMs, snap });
    if (this.guestSnapBuffer.length > 4) {
      this.guestSnapBuffer.shift();
    }

    // Save authoritative P2 for smooth reconciliation in 60 FPS client-side prediction
    this.latestAuthP2 = snap.p[1];

    // Sync non-positional authoritative player stats & trigger local slash VFX on attack transitions!
    for (let i = 0; i < 2; i++) {
      const cp = snap.p[i];
      const pl = this.players[i];
      const wasInactive = !pl.active;
      pl.active = cp.a === 1;
      pl.hp = cp.hp;
      pl.maxHp = cp.mhp;
      pl.downed = cp.dn === 1;
      pl.gourdCharges = cp.g;
      pl.parryTimer = cp.pt === 1 ? 0.16 : 0;
      pl.pvpStaggerTimer = cp.ps === 1 ? 0.45 : 0;
      pl.hurtFlash = cp.hf === 1 ? 0.16 : 0;
      pl.activeWeaponDisplay = cp.w;
      if (WEAPONS[cp.w]) pl.primary.id = cp.w;
      if (WEAPONS[cp.w2]) pl.secondary.id = cp.w2;
      if (cp.ga) {
        pl.grappleActive = true;
        pl.grappleTargetX = cp.ga[0];
        pl.grappleTargetY = cp.ga[1];
      } else {
        pl.grappleActive = false;
      }

      // Snap position cleanly on room change or first join
      if (changedRoom || wasInactive || Math.hypot(cp.x - pl.x, cp.y - pl.y) > 220) {
        pl.x = cp.x;
        pl.y = cp.y;
        pl.vx = cp.vx;
        pl.vy = cp.vy;
      }

      // Update remote P1 animation state directly (P2 updates locally during prediction + reconciles)
      if (i === 0 || pl.downed || pl.pvpStaggerTimer > 0) {
        pl.facing = cp.f;
        pl.animState = cp.st;
        pl.animProgress = cp.ap / 100;
        pl.comboStep = cp.cs;
        pl.isSliding = cp.sl === 1;
        pl.isSprinting = cp.sp === 1;
        pl.jumpPhase = cp.jp;
        pl.attackDir = cp.ad;
      } else {
        // Authoritative combat combo/attack state sync for P2
        pl.comboStep = cp.cs;
        pl.attackDir = cp.ad;
        if (
          cp.st.startsWith("COMBO_") ||
          cp.st === "SLIDE_UPPERCUT" ||
          cp.st === "UP_SLASH" ||
          cp.st === "DASH_LUNGE" ||
          cp.st === "AERIAL_POGO" ||
          cp.st === "AERIAL_SLASH" ||
          cp.st === "PARRY_STANCE"
        ) {
          pl.animState = cp.st;
          pl.animProgress = cp.ap / 100;
        }
      }

      // Spawn local-only 60 FPS multi-layer weapon-specific slash VFX on Guest from weaponId + comboStep!
      const prevSt = this.prevGuestAnim[i];
      if (
        cp.st !== prevSt &&
        (cp.st.startsWith("COMBO_") ||
          cp.st === "SLIDE_UPPERCUT" ||
          cp.st === "UP_SLASH" ||
          cp.st === "DASH_LUNGE" ||
          cp.st === "AERIAL_POGO" ||
          cp.st === "AERIAL_SLASH")
      ) {
        const w = WEAPONS[pl.primary.id] ?? WEAPONS.macuahuitl;
        const isGroundCombo = cp.st.startsWith("COMBO_") && cp.cs >= 1;
        const hitDef = isGroundCombo ? getWeaponComboHit(w.id, Math.min(4, Math.max(1, cp.cs)) as ComboStepNum) : null;
        const isFinisher = cp.st === "COMBO_3" || cp.st === "COMBO_4";
        this.slashArcs.push({
          x: pl.x,
          y: pl.y - 28,
          facing: cp.f,
          dir: cp.ad === "down" ? "down" : cp.ad === "up" || cp.ad === "slide_uppercut" ? "up" : "front",
          attackDir: cp.ad,
          radius: w.range * (hitDef ? hitDef.arcRadiusMult : isFinisher ? 1.38 : 1.0),
          color: hitDef ? hitDef.accentColor : isFinisher ? "#FF8C1A" : w.arcColor,
          glowColor: hitDef ? hitDef.coreColor : isFinisher ? "#FFF8E7" : w.glowColor,
          timer: hitDef ? hitDef.vfxDuration : isFinisher ? 0.26 : 0.2,
          maxTimer: hitDef ? hitDef.vfxDuration : isFinisher ? 0.26 : 0.2,
          comboStep: cp.cs,
          weaponId: w.id,
          weaponStyle: cp.ad === "dash_lunge" ? "thrust" : getWeaponAnimStyle(w.id),
          vfxKind: hitDef?.vfxKind,
          isPogo: cp.ad === "down",
          isEnemy: false,
        });
      }
      this.prevGuestAnim[i] = cp.st;
    }

    // Reconcile active enemy list in-place (preserving smooth interpolated coordinates!)
    const incomingIds = new Set<string>();
    const existingById = new Map<string, EnemyState>();
    for (const ex of this.enemies) existingById.set(ex.id, ex);

    const nextEnemies: EnemyState[] = [];
    for (const ce of snap.e) {
      incomingIds.add(ce.id);
      const ex = existingById.get(ce.id);
      if (ex) {
        ex.hp = ce.hp;
        ex.maxHp = ce.mhp;
        ex.facing = ce.f;
        ex.state = ce.s;
        ex.animPhase = ce.ap;
        ex.phaseProgress = ce.pp / 100;
        ex.telegraphType = ce.tt;
        ex.bossPhase = ce.bp;
        ex.hurtFlash = ce.hf === 1 ? 0.14 : 0;
        ex.vx = ce.vx;
        ex.vy = ce.vy;
        ex.dead = false;
        if (changedRoom || Math.hypot(ce.x - ex.x, ce.y - ex.y) > 220) {
          ex.x = ce.x;
          ex.y = ce.y;
        }
        nextEnemies.push(ex);
      } else {
        const created = this.createEnemy(
          ce.id,
          ce.k,
          ce.x,
          ce.y,
          ce.b === 1,
          ce.b === 1 && snap.ab ? snap.ab[0] : undefined
        );
        created.hp = ce.hp;
        created.maxHp = ce.mhp;
        created.facing = ce.f;
        created.state = ce.s;
        created.animPhase = ce.ap;
        created.phaseProgress = ce.pp / 100;
        created.telegraphType = ce.tt;
        created.bossPhase = ce.bp;
        created.vx = ce.vx;
        created.vy = ce.vy;
        nextEnemies.push(created);
      }
    }
    this.enemies = nextEnemies;

    // Reconcile compact projectiles
    const nextProjs: ProjectileState[] = [];
    if (snap.pr) {
      for (const cp of snap.pr) {
        nextProjs.push({
          id: cp.id,
          owner: cp.o,
          x: cp.x,
          y: cp.y,
          vx: cp.vx,
          vy: cp.vy,
          radius: cp.r,
          damage: 0,
          affix: "solar",
          color: cp.c,
          life: 0.4,
          maxLife: 0.4,
          pierce: false,
          boomerang: false,
          ricochet: false,
          originX: cp.x,
          originY: cp.y,
          hitIds: [],
          bounces: 0,
        });
      }
    }
    this.projectiles = nextProjs;
  }

  /**
   * Decoupled 60 FPS Guest Frame:
   * - Immediately runs local client-side movement/jump/slide prediction on Player 2 (zero input lag!)
   * - Gently reconciles P2 toward authoritative Host state
   * - Smoothly interpolates remote Player 1 & active enemies at alpha=0.25 using a 60ms buffer!
   */
  private stepGuestFrame(localP2Inp: PlayerInput, dt: number) {
    this.stepVisualsOnly(dt);

    // 1. Local 60 FPS Client-Side Prediction for Player 2 (Guest's own hero!)
    const p2 = this.players[1];
    const canMoveGuest =
      p2.active &&
      !p2.downed &&
      p2.pvpStaggerTimer <= 0 &&
      (this.pvpMode !== "duel" || this.duelState.phase === "fighting");
    if (canMoveGuest) {
      if (p2.coyoteTimer > 0) p2.coyoteTimer = Math.max(0, p2.coyoteTimer - dt);
      if (p2.slideTimer > 0) p2.slideTimer = Math.max(0, p2.slideTimer - dt);
      if (p2.dashTimer > 0) p2.dashTimer = Math.max(0, p2.dashTimer - dt);

      const absMove = Math.abs(localP2Inp.moveX);
      if (absMove > 0.15 && !p2.isSliding && p2.dashTimer <= 0) {
        p2.facing = localP2Inp.moveX > 0 ? 1 : -1;
      }

      if ((localP2Inp.slidePressed || (localP2Inp.dashPressed && localP2Inp.moveY > 0.45 && p2.onGround)) && p2.onGround && !p2.isSliding) {
        p2.isSliding = true;
        p2.slideTimer = SLIDE_DURATION;
        p2.vx = p2.facing * SLIDE_SPEED;
      } else if (localP2Inp.dashPressed && p2.dashTimer <= 0 && !p2.isSliding) {
        p2.dashTimer = 0.14;
        p2.vx = p2.facing * 640;
        p2.vy = 0;
      }

      if (p2.isSliding) {
        if (localP2Inp.jumpPressed && this.hasStandingHeadroom(p2)) {
          p2.isSliding = false;
          p2.slideTimer = 0;
          p2.vx = p2.facing * Math.round(SPRINT_SPEED * 1.25);
          p2.vy = Math.round(JUMP_VEL * 0.88);
          p2.onGround = false;
        } else {
          p2.vx = p2.facing * SLIDE_SPEED * 0.85;
          p2.vy = Math.min(MAX_FALL, p2.vy + GRAVITY * dt);
          if (p2.slideTimer <= 0 && this.hasStandingHeadroom(p2)) {
            p2.isSliding = false;
          }
        }
      } else if (p2.dashTimer > 0) {
        p2.vy = 0;
      } else {
        const wantsSprint = absMove >= 0.72 || (!!localP2Inp.sprintHeld && absMove > 0.15);
        const targetVx = absMove > 0.15 ? Math.sign(localP2Inp.moveX) * (wantsSprint ? SPRINT_SPEED : WALK_SPEED) : 0;
        const accel = p2.onGround ? 2700 : 1880;
        if (p2.vx < targetVx) p2.vx = Math.min(targetVx, p2.vx + accel * dt);
        else if (p2.vx > targetVx) p2.vx = Math.max(targetVx, p2.vx - accel * dt);
        p2.isSprinting = wantsSprint && Math.abs(p2.vx) >= WALK_SPEED * 1.06;

        p2.vy = Math.min(MAX_FALL, p2.vy + GRAVITY * dt);
        if (localP2Inp.jumpPressed && (p2.onGround || p2.coyoteTimer > 0)) {
          p2.vy = JUMP_VEL;
          p2.onGround = false;
          p2.coyoteTimer = 0;
        }
      }

      this.moveAndCollidePlayer(p2, dt);
      if (p2.onGround) p2.coyoteTimer = COYOTE_TIME;

      // Update predicted locomotion anim when not overridden by an authoritative combat swing
      const inAuthAttack =
        p2.animState.startsWith("COMBO_") ||
        p2.animState === "SLIDE_UPPERCUT" ||
        p2.animState === "UP_SLASH" ||
        p2.animState === "DASH_LUNGE" ||
        p2.animState === "AERIAL_POGO" ||
        p2.animState === "AERIAL_SLASH";
      if (!inAuthAttack) {
        if (p2.isSliding) p2.animState = "SLIDE";
        else if (p2.dashTimer > 0) p2.animState = "DASH";
        else if (!p2.onGround) p2.animState = p2.vy < -120 ? "JUMP_LAUNCH" : Math.abs(p2.vy) < 120 ? "JUMP_APEX" : "FALL_FAST";
        else if (Math.abs(p2.vx) > 35) p2.animState = p2.isSprinting ? "SPRINT" : "WALK";
        else p2.animState = "IDLE";
      }

      // Smooth reconciliation toward authoritative Host P2 (alpha = 0.22 if small error, snap if large desync)
      const auth2 = this.latestAuthP2;
      if (auth2 && auth2.a === 1) {
        const err = Math.hypot(auth2.x - p2.x, auth2.y - p2.y);
        if (err > 95) {
          p2.x = auth2.x;
          p2.y = auth2.y;
          p2.vx = auth2.vx;
          p2.vy = auth2.vy;
        } else if (err > 2) {
          p2.x += (auth2.x - p2.x) * 0.22;
          p2.y += (auth2.y - p2.y) * 0.22;
        }
      }
    }

    // 2. Smooth 60ms-Buffered Interpolation (alpha = 0.25) for Remote Player 1 & Active Enemies
    if (this.guestSnapBuffer.length > 0) {
      const renderTime = performance.now() - 60; // 60ms interpolation buffer
      let chosen = this.guestSnapBuffer[this.guestSnapBuffer.length - 1];
      for (let i = this.guestSnapBuffer.length - 1; i >= 0; i--) {
        if (this.guestSnapBuffer[i].recvMs <= renderTime) {
          chosen = this.guestSnapBuffer[i];
          break;
        }
      }
      const snap = chosen.snap;
      const p1 = this.players[0];
      const targetP1 = snap.p[0];
      if (p1.active && targetP1.a === 1) {
        const err = Math.hypot(targetP1.x - p1.x, targetP1.y - p1.y);
        if (err > 180) {
          p1.x = targetP1.x;
          p1.y = targetP1.y;
        } else {
          p1.x += (targetP1.x - p1.x) * 0.25;
          p1.y += (targetP1.y - p1.y) * 0.25;
        }
        p1.vx = targetP1.vx;
        p1.vy = targetP1.vy;
      }

      // Smoothly interpolate active enemies at alpha = 0.25
      for (const ce of snap.e) {
        const en = this.enemies.find((x) => x.id === ce.id);
        if (!en) continue;
        en.animTime += dt;
        const err = Math.hypot(ce.x - en.x, ce.y - en.y);
        if (err > 180) {
          en.x = ce.x;
          en.y = ce.y;
        } else {
          en.x += (ce.x - en.x) * 0.25;
          en.y += (ce.y - en.y) * 0.25;
        }
      }
    }

    // Extrapolate local projectiles smoothly between 20 Hz snapshots
    for (const pr of this.projectiles) {
      pr.x += pr.vx * dt;
      pr.y += pr.vy * dt;
    }
  }

  public getSnapshot(): WorldSnapshot {
    const boss = this.enemies.find((e) => e.isBoss && !e.dead);
    return {
      tick: this.tick,
      roomId: this.roomId,
      biome: this.getActiveBiome(),
      pvpMode: this.pvpMode,
      duelState: { ...this.duelState },
      clashEvent: this.clashEvent ? { ...this.clashEvent } : null,
      players: [this.players[0], this.players[1]],
      enemies: this.enemies,
      projectiles: this.projectiles,
      drops: this.drops,
      openedChests: this.progress.openedChests,
      brokenTiles: this.progress.brokenTiles,
      collectedArtifacts: this.progress.collectedArtifacts,
      discoveredLore: this.progress.discoveredLore,
      unlockedRelics: this.progress.unlockedRelics,
      discoveredRooms: this.progress.discoveredRooms,
      defeatedBosses: this.progress.defeatedBosses,
      pings: this.pings,
      gold: this.progress.gold,
      activeBoss: boss ? { title: boss.bossTitle ?? "GUARDIAN", hp: boss.hp, maxHp: boss.maxHp } : null,
    };
  }

  public applySnapshot(snap: WorldSnapshot) {
    this.isGuestMode = true;
    const changedRoom = this.roomId !== snap.roomId;
    this.tick = snap.tick;
    this.roomId = snap.roomId;
    if (snap.pvpMode) this.pvpMode = snap.pvpMode;
    if (snap.duelState) this.duelState = { ...snap.duelState };

    if (snap.clashEvent) {
      this.clashEvent = { ...snap.clashEvent };
      if (snap.clashEvent.id !== this.lastGuestClashId) {
        this.lastGuestClashId = snap.clashEvent.id;
        this.spawnBladeClashVfx(snap.clashEvent.x, snap.clashEvent.y);
        soundEngine.playSfx("parry", 0.85);
      }
    } else {
      this.clashEvent = null;
    }

    if (changedRoom) {
      this.roomTransitionFlash = 0.22;
      soundEngine.setBiomeAudio(snap.biome, snap.pvpMode === "duel" || snap.activeBoss ? "boss" : "explore");
    } else if (snap.tick % 20 === 0) {
      this.updateDynamicBiomeAudio();
    }

    for (let i = 0; i < 2; i++) {
      const target = snap.players[i];
      const local = this.players[i];
      if (!changedRoom && local.active && target.active && Math.hypot(target.x - local.x, target.y - local.y) < 180) {
        const lerpX = local.x + (target.x - local.x) * 0.25;
        const lerpY = local.y + (target.y - local.y) * 0.25;
        this.players[i] = { ...target, x: lerpX, y: lerpY, afterimages: local.afterimages };
      } else {
        this.players[i] = { ...target };
      }
    }

    this.enemies = snap.enemies;
    this.projectiles = snap.projectiles;
    this.drops = snap.drops;
    this.pings = snap.pings;

    this.progress.openedChests = snap.openedChests;
    this.progress.brokenTiles = snap.brokenTiles;
    this.progress.collectedArtifacts = snap.collectedArtifacts;
    this.progress.discoveredLore = snap.discoveredLore;
    this.progress.unlockedRelics = snap.unlockedRelics;
    this.progress.discoveredRooms = snap.discoveredRooms;
    this.progress.defeatedBosses = snap.defeatedBosses;
    this.progress.gold = snap.gold;
  }
}

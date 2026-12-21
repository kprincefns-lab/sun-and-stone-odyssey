import {
  BIOMES,
  ROOM_ROWS,
  START_ROOM_ID,
  TILE_SIZE,
  WORLD_ROOMS,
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
import { loadProgress, saveProgress, type SavedProgress } from "./saveSystem";
import { getWeaponAnimStyle } from "./skeletonRig";
import {
  emptyInput,
  type DiscoveryToast,
  type EnemyState,
  type FloatingText,
  type ImpactStarburst,
  type Particle,
  type PingKind,
  type PlayerInput,
  type PlayerState,
  type ProjectileState,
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
const JUMP_BUFFER_TIME = 0.12;
const PLAYER_W = 28;
const PLAYER_H = 54;

const PING_LABELS: Record<PingKind, string> = {
  secret: "Secret Here!",
  loot: "Loot!",
  heal: "Heal!",
  boss: "Boss!",
};

export class MetroidvaniaEngine {
  public tick = 0;
  public roomId: string = START_ROOM_ID;
  public players: [PlayerState, PlayerState];
  public enemies: EnemyState[] = [];
  public projectiles: ProjectileState[] = [];
  public drops: WorldDrop[] = [];
  public particles: Particle[] = [];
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

  private nextProjId = 1;
  private nextTextId = 1;
  private nextPingId = 1;
  private nextToastId = 1;
  private saveCooldown = 0;
  private onLoreOpen?: (loreId: string) => void;
  private onArtifactOpen?: (artifactId: string) => void;

  constructor(callbacks?: {
    onLoreOpen?: (loreId: string) => void;
    onArtifactOpen?: (artifactId: string) => void;
  }) {
    this.onLoreOpen = callbacks?.onLoreOpen;
    this.onArtifactOpen = callbacks?.onArtifactOpen;
    this.progress = loadProgress();
    if (!WORLD_ROOMS[this.progress.currentRoomId]) {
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
      jumpBufferTimer: 0,
      dropThroughTimer: 0,
      dashTimer: 0,
      dashCooldown: 0,
      invulnTimer: 0,
      parryTimer: 0,
      parryCooldown: 0,
      grappleActive: false,
      grappleTargetX: 0,
      grappleTargetY: 0,
      slamActive: false,
      atkCooldown: 0,
      secCooldown: 0,
      atkAnimTimer: 0,
      atkAnimDuration: 0.22,
      atkDir: "front",
      comboStep: 0,
      comboWindowTimer: 0,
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
      p2.x = p1.x + 42 * (p1.facing === 1 ? -1 : 1);
      p2.y = p1.y;
      p2.vx = 0;
      p2.vy = 0;
      p2.hp = p2.maxHp;
      p2.downed = false;
      this.spawnBurst(p2.x, p2.y - 26, "#fbbf24", 22);
      this.addFloatingText(p2.x, p2.y - 60, "PLAYER 2 JOINED!", "#fde047", 1.25);
    }
  }

  public getRoom(): RoomDef {
    return WORLD_ROOMS[this.roomId] ?? WORLD_ROOMS[START_ROOM_ID];
  }

  public getTile(col: number, row: number): string {
    const room = this.getRoom();
    if (row < 0 || row >= ROOM_ROWS || col < 0 || col >= room.cols) return "#";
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
    this.progress.currentRoomId = room.id;
    if (!this.progress.discoveredRooms.includes(room.id)) {
      this.progress.discoveredRooms.push(room.id);
    }

    this.roomTransitionFlash = 0.25;
    this.projectiles = [];
    this.drops = [];
    this.slashArcs = [];
    this.pings = [];

    // Place active players cleanly
    const p1 = this.players[0];
    const p2 = this.players[1];
    p1.x = spawnX;
    p1.y = spawnY;
    p1.vx = 0;
    p1.vy = 0;
    p1.grappleActive = false;
    p1.slamActive = false;
    if (p2.active) {
      p2.x = Math.max(52, Math.min(room.cols * TILE_SIZE - 52, spawnX + 36));
      p2.y = spawnY;
      p2.vx = 0;
      p2.vy = 0;
      p2.grappleActive = false;
      p2.slamActive = false;
    }

    // Spawn enemies (skip defeated bosses)
    this.enemies = [];
    for (const sp of room.enemies) {
      if (sp.isBoss && this.progress.defeatedBosses.includes(sp.id)) continue;
      this.enemies.push(this.createEnemy(sp.id, sp.kind, sp.x, sp.y, !!sp.isBoss, sp.bossTitle));
    }

    if (playAudio) {
      const biome = BIOMES[room.biome];
      soundEngine.playBgm(this.enemies.some((e) => e.isBoss) ? "sanctum_boss" : biome.bgmTrack);
    }

    this.persistNow();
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
    const sx = room.shrine ? room.shrine.x + 28 : 140;
    const sy = room.shrine ? room.shrine.y : 14 * TILE_SIZE;
    this.loadRoom(roomId, sx, sy, true);
    this.addFloatingText(sx, sy - 64, `WARPED: ${room.name.toUpperCase()}`, "#fbbf24", 1.15);
  }

  public step(p1Input: PlayerInput, p2Input: PlayerInput) {
    if (this.isGuestMode) {
      // Guest decays local visual particles, flashes, and effects while awaiting snapshots
      this.stepVisualsOnly(FIXED_DT);
      return;
    }

    this.tick++;
    const dt = FIXED_DT;

    // Hit-stop freeze frames for crisp Dead Cells impact
    if (this.hitStopTimer > 0) {
      this.hitStopTimer = Math.max(0, this.hitStopTimer - dt);
      this.stepVisualsOnly(dt * 0.25);
      return;
    }

    const inputs: [PlayerInput, PlayerInput] = [p1Input, this.players[1].active ? p2Input : emptyInput()];

    for (let i = 0; i < 2; i++) {
      const p = this.players[i];
      if (!p.active) continue;
      this.stepPlayer(p, inputs[i], dt);
    }

    this.stepEnemies(dt);
    this.stepProjectiles(dt);
    this.stepDrops(dt);
    this.stepVisualsOnly(dt);
    this.checkRoomExits();
    this.checkBothDowned();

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
    const room = this.getRoom();
    const hasLiveBoss = this.enemies.some((e) => e.isBoss && !e.dead);
    if (hasLiveBoss) {
      soundEngine.setBiomeAudio(room.biome, "boss");
      return;
    }
    const activePlayers = this.players.filter((p) => p.active && !p.downed);
    const inCombat = this.enemies.some((e) => {
      if (e.dead) return false;
      if (e.state === "telegraph" || e.state === "attack" || e.state === "stunned") return true;
      return activePlayers.some((p) => Math.hypot(p.x - e.x, p.y - e.y) < 360);
    });
    soundEngine.setBiomeAudio(room.biome, inCombat ? "combat" : "explore");
  }

  private stepVisualsOnly(dt: number) {
    if (this.roomTransitionFlash > 0) this.roomTransitionFlash = Math.max(0, this.roomTransitionFlash - dt);
    if (this.shakeTimer > 0) this.shakeTimer = Math.max(0, this.shakeTimer - dt);
    this.cameraPunchX *= Math.pow(0.015, dt);
    this.cameraPunchY *= Math.pow(0.015, dt);
    if (Math.abs(this.cameraPunchX) < 0.08) this.cameraPunchX = 0;
    if (Math.abs(this.cameraPunchY) < 0.08) this.cameraPunchY = 0;

    for (let i = this.particles.length - 1; i >= 0; i--) {
      const pt = this.particles[i];
      pt.life -= dt;
      if (pt.life <= 0) {
        this.particles.splice(i, 1);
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
    if (p.jumpBufferTimer > 0) p.jumpBufferTimer = Math.max(0, p.jumpBufferTimer - dt);
    if (p.dropThroughTimer > 0) p.dropThroughTimer = Math.max(0, p.dropThroughTimer - dt);
    if (p.dashCooldown > 0) p.dashCooldown = Math.max(0, p.dashCooldown - dt);
    if (p.invulnTimer > 0) p.invulnTimer = Math.max(0, p.invulnTimer - dt);
    if (p.parryTimer > 0) p.parryTimer = Math.max(0, p.parryTimer - dt);
    if (p.parryCooldown > 0) p.parryCooldown = Math.max(0, p.parryCooldown - dt);
    if (p.atkCooldown > 0) p.atkCooldown = Math.max(0, p.atkCooldown - dt);
    if (p.secCooldown > 0) p.secCooldown = Math.max(0, p.secCooldown - dt);
    if (p.atkAnimTimer > 0) p.atkAnimTimer = Math.max(0, p.atkAnimTimer - dt);
    if (p.comboWindowTimer > 0) {
      p.comboWindowTimer = Math.max(0, p.comboWindowTimer - dt);
      if (p.comboWindowTimer === 0) p.comboStep = 0;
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

    // Lalibela Cross stillness HP regen
    if (this.hasPerk("stone_regen") && Math.abs(p.vx) < 10 && p.onGround && p.hp < p.maxHp) {
      p.stillTimer += dt;
      if (p.stillTimer >= 1.0) {
        p.stillTimer = 0;
        p.hp = Math.min(p.maxHp, p.hp + 2);
      }
    } else {
      p.stillTimer = 0;
    }

    // Warp to Partner
    if (inp.warpPressed) {
      const partner = this.players[p.id === 1 ? 1 : 0];
      if (partner.active) {
        this.spawnBurst(p.x, p.y - 26, "#fbbf24", 16);
        p.x = partner.x + (partner.facing === 1 ? -32 : 32);
        p.y = partner.y;
        p.vx = 0;
        p.vy = 0;
        p.grappleActive = false;
        p.slamActive = false;
        this.spawnBurst(p.x, p.y - 26, "#38bdf8", 18);
        this.addFloatingText(p.x, p.y - 60, "WARPED TO PARTNER!", "#7dd3fc", 1.05);
      }
    }

    // Weapon Drop & Trade
    if (inp.dropPressed) {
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
    if (Math.abs(inp.moveX) > 0.15 && p.dashTimer <= 0 && !p.grappleActive) {
      p.facing = inp.moveX > 0 ? 1 : -1;
    }

    // Buffer jump
    if (inp.jumpPressed) {
      if (inp.moveY > 0.55 && p.onGround) {
        // Drop through thin platform
        p.dropThroughTimer = 0.22;
        p.onGround = false;
        p.y += 4;
      } else {
        p.jumpBufferTimer = JUMP_BUFFER_TIME;
      }
    }

    // Jaguar Wind-Dash (always usable as crisp dodge-roll, upgraded by relic!)
    const hasDashRelic = this.progress.unlockedRelics.includes("dash");
    if (inp.dashPressed && p.dashCooldown <= 0 && !p.grappleActive) {
      const dashBoost = this.hasPerk("dash_boost");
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
        p.vx = 0;
        p.vy = 960;
        soundEngine.playSfx("dash", 0.6);
      } else {
        // Obsidian Silk-Grapple
        const maxRange = this.progress.unlockedRelics.includes("grapple") ? 380 : 210;
        const target = this.findBestGrappleTarget(p, maxRange);
        if (target) {
          p.grappleActive = true;
          p.grappleTargetX = target.x;
          p.grappleTargetY = target.y;
          p.dashTimer = 0;
          p.slamActive = false;
          if (target.x !== p.x) p.facing = target.x >= p.x ? 1 : -1;
          soundEngine.playSfx("grapple", 0.6);
          this.spawnBurst(target.x, target.y, "#fbbf24", 12);
        } else if (!this.progress.unlockedRelics.includes("grapple")) {
          this.addFloatingText(p.x, p.y - 62, "Need Silk-Grapple Relic!", "#94a3b8", 0.9);
        }
      }
    }

    // Movement state machine
    if (p.grappleActive) {
      const dx = p.grappleTargetX - p.x;
      const dy = p.grappleTargetY - (p.y - 26);
      const dist = Math.hypot(dx, dy);
      p.aimAngle = Math.atan2(dy, Math.abs(dx) + 1);
      if (dist < 34 || inp.jumpPressed) {
        p.grappleActive = false;
        p.vy = -440;
        p.dashCooldown = 0;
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
        // Burst of heel skid dust sparks ahead of braking boot!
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

      const accel = p.skidTimer > 0 ? 3200 : p.onGround ? 2700 : 1880;
      if (p.vx < targetVx) p.vx = Math.min(targetVx, p.vx + accel * dt);
      else if (p.vx > targetVx) p.vx = Math.max(targetVx, p.vx - accel * dt);

      p.isSprinting = wantsSprint && Math.abs(p.vx) >= WALK_SPEED * 1.06 && p.skidTimer <= 0;

      // Cancel land squash immediately if player sprints or slashes so controls feel razor-snappy!
      if (p.landTimer > 0 && (p.isSprinting || inp.atk1Pressed || inp.dashPressed)) {
        p.landTimer = 0;
      }

      // Gravity + Wall Slide
      p.vy = Math.min(MAX_FALL, p.vy + GRAVITY * dt);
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

      // Variable jump height cut
      if (!inp.jumpHeld && p.vy < -180) {
        p.vy *= 0.55;
      }

      // Execute buffered jump (Ground / Coyote / Wall Jump / Double-Jump 360 Somersault!)
      if (p.jumpBufferTimer > 0) {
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
        } else if (p.onWall !== 0) {
          const wBoost = this.hasPerk("swift_step") ? 1.08 : 1.0;
          p.vx = -p.onWall * 380;
          p.vy = -590 * wBoost;
          p.facing = (-p.onWall) as 1 | -1;
          p.onWall = 0;
          p.jumpBufferTimer = 0;
          p.launchTimer = 0.11;
          p.airJumpsLeft = 1;
          p.squashX = 0.86;
          p.squashY = 1.16;
          soundEngine.playSfx("jump", 0.5);
          this.spawnDust(p.x, p.y - 22, 8);
        } else if (p.airJumpsLeft > 0) {
          // Double-Jump 360-degree tucked somersault with glowing turquoise/gold wind ring!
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

    if (p.onGround) {
      p.coyoteTimer = COYOTE_TIME;
      p.airJumpsLeft = 1;
      p.flipTimer = 0;
      if (!wasOnGround) {
        p.landTimer = 0.11; // 110ms heavy LAND_SQUASH (cancelable into sprint or slash!)
        p.launchTimer = 0;
        p.squashX = 1.18;
        p.squashY = 0.82;
        // Dual left & right landing dust puffs!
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
      if (Math.abs(p.vx) > 36) {
        p.runCycle += dt * (p.isSprinting ? 15.2 : 9.2);
        // Sync angled sprint heel dust bursts & crisp stone footsteps precisely to foot-strike phase!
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
    } else if (p.landTimer > 0) {
      p.jumpPhase = "land";
    } else {
      p.jumpPhase = "none";
    }

    // Combat: Primary Melee Attack (3-hit ground combo + Downward Aerial Pogo-Strike!)
    if (inp.atk1Pressed && p.atkCooldown <= 0) {
      this.performPrimaryAttack(p, inp);
    }

    // Combat: Secondary Ranged / Shield Parry
    if (inp.atk2Pressed && p.secCooldown <= 0) {
      this.performSecondaryAction(p, inp);
    }

    // Spike hazard check
    this.checkPlayerSpikes(p);

    // Context-sensitive Interactions (Chests, Shrines, Lore Tablets, Relics, Artifacts, Drops, Partner Revive)
    this.handlePlayerInteractions(p, inp, dt);

    // Resolve canonical AnimState & progress for skeletal renderer + WebRTC snapshot sync
    this.resolvePlayerAnimState(p, inp);
  }

  private resolvePlayerAnimState(p: PlayerState, inp: PlayerInput) {
    if (p.downed) {
      p.animState = "DOWNED_KNEEL";
      p.animProgress = 0;
    } else if (p.hurtFlash > 0.1) {
      p.animState = "HURT_RECOIL";
      p.animProgress = 1 - p.hurtFlash / 0.25;
    } else if (p.dashTimer > 0) {
      p.animState = "DASH";
      p.animProgress = 0;
    } else if (p.grappleActive) {
      p.animState = "GRAPPLE_ZIP";
      p.animProgress = 0;
    } else if (p.atkAnimTimer > 0) {
      p.animProgress = 1 - p.atkAnimTimer / Math.max(0.01, p.atkAnimDuration);
      if (p.atkDir === "down") {
        p.animState = "AERIAL_POGO";
      } else if (p.comboStep === 3) {
        p.animState = "COMBO_3";
      } else if (!p.onGround) {
        p.animState = "AERIAL_SLASH";
      } else if (p.comboStep === 2) {
        p.animState = "COMBO_2";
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

    // Horizontal move
    p.x += p.vx * dt;
    p.onWall = 0;

    const topRow = Math.floor((p.y - PLAYER_H + 4) / TILE_SIZE);
    const botRow = Math.floor((p.y - 4) / TILE_SIZE);

    if (p.vx > 0) {
      const rightCol = Math.floor((p.x + halfW) / TILE_SIZE);
      for (let r = topRow; r <= botRow; r++) {
        if (this.isSolidTile(rightCol, r)) {
          // Auto-ledge mantling check!
          const ledgeTopY = r * TILE_SIZE;
          if (!p.onGround && p.y - ledgeTopY <= 18 && !this.isSolidTile(rightCol, r - 1) && !this.isSolidTile(rightCol, r - 2)) {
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
          if (!p.onGround && p.y - ledgeTopY <= 18 && !this.isSolidTile(leftCol, r - 1) && !this.isSolidTile(leftCol, r - 2)) {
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
      const headRow = Math.floor((p.y - PLAYER_H) / TILE_SIZE);
      for (let c = leftCol; c <= rightCol; c++) {
        if (this.isSolidTile(c, headRow)) {
          p.y = (headRow + 1) * TILE_SIZE + PLAYER_H;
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

  private performPrimaryAttack(p: PlayerState, inp: PlayerInput) {
    const weapon = WEAPONS[p.primary.id] ?? WEAPONS.macuahuitl;
    const isPogo = !p.onGround && inp.moveY > 0.45;
    const dir: "front" | "down" | "up" = isPogo ? "down" : inp.moveY < -0.6 ? "up" : "front";
    p.atkDir = dir;
    p.activeWeaponDisplay = p.primary.id;

    // Rhythmic 3-hit ground combo sequencing: COMBO_1 -> COMBO_2 -> COMBO_3
    let comboMult = 1.0;
    let isFinisher = false;
    let isUpwardLift = false;

    if (p.onGround && dir === "front") {
      const nextStep = (p.comboWindowTimer > 0 ? (p.comboStep % 3) + 1 : 1) as 1 | 2 | 3;
      p.comboStep = nextStep;
      p.comboWindowTimer = nextStep === 3 ? 0.35 : 0.72;

      if (nextStep === 1) {
        p.atkAnimDuration = Math.max(0.22, weapon.cooldown * 0.88);
        p.atkCooldown = weapon.cooldown * 0.85;
        p.vx += p.facing * 95;
        comboMult = 1.0;
      } else if (nextStep === 2) {
        p.atkAnimDuration = Math.max(0.24, weapon.cooldown * 0.92);
        p.atkCooldown = weapon.cooldown * 0.88;
        p.vx += p.facing * 115;
        comboMult = 1.15;
        isUpwardLift = true;
      } else {
        // Hit 3: Dramatic leaping overhead finisher slam!
        p.atkAnimDuration = Math.max(0.34, weapon.cooldown * 1.15);
        p.atkCooldown = weapon.cooldown * 1.12;
        p.vx += p.facing * 175;
        p.vy = -190;
        p.onGround = false;
        comboMult = 1.55;
        isFinisher = true;
      }
      p.atkAnimTimer = p.atkAnimDuration;
    } else {
      p.atkAnimDuration = Math.max(0.2, weapon.cooldown * 0.85);
      p.atkAnimTimer = p.atkAnimDuration;
      p.atkCooldown = weapon.cooldown;
    }

    const slashSfx =
      isFinisher
        ? "slash_heavy"
        : weapon.id === "jade_daggers"
          ? "slash_dagger"
          : weapon.id === "zulu_iklwa"
            ? "slash_spear"
            : weapon.id === "shango_oshe" || weapon.id === "benin_halberd" || weapon.id === "lalibela_glaive"
              ? "slash_heavy"
              : "slash_macuahuitl";
    soundEngine.playSfx(slashSfx, isFinisher ? 0.72 : 0.56);

    const cx = p.x + (dir === "front" ? p.facing * (weapon.range * (isFinisher ? 0.58 : 0.48)) : 0);
    const cy = p.y - 28 + (dir === "down" ? 34 : dir === "up" ? -34 : 0);

    const wStyle = getWeaponAnimStyle(weapon.id);
    this.slashArcs.push({
      x: p.x,
      y: p.y - 28,
      facing: p.facing,
      dir: isUpwardLift ? "up" : dir,
      radius: weapon.range * (isFinisher ? 1.4 : 1.0),
      color: isFinisher ? "#FF8C1A" : weapon.arcColor,
      glowColor: isFinisher ? "#FFF8E7" : weapon.glowColor,
      timer: isFinisher ? 0.27 : 0.2,
      maxTimer: isFinisher ? 0.27 : 0.2,
      comboStep: p.comboStep,
      weaponId: weapon.id,
      weaponStyle: wStyle,
      isPogo,
      isEnemy: false,
    });

    if (isFinisher) {
      // Hit 3 Ground Impact Shockwave Crack & Upward Spark Fountain!
      const impactX = p.x + p.facing * 52;
      this.ringBursts.push({
        x: impactX,
        y: p.y - 2,
        color: "#FF8C1A",
        radius: 14,
        maxRadius: 68,
        flatY: 0.28,
        timer: 0.34,
        maxTimer: 0.34,
        kind: "slam_crack",
      });
      for (let k = 0; k < 18; k++) {
        this.particles.push({
          x: impactX + (Math.random() - 0.5) * 26,
          y: p.y - 4,
          vx: (Math.random() - 0.5) * 210 + p.facing * 60,
          vy: -170 - Math.random() * 240,
          size: 2.5 + Math.random() * 3.2,
          color: k % 3 === 0 ? "#FFF8E7" : k % 2 === 0 ? "#FF8C1A" : "#fbbf24",
          life: 0.3 + Math.random() * 0.24,
          maxLife: 0.54,
          gravity: 560,
          glow: true,
        });
      }
      this.shakeTimer = Math.max(this.shakeTimer, 0.2);
      this.shakeIntensity = Math.max(this.shakeIntensity, 7);
      this.cameraPunchX = p.facing * 4.5;
      this.cameraPunchY = 2.0;
    } else if (isUpwardLift) {
      // Hit 2 Reverse Uppercut lifting embers upward!
      for (let k = 0; k < 7; k++) {
        this.particles.push({
          x: p.x + p.facing * (30 + Math.random() * 26),
          y: p.y - 18 - Math.random() * 22,
          vx: p.facing * (45 + Math.random() * 90),
          vy: -160 - Math.random() * 140,
          size: 2.2 + Math.random() * 2.2,
          color: k % 2 === 0 ? "#FFF8E7" : weapon.arcColor,
          life: 0.22 + Math.random() * 0.16,
          maxLife: 0.38,
          gravity: 220,
          glow: true,
        });
      }
    }

    // Check breakable walls ('B')
    const room = this.getRoom();
    const minC = Math.floor((cx - weapon.range * 0.58) / TILE_SIZE);
    const maxC = Math.floor((cx + weapon.range * 0.58) / TILE_SIZE);
    const minR = Math.floor((cy - 36) / TILE_SIZE);
    const maxR = Math.floor((cy + 36) / TILE_SIZE);
    let pogoHit = false;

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

    // Compute damage with rarity + artifact perks + 3-hit combo multiplier
    let dmg = Math.round(getWeaponDamage(weapon, p.primary.rarity) * comboMult);
    if (this.hasPerk("solar_dmg")) dmg = Math.round(dmg * 1.2);
    if (isPogo) {
      dmg = Math.round(dmg * (weapon.pogoBonus ?? 1.15) * (this.hasPerk("pogo_master") ? 1.25 : 1.0));
    }
    const isCrit = isFinisher || Math.random() < (this.hasPerk("crit_magnet") ? 0.34 : 0.12);
    if (isCrit && !isFinisher) dmg = Math.round(dmg * 1.5);

    for (const e of this.enemies) {
      if (e.dead) continue;
      const ex = e.x;
      const ey = e.y - e.h * 0.5;
      const rangeBonus = isFinisher ? 1.25 : 1.0;
      const hitX = Math.abs(ex - cx) < weapon.range * 0.65 * rangeBonus + e.w * 0.45;
      const hitY = Math.abs(ey - cy) < (dir === "front" ? 50 : weapon.range * 0.65) + e.h * 0.45;
      if (hitX && hitY) {
        this.damageEnemy(e, dmg, weapon.affix, p.id, p.x, isFinisher || isCrit || weapon.damage >= 34);
        // Bright Star-Burst Impact Flash at exact enemy contact point!
        this.impactStarbursts.push({
          x: (p.x + ex) * 0.5 + p.facing * 12,
          y: ey + (Math.random() - 0.5) * 14,
          color: isFinisher ? "#FF8C1A" : weapon.arcColor,
          coreColor: "#FFF8E7",
          radius: isFinisher ? 34 : 23,
          rot: Math.random() * Math.PI,
          timer: isFinisher ? 0.16 : 0.12,
          maxTimer: isFinisher ? 0.16 : 0.12,
        });
        if (isUpwardLift && !e.isBoss && !e.floating) {
          e.vy = -240; // Hit 2 reverse cleave lifts light enemies slightly
        }
        if (isFinisher) {
          this.hitStopTimer = Math.max(this.hitStopTimer, 0.055); // 55ms finisher hit-stop!
          this.cameraPunchX = p.facing * 4.5;
          if (!e.isBoss) e.vx = p.facing * 340;
        } else {
          this.hitStopTimer = Math.max(this.hitStopTimer, 0.035); // Crisp 35ms Hit 1/2 hit-stop!
          this.cameraPunchX = p.facing * 2.2;
        }
        if (isPogo) pogoHit = true;

        // Shango Oshé chain lightning AoE
        if (weapon.aoeRadius) {
          this.spawnBurst(ex, ey, "#38bdf8", 16);
          for (const other of this.enemies) {
            if (other.dead || other.id === e.id) continue;
            if (Math.hypot(other.x - ex, other.y - e.y) < weapon.aoeRadius + 70) {
              this.damageEnemy(other, Math.round(dmg * 0.6), weapon.affix, p.id, ex, false);
            }
          }
        }
      }
    }

    // Downward Aerial Pogo Bounce + Bright Bounce-Ring Burst!
    if (pogoHit) {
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
  }

  private performSecondaryAction(p: PlayerState, inp: PlayerInput) {
    const primaryW = WEAPONS[p.primary.id];
    const secW = WEAPONS[p.secondary.id] ?? WEAPONS.mayan_atlatl;

    // Activate Parry window alongside secondary (extended with Zulu Shield or Queen Idia Mask)
    const parryBonus = (primaryW?.parryCapable ? 0.08 : 0) + (this.hasPerk("parry_master") ? 0.1 : 0);
    if (p.parryCooldown <= 0) {
      p.parryTimer = 0.22 + parryBonus;
      p.parryCooldown = 0.55;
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
      y: p.y - 30,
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
      originY: p.y - 30,
      hitIds: [],
      bounces: 0,
    });

    soundEngine.playSfx("ranged", 0.52);
    this.spawnBurst(p.x + p.facing * 22, p.y - 30, secW.arcColor, 6);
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
        this.hitStopTimer = 0.05;
        this.shakeTimer = 0.18;
        this.shakeIntensity = 7;
        soundEngine.playSfx("parry", 0.82);
        this.spawnBurst(p.x + p.facing * 20, p.y - 30, "#fde047", 28);
        this.addFloatingText(p.x, p.y - 68, "PARRY STAGGER!", "#fde047", 1.38);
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
        const ownerP = pr.owner === "p1" ? this.players[0] : this.players[1];
        const dx = ownerP.x - pr.x;
        const dy = ownerP.y - 28 - pr.y;
        const dist = Math.max(1, Math.hypot(dx, dy));
        pr.vx += (dx / dist) * 1900 * dt;
        pr.vy += (dy / dist) * 1900 * dt;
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

      // Hit checks
      if (pr.owner === "enemy") {
        for (const p of this.players) {
          if (!p.active || p.downed) continue;
          if (Math.hypot(p.x - pr.x, p.y - 28 - pr.y) < pr.radius + 22) {
            if (p.parryTimer > 0) {
              // Reflect projectile cleanly!
              pr.owner = p.id === 1 ? "p1" : "p2";
              pr.vx = -pr.vx * 1.4;
              pr.vy = -pr.vy * 1.4;
              pr.damage = Math.round(pr.damage * 1.8);
              pr.color = "#fde047";
              p.parryTimer = 0;
              this.hitStopTimer = 0.045;
              soundEngine.playSfx("parry", 0.78);
              this.addFloatingText(p.x, p.y - 64, "REFLECTED!", "#fde047", 1.25);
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
        for (const e of this.enemies) {
          if (e.dead || pr.hitIds.includes(e.id)) continue;
          if (Math.abs(e.x - pr.x) < e.w * 0.5 + pr.radius && Math.abs(e.y - e.h * 0.5 - pr.y) < e.h * 0.5 + pr.radius) {
            pr.hitIds.push(e.id);
            this.damageEnemy(e, pr.damage, pr.affix, srcP, pr.x, false);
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
    const maxW = room.cols * TILE_SIZE;
    const maxH = ROOM_ROWS * TILE_SIZE;

    for (const p of this.players) {
      if (!p.active || p.downed) continue;
      for (const ex of room.exits) {
        if (ex.dir === "right" && p.x > maxW - 14) {
          this.loadRoom(ex.targetRoom, ex.spawnX, ex.spawnY, true);
          return;
        }
        if (ex.dir === "left" && p.x < 14) {
          this.loadRoom(ex.targetRoom, ex.spawnX, ex.spawnY, true);
          return;
        }
        if (ex.dir === "down" && p.y > maxH - 8) {
          this.loadRoom(ex.targetRoom, ex.spawnX, ex.spawnY, true);
          return;
        }
        if (ex.dir === "up" && p.y < 36) {
          this.loadRoom(ex.targetRoom, ex.spawnX, ex.spawnY, true);
          return;
        }
      }
    }
  }

  public spawnBurst(x: number, y: number, color: string, count: number) {
    for (let i = 0; i < count; i++) {
      const ang = Math.random() * Math.PI * 2;
      const spd = 70 + Math.random() * 240;
      this.particles.push({
        x,
        y,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd - 45,
        size: 2.5 + Math.random() * 4,
        color,
        life: 0.28 + Math.random() * 0.28,
        maxLife: 0.56,
        gravity: 420,
        glow: true,
      });
    }
  }

  private spawnDust(x: number, y: number, count: number) {
    for (let i = 0; i < count; i++) {
      this.particles.push({
        x: x + (Math.random() - 0.5) * 18,
        y: y - 3,
        vx: (Math.random() - 0.5) * 110,
        vy: -20 - Math.random() * 55,
        size: 3 + Math.random() * 3,
        color: "#cbd5e1",
        life: 0.25 + Math.random() * 0.18,
        maxLife: 0.43,
        gravity: 80,
      });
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
    this.toasts.push({
      ...toast,
      id: this.nextToastId++,
      timer: 4.5,
    });
    if (this.toasts.length > 3) this.toasts.shift();
  }

  public persistNow() {
    if (this.isGuestMode) return;
    saveProgress(this.progress);
  }

  public getSnapshot(): WorldSnapshot {
    const boss = this.enemies.find((e) => e.isBoss && !e.dead);
    return {
      tick: this.tick,
      roomId: this.roomId,
      biome: this.getRoom().biome,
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
    if (changedRoom) {
      this.roomTransitionFlash = 0.22;
      soundEngine.setBiomeAudio(snap.biome, snap.activeBoss ? "boss" : "explore");
    } else if (snap.tick % 20 === 0) {
      this.updateDynamicBiomeAudio();
    }

    // Smoothly blend positions on guest for responsive 60fps display
    for (let i = 0; i < 2; i++) {
      const target = snap.players[i];
      const local = this.players[i];
      if (!changedRoom && local.active && target.active && Math.hypot(target.x - local.x, target.y - local.y) < 180) {
        const lerpX = local.x + (target.x - local.x) * 0.55;
        const lerpY = local.y + (target.y - local.y) * 0.55;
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

import { ROOM_ROWS, TILE_SIZE, type BiomeId } from "@/data/worldMap";
import type { MetroidvaniaEngine } from "./simulation";

export interface RoomBrazier {
  x: number;
  y: number; // floor contact y
  phase: number;
}

export interface RoomLantern {
  x: number;
  y: number; // ceiling attach y
  chainLen: number;
  phase: number;
}

export interface RoomFoliage {
  x: number;
  y: number;
  scale: number;
  flip: 1 | -1;
  bend: number;
  bendVel: number;
}

export interface RoomClayPot {
  id: string;
  x: number;
  y: number;
  scale: number;
  broken: boolean;
}

export interface RoomWallTorch {
  x: number;
  y: number;
  phase: number;
}

interface BiomeParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  rot: number;
  vrot: number;
  phase: number;
  depth: 0 | 1 | 2; // 0 = 0.45x distant back, 1 = 1.0x world mid, 2 = 1.32x foreground parallax
  kind: "petal" | "spore" | "dust" | "ember" | "rain" | "star";
}

interface PotShard {
  x: number;
  y: number;
  vx: number;
  vy: number;
  rot: number;
  vrot: number;
  size: number;
  life: number;
  color: string;
}

function hashSeed(str: string, idx: number): number {
  let h = 2166136261 ^ idx;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return ((h >>> 0) % 10000) / 10000;
}

function isSolid(ch: string): boolean {
  return ch === "#" || ch === "B" || ch === "C";
}

export class SilksongAtmosphere {
  private currentRoomId = "";
  private braziers: RoomBrazier[] = [];
  private lanterns: RoomLantern[] = [];
  private wallTorches: RoomWallTorch[] = [];
  private foliage: RoomFoliage[] = [];
  private pots: RoomClayPot[] = [];
  private shards: PotShard[] = [];
  private particles: BiomeParticle[] = [];
  private emberAccum = 0;
  private hazeCache = new Map<string, HTMLCanvasElement>();

  constructor() {
    for (let i = 0; i < 54; i++) {
      const depth = (i % 3 === 0 ? 0 : i % 3 === 1 ? 1 : 2) as 0 | 1 | 2;
      this.particles.push({
        x: Math.random() * 1400,
        y: Math.random() * 640,
        vx: -14 + Math.random() * 28,
        vy: -10 + Math.random() * 24,
        size: depth === 2 ? 2.8 + Math.random() * 2.8 : depth === 0 ? 1.4 + Math.random() * 1.8 : 2 + Math.random() * 2.8,
        rot: Math.random() * Math.PI * 2,
        vrot: (Math.random() - 0.5) * 3,
        phase: Math.random() * Math.PI * 2,
        depth,
        kind: "dust",
      });
    }
  }

  private ensureRoomBuilt(engine: MetroidvaniaEngine) {
    const room = engine.getRoom();
    if (this.currentRoomId === room.id) return;
    this.currentRoomId = room.id;
    this.braziers = [];
    this.lanterns = [];
    this.wallTorches = [];
    this.foliage = [];
    this.pots = [];
    this.shards = [];

    const biome = room.biome;
    const cols = room.cols;

    // 1. Scan solid ground floors (row 14) & elevated stone floors for braziers, clay pots & bending ferns/reeds
    const candidates: Array<{ x: number; y: number; col: number; row: number }> = [];
    for (let r = 4; r < ROOM_ROWS; r++) {
      for (let c = 2; c < cols - 2; c++) {
        const ch = engine.getTile(c, r);
        const above = engine.getTile(c, r - 1);
        const above2 = engine.getTile(c, r - 2);
        if (ch === "#" && above === "." && above2 === ".") {
          // Ensure at least 1 neighbor solid so props sit squarely on stone
          if (isSolid(engine.getTile(c - 1, r)) && isSolid(engine.getTile(c + 1, r))) {
            candidates.push({ x: c * TILE_SIZE + TILE_SIZE * 0.5, y: r * TILE_SIZE, col: c, row: r });
          }
        }
      }
    }

    // Filter out spots overlapping shrine, tablet, chests, or artifacts
    const clearSpot = (x: number, y: number, minDist = 66) => {
      if (room.shrine && Math.hypot(room.shrine.x - x, room.shrine.y - y) < minDist) return false;
      if (Math.hypot(room.loreTablet.x - x, room.loreTablet.y - y) < minDist) return false;
      for (const ch of room.chests) {
        if (Math.hypot(ch.x - x, ch.y - y) < minDist) return false;
      }
      for (const ar of room.artifacts) {
        if (Math.hypot(ar.x - x, ar.y - y) < minDist) return false;
      }
      if (room.relicPedestal && Math.hypot(room.relicPedestal.x - x, room.relicPedestal.y - y) < minDist) {
        return false;
      }
      return true;
    };

    let lastBrazierX = -999;
    let lastPotX = -999;
    let potIdx = 0;

    for (let i = 0; i < candidates.length; i++) {
      const spot = candidates[i];
      const rVal = hashSeed(room.id, i * 17 + 3);
      if (!clearSpot(spot.x, spot.y, 64)) continue;

      if (spot.x - lastBrazierX > 260 && rVal > 0.78) {
        this.braziers.push({ x: spot.x, y: spot.y, phase: rVal * Math.PI * 2 });
        lastBrazierX = spot.x;
        continue;
      }

      if (spot.x - lastPotX > 180 && rVal > 0.56 && rVal <= 0.72 && potIdx < 5) {
        this.pots.push({
          id: `${room.id}_pot_${potIdx++}`,
          x: spot.x,
          y: spot.y,
          scale: 0.78 + (rVal - 0.56) * 1.4,
          broken: false,
        });
        lastPotX = spot.x;
        continue;
      }

      if (rVal < (biome === "meroe" ? 0.24 : 0.36)) {
        this.foliage.push({
          x: spot.x + (rVal - 0.17) * 28,
          y: spot.y,
          scale: biome === "meroe" ? 0.62 + rVal * 0.9 : 0.72 + rVal * 1.15,
          flip: rVal > 0.17 ? 1 : -1,
          bend: 0,
          bendVel: 0,
        });
      }
    }

    // Ensure at least 2 braziers in every room for warm Silksong pools of light
    if (this.braziers.length < 2 && candidates.length >= 4) {
      for (const idx of [Math.floor(candidates.length * 0.25), Math.floor(candidates.length * 0.75)]) {
        const s = candidates[idx];
        if (s && clearSpot(s.x, s.y, 48) && !this.braziers.some((b) => Math.abs(b.x - s.x) < 140)) {
          this.braziers.push({ x: s.x, y: s.y, phase: idx });
        }
      }
    }

    // 1b. Flickering Wall-Mounted Temple Torches along elevated mid-ground stone faces
    let lastTorchX = -999;
    for (let c = 3; c < cols - 3; c += 2) {
      for (let r = 4; r <= 11; r += 3) {
        const cur = engine.getTile(c, r);
        const below = engine.getTile(c, r + 1);
        const tx = c * TILE_SIZE + TILE_SIZE * 0.5;
        const ty = r * TILE_SIZE + 14;
        const rv = hashSeed(room.id, c * 41 + r * 13);
        if (cur === "." && (below === "." || below === "=") && tx - lastTorchX > 290 && rv > 0.56 && clearSpot(tx, ty + 20, 68)) {
          this.wallTorches.push({ x: tx, y: ty, phase: rv * Math.PI * 2 });
          lastTorchX = tx;
          break;
        }
      }
    }

    // 2. Hanging Marigold / Temple Lanterns suspended from solid ceiling spans
    let lastLanternX = -999;
    for (let c = 3; c < cols - 3; c++) {
      if (isSolid(engine.getTile(c, 0)) && engine.getTile(c, 1) === "." && engine.getTile(c, 2) === ".") {
        const lx = c * TILE_SIZE + TILE_SIZE * 0.5;
        const rv = hashSeed(room.id, c * 31 + 9);
        if (lx - lastLanternX > 280 && rv > 0.52) {
          this.lanterns.push({
            x: lx,
            y: TILE_SIZE,
            chainLen: 26 + Math.round(rv * 44),
            phase: rv * Math.PI * 2,
          });
          lastLanternX = lx;
        }
      }
    }

    // Configure biome particle types
    const kindByBiome: Record<BiomeId, BiomeParticle["kind"]> = {
      tenochtitlan: "petal",
      tikal: "spore",
      zimbabwe: "dust",
      meroe: "star",
      benin: "rain",
      lalibela: "ember",
    };
    const worldW = cols * TILE_SIZE;
    const worldH = ROOM_ROWS * TILE_SIZE;
    for (let i = 0; i < this.particles.length; i++) {
      const p = this.particles[i];
      p.kind = kindByBiome[biome];
      p.x = Math.random() * worldW;
      p.y = Math.random() * worldH;
    }
  }

  /**
   * Updates physically bending grass/ferns, destructible clay pots (reacting to slashes),
   * terracotta shards, and drifting biome atmosphere particles.
   */
  public update(engine: MetroidvaniaEngine, dt: number, onPotBreak?: (x: number, y: number) => void) {
    this.ensureRoomBuilt(engine);
    const room = engine.getRoom();
    const worldW = room.cols * TILE_SIZE;
    const worldH = ROOM_ROWS * TILE_SIZE;

    // 1. Physically bend ferns/grass when players or enemies sprint through them!
    for (const f of this.foliage) {
      let targetPush = 0;
      for (const p of engine.players) {
        if (!p.active) continue;
        if (Math.abs(p.x - f.x) < 28 && Math.abs(p.y - f.y) < 36) {
          const speedPush = Math.abs(p.vx) > 25 ? Math.sign(p.vx) * Math.min(0.68, Math.abs(p.vx) / 360) : p.facing * 0.2;
          targetPush += speedPush;
        }
      }
      for (const e of engine.enemies) {
        if (e.dead) continue;
        if (Math.abs(e.x - f.x) < e.w * 0.55 + 18 && Math.abs(e.y - f.y) < 40) {
          targetPush += Math.sign(e.vx || e.facing) * 0.45;
        }
      }
      // Spring-damper physics so foliage whips aside and sways back naturally
      const accel = (targetPush - f.bend) * 42 - f.bendVel * 6.5;
      f.bendVel += accel * dt;
      f.bend = Math.max(-0.85, Math.min(0.85, f.bend + f.bendVel * dt));
    }

    // 2. Check destructible clay pots against active player slash arcs or dashes!
    for (const pot of this.pots) {
      if (pot.broken) continue;
      let hit = false;
      for (const arc of engine.slashArcs) {
        if (Math.hypot(arc.x + arc.facing * 24 - pot.x, arc.y - (pot.y - 20)) < arc.radius * 0.85 + 22) {
          hit = true;
          break;
        }
      }
      if (!hit) {
        for (const p of engine.players) {
          if (p.active && (p.dashTimer > 0 || p.slamActive) && Math.hypot(p.x - pot.x, p.y - pot.y) < 36) {
            hit = true;
            break;
          }
        }
      }
      if (hit) {
        pot.broken = true;
        onPotBreak?.(pot.x, pot.y - 18);
        const colors = ["#b45309", "#92400e", "#d97706", "#78350f", "#fde68a"];
        for (let k = 0; k < 10; k++) {
          this.shards.push({
            x: pot.x + (Math.random() - 0.5) * 14,
            y: pot.y - 12 - Math.random() * 18,
            vx: (Math.random() - 0.5) * 260,
            vy: -130 - Math.random() * 190,
            rot: Math.random() * Math.PI * 2,
            vrot: (Math.random() - 0.5) * 16,
            size: 4 + Math.random() * 5,
            life: 0.65 + Math.random() * 0.35,
            color: colors[k % colors.length],
          });
        }
      }
    }

    // 3. Step pot shards
    for (let i = this.shards.length - 1; i >= 0; i--) {
      const sh = this.shards[i];
      sh.life -= dt;
      sh.vy += 880 * dt;
      sh.x += sh.vx * dt;
      sh.y += sh.vy * dt;
      sh.rot += sh.vrot * dt;
      if (sh.life <= 0) this.shards.splice(i, 1);
    }

    // 4. Step biome particles
    this.emberAccum += dt;
    for (const pt of this.particles) {
      pt.phase += dt * 2.4;
      pt.rot += pt.vrot * dt;
      if (pt.kind === "rain") {
        pt.x -= 190 * dt;
        pt.y += 490 * dt;
      } else if (pt.kind === "petal") {
        pt.x += (Math.sin(pt.phase) * 26 - 14) * dt;
        pt.y += (22 + Math.cos(pt.phase * 0.8) * 10) * dt;
      } else if (pt.kind === "spore" || pt.kind === "ember" || pt.kind === "star") {
        pt.x += Math.sin(pt.phase) * 16 * dt;
        pt.y -= (16 + (pt.size * 3)) * dt;
      } else {
        pt.x += (pt.vx + Math.sin(pt.phase) * 12) * dt;
        pt.y += (pt.vy * 0.5 + Math.cos(pt.phase) * 8) * dt;
      }
      if (pt.x < 0) pt.x += worldW;
      if (pt.x > worldW) pt.x -= worldW;
      if (pt.y < 0) pt.y += worldH;
      if (pt.y > worldH) pt.y -= worldH;
    }
  }

  /**
   * Subtle diagonal sunbeams / god-rays drawn in world space behind terrain & actors.
   */
  public drawGodRays(ctx: CanvasRenderingContext2D, engine: MetroidvaniaEngine, biome: BiomeId, time: number) {
    this.ensureRoomBuilt(engine);
    const room = engine.getRoom();
    const worldW = room.cols * TILE_SIZE;
    const worldH = ROOM_ROWS * TILE_SIZE;

    const rayColors: Record<BiomeId, string> = {
      tenochtitlan: "rgba(253, 212, 118, 0.055)",
      tikal: "rgba(94, 234, 212, 0.048)",
      zimbabwe: "rgba(253, 224, 71, 0.058)",
      meroe: "rgba(147, 197, 253, 0.042)",
      benin: "rgba(186, 230, 253, 0.038)",
      lalibela: "rgba(251, 146, 60, 0.048)",
    };

    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    ctx.fillStyle = rayColors[biome];
    const count = Math.min(3, Math.max(2, Math.floor(worldW / 440)));
    for (let i = 0; i < count; i++) {
      const rx = 180 + i * 390 + Math.sin(time * 0.45 + i * 1.7) * 24;
      const rw = 48 + (i % 2) * 18;
      const alphaPulse = 0.72 + 0.28 * Math.sin(time * 0.9 + i * 2.1);
      ctx.globalAlpha = alphaPulse;
      ctx.beginPath();
      ctx.moveTo(rx, 0);
      ctx.lineTo(rx + rw, 0);
      ctx.lineTo(rx + rw + 140, worldH * 0.84);
      ctx.lineTo(rx + 140, worldH * 0.84);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
  }

  private glowSprites = new Map<string, HTMLCanvasElement>();
  private vigCanvas: HTMLCanvasElement | null = null;
  private vigW = 0;
  private vigH = 0;

  private getGlowSprite(key: string, stops: Array<[number, string]>): HTMLCanvasElement | null {
    if (typeof document === "undefined") return null;
    const existing = this.glowSprites.get(key);
    if (existing) return existing;
    const size = 96;
    const c = document.createElement("canvas");
    c.width = size;
    c.height = size;
    const g = c.getContext("2d");
    if (g) {
      const half = size * 0.5;
      const grad = g.createRadialGradient(half, half, 2, half, half, half);
      for (const [offset, color] of stops) grad.addColorStop(offset, color);
      g.fillStyle = grad;
      g.fillRect(0, 0, size, size);
    }
    this.glowSprites.set(key, c);
    return c;
  }

  /**
   * Draws slow distant (0.45x parallax) starlight/dust motes floating in the baked biome atmospheric haze
   * strictly BEHIND playable terrain (0 full-screen alpha blits!).
   */
  public drawAtmosphericDepthHaze(
    ctx: CanvasRenderingContext2D,
    canvasW: number,
    canvasH: number,
    cameraX: number,
    _biome: BiomeId
  ) {
    // Layer 0 (0.45x slow distant parallax motes drifting in the background haze)
    ctx.save();
    for (const pt of this.particles) {
      if (pt.depth !== 0) continue;
      const px = ((pt.x - cameraX * 0.45) % (canvasW + 40) + (canvasW + 40)) % (canvasW + 40) - 20;
      const py = (pt.y % (canvasH + 20) + (canvasH + 20)) % (canvasH + 20) - 10;
      ctx.globalAlpha = 0.28 + 0.24 * (0.5 + 0.5 * Math.sin(pt.phase));
      ctx.fillStyle =
        pt.kind === "star"
          ? "#c7d2fe"
          : pt.kind === "spore"
            ? "#5eead4"
            : pt.kind === "petal"
              ? "#fbbf24"
              : "#fde68a";
      ctx.beginPath();
      ctx.arc(px, py, pt.size * 0.85, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  /**
   * Draws grounded interactive environmental props (braziers, wall-mounted torches, hanging lanterns,
   * clay pots, bending ferns/reeds) right behind the heroes so silhouettes stay crisp.
   */
  public drawInteractiveProps(
    ctx: CanvasRenderingContext2D,
    time: number,
    getImg: (s: string) => HTMLImageElement | null,
    biome: BiomeId = "tenochtitlan"
  ) {
    const brazierImg = getImg("/assets/level/prop_brazier.png");
    const lanternImg = getImg("/assets/level/prop_lantern.png");
    const potImg = getImg("/assets/level/prop_clay_pot.png");
    const fernImg = getImg("/assets/level/prop_fern.png");
    const flameSprite = this.getGlowSprite("flame", [
      [0, "rgba(254, 240, 138, 0.92)"],
      [0.45, "rgba(249, 115, 22, 0.65)"],
      [1, "rgba(239, 68, 68, 0)"],
    ]);

    // 0. Flickering Wall-Mounted Temple Torches (iron/bronze sconce + animated flame)
    for (const wt of this.wallTorches) {
      ctx.save();
      ctx.fillStyle = "rgba(8, 10, 18, 0.78)";
      ctx.fillRect(wt.x - 5, wt.y - 2, 10, 16);
      ctx.fillStyle = "#b45309";
      ctx.fillRect(wt.x - 6, wt.y - 4, 12, 4);
      ctx.fillStyle = "#78350f";
      ctx.fillRect(wt.x - 2.5, wt.y, 5, 16);
      // Warm rim reflection on stone directly behind torch
      ctx.fillStyle = "rgba(251, 146, 60, 0.35)";
      ctx.beginPath();
      ctx.arc(wt.x, wt.y - 6, 7, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
    if (flameSprite && this.wallTorches.length > 0) {
      ctx.save();
      ctx.globalCompositeOperation = "lighter";
      for (const wt of this.wallTorches) {
        const fl = 0.84 + 0.16 * Math.sin(time * 15 + wt.phase) + 0.08 * Math.cos(time * 24 + wt.phase);
        const r = 13 * fl;
        ctx.drawImage(flameSprite, wt.x + Math.sin(time * 12 + wt.phase) * 1.6 - r, wt.y - 10 - r, r * 2, r * 2);
      }
      ctx.restore();
    }

    // 1. Physically bending ferns / desert reeds
    for (const f of this.foliage) {
      const wind = Math.sin(time * 2.3 + f.x * 0.04) * 0.06;
      ctx.save();
      ctx.translate(f.x, f.y + 2);
      ctx.rotate(f.bend + wind);
      ctx.scale(f.flip, 1);
      if (biome === "meroe") {
        // Golden desert reeds / papyrus stalks swaying along Kushite sandstone
        ctx.strokeStyle = "#b48a4e";
        ctx.lineWidth = 2.0;
        const h = 26 * f.scale;
        ctx.beginPath();
        ctx.moveTo(-4, 0);
        ctx.quadraticCurveTo(-7, -h * 0.55, -10, -h);
        ctx.moveTo(0, 0);
        ctx.quadraticCurveTo(2, -h * 0.6, 5, -h * 1.12);
        ctx.moveTo(4, 0);
        ctx.quadraticCurveTo(8, -h * 0.5, 11, -h * 0.85);
        ctx.stroke();
        ctx.fillStyle = "#e7c17a";
        ctx.beginPath();
        ctx.ellipse(-10, -h, 2.2, 4.5, -0.25, 0, Math.PI * 2);
        ctx.ellipse(5, -h * 1.12, 2.4, 5, 0.18, 0, Math.PI * 2);
        ctx.fill();
      } else if (fernImg) {
        const w = 44 * f.scale;
        const h = 41 * f.scale;
        ctx.drawImage(fernImg, -w / 2, -h + 3, w, h);
      }
      ctx.restore();
    }

    // 2. Destructible Clay Pots / Amphorae with soft ground contact shadow
    for (const pot of this.pots) {
      if (pot.broken) continue;
      if (potImg) {
        const w = 30 * pot.scale;
        const h = 42 * pot.scale;
        ctx.fillStyle = "rgba(0,0,0,0.44)";
        ctx.beginPath();
        ctx.ellipse(pot.x, pot.y - 1, w * 0.45, 4.5, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.drawImage(potImg, pot.x - w / 2, pot.y - h + 2, w, h);
      }
    }

    // Shattered terracotta pot shards
    for (const sh of this.shards) {
      ctx.save();
      ctx.globalAlpha = Math.max(0, Math.min(1, sh.life * 1.4));
      ctx.translate(sh.x, sh.y);
      ctx.rotate(sh.rot);
      ctx.fillStyle = sh.color;
      ctx.beginPath();
      ctx.moveTo(-sh.size, -sh.size * 0.6);
      ctx.lineTo(sh.size, -sh.size * 0.2);
      ctx.lineTo(sh.size * 0.3, sh.size);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }

    // 3. Carved Fire Braziers + soft ground contact shadow + flickering pre-baked additive flames
    for (const br of this.braziers) {
      ctx.fillStyle = "rgba(0, 0, 0, 0.48)";
      ctx.beginPath();
      ctx.ellipse(br.x, br.y, 24, 5.5, 0, 0, Math.PI * 2);
      ctx.fill();
      if (brazierImg) {
        ctx.drawImage(brazierImg, br.x - 24, br.y - 54, 48, 56);
      }
    }
    if (flameSprite && this.braziers.length > 0) {
      ctx.save();
      ctx.globalCompositeOperation = "lighter";
      for (const br of this.braziers) {
        const flicker = 0.85 + 0.15 * Math.sin(time * 13 + br.phase) + 0.08 * Math.cos(time * 21 + br.phase);
        const fx = br.x + Math.sin(time * 11 + br.phase) * 2.5;
        const fy = br.y - 49;
        const r = 16 * flicker;
        ctx.drawImage(flameSprite, fx - r, fy - r, r * 2, r * 2);
      }
      ctx.restore();
    }

    // 4. Swaying Hanging Marigold Lanterns
    for (const lt of this.lanterns) {
      const sway = Math.sin(time * 1.9 + lt.phase) * 0.09;
      ctx.save();
      ctx.translate(lt.x, lt.y);
      ctx.rotate(sway);
      ctx.strokeStyle = "rgba(100, 116, 139, 0.72)";
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(0, lt.chainLen);
      ctx.stroke();
      if (lanternImg) {
        ctx.drawImage(lanternImg, -13, lt.chainLen - 4, 26, 62);
      }
      ctx.restore();
    }
  }

  /**
   * Warm radial additive light pools cast by braziers, wall torches & lanterns onto nearby stone AND heroes' capes!
   * Uses pre-baked offscreen glow sprites (15x faster than per-frame createRadialGradient).
   */
  public drawWarmLightsAndParticles(ctx: CanvasRenderingContext2D, time: number) {
    const brazierPool = this.getGlowSprite("brazier_pool", [
      [0, "rgba(251, 146, 60, 0.25)"],
      [0.5, "rgba(245, 158, 11, 0.11)"],
      [1, "rgba(245, 158, 11, 0)"],
    ]);
    const lanternPool = this.getGlowSprite("lantern_pool", [
      [0, "rgba(253, 224, 71, 0.22)"],
      [0.55, "rgba(245, 158, 11, 0.08)"],
      [1, "rgba(245, 158, 11, 0)"],
    ]);

    // 1. Additive warm light pools over stone & heroes
    if (brazierPool || lanternPool) {
      ctx.save();
      ctx.globalCompositeOperation = "lighter";
      if (brazierPool) {
        for (const br of this.braziers) {
          const flicker = 0.88 + 0.12 * Math.sin(time * 11 + br.phase);
          const rad = 112 * flicker;
          ctx.drawImage(brazierPool, br.x - rad, br.y - 36 - rad, rad * 2, rad * 2);
        }
        for (const wt of this.wallTorches) {
          const fl = 0.86 + 0.14 * Math.sin(time * 13 + wt.phase);
          const rad = 74 * fl;
          ctx.drawImage(brazierPool, wt.x - rad, wt.y - 10 - rad, rad * 2, rad * 2);
        }
      }
      if (lanternPool) {
        for (const lt of this.lanterns) {
          const swayX = Math.sin(time * 1.9 + lt.phase) * lt.chainLen * 0.12;
          const ly = lt.y + lt.chainLen + 26;
          const rad = 86;
          ctx.drawImage(lanternPool, lt.x + swayX - rad, ly - rad, rad * 2, rad * 2);
        }
      }
      ctx.restore();
    }

    // 2. Layer 1 (1.0x world-space atmospheric particles: petals, spores, embers, rain, starlight)
    ctx.save();
    for (const pt of this.particles) {
      if (pt.depth !== 1) continue;
      const alpha = 0.36 + 0.46 * (0.5 + 0.5 * Math.sin(pt.phase));
      ctx.globalAlpha = alpha;
      if (pt.kind === "rain") {
        ctx.strokeStyle = "rgba(186, 230, 253, 0.52)";
        ctx.lineWidth = 1.25;
        ctx.beginPath();
        ctx.moveTo(pt.x, pt.y);
        ctx.lineTo(pt.x - 6, pt.y + 18);
        ctx.stroke();
      } else if (pt.kind === "petal") {
        ctx.save();
        ctx.translate(pt.x, pt.y);
        ctx.rotate(pt.rot);
        ctx.fillStyle = pt.size > 3.5 ? "#f97316" : "#fbbf24";
        ctx.beginPath();
        ctx.ellipse(0, 0, pt.size * 1.2, pt.size * 0.58, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      } else if (pt.kind === "spore") {
        ctx.fillStyle = "rgba(45, 212, 191, 0.35)";
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, pt.size * 1.4, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = "#5eead4";
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, pt.size * 0.72, 0, Math.PI * 2);
        ctx.fill();
      } else if (pt.kind === "ember") {
        ctx.fillStyle = "#fb923c";
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, pt.size * 0.68, 0, Math.PI * 2);
        ctx.fill();
      } else if (pt.kind === "star") {
        ctx.fillStyle = "#bfdbfe";
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, pt.size * 0.7, 0, Math.PI * 2);
        ctx.fill();
      } else {
        ctx.fillStyle = "#fde68a";
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, pt.size * 0.65, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.restore();
  }

  private fgCache = new Map<string, HTMLCanvasElement>();

  /**
   * Pre-bakes a darkened, softly out-of-focus foreground silhouette via a cheap 0.45x
   * downscale-then-upscale offscreen pass (zero per-frame ctx.filter cost on mobile!).
   */
  private getSoftFocusSilhouette(
    key: string,
    img: HTMLImageElement,
    darkenAlpha: number
  ): HTMLCanvasElement {
    const cached = this.fgCache.get(key);
    if (cached) return cached;
    const natW = img.naturalWidth || img.width;
    const natH = img.naturalHeight || img.height;
    const smallW = Math.max(16, Math.round(natW * 0.35));
    const smallH = Math.max(16, Math.round(natH * 0.35));

    const small = document.createElement("canvas");
    small.width = smallW;
    small.height = smallH;
    const sg = small.getContext("2d");
    if (sg) {
      sg.imageSmoothingEnabled = true;
      sg.drawImage(img, 0, 0, smallW, smallH);
      sg.globalCompositeOperation = "source-atop";
      sg.fillStyle = `rgba(4, 6, 16, ${darkenAlpha})`;
      sg.fillRect(0, 0, smallW, smallH);
    }

    const c = document.createElement("canvas");
    c.width = natW;
    c.height = natH;
    const g = c.getContext("2d");
    if (g) {
      g.imageSmoothingEnabled = true;
      g.drawImage(small, 0, 0, natW, natH);
    }
    this.fgCache.set(key, c);
    return c;
  }

  private getProceduralSoftProp(
    key: string,
    w: number,
    h: number,
    drawFn: (g: CanvasRenderingContext2D, w: number, h: number) => void
  ): HTMLCanvasElement | null {
    if (typeof document === "undefined") return null;
    const cached = this.fgCache.get(key);
    if (cached) return cached;

    // Render at 45% resolution into a small canvas for automatic bilinear depth-of-field softness!
    const sw = Math.max(16, Math.round(w * 0.45));
    const sh = Math.max(16, Math.round(h * 0.45));
    const small = document.createElement("canvas");
    small.width = sw;
    small.height = sh;
    const sg = small.getContext("2d");
    if (sg) {
      sg.scale(sw / w, sh / h);
      drawFn(sg, w, h);
    }

    const c = document.createElement("canvas");
    c.width = w;
    c.height = h;
    const g = c.getContext("2d");
    if (g) {
      g.imageSmoothingEnabled = true;
      g.drawImage(small, 0, 0, w, h);
    }
    this.fgCache.set(key, c);
    return c;
  }

  private getVignetteCanvas(canvasW: number, canvasH: number): HTMLCanvasElement | null {
    if (typeof document === "undefined") return null;
    const w = Math.max(1, Math.round(canvasW));
    const h = Math.max(1, Math.round(canvasH));
    if (this.vigCanvas && this.vigW === w && this.vigH === h) return this.vigCanvas;
    const c = this.vigCanvas ?? document.createElement("canvas");
    c.width = w;
    c.height = h;
    const g = c.getContext("2d");
    if (g) {
      g.clearRect(0, 0, w, h);
      const vig = g.createRadialGradient(
        w * 0.5,
        h * 0.5,
        Math.min(w, h) * 0.44,
        w * 0.5,
        h * 0.5,
        Math.max(w, h) * 0.74
      );
      vig.addColorStop(0, "rgba(0,0,0,0)");
      vig.addColorStop(1, "rgba(4, 6, 16, 0.36)");
      g.fillStyle = vig;
      g.fillRect(0, 0, w, h);
    }
    this.vigCanvas = c;
    this.vigW = w;
    this.vigH = h;
    return c;
  }

  /**
   * Signature Silksong Foreground Parallax Layer drawn OVER gameplay in screen space at 1.18x-1.25x speed!
   * Features softly out-of-focus jagged rock arch corners, swaying hanging unlit incense censers,
   * crumbling sandstone column bases, draping vines, 1.32x foreground motes, and subtle edge vignette.
   */
  public drawForegroundParallax(
    ctx: CanvasRenderingContext2D,
    canvasW: number,
    canvasH: number,
    cameraX: number,
    biome: BiomeId,
    time: number,
    getImg: (s: string) => HTMLImageElement | null
  ) {
    const vinesImg = getImg("/assets/level/fg_vines.png");
    const pillarImg = getImg("/assets/level/fg_pillar.png");
    const fernImg = getImg("/assets/level/prop_fern.png");

    const darkVines = vinesImg ? this.getSoftFocusSilhouette("vines_soft", vinesImg, 0.68) : null;
    const darkPillar = pillarImg ? this.getSoftFocusSilhouette("pillar_soft", pillarImg, 0.82) : null;
    const darkFern = fernImg ? this.getSoftFocusSilhouette("fern_soft", fernImg, 0.76) : null;

    // Pre-baked soft-focus jagged rock arch spandrel (top edge framing)
    const rockArch = this.getProceduralSoftProp("fg_rock_arch", 180, 92, (g, w, h) => {
      g.fillStyle = "#060813";
      g.beginPath();
      g.moveTo(0, 0);
      g.lineTo(w, 0);
      g.lineTo(w, 16);
      g.lineTo(w * 0.78, 22);
      g.lineTo(w * 0.62, 34);
      g.lineTo(w * 0.44, 24);
      g.lineTo(w * 0.28, 52);
      g.lineTo(w * 0.14, 68);
      g.lineTo(0, h);
      g.closePath();
      g.fill();
    });

    // Pre-baked soft-focus crumbling sandstone column stump (bottom edge framing)
    const brokenColumn = this.getProceduralSoftProp("fg_broken_col", 96, 86, (g, w, h) => {
      g.fillStyle = "#070915";
      g.beginPath();
      g.moveTo(8, h);
      g.lineTo(14, 28);
      g.lineTo(24, 14);
      g.lineTo(38, 22);
      g.lineTo(54, 10);
      g.lineTo(68, 24);
      g.lineTo(76, 18);
      g.lineTo(86, h);
      g.closePath();
      g.fill();
      // Subtle top rim edge highlight so column reads as sculpted stone silhouette
      g.strokeStyle = "rgba(148, 163, 184, 0.22)";
      g.lineWidth = 2;
      g.beginPath();
      g.moveTo(14, 28);
      g.lineTo(24, 14);
      g.lineTo(38, 22);
      g.lineTo(54, 10);
      g.lineTo(68, 24);
      g.stroke();
    });

    // Pre-baked soft-focus hanging unlit temple incense censer silhouette
    const censer = this.getProceduralSoftProp("fg_censer", 48, 96, (g, w) => {
      const cx = w * 0.5;
      g.strokeStyle = "#060814";
      g.lineWidth = 3;
      g.beginPath();
      g.moveTo(cx, 0);
      g.lineTo(cx, 48);
      g.stroke();
      g.fillStyle = "#060814";
      // Ornate censer bell body
      g.beginPath();
      g.moveTo(cx, 44);
      g.lineTo(cx + 15, 62);
      g.lineTo(cx + 11, 78);
      g.lineTo(cx, 88);
      g.lineTo(cx - 11, 78);
      g.lineTo(cx - 15, 62);
      g.closePath();
      g.fill();
      g.strokeStyle = "rgba(148, 163, 184, 0.2)";
      g.lineWidth = 1.5;
      g.stroke();
    });

    const fgShift = cameraX * 1.22;
    const span = 460;
    const startIdx = Math.floor((fgShift - 220) / span);
    const endIdx = Math.ceil((fgShift + canvasW + 220) / span);

    ctx.save();
    for (let i = startIdx; i <= endIdx; i++) {
      const sx = i * span - fgShift;

      // 1. Top jagged rock arch spandrels (1.24x parallax along top ceiling margin)
      if (rockArch && i % 2 === 0) {
        const archX = i * span - cameraX * 1.24;
        ctx.globalAlpha = 0.62;
        ctx.drawImage(rockArch, archX - 30, -8, 172, 74);
        // Mirrored opposite arch corner
        ctx.save();
        ctx.translate(archX + 340, -8);
        ctx.scale(-1, 1);
        ctx.drawImage(rockArch, 0, 0, 148, 62);
        ctx.restore();
      }

      // 2. Draping vines (Tikal/Tenochtitlan/Benin) OR Swaying Hanging Unlit Censers (Meroe/Zimbabwe/Lalibela/Benin)
      if ((biome === "tikal" || biome === "tenochtitlan") && darkVines) {
        const sway = Math.sin(time * 1.5 + i * 1.4) * 5;
        ctx.globalAlpha = biome === "tikal" ? 0.62 : 0.42;
        ctx.drawImage(darkVines, sx + sway, -16, 134, 92);
      }
      if (censer && (biome === "meroe" || biome === "lalibela" || biome === "zimbabwe" || biome === "benin")) {
        const cx = i * span + 170 - cameraX * 1.19;
        const sway = Math.sin(time * 1.25 + i * 1.9) * 0.08;
        ctx.save();
        ctx.globalAlpha = 0.64;
        ctx.translate(cx, -4);
        ctx.rotate(sway);
        ctx.drawImage(censer, -22, 0, 44, 86);
        ctx.restore();
      }

      // 3. Bottom-edge crumbling sandstone / temple column bases (strictly bottom 48px rim — zero touch button obstruction!)
      if (i % 2 === 0 && brokenColumn) {
        ctx.globalAlpha = 0.66;
        ctx.drawImage(brokenColumn, sx + 95, canvasH - 54, 88, 66);
      } else if (darkPillar) {
        ctx.globalAlpha = 0.56;
        ctx.drawImage(darkPillar, sx + 160, canvasH - 56, 56, 86);
      } else if (darkFern) {
        ctx.globalAlpha = 0.54;
        const sway = Math.sin(time * 2.1 + i) * 3;
        ctx.drawImage(darkFern, sx + 210 + sway, canvasH - 38, 72, 50);
      }
    }

    // 4. Layer 2 (1.32x fast foreground parallax starlight/ember/dust motes!)
    for (const pt of this.particles) {
      if (pt.depth !== 2) continue;
      const fx = ((pt.x - cameraX * 1.32) % (canvasW + 60) + (canvasW + 60)) % (canvasW + 60) - 30;
      const fy = (pt.y % (canvasH + 30) + (canvasH + 30)) % (canvasH + 30) - 15;
      ctx.globalAlpha = 0.34 + 0.34 * (0.5 + 0.5 * Math.sin(pt.phase));
      ctx.fillStyle =
        pt.kind === "star"
          ? "#e0e7ff"
          : pt.kind === "spore"
            ? "#5eead4"
            : pt.kind === "petal"
              ? "#fb923c"
              : "#fef08a";
      ctx.beginPath();
      ctx.arc(fx, fy, pt.size * 0.9, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }
}

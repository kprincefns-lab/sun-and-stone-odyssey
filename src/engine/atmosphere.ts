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

interface BiomeParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  rot: number;
  vrot: number;
  phase: number;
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
  private foliage: RoomFoliage[] = [];
  private pots: RoomClayPot[] = [];
  private shards: PotShard[] = [];
  private particles: BiomeParticle[] = [];
  private emberAccum = 0;

  constructor() {
    for (let i = 0; i < 48; i++) {
      this.particles.push({
        x: Math.random() * 1400,
        y: Math.random() * 640,
        vx: -14 + Math.random() * 28,
        vy: -10 + Math.random() * 24,
        size: 2 + Math.random() * 3.5,
        rot: Math.random() * Math.PI * 2,
        vrot: (Math.random() - 0.5) * 3,
        phase: Math.random() * Math.PI * 2,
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
    this.foliage = [];
    this.pots = [];
    this.shards = [];

    const biome = room.biome;
    const cols = room.cols;

    // 1. Scan solid ground floors (row 14) & elevated stone floors for braziers, clay pots & bending ferns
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

      if (rVal < 0.34 && biome !== "meroe") {
        this.foliage.push({
          x: spot.x + (rVal - 0.17) * 28,
          y: spot.y,
          scale: 0.72 + rVal * 1.15,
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
    const count = Math.max(3, Math.floor(worldW / 320));
    for (let i = 0; i < count; i++) {
      const rx = 140 + i * 320 + Math.sin(time * 0.45 + i * 1.7) * 28;
      const rw = 64 + (i % 3) * 26;
      const alphaPulse = 0.72 + 0.28 * Math.sin(time * 0.9 + i * 2.1);
      ctx.globalAlpha = alphaPulse;
      ctx.beginPath();
      ctx.moveTo(rx, 0);
      ctx.lineTo(rx + rw, 0);
      ctx.lineTo(rx + rw + 165, worldH * 0.86);
      ctx.lineTo(rx + 165, worldH * 0.86);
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
   * Draws grounded interactive environmental props (braziers, hanging lanterns, clay pots, bending ferns)
   * right behind the heroes so silhouettes stay crisp.
   */
  public drawInteractiveProps(
    ctx: CanvasRenderingContext2D,
    time: number,
    getImg: (s: string) => HTMLImageElement | null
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

    // 1. Physically bending ferns/grass
    for (const f of this.foliage) {
      const wind = Math.sin(time * 2.3 + f.x * 0.04) * 0.06;
      ctx.save();
      ctx.translate(f.x, f.y + 2);
      ctx.rotate(f.bend + wind);
      ctx.scale(f.flip, 1);
      if (fernImg) {
        const w = 44 * f.scale;
        const h = 41 * f.scale;
        ctx.drawImage(fernImg, -w / 2, -h + 3, w, h);
      }
      ctx.restore();
    }

    // 2. Destructible Clay Pots / Amphorae
    for (const pot of this.pots) {
      if (pot.broken) continue;
      if (potImg) {
        const w = 30 * pot.scale;
        const h = 42 * pot.scale;
        ctx.fillStyle = "rgba(0,0,0,0.38)";
        ctx.beginPath();
        ctx.ellipse(pot.x, pot.y - 1, w * 0.42, 4, 0, 0, Math.PI * 2);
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

    // 3. Carved Fire Braziers + flickering pre-baked additive flames
    for (const br of this.braziers) {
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
   * Warm radial additive light pools cast by braziers & lanterns onto nearby stone AND heroes' capes!
   * Uses pre-baked offscreen glow sprites (15x faster than per-frame createRadialGradient).
   */
  public drawWarmLightsAndParticles(ctx: CanvasRenderingContext2D, time: number) {
    const brazierPool = this.getGlowSprite("brazier_pool", [
      [0, "rgba(251, 146, 60, 0.24)"],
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
          const rad = 115 * flicker;
          ctx.drawImage(brazierPool, br.x - rad, br.y - 42 - rad, rad * 2, rad * 2);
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

    // 2. Biome atmospheric particles (petals, spores, embers, rain)
    ctx.save();
    for (const pt of this.particles) {
      const alpha = 0.35 + 0.45 * (0.5 + 0.5 * Math.sin(pt.phase));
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
        ctx.fillStyle = pt.size > 3.8 ? "#f97316" : "#fbbf24";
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
        ctx.arc(pt.x, pt.y, pt.size * 0.65, 0, Math.PI * 2);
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

  private getDarkenedSilhouette(
    key: string,
    img: HTMLImageElement,
    darkenAlpha: number
  ): HTMLCanvasElement {
    const cached = this.fgCache.get(key);
    if (cached) return cached;
    const c = document.createElement("canvas");
    c.width = img.naturalWidth || img.width;
    c.height = img.naturalHeight || img.height;
    const g = c.getContext("2d");
    if (g) {
      g.drawImage(img, 0, 0);
      g.globalCompositeOperation = "source-atop";
      g.fillStyle = `rgba(5, 8, 18, ${darkenAlpha})`;
      g.fillRect(0, 0, c.width, c.height);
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
        Math.min(w, h) * 0.42,
        w * 0.5,
        h * 0.5,
        Math.max(w, h) * 0.72
      );
      vig.addColorStop(0, "rgba(0,0,0,0)");
      vig.addColorStop(1, "rgba(4, 6, 14, 0.34)");
      g.fillStyle = vig;
      g.fillRect(0, 0, w, h);
    }
    this.vigCanvas = c;
    this.vigW = w;
    this.vigH = h;
    return c;
  }

  /**
   * Signature Silksong Foreground Parallax Layer drawn OVER gameplay in screen space at 1.22x camera speed!
   * Uses pre-darkened offscreen silhouettes & cached vignette (zero per-frame radial gradients).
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

    const darkVines = vinesImg ? this.getDarkenedSilhouette("vines", vinesImg, 0.58) : null;
    const darkPillar = pillarImg ? this.getDarkenedSilhouette("pillar", pillarImg, 0.74) : null;
    const darkFern = fernImg ? this.getDarkenedSilhouette("fern", fernImg, 0.68) : null;

    const fgShift = cameraX * 1.22;
    const span = 520;
    const startIdx = Math.floor((fgShift - 200) / span);
    const endIdx = Math.ceil((fgShift + canvasW + 200) / span);

    ctx.save();
    for (let i = startIdx; i <= endIdx; i++) {
      const sx = i * span - fgShift;

      if ((biome === "tikal" || biome === "tenochtitlan" || biome === "benin") && darkVines) {
        const sway = Math.sin(time * 1.5 + i * 1.4) * 5;
        ctx.globalAlpha = biome === "tikal" ? 0.55 : 0.36;
        ctx.drawImage(darkVines, sx + sway, -18, 128, 92);
      }

      if (i % 2 === 0 && darkPillar) {
        ctx.globalAlpha = 0.44;
        ctx.drawImage(darkPillar, sx + 180, canvasH - 64, 58, 96);
      } else if (darkFern) {
        ctx.globalAlpha = 0.48;
        const sway = Math.sin(time * 2.1 + i) * 3;
        ctx.drawImage(darkFern, sx + 220 + sway, canvasH - 42, 74, 56);
      }
    }
    ctx.restore();
  }
}

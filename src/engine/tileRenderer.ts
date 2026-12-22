import { ROOM_ROWS, TILE_SIZE, type BiomeId } from "@/data/worldMap";
import type { MetroidvaniaEngine } from "./simulation";

export interface BiomeSurfacePalette {
  surfaceImg: string;
  platformImg: string;
  spikeImg: string;
  fallbackFill: string;
  topCapMain: string;
  topCapHighlight: string;
  topCapShadow: string;
  sideRim: string;
  undersideFill: string;
  trimAccent: string;
  trimStyle: "marigold" | "moss" | "granite" | "sand" | "bronze" | "tuff";
  anchorStyle: "pillar" | "vine_pillar" | "granite_arch" | "chain_pillar";
}

export const BIOME_LEVEL_STYLE: Record<BiomeId, BiomeSurfacePalette> = {
  tenochtitlan: {
    surfaceImg: "/assets/level/surface_tenochtitlan.jpg",
    platformImg: "/assets/level/platform_tenochtitlan.png",
    spikeImg: "/assets/level/spike_obsidian.png",
    fallbackFill: "#3b2c20",
    topCapMain: "#8a6d4b",
    topCapHighlight: "#d6b37d",
    topCapShadow: "#22170f",
    sideRim: "rgba(217, 173, 110, 0.34)",
    undersideFill: "#261b12",
    trimAccent: "#f97316", // cempasuchil marigold petals
    trimStyle: "marigold",
    anchorStyle: "pillar",
  },
  tikal: {
    surfaceImg: "/assets/level/surface_tikal.jpg",
    platformImg: "/assets/level/platform_tikal.png",
    spikeImg: "/assets/level/spike_basalt.png",
    fallbackFill: "#212e26",
    topCapMain: "#466341",
    topCapHighlight: "#7ca86e",
    topCapShadow: "#132119",
    sideRim: "rgba(116, 178, 110, 0.24)",
    undersideFill: "#16211a",
    trimAccent: "#2dd4bf", // glowing cenote moss
    trimStyle: "moss",
    anchorStyle: "vine_pillar",
  },
  zimbabwe: {
    surfaceImg: "/assets/level/surface_zimbabwe.jpg",
    platformImg: "/assets/level/platform_zimbabwe.png",
    spikeImg: "/assets/level/spike_basalt.png",
    fallbackFill: "#3c3932",
    topCapMain: "#7b7466",
    topCapHighlight: "#bdb39d",
    topCapShadow: "#24211b",
    sideRim: "rgba(214, 189, 130, 0.28)",
    undersideFill: "#26231d",
    trimAccent: "#eab308", // golden savanna grass tufts
    trimStyle: "granite",
    anchorStyle: "granite_arch",
  },
  meroe: {
    surfaceImg: "/assets/level/surface_meroe.jpg",
    platformImg: "/assets/level/platform_meroe.png",
    spikeImg: "/assets/level/spike_obsidian.png",
    fallbackFill: "#2e201b",
    topCapMain: "#b88952",
    topCapHighlight: "#f3cf8e",
    topCapShadow: "#1c120f",
    sideRim: "rgba(96, 165, 250, 0.32)",
    undersideFill: "#1d1411",
    trimAccent: "#eab308", // drifted desert sand
    trimStyle: "sand",
    anchorStyle: "pillar",
  },
  benin: {
    surfaceImg: "/assets/level/surface_benin.jpg",
    platformImg: "/assets/level/platform_benin.png",
    spikeImg: "/assets/level/spike_bronze.png",
    fallbackFill: "#442219",
    topCapMain: "#995335",
    topCapHighlight: "#f59e0b",
    topCapShadow: "#24100b",
    sideRim: "rgba(245, 158, 11, 0.36)",
    undersideFill: "#2a130d",
    trimAccent: "#fbbf24", // bronze relief trim
    trimStyle: "bronze",
    anchorStyle: "chain_pillar",
  },
  lalibela: {
    surfaceImg: "/assets/level/surface_lalibela.jpg",
    platformImg: "/assets/level/platform_lalibela.png",
    spikeImg: "/assets/level/spike_bronze.png",
    fallbackFill: "#3b1c1c",
    topCapMain: "#8f3f3a",
    topCapHighlight: "#f87171",
    topCapShadow: "#210e0e",
    sideRim: "rgba(251, 191, 36, 0.32)",
    undersideFill: "#241010",
    trimAccent: "#fde047", // starlight gold dust
    trimStyle: "tuff",
    anchorStyle: "pillar",
  },
};

export function getAllLevelArtUrls(): string[] {
  const urls = new Set<string>([
    "/assets/level/prop_brazier.png",
    "/assets/level/prop_lantern.png",
    "/assets/level/prop_clay_pot.png",
    "/assets/level/fg_vines.png",
    "/assets/level/fg_pillar.png",
    "/assets/level/prop_fern.png",
  ]);
  for (const s of Object.values(BIOME_LEVEL_STYLE)) {
    urls.add(s.surfaceImg);
    urls.add(s.platformImg);
    urls.add(s.spikeImg);
  }
  return [...urls];
}

function hash2d(x: number, y: number): number {
  const n = Math.sin(x * 127.1 + y * 311.7) * 43758.5453123;
  return n - Math.floor(n);
}

function isSolidChar(ch: string): boolean {
  return ch === "#" || ch === "B" || ch === "C";
}

export class SeamlessTileRenderer {
  private patterns = new Map<string, CanvasPattern>();
  private roomCache: HTMLCanvasElement | null = null;
  private roomCacheKey = "";

  private getPattern(
    ctx: CanvasRenderingContext2D,
    src: string,
    getImg: (s: string) => HTMLImageElement | null
  ): CanvasPattern | null {
    const existing = this.patterns.get(src);
    if (existing) return existing;
    const img = getImg(src);
    if (!img) return null;
    const pat = ctx.createPattern(img, "repeat");
    if (pat) this.patterns.set(src, pat);
    return pat;
  }

  /**
   * Platform architectural anchors (stone columns, contact shadows, plinths, arches, hanging chains)
   * are baked directly into PASS 0 of roomCache for locked 60 FPS on mobile!
   */
  public drawPlatformAnchors(
    _ctx: CanvasRenderingContext2D,
    _engine: MetroidvaniaEngine,
    _biome: BiomeId,
    _time: number,
    _getImg: (s: string) => HTMLImageElement | null
  ) {
    // Baked into static roomCache (PASS 0 in bakeStaticRoomLayer) -> zero per-frame draw calls!
  }

  private bakeStaticRoomLayer(
    engine: MetroidvaniaEngine,
    biome: BiomeId,
    getImg: (s: string) => HTMLImageElement | null
  ): HTMLCanvasElement {
    const room = engine.getRoom();
    const style = BIOME_LEVEL_STYLE[biome];
    const worldW = room.cols * TILE_SIZE;
    const worldH = ROOM_ROWS * TILE_SIZE;

    const c = this.roomCache ?? document.createElement("canvas");
    if (c.width !== worldW || c.height !== worldH) {
      c.width = worldW;
      c.height = worldH;
    }
    const g = c.getContext("2d");
    if (!g) return c;
    g.clearRect(0, 0, worldW, worldH);

    // -----------------------------------------------------------------------
    // PASS 0: DARKENED MID-GROUND ARCHITECTURAL ANCHORS (PILLARS, ARCHES, CHAINS)
    // Baked once per room behind terrain & platforms -> 0.00ms per-frame cost!
    // -----------------------------------------------------------------------
    const pillarImg = getImg("/assets/level/fg_pillar.png");
    for (let r = 1; r < ROOM_ROWS - 1; r++) {
      let col = 0;
      while (col < room.cols) {
        if (engine.getTile(col, r) !== "=") {
          col++;
          continue;
        }
        const c0 = col;
        while (col < room.cols && engine.getTile(col, r) === "=") col++;
        const c1 = col - 1;
        const spanCols = c1 - c0 + 1;
        const xLeft = c0 * TILE_SIZE;
        const xRight = (c1 + 1) * TILE_SIZE;
        const yTop = r * TILE_SIZE;

        const anchorCols = spanCols >= 4 ? [c0, c1] : [Math.floor((c0 + c1) / 2)];
        for (const ac of anchorCols) {
          let groundRow = -1;
          for (let rr = r + 1; rr < ROOM_ROWS; rr++) {
            if (isSolidChar(engine.getTile(ac, rr))) {
              groundRow = rr;
              break;
            }
          }
          const ax = ac * TILE_SIZE + TILE_SIZE * 0.5;
          if (groundRow !== -1 && groundRow - r <= 8) {
            const colH = (groundRow - r) * TILE_SIZE;
            const floorY = groundRow * TILE_SIZE;
            g.save();
            // Soft ground contact shadow where the pillar anchors into the stone floor
            g.fillStyle = "rgba(3, 5, 12, 0.58)";
            g.beginPath();
            g.ellipse(ax, floorY + 1, 24, 6.5, 0, 0, Math.PI * 2);
            g.fill();

            g.globalAlpha = 0.48;
            if (pillarImg) {
              const colW = 28;
              const segH = Math.min(colH, 68);
              for (let yy = yTop + 6; yy < floorY; yy += segH - 4) {
                const drawH = Math.min(segH, floorY - yy + 4);
                g.drawImage(pillarImg, ax - colW / 2, yy, colW, drawH);
              }
            } else {
              g.fillStyle = style.undersideFill;
              g.fillRect(ax - 10, yTop + 6, 20, colH - 6);
            }
            g.fillStyle = "rgba(6, 9, 18, 0.48)";
            g.fillRect(ax - 14, yTop + 6, 28, colH - 6);
            g.fillStyle = "rgba(15, 18, 30, 0.72)";
            g.fillRect(ax - 17, yTop + 6, 34, 8);
            g.fillRect(ax - 18, floorY - 7, 36, 8);
            g.restore();
          } else {
            g.save();
            g.strokeStyle =
              style.anchorStyle === "vine_pillar"
                ? "rgba(45, 92, 58, 0.65)"
                : "rgba(100, 116, 139, 0.48)";
            g.lineWidth = style.anchorStyle === "vine_pillar" ? 3 : 2.2;
            g.setLineDash(style.anchorStyle === "vine_pillar" ? [] : [5, 3]);
            g.beginPath();
            g.moveTo(ax, 0);
            g.lineTo(ax, yTop + 4);
            g.stroke();
            g.restore();
          }
        }

        if (spanCols >= 4) {
          g.save();
          g.strokeStyle = "rgba(10, 12, 20, 0.52)";
          g.lineWidth = 4.5;
          g.beginPath();
          g.moveTo(xLeft + 14, yTop + 28);
          g.quadraticCurveTo((xLeft + xRight) / 2, yTop + 7, xRight - 14, yTop + 28);
          g.stroke();
          g.restore();
        }
      }
    }

    const surfaceImg = getImg(style.surfaceImg);
    const pat = surfaceImg ? g.createPattern(surfaceImg, "repeat") : null;

    // -----------------------------------------------------------------------
    // PASS 1: CONTINUOUS MERGED SOLID MASS FILL (ZERO INTERNAL GRID BORDERS!)
    // -----------------------------------------------------------------------
    g.save();
    g.beginPath();
    for (let r = 0; r < ROOM_ROWS; r++) {
      let col = 0;
      while (col < room.cols) {
        if (!isSolidChar(engine.getTile(col, r))) {
          col++;
          continue;
        }
        const c0 = col;
        while (col < room.cols && isSolidChar(engine.getTile(col, r))) col++;
        g.rect(c0 * TILE_SIZE, r * TILE_SIZE, (col - c0) * TILE_SIZE + 0.5, TILE_SIZE + 0.5);
      }
    }
    g.fillStyle = pat ?? style.fallbackFill;
    g.fill();

    // Subtle deep-earth vertical darkening + recessed carved masonry alcoves inside solid masses
    g.clip();
    const depthGrad = g.createLinearGradient(0, 0, 0, worldH);
    depthGrad.addColorStop(0, "rgba(6, 9, 18, 0.16)");
    depthGrad.addColorStop(0.76, "rgba(6, 9, 18, 0.12)");
    depthGrad.addColorStop(1, "rgba(4, 6, 12, 0.58)");
    g.fillStyle = depthGrad;
    g.fillRect(0, 0, worldW, worldH);

    // Subtle architectural stone strata & recessed carved alcoves inside thick masonry
    for (let r = 1; r < ROOM_ROWS - 1; r++) {
      for (let col = 1; col < room.cols - 1; col++) {
        if (!isSolidChar(engine.getTile(col, r))) continue;
        const h = hash2d(col + 13, r + 29);
        const allSolid =
          isSolidChar(engine.getTile(col - 1, r)) &&
          isSolidChar(engine.getTile(col + 1, r)) &&
          isSolidChar(engine.getTile(col, r - 1)) &&
          isSolidChar(engine.getTile(col, r + 1));
        if (allSolid && h > 0.84) {
          const ax = col * TILE_SIZE + 6;
          const ay = r * TILE_SIZE + 6;
          g.fillStyle = "rgba(4, 6, 14, 0.34)";
          g.beginPath();
          g.roundRect(ax, ay, TILE_SIZE - 12, TILE_SIZE - 10, [8, 8, 2, 2]);
          g.fill();
          g.strokeStyle = style.sideRim;
          g.lineWidth = 1;
          g.stroke();
        } else if (h < 0.24) {
          // Subtle masonry hairline fracture breaking up texture tiling
          const fx = col * TILE_SIZE + h * 34;
          const fy = r * TILE_SIZE + 6 + h * 20;
          g.strokeStyle = "rgba(4, 6, 12, 0.42)";
          g.lineWidth = 1.2;
          g.beginPath();
          g.moveTo(fx, fy);
          g.lineTo(fx + 9, fy + 7);
          g.lineTo(fx + 4, fy + 16);
          g.stroke();
        }
      }
    }
    g.restore();

    // -----------------------------------------------------------------------
    // PASS 1b: ORGANIC BEVELED & CHIPPED CORNERS (BREAK STRAIGHT 90-DEG BOXES!)
    // -----------------------------------------------------------------------
    g.save();
    g.globalCompositeOperation = "destination-out";
    g.fillStyle = "#000000";
    for (let r = 1; r < ROOM_ROWS - 1; r++) {
      for (let col = 1; col < room.cols - 1; col++) {
        if (!isSolidChar(engine.getTile(col, r))) continue;
        const x = col * TILE_SIZE;
        const y = r * TILE_SIZE;
        const solidT = isSolidChar(engine.getTile(col, r - 1));
        const solidB = isSolidChar(engine.getTile(col, r + 1));
        const solidL = isSolidChar(engine.getTile(col - 1, r));
        const solidR = isSolidChar(engine.getTile(col + 1, r));
        const h = hash2d(col, r);
        const chip = 6 + Math.floor(h * 6);

        if (!solidT && !solidL) {
          g.beginPath();
          g.moveTo(x - 1, y - 1);
          g.lineTo(x + chip, y - 1);
          g.lineTo(x - 1, y + chip);
          g.closePath();
          g.fill();
        }
        if (!solidT && !solidR) {
          g.beginPath();
          g.moveTo(x + TILE_SIZE + 1, y - 1);
          g.lineTo(x + TILE_SIZE - chip, y - 1);
          g.lineTo(x + TILE_SIZE + 1, y + chip);
          g.closePath();
          g.fill();
        }
        if (!solidB && !solidL) {
          g.beginPath();
          g.moveTo(x - 1, y + TILE_SIZE + 1);
          g.lineTo(x + chip + 2, y + TILE_SIZE + 1);
          g.lineTo(x - 1, y + TILE_SIZE - chip - 2);
          g.closePath();
          g.fill();
        }
        if (!solidB && !solidR) {
          g.beginPath();
          g.moveTo(x + TILE_SIZE + 1, y + TILE_SIZE + 1);
          g.lineTo(x + TILE_SIZE - chip - 2, y + TILE_SIZE + 1);
          g.lineTo(x + TILE_SIZE + 1, y + TILE_SIZE - chip - 2);
          g.closePath();
          g.fill();
        }
      }
    }
    g.restore();

    // -----------------------------------------------------------------------
    // PASS 2: ORGANIC CLIFF EDGES, CRACKED INDENTS, TOP-CAP TRIM & CRAGGY UNDERSIDES
    // -----------------------------------------------------------------------
    for (let r = 0; r < ROOM_ROWS; r++) {
      for (let col = 0; col < room.cols; col++) {
        const ch = engine.getTile(col, r);
        if (!isSolidChar(ch)) continue;

        const x = col * TILE_SIZE;
        const y = r * TILE_SIZE;
        const solidT = r === 0 ? true : isSolidChar(engine.getTile(col, r - 1));
        const solidB = r === ROOM_ROWS - 1 ? true : isSolidChar(engine.getTile(col, r + 1));
        const solidL = col === 0 ? true : isSolidChar(engine.getTile(col - 1, r));
        const solidR = col === room.cols - 1 ? true : isSolidChar(engine.getTile(col + 1, r));
        const h = hash2d(col, r);
        const h2 = hash2d(col + 19, r + 7);

        // Chipped organic left cliff contour with masonry indent
        if (!solidL) {
          const indent = h > 0.55 ? 3 : 0;
          g.fillStyle = "rgba(5, 7, 14, 0.78)";
          g.beginPath();
          g.moveTo(x, y);
          g.lineTo(x + 4 + indent, y + 6);
          g.lineTo(x + 2.5, y + TILE_SIZE * 0.52);
          g.lineTo(x + 5, y + TILE_SIZE - 5);
          g.lineTo(x, y + TILE_SIZE);
          g.closePath();
          g.fill();
          g.fillStyle = style.sideRim;
          g.fillRect(x + 3.5 + indent * 0.4, y + 2, 2.5, TILE_SIZE - 4);
          // Cracked masonry notch on alternating rows
          if (h2 > 0.62) {
            g.strokeStyle = "rgba(4, 6, 12, 0.75)";
            g.lineWidth = 1.4;
            g.beginPath();
            g.moveTo(x + 2, y + 14 + h * 12);
            g.lineTo(x + 11, y + 18 + h * 10);
            g.stroke();
          }
        }

        // Chipped organic right cliff contour with masonry indent
        if (!solidR) {
          const indent = h > 0.55 ? 3 : 0;
          g.fillStyle = "rgba(5, 7, 14, 0.78)";
          g.beginPath();
          g.moveTo(x + TILE_SIZE, y);
          g.lineTo(x + TILE_SIZE - 4 - indent, y + 7);
          g.lineTo(x + TILE_SIZE - 2.5, y + TILE_SIZE * 0.48);
          g.lineTo(x + TILE_SIZE - 5, y + TILE_SIZE - 6);
          g.lineTo(x + TILE_SIZE, y + TILE_SIZE);
          g.closePath();
          g.fill();
          g.fillStyle = style.sideRim;
          g.fillRect(x + TILE_SIZE - 6 - indent * 0.4, y + 2, 2.5, TILE_SIZE - 4);
          if (h2 > 0.62) {
            g.strokeStyle = "rgba(4, 6, 12, 0.75)";
            g.lineWidth = 1.4;
            g.beginPath();
            g.moveTo(x + TILE_SIZE - 2, y + 12 + h * 14);
            g.lineTo(x + TILE_SIZE - 12, y + 16 + h * 11);
            g.stroke();
          }
        }

        // Sculpted jagged rocky underside overhangs & hanging rubble/roots
        if (!solidB) {
          g.save();
          g.fillStyle = style.undersideFill;
          g.strokeStyle = "rgba(5, 7, 14, 0.88)";
          g.lineWidth = 1.6;
          const jag1 = 7 + Math.floor(h * 11);
          const jag2 = 5 + Math.floor(h2 * 10);
          const taperL = solidL ? 0 : 7;
          const taperR = solidR ? 0 : 7;
          g.beginPath();
          g.moveTo(x + taperL * 0.4, y + TILE_SIZE - 6);
          g.lineTo(x + TILE_SIZE - taperR * 0.4, y + TILE_SIZE - 6);
          g.lineTo(x + TILE_SIZE - taperR - 2, y + TILE_SIZE + jag2 * 0.45);
          g.lineTo(x + TILE_SIZE * 0.7, y + TILE_SIZE + jag1);
          g.lineTo(x + TILE_SIZE * 0.46, y + TILE_SIZE + 3);
          g.lineTo(x + TILE_SIZE * 0.24, y + TILE_SIZE + jag2);
          g.lineTo(x + taperL + 2, y + TILE_SIZE + 2);
          g.closePath();
          g.fill();
          g.stroke();

          // Subtle chisel bevel highlight along stone overhang belly
          g.strokeStyle = style.sideRim;
          g.lineWidth = 1;
          g.beginPath();
          g.moveTo(x + taperL + 4, y + TILE_SIZE - 1);
          g.lineTo(x + TILE_SIZE - taperR - 4, y + TILE_SIZE - 1);
          g.stroke();

          // Hanging roots, vines, or suspended masonry rubble shard
          if (h > 0.60) {
            const len = 14 + (h - 0.6) * 56;
            g.strokeStyle =
              style.trimStyle === "moss"
                ? "rgba(74, 222, 128, 0.58)"
                : style.trimStyle === "sand"
                  ? "rgba(180, 145, 96, 0.42)"
                  : "rgba(120, 96, 72, 0.52)";
            g.lineWidth = 1.7;
            g.beginPath();
            g.moveTo(x + 12 + h * 14, y + TILE_SIZE + 3);
            g.quadraticCurveTo(x + 15 + h * 14, y + TILE_SIZE + len * 0.55, x + 13 + h * 14, y + TILE_SIZE + len);
            g.stroke();
          }
          g.restore();
        }

        if (!solidT) {
          this.drawTopSurfaceTrim(g, x, y, solidL, solidR, h, style, 0, col, r);
          // Crumbled non-blocking stone bricks & weathered pebbles scattered along ledges
          if (h > 0.76 && solidL && solidR) {
            g.save();
            g.fillStyle = style.topCapShadow;
            g.fillRect(x + 8 + h2 * 14, y - 3.5, 9, 4);
            g.fillStyle = style.topCapMain;
            g.fillRect(x + 9 + h2 * 14, y - 4, 7.5, 3);
            g.fillStyle = style.topCapHighlight;
            g.fillRect(x + 9 + h2 * 14, y - 4, 7.5, 1.1);
            // Tiny companion rubble pebble
            g.fillStyle = style.topCapMain;
            g.beginPath();
            g.ellipse(x + 22 + h2 * 8, y - 1.5, 3.2, 1.8, 0.2, 0, Math.PI * 2);
            g.fill();
            g.restore();
          }
        }
      }
    }

    // -----------------------------------------------------------------------
    // PASS 3: VARIED ORGANIC ONE-WAY PLATFORMS ('=') WITH TAPERED ROCKY UNDERSIDES
    // Mixes sculpted ruined stone slabs, stepped temple ledges, and suspended chain bridges!
    // -----------------------------------------------------------------------
    const platImg = getImg(style.platformImg);
    for (let r = 0; r < ROOM_ROWS; r++) {
      let col = 0;
      while (col < room.cols) {
        if (engine.getTile(col, r) !== "=") {
          col++;
          continue;
        }
        const c0 = col;
        while (col < room.cols && engine.getTile(col, r) === "=") col++;
        const spanCols = col - c0;
        const spanW = spanCols * TILE_SIZE;
        const x = c0 * TILE_SIZE;
        const y = r * TILE_SIZE;
        const ph = hash2d(c0 * 3 + r, r * 7 + spanCols);
        const profile: "ruined_rock" | "stepped_slab" | "chain_bridge" =
          spanCols >= 4 && ph > 0.66
            ? "chain_bridge"
            : ph > 0.34
              ? "ruined_rock"
              : "stepped_slab";

        g.save();
        // 1. Tapered rocky underside / jagged stone belly beneath floating ledge (breaks flat rectangle beam!)
        if (profile === "ruined_rock") {
          const bellyDepth = Math.min(26, 13 + spanCols * 2.5);
          g.fillStyle = style.undersideFill;
          g.strokeStyle = "rgba(4, 6, 14, 0.9)";
          g.lineWidth = 1.6;
          g.beginPath();
          g.moveTo(x + 3, y + 8);
          g.lineTo(x + spanW - 3, y + 8);
          g.lineTo(x + spanW - 10, y + 14 + ph * 4);
          // Jagged stepped rocky bottom profile
          const segs = Math.max(3, spanCols + 1);
          for (let s = segs - 1; s >= 1; s--) {
            const u = s / segs;
            const arch = Math.sin(u * Math.PI);
            const jag = (hash2d(c0 + s * 5, r + 11) - 0.3) * 8;
            g.lineTo(x + u * spanW, y + 10 + arch * bellyDepth + jag);
          }
          g.lineTo(x + 10, y + 14 + (1 - ph) * 4);
          g.closePath();
          g.fill();
          g.stroke();

          // Hanging rubble stone chips & carved underside fissure
          g.strokeStyle = style.sideRim;
          g.lineWidth = 1.1;
          g.beginPath();
          g.moveTo(x + 14, y + 13);
          g.quadraticCurveTo(x + spanW * 0.5, y + 14 + bellyDepth * 0.65, x + spanW - 14, y + 13);
          g.stroke();
        } else if (profile === "stepped_slab") {
          // Double-tiered ancient stepped stone corbel with carved temple teeth
          g.fillStyle = style.undersideFill;
          g.strokeStyle = "rgba(4, 6, 14, 0.88)";
          g.lineWidth = 1.5;
          g.beginPath();
          g.moveTo(x + 2, y + 8);
          g.lineTo(x + spanW - 2, y + 8);
          g.lineTo(x + spanW - 6, y + 16);
          g.lineTo(x + spanW - 14, y + 16);
          g.lineTo(x + spanW - 18, y + 23);
          g.lineTo(x + 18, y + 23);
          g.lineTo(x + 14, y + 16);
          g.lineTo(x + 6, y + 16);
          g.closePath();
          g.fill();
          g.stroke();

          // Carved architectural dentils along the stepped frieze
          g.fillStyle = style.sideRim;
          for (let dx = x + 22; dx < x + spanW - 24; dx += 18) {
            g.fillRect(dx, y + 16, 8, 4);
          }
        } else {
          // Suspended rope/chain bridge under-sling with draped chain links
          g.strokeStyle = "rgba(12, 16, 28, 0.85)";
          g.lineWidth = 3.2;
          g.beginPath();
          g.moveTo(x + 8, y + 11);
          g.quadraticCurveTo(x + spanW * 0.5, y + 27, x + spanW - 8, y + 11);
          g.stroke();
          g.strokeStyle = style.trimAccent;
          g.globalAlpha = 0.55;
          g.lineWidth = 1.4;
          g.setLineDash([4, 4]);
          g.beginPath();
          g.moveTo(x + 8, y + 11);
          g.quadraticCurveTo(x + spanW * 0.5, y + 26, x + spanW - 8, y + 11);
          g.stroke();
          g.setLineDash([]);
          g.globalAlpha = 1;
        }

        // 2. Painterly biome platform deck over sculpted underside
        if (platImg) {
          const natW = platImg.naturalWidth;
          const natH = platImg.naturalHeight;
          const drawH = Math.min(34, Math.max(20, Math.round((natH / natW) * 140)));
          const capSrc = Math.floor(natW * 0.22);
          const capDraw = Math.min(Math.floor(spanW * 0.35), Math.round(drawH * 0.95));
          const midSrc = natW - capSrc * 2;
          const midDraw = Math.max(0, spanW - capDraw * 2);
          const dy = y - 4;

          g.shadowColor = "rgba(0, 0, 0, 0.55)";
          g.shadowBlur = 7;
          g.shadowOffsetY = 3;
          g.drawImage(platImg, 0, 0, capSrc, natH, x - 2, dy, capDraw + 2, drawH);
          if (midDraw > 0) {
            g.drawImage(platImg, capSrc, 0, midSrc, natH, x + capDraw - 1, dy, midDraw + 2, drawH);
          }
          g.drawImage(platImg, natW - capSrc, 0, capSrc, natH, x + spanW - capDraw, dy, capDraw + 2, drawH);
          g.shadowBlur = 0;
        } else {
          g.fillStyle = style.topCapMain;
          g.fillRect(x, y, spanW, 12);
          g.fillStyle = style.topCapHighlight;
          g.fillRect(x, y, spanW, 3);
        }

        // 3. Organic top rim accent (crumbled brick / drifted sand / marigold petal on platform edge)
        if (ph > 0.45) {
          const bx = x + 10 + ph * Math.max(8, spanW - 28);
          g.fillStyle = style.topCapMain;
          g.fillRect(bx, y - 3, 8, 3.5);
          g.fillStyle = style.topCapHighlight;
          g.fillRect(bx, y - 3, 8, 1.2);
        }
        g.restore();
      }
    }

    // -----------------------------------------------------------------------
    // PASS 4: HAND-CRAFTED OBSIDIAN / BASALT / BRONZE SPIKES ('^')
    // -----------------------------------------------------------------------
    const spikeImg = getImg(style.spikeImg);
    for (let r = 0; r < ROOM_ROWS; r++) {
      for (let col = 0; col < room.cols; col++) {
        if (engine.getTile(col, r) !== "^") continue;
        const x = col * TILE_SIZE;
        const y = r * TILE_SIZE;
        if (spikeImg) {
          g.save();
          g.shadowColor = style.trimStyle === "bronze" ? "rgba(251, 191, 36, 0.38)" : "rgba(226, 232, 240, 0.35)";
          g.shadowBlur = 6;
          g.drawImage(spikeImg, x - 4, y + 2, TILE_SIZE + 8, TILE_SIZE + 2);
          g.restore();
        } else {
          g.fillStyle = "#1e293b";
          g.fillRect(x, y + 18, TILE_SIZE, 22);
        }
      }
    }

    this.roomCache = c;
    return c;
  }

  /**
   * Seamless auto-tiled solid terrain + ornate biome platforms + hand-crafted spikes.
   * Baked into a per-room offscreen canvas cache for locked 60 FPS on mobile!
   */
  public drawTerrainAndProps(
    ctx: CanvasRenderingContext2D,
    engine: MetroidvaniaEngine,
    biome: BiomeId,
    time: number,
    getImg: (s: string) => HTMLImageElement | null,
    camX = 0,
    camY = 0,
    viewW = 0,
    viewH = 0
  ) {
    const room = engine.getRoom();
    const style = BIOME_LEVEL_STYLE[biome];
    const hasRadar = engine.hasPerk("secret_radar");
    const assetMask =
      (getImg(style.surfaceImg) ? 1 : 0) |
      (getImg(style.platformImg) ? 2 : 0) |
      (getImg(style.spikeImg) ? 4 : 0) |
      (getImg("/assets/level/fg_pillar.png") ? 8 : 0);
    const cacheKey = `${room.id}|${biome}|${engine.progress.brokenTiles.length}|${assetMask}`;

    if (typeof document !== "undefined") {
      if (!this.roomCache || this.roomCacheKey !== cacheKey) {
        this.bakeStaticRoomLayer(engine, biome, getImg);
        this.roomCacheKey = cacheKey;
      }
      if (this.roomCache) {
        if (viewW > 0 && viewH > 0) {
          const sx = Math.max(0, Math.floor(camX) - 2);
          const sy = Math.max(0, Math.floor(camY) - 2);
          const sw = Math.min(this.roomCache.width - sx, Math.ceil(viewW) + 4);
          const sh = Math.min(this.roomCache.height - sy, Math.ceil(viewH) + 4);
          if (sw > 0 && sh > 0) {
            ctx.drawImage(this.roomCache, sx, sy, sw, sh, sx, sy, sw, sh);
          }
        } else {
          ctx.drawImage(this.roomCache, 0, 0);
        }
      }
    }

    // Dynamic shimmering crack fissures on Breakable Secret Walls ('B') & Sun-Slam Floors ('C')
    for (let r = 0; r < ROOM_ROWS; r++) {
      for (let c = 0; c < room.cols; c++) {
        const ch = engine.getTile(c, r);
        if (ch !== "B" && ch !== "C") continue;
        const x = c * TILE_SIZE;
        const y = r * TILE_SIZE;
        if (ch === "B") {
          ctx.save();
          ctx.strokeStyle = hasRadar ? "#fde047" : "rgba(251, 191, 36, 0.85)";
          ctx.lineWidth = hasRadar ? 2.6 : 2.0;
          ctx.beginPath();
          ctx.moveTo(x + 7, y + 4);
          ctx.lineTo(x + 21, y + 17);
          ctx.lineTo(x + 13, y + 34);
          ctx.moveTo(x + 21, y + 17);
          ctx.lineTo(x + 35, y + 26);
          ctx.stroke();
          if (hasRadar) {
            ctx.fillStyle = `rgba(253, 224, 71, ${0.15 + 0.12 * Math.sin(time * 5)})`;
            ctx.fillRect(x, y, TILE_SIZE, TILE_SIZE);
          }
          ctx.restore();
        } else {
          ctx.save();
          ctx.fillStyle = `rgba(245, 158, 11, ${0.18 + 0.12 * Math.sin(time * 6)})`;
          ctx.fillRect(x, y, TILE_SIZE, TILE_SIZE);
          ctx.strokeStyle = "#fde047";
          ctx.lineWidth = 2.2;
          ctx.beginPath();
          ctx.moveTo(x + 4, y + 9);
          ctx.lineTo(x + 19, y + 22);
          ctx.lineTo(x + 36, y + 11);
          ctx.stroke();
          ctx.restore();
        }
      }
    }
  }

  private drawTopSurfaceTrim(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    solidL: boolean,
    solidR: boolean,
    h: number,
    style: BiomeSurfacePalette,
    time: number,
    c: number,
    r: number
  ) {
    ctx.save();
    const lipL = solidL ? 0 : -2;
    const lipR = solidR ? 0 : 2;
    const lipH = 9 + Math.floor(h * 3);

    // 1. Cast shadow directly beneath overhanging stone cap
    ctx.fillStyle = "rgba(4, 6, 12, 0.58)";
    ctx.fillRect(x + lipL, y + lipH - 1, TILE_SIZE - lipL + lipR, 5);

    // 2. Sculpted overhanging capstone slab (continuous, organic bevel blended with underlying stone grain)
    ctx.globalAlpha = 0.78;
    ctx.fillStyle = style.topCapMain;
    ctx.beginPath();
    ctx.moveTo(x + lipL, y);
    ctx.lineTo(x + TILE_SIZE + lipR, y);
    ctx.lineTo(x + TILE_SIZE + lipR, y + lipH - 2);
    // Subtle uneven carved bottom lip
    ctx.lineTo(x + TILE_SIZE * 0.65, y + lipH + (h > 0.5 ? 2 : 0));
    ctx.lineTo(x + TILE_SIZE * 0.3, y + lipH - 1);
    ctx.lineTo(x + lipL, y + lipH - 2);
    ctx.closePath();
    ctx.fill();

    // 3. Crisp top rim highlight + dark ink top silhouette line
    ctx.globalAlpha = 0.85;
    ctx.fillStyle = style.topCapHighlight;
    ctx.fillRect(x + lipL, y, TILE_SIZE - lipL + lipR, 2.2);
    ctx.globalAlpha = 1;
    ctx.fillStyle = "rgba(5, 7, 14, 0.82)";
    ctx.fillRect(x + lipL, y - 1, TILE_SIZE - lipL + lipR, 1.3);

    // Subtle single flagstone joint nick (irregular spacing, NOT every tile!)
    if (h > 0.42) {
      const jx = x + 10 + Math.floor(h * 20);
      ctx.strokeStyle = style.topCapShadow;
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(jx, y + 1);
      ctx.lineTo(jx + (h > 0.7 ? 2 : -1), y + lipH - 1);
      ctx.stroke();
    }

    // 4. Biome-specific organic top trim accents
    if (style.trimStyle === "marigold") {
      // Scattered bright orange cempasuchil marigold petals & tiny moss tufts
      if (h > 0.35) {
        ctx.fillStyle = "#f97316";
        ctx.beginPath();
        ctx.ellipse(x + 8 + h * 18, y + 1.5, 3.2, 1.6, h * 2, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = "#fbbf24";
        ctx.beginPath();
        ctx.ellipse(x + 14 + h * 14, y + 0.5, 2.2, 1.2, -h, 0, Math.PI * 2);
        ctx.fill();
      }
      if (h < 0.28) {
        ctx.fillStyle = "#3f6212";
        ctx.fillRect(x + 6 + h * 40, y + 2, 9, 4);
      }
    } else if (style.trimStyle === "moss") {
      // Thick overhanging Tikal jungle moss tufts & tiny glowing teal lichen
      ctx.fillStyle = "#3f6212";
      ctx.beginPath();
      ctx.arc(x + 12 + h * 14, y + 4, 7 + h * 4, 0, Math.PI);
      ctx.fill();
      if (h > 0.55) {
        ctx.fillStyle = "#2dd4bf";
        ctx.globalAlpha = 0.65 + 0.25 * Math.sin(time * 3 + c);
        ctx.beginPath();
        ctx.arc(x + 20 + h * 10, y + 1, 2.4, 0, Math.PI * 2);
        ctx.fill();
      }
    } else if (style.trimStyle === "granite") {
      // Dry golden savanna grass blades tucked into granite coping
      if (h > 0.45) {
        const sway = Math.sin(time * 2.4 + c * 0.9) * 2.2;
        ctx.strokeStyle = "#ca8a04";
        ctx.lineWidth = 1.6;
        const gx = x + 8 + h * 22;
        ctx.beginPath();
        ctx.moveTo(gx, y);
        ctx.quadraticCurveTo(gx + sway, y - 6, gx - 2 + sway, y - 10);
        ctx.moveTo(gx + 3, y);
        ctx.quadraticCurveTo(gx + 5 + sway, y - 7, gx + 6 + sway, y - 12);
        ctx.stroke();
      }
    } else if (style.trimStyle === "sand") {
      // Drifted golden desert sand crests resting along Meroe ledges
      ctx.fillStyle = "#e7c17a";
      ctx.beginPath();
      ctx.moveTo(x, y + 2);
      ctx.quadraticCurveTo(x + TILE_SIZE * 0.5, y - 2.5 - h * 2.5, x + TILE_SIZE, y + 2);
      ctx.closePath();
      ctx.fill();
    } else if (style.trimStyle === "bronze") {
      // Cast-bronze riveted cornice trim along Benin walls
      ctx.fillStyle = "#b45309";
      ctx.fillRect(x, y + 5, TILE_SIZE, 2.5);
      ctx.fillStyle = "#fde047";
      ctx.fillRect(x + 10, y + 5.5, 2.5, 1.8);
      ctx.fillRect(x + 28, y + 5.5, 2.5, 1.8);
    } else if (style.trimStyle === "tuff") {
      // Lalibela subtle starlight gold runes / dust specks on carved red tuff
      if (h > 0.52) {
        ctx.fillStyle = "rgba(253, 224, 71, 0.7)";
        ctx.beginPath();
        ctx.arc(x + 12 + h * 18, y + 1, 1.8, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.restore();
  }
}

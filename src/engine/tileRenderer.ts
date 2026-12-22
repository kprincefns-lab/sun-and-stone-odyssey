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
   * Renders subtle darkened mid-ground architectural anchors (pillars, arches, hanging chains/vines)
   * behind elevated one-way platforms so they feel physically integrated into ancient temple ruins.
   */
  public drawPlatformAnchors(
    ctx: CanvasRenderingContext2D,
    engine: MetroidvaniaEngine,
    biome: BiomeId,
    time: number,
    getImg: (s: string) => HTMLImageElement | null
  ) {
    const room = engine.getRoom();
    const style = BIOME_LEVEL_STYLE[biome];
    const pillarImg = getImg("/assets/level/fg_pillar.png");

    for (let r = 1; r < ROOM_ROWS - 1; r++) {
      let c = 0;
      while (c < room.cols) {
        if (engine.getTile(c, r) !== "=") {
          c++;
          continue;
        }
        const c0 = c;
        while (c < room.cols && engine.getTile(c, r) === "=") c++;
        const c1 = c - 1;
        const spanCols = c1 - c0 + 1;
        const xLeft = c0 * TILE_SIZE;
        const xRight = (c1 + 1) * TILE_SIZE;
        const yTop = r * TILE_SIZE;

        // Check distance to solid ground below left/right ends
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
            // Draw darkened background support stone column resting on the floor below
            const colH = (groundRow - r) * TILE_SIZE;
            ctx.save();
            ctx.globalAlpha = 0.44;
            if (pillarImg) {
              const colW = 28;
              const segH = Math.min(colH, 68);
              for (let yy = yTop + 6; yy < groundRow * TILE_SIZE; yy += segH - 4) {
                const drawH = Math.min(segH, groundRow * TILE_SIZE - yy + 4);
                ctx.drawImage(pillarImg, ax - colW / 2, yy, colW, drawH);
              }
            } else {
              ctx.fillStyle = style.undersideFill;
              ctx.fillRect(ax - 10, yTop + 6, 20, colH - 6);
            }
            // Subtle dark ambient shadow wash so it stays strictly behind gameplay silhouettes
            ctx.fillStyle = "rgba(6, 9, 18, 0.48)";
            ctx.fillRect(ax - 14, yTop + 6, 28, colH - 6);
            ctx.restore();
          } else {
            // Suspended over chasm or high canopy: draw wrought-iron chain or hanging vine to ceiling
            ctx.save();
            ctx.strokeStyle =
              style.anchorStyle === "vine_pillar"
                ? "rgba(45, 92, 58, 0.65)"
                : "rgba(100, 116, 139, 0.48)";
            ctx.lineWidth = style.anchorStyle === "vine_pillar" ? 3 : 2.2;
            ctx.setLineDash(style.anchorStyle === "vine_pillar" ? [] : [5, 3]);
            const sway = Math.sin(time * 1.4 + ac * 0.7) * 2.5;
            ctx.beginPath();
            ctx.moveTo(ax, 0);
            ctx.quadraticCurveTo(ax + sway, yTop * 0.5, ax, yTop + 4);
            ctx.stroke();
            ctx.restore();
          }
        }

        // Subtle arched lintel shadow beneath wide bridges (>= 4 tiles)
        if (spanCols >= 4) {
          ctx.save();
          ctx.strokeStyle = "rgba(10, 12, 20, 0.45)";
          ctx.lineWidth = 4;
          ctx.beginPath();
          ctx.moveTo(xLeft + 16, yTop + 26);
          ctx.quadraticCurveTo((xLeft + xRight) / 2, yTop + 6, xRight - 16, yTop + 26);
          ctx.stroke();
          ctx.restore();
        }
      }
    }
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

    // Subtle deep-earth vertical darkening inside solid masses for Silksong depth
    g.clip();
    const depthGrad = g.createLinearGradient(0, 0, 0, worldH);
    depthGrad.addColorStop(0, "rgba(6, 9, 18, 0.14)");
    depthGrad.addColorStop(0.82, "rgba(6, 9, 18, 0.10)");
    depthGrad.addColorStop(1, "rgba(4, 6, 12, 0.55)");
    g.fillStyle = depthGrad;
    g.fillRect(0, 0, worldW, worldH);
    g.restore();

    // -----------------------------------------------------------------------
    // PASS 2: 4-BIT / 8-BIT AUTO-TILED OUTER EDGES, TOP-CAP TRIM & CRAGGY UNDERSIDES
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

        if (!solidL) {
          g.fillStyle = "rgba(5, 7, 14, 0.72)";
          g.fillRect(x, y, 3.5, TILE_SIZE);
          g.fillStyle = style.sideRim;
          g.fillRect(x + 3.5, y, 2.5, TILE_SIZE);
        }

        if (!solidR) {
          g.fillStyle = "rgba(5, 7, 14, 0.72)";
          g.fillRect(x + TILE_SIZE - 3.5, y, 3.5, TILE_SIZE);
          g.fillStyle = style.sideRim;
          g.fillRect(x + TILE_SIZE - 6, y, 2.5, TILE_SIZE);
        }

        if (!solidB) {
          g.save();
          g.fillStyle = style.undersideFill;
          g.strokeStyle = "rgba(5, 7, 14, 0.85)";
          g.lineWidth = 1.6;
          const jag1 = 5 + Math.floor(h * 7);
          const jag2 = 4 + Math.floor(hash2d(col + 7, r + 3) * 8);
          g.beginPath();
          g.moveTo(x - (solidL ? 0 : 1), y + TILE_SIZE - 5);
          g.lineTo(x + TILE_SIZE + (solidR ? 0 : 1), y + TILE_SIZE - 5);
          g.lineTo(x + TILE_SIZE - 3, y + TILE_SIZE + jag2 * 0.4);
          g.lineTo(x + TILE_SIZE * 0.68, y + TILE_SIZE + jag1);
          g.lineTo(x + TILE_SIZE * 0.42, y + TILE_SIZE + 2);
          g.lineTo(x + TILE_SIZE * 0.2, y + TILE_SIZE + jag2);
          g.lineTo(x + 2, y + TILE_SIZE + 2);
          g.closePath();
          g.fill();
          g.stroke();

          if (h > 0.64) {
            const len = 14 + (h - 0.64) * 58;
            g.strokeStyle =
              style.trimStyle === "moss" ? "rgba(74, 222, 128, 0.55)" : "rgba(120, 96, 72, 0.52)";
            g.lineWidth = 1.8;
            g.beginPath();
            g.moveTo(x + 14 + h * 12, y + TILE_SIZE + 2);
            g.quadraticCurveTo(x + 16 + h * 12, y + TILE_SIZE + len * 0.6, x + 15 + h * 12, y + TILE_SIZE + len);
            g.stroke();
          }
          g.restore();
        }

        if (!solidT) {
          this.drawTopSurfaceTrim(g, x, y, solidL, solidR, h, style, 0, col, r);
        }
      }
    }

    // -----------------------------------------------------------------------
    // PASS 3: ORNATE BIOME ONE-WAY PLATFORMS ('=') AS MERGED ARCHITECTURAL SPANS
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
        const spanW = (col - c0) * TILE_SIZE;
        const x = c0 * TILE_SIZE;
        const y = r * TILE_SIZE;

        if (platImg) {
          const natW = platImg.naturalWidth;
          const natH = platImg.naturalHeight;
          const drawH = Math.min(46, Math.max(24, Math.round((natH / natW) * 155)));
          const capSrc = Math.floor(natW * 0.22);
          const capDraw = Math.min(Math.floor(spanW * 0.35), Math.round(drawH * 0.95));
          const midSrc = natW - capSrc * 2;
          const midDraw = Math.max(0, spanW - capDraw * 2);
          const dy = y - 5;

          g.save();
          g.shadowColor = "rgba(0, 0, 0, 0.55)";
          g.shadowBlur = 8;
          g.shadowOffsetY = 4;
          g.drawImage(platImg, 0, 0, capSrc, natH, x - 3, dy, capDraw + 3, drawH);
          if (midDraw > 0) {
            g.drawImage(platImg, capSrc, 0, midSrc, natH, x + capDraw - 1, dy, midDraw + 2, drawH);
          }
          g.drawImage(platImg, natW - capSrc, 0, capSrc, natH, x + spanW - capDraw, dy, capDraw + 3, drawH);
          g.restore();
        } else {
          g.fillStyle = style.topCapMain;
          g.fillRect(x, y, spanW, 12);
          g.fillStyle = style.topCapHighlight;
          g.fillRect(x, y, spanW, 3);
        }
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
      (getImg(style.spikeImg) ? 4 : 0);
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

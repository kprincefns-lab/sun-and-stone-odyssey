import { BIOMES, ROOM_ROWS, TILE_SIZE, WORLD_ROOMS } from "@/data/worldMap";
import { ARTIFACTS } from "@/data/artifactsLore";
import { AFFIX_META, RARITY_COLORS, WEAPONS } from "@/data/weapons";
import { soundEngine } from "./audio";
import { SilksongAtmosphere } from "./atmosphere";
import { CapeClothChain, P1_CAPE_STYLE, P2_CAPE_STYLE } from "./clothPhysics";
import {
  drawImpactStarbursts,
  drawRingBursts,
  drawSprintWindStreaks,
  drawTaperedSlashVfx,
} from "./combatVfx";
import {
  drawEnemyCutoutRig,
  getAllEnemyRigImageUrls,
  renderBossTelegraphSheet as drawBossTelegraphSheet,
  type EnemyRigRuntime,
} from "./enemyRigs";
import { createNeutralPose, sampleAnimationPose, type AnimState } from "./playerAnimations";
import {
  HeroRigInstance,
  drawCutoutSkeleton,
  getAllRigImageUrls,
  getWeaponAnimStyle,
  solveSkeletonFK,
} from "./skeletonRig";
import { findVerticalShaftSpan } from "./roomTransition";
import type { MetroidvaniaEngine } from "./simulation";
import { SeamlessTileRenderer, getAllLevelArtUrls } from "./tileRenderer";
import type { EnemyState, PlayerState, SlashArc } from "./types";

export class MetroidvaniaRenderer {
  private images = new Map<string, HTMLImageElement>();
  private time = 0;
  private tileRenderer = new SeamlessTileRenderer();
  private atmosphere = new SilksongAtmosphere();
  private rigs: [HeroRigInstance, HeroRigInstance] = [
    new HeroRigInstance("p1"),
    new HeroRigInstance("p2"),
  ];
  private enemyRuntimes = new Map<string, EnemyRigRuntime>();
  private bgCache = new Map<string, HTMLCanvasElement>();

  private getBakedBackground(
    biomeId: string,
    bgImg: HTMLImageElement,
    drawW: number,
    drawH: number
  ): HTMLCanvasElement | null {
    if (typeof document === "undefined") return null;
    const w = Math.max(1, Math.round(drawW));
    const h = Math.max(1, Math.round(drawH));
    const key = `${biomeId}|${w}x${h}`;
    const existing = this.bgCache.get(key);
    if (existing) return existing;
    if (this.bgCache.size > 6) this.bgCache.clear();
    const c = document.createElement("canvas");
    c.width = w;
    c.height = h;
    const g = c.getContext("2d", { alpha: false });
    if (g) {
      g.drawImage(bgImg, 0, 0, w, h);
      // 15-25% biome-tinted Silksong atmospheric depth-fog wash baked directly behind playable terrain (0ms per-frame!)
      const hazeByBiome: Record<string, [string, string, string]> = {
        meroe: [
          "rgba(24, 22, 72, 0.34)", // deep indigo starlight mist at zenith
          "rgba(54, 48, 138, 0.28)", // luminous indigo horizon haze pushing Nubian pyramids into atmospheric distance!
          "rgba(14, 14, 42, 0.56)", // dark indigo anchor mist
        ],
        tenochtitlan: [
          "rgba(96, 42, 14, 0.24)",
          "rgba(166, 86, 26, 0.22)",
          "rgba(20, 13, 10, 0.52)",
        ],
        tikal: [
          "rgba(9, 48, 46, 0.30)",
          "rgba(18, 92, 82, 0.26)",
          "rgba(6, 22, 22, 0.54)",
        ],
        zimbabwe: [
          "rgba(82, 56, 22, 0.24)",
          "rgba(136, 94, 32, 0.22)",
          "rgba(20, 16, 12, 0.52)",
        ],
        benin: [
          "rgba(20, 28, 52, 0.32)",
          "rgba(38, 52, 82, 0.28)",
          "rgba(12, 16, 32, 0.56)",
        ],
        lalibela: [
          "rgba(68, 20, 28, 0.28)",
          "rgba(112, 36, 40, 0.24)",
          "rgba(20, 9, 14, 0.54)",
        ],
      };
      const [h0, h1, h2] = hazeByBiome[biomeId] ?? [
        "rgba(7, 9, 18, 0.28)",
        "rgba(7, 9, 18, 0.20)",
        "rgba(7, 9, 18, 0.52)",
      ];
      const grad = g.createLinearGradient(0, 0, 0, h);
      grad.addColorStop(0, h0);
      grad.addColorStop(0.55, h1);
      grad.addColorStop(1, h2);
      g.fillStyle = grad;
      g.fillRect(0, 0, w, h);
    }
    this.bgCache.set(key, c);
    return c;
  }

  constructor() {
    if (typeof window !== "undefined") {
      this.preloadAll();
    }
  }

  private getImg(src: string): HTMLImageElement | null {
    let img = this.images.get(src);
    if (!img && typeof window !== "undefined") {
      img = new Image();
      img.src = src;
      this.images.set(src, img);
    }
    if (img && img.complete && img.naturalWidth > 0) return img;
    return null;
  }

  private preloadAll() {
    const urls: string[] = [
      "/assets/hero_p1_aztec.png",
      "/assets/hero_p2_african.png",
      "/assets/prop_chest.png",
      "/assets/prop_shrine.png",
      "/assets/prop_tablet.png",
      "/assets/prop_grapple.png",
      ...getAllRigImageUrls(),
      ...getAllEnemyRigImageUrls(),
      ...getAllLevelArtUrls(),
      ...Object.values(BIOMES).map((b) => b.bgImage),
      ...ARTIFACTS.map((a) => a.icon),
    ];
    for (const u of urls) this.getImg(u);
  }

  public render(
    ctx: CanvasRenderingContext2D,
    canvasW: number,
    canvasH: number,
    engine: MetroidvaniaEngine,
    localPlayerId: 1 | 2,
    dt: number
  ) {
    this.time += dt;
    const room = engine.getRoom();
    const activeBiomeId = engine.getActiveBiome();
    const biome = BIOMES[activeBiomeId];
    const worldW = room.cols * TILE_SIZE;
    const worldH = ROOM_ROWS * TILE_SIZE;

    // Virtual zoom so 844x390 landscape phones show crisp characters & wide action space
    const targetViewH = 440;
    const scale = Math.max(0.72, Math.min(1.85, canvasH / targetViewH));
    const viewW = canvasW / scale;
    const viewH = canvasH / scale;

    // Smooth camera tracking with look-ahead, boss framing & symmetrical 1v1 Duel framing
    const focusP = engine.players[localPlayerId - 1].active
      ? engine.players[localPlayerId - 1]
      : engine.players[0];
    const otherP = engine.players[localPlayerId === 1 ? 1 : 0];
    const activeBoss = engine.enemies.find((e) => e.isBoss && !e.dead);

    let targetCamX = focusP.x + focusP.facing * 65 - viewW * 0.5;
    let targetCamY = focusP.y - 52 - viewH * 0.54;

    if (engine.pvpMode === "duel" && otherP.active) {
      targetCamX = (focusP.x + otherP.x) * 0.5 - viewW * 0.5;
      targetCamY = Math.min(worldH - viewH, (focusP.y + otherP.y) * 0.5 - viewH * 0.58);
    } else if (activeBoss) {
      targetCamX = (focusP.x * 0.6 + activeBoss.x * 0.4) - viewW * 0.5;
      targetCamY = Math.min(worldH - viewH, focusP.y - viewH * 0.62);
    } else if (otherP.active && Math.hypot(otherP.x - focusP.x, otherP.y - focusP.y) < viewW * 0.62) {
      targetCamX = (focusP.x * 0.65 + otherP.x * 0.35) - viewW * 0.5;
    }

    targetCamX = Math.max(0, Math.min(Math.max(0, worldW - viewW), targetCamX));
    targetCamY = Math.max(0, Math.min(Math.max(0, worldH - viewH), targetCamY));

    engine.cameraX += (targetCamX - engine.cameraX) * Math.min(1, dt * 8);
    engine.cameraY += (targetCamY - engine.cameraY) * Math.min(1, dt * 8);

    // Camera micro-shake + 4px directional combo-finisher punch
    let shakeX = engine.cameraPunchX;
    let shakeY = engine.cameraPunchY;
    if (engine.shakeTimer > 0) {
      shakeX += (Math.random() - 0.5) * 2 * engine.shakeIntensity;
      shakeY += (Math.random() - 0.5) * 2 * engine.shakeIntensity;
    }

    // 1. Draw Painterly Parallax Background (1 single pre-scaled opaque blit!)
    const bgImg = this.getImg(biome.bgImage);
    if (bgImg) {
      const parallaxRatio = 0.22;
      const bgScale = Math.max((canvasW * 1.18) / bgImg.width, (canvasH * 1.12) / bgImg.height);
      const drawW = Math.round(bgImg.width * bgScale);
      const drawH = Math.round(bgImg.height * bgScale);
      const maxShiftX = Math.max(0, drawW - canvasW);
      const normX = worldW > viewW ? engine.cameraX / (worldW - viewW) : 0.5;
      const bx = Math.round(-normX * maxShiftX * parallaxRatio - (drawW - canvasW) * 0.35);
      const by = Math.round(-(drawH - canvasH) * 0.45);
      const bakedBg = this.getBakedBackground(activeBiomeId, bgImg, drawW, drawH);
      if (bakedBg) {
        const sx = Math.max(0, -bx);
        const sy = Math.max(0, -by);
        const sw = Math.min(bakedBg.width - sx, canvasW);
        const sh = Math.min(bakedBg.height - sy, canvasH);
        ctx.drawImage(bakedBg, sx, sy, sw, sh, Math.max(0, bx), Math.max(0, by), sw, sh);
      } else {
        ctx.drawImage(bgImg, bx, by, drawW, drawH);
      }
    } else {
      ctx.fillStyle = "#0b0d17";
      ctx.fillRect(0, 0, canvasW, canvasH);
    }

    // 1b. Silksong Atmospheric Depth Separation: 15-25% biome-tinted depth-fog wash + slow 0.45x distant motes
    // strictly BEHIND playable terrain so distant monuments recede and foreground stones/heroes pop!
    this.atmosphere.drawAtmosphericDepthHaze(ctx, canvasW, canvasH, engine.cameraX, activeBiomeId);

    // Benin storm occasional lightning glint
    if (biome.particleStyle === "storm" && Math.sin(this.time * 2.1) > 0.975) {
      ctx.fillStyle = "rgba(186, 230, 253, 0.16)";
      ctx.fillRect(0, 0, canvasW, canvasH);
    }

    // Update interactive bending foliage, destructible pots & biome particles
    this.atmosphere.update(engine, Math.max(dt, 1 / 120), (px, py) => {
      engine.spawnBurst(px, py, "#d97706", 12);
      soundEngine.playSfx("pot_break", 0.58);
    });

    // 2. Enter World Camera Transform
    const camX = Math.round(engine.cameraX + shakeX);
    const camY = Math.round(engine.cameraY + shakeY);
    ctx.save();
    ctx.scale(scale, scale);
    ctx.translate(-camX, -camY);

    // 2b. Soft diagonal sunbeams / god-rays behind architecture
    this.atmosphere.drawGodRays(ctx, engine, activeBiomeId, this.time);

    // 3a. Darkened mid-ground architectural anchors (pillars, arches, chains) behind elevated platforms
    this.tileRenderer.drawPlatformAnchors(ctx, engine, activeBiomeId, this.time, (s) => this.getImg(s));

    // 3b. Seamless auto-tiled organic terrain + ornate biome platforms + hand-crafted spikes (viewport-cropped blit!)
    this.tileRenderer.drawTerrainAndProps(
      ctx,
      engine,
      activeBiomeId,
      this.time,
      (s) => this.getImg(s),
      camX,
      camY,
      viewW,
      viewH
    );

    // 4. Draw Exit Guides & Living Environmental Props (bending ferns/reeds, clay pots, wall torches, braziers, lanterns)
    this.drawExitMarkers(ctx, engine, biome.accentColor);
    this.atmosphere.drawInteractiveProps(ctx, this.time, (s) => this.getImg(s), activeBiomeId);

    // 5. Draw Interactive World Props (Shrine, Tablet, Chests, Grapple Rings, Relics, Artifacts, Drops)
    this.drawWorldProps(ctx, engine, focusP);

    // 6. Draw Enemies & Bosses (60 FPS Mobile Optimization: cull off-screen FK/cloth beyond 1.4x viewport width of either player)
    const activeIds = new Set<string>();
    const cullDist = viewW * 1.4;
    for (const e of engine.enemies) {
      if (e.dead) continue;
      activeIds.add(e.id);
      const nearP1 = focusP.active && Math.abs(e.x - focusP.x) <= cullDist;
      const nearP2 = otherP.active && Math.abs(e.x - otherP.x) <= cullDist;
      const inCamWindow = e.x >= engine.cameraX - viewW * 0.4 && e.x <= engine.cameraX + viewW * 1.4;
      if (!e.isBoss && !nearP1 && !nearP2 && !inCamWindow) continue;
      this.drawEnemy(ctx, e, dt);
    }
    if (this.enemyRuntimes.size > activeIds.size + 8) {
      for (const id of this.enemyRuntimes.keys()) {
        if (!activeIds.has(id)) this.enemyRuntimes.delete(id);
      }
    }

    // 7. Draw Players + Sprint Wind Streaks + Jump/Slam/Clash Ring Bursts
    drawRingBursts(ctx, engine.ringBursts);
    for (const p of engine.players) {
      if (p.active) this.drawPlayer(ctx, p, engine.players[1].active, dt);
    }
    drawSprintWindStreaks(ctx, engine.players, this.time);

    // 7b. Warm additive brazier/lantern light pools cast onto stone & heroes' capes + drifting petals/spores/rain
    this.atmosphere.drawWarmLightsAndParticles(ctx, this.time);

    // 8. Draw 3-Layer Tapered Slash VFX, Impact Starbursts, Projectiles & Particles
    drawTaperedSlashVfx(ctx, engine.slashArcs);
    drawImpactStarbursts(ctx, engine.impactStarbursts);
    this.drawProjectiles(ctx, engine);
    this.drawParticles(ctx, engine);
    this.drawPings(ctx, engine);
    this.drawFloatingTexts(ctx, engine);

    ctx.restore();

    // 9. Silksong Foreground Parallax Layer (1.22x camera speed, extreme top/bottom edges only)
    this.atmosphere.drawForegroundParallax(
      ctx,
      canvasW,
      canvasH,
      engine.cameraX,
      activeBiomeId,
      this.time,
      (s) => this.getImg(s)
    );

    // 10. Room transition flash
    if (engine.roomTransitionFlash > 0) {
      ctx.fillStyle = `rgba(10, 12, 22, ${engine.roomTransitionFlash * 2.8})`;
      ctx.fillRect(0, 0, canvasW, canvasH);
    }
  }

  private drawExitMarkers(
    ctx: CanvasRenderingContext2D,
    engine: MetroidvaniaEngine,
    accentColor: string
  ) {
    const room = engine.getRoom();
    const worldW = room.cols * TILE_SIZE;
    const worldH = ROOM_ROWS * TILE_SIZE;
    const pulse = 0.5 + 0.5 * Math.sin(this.time * 4.5);
    const drift = Math.sin(this.time * 5.2) * 5;

    ctx.save();
    for (const ex of room.exits) {
      const targetName = WORLD_ROOMS[ex.targetRoom]?.name ?? "Next Chamber";
      if (ex.dir === "right") {
        const g = ctx.createLinearGradient(worldW - 44, 0, worldW, 0);
        g.addColorStop(0, "rgba(251, 191, 36, 0)");
        g.addColorStop(1, accentColor);
        ctx.globalAlpha = 0.25 + pulse * 0.22;
        ctx.fillStyle = g;
        ctx.fillRect(worldW - 44, 10 * TILE_SIZE, 44, 4 * TILE_SIZE);

        ctx.globalAlpha = 0.85 + pulse * 0.15;
        ctx.fillStyle = "#fef08a";
        ctx.font = "bold 20px sans-serif";
        ctx.textAlign = "right";
        ctx.fillText("»", worldW - 10 + drift * 0.5, 12.2 * TILE_SIZE);
        ctx.font = "bold 9px sans-serif";
        ctx.fillStyle = "#fde68a";
        ctx.fillText(targetName.toUpperCase(), worldW - 12, 10.6 * TILE_SIZE);
      } else if (ex.dir === "left") {
        const g = ctx.createLinearGradient(0, 0, 44, 0);
        g.addColorStop(0, accentColor);
        g.addColorStop(1, "rgba(251, 191, 36, 0)");
        ctx.globalAlpha = 0.25 + pulse * 0.22;
        ctx.fillStyle = g;
        ctx.fillRect(0, 10 * TILE_SIZE, 44, 4 * TILE_SIZE);

        ctx.globalAlpha = 0.85 + pulse * 0.15;
        ctx.fillStyle = "#fef08a";
        ctx.font = "bold 20px sans-serif";
        ctx.textAlign = "left";
        ctx.fillText("«", 10 - drift * 0.5, 12.2 * TILE_SIZE);
        ctx.font = "bold 9px sans-serif";
        ctx.fillStyle = "#fde68a";
        ctx.fillText(targetName.toUpperCase(), 12, 10.6 * TILE_SIZE);
      } else if (ex.dir === "down") {
        const span = findVerticalShaftSpan(room, "down", ex.spawnX);
        const leftX = span.startCol * TILE_SIZE;
        const rightX = (span.endCol + 1) * TILE_SIZE;
        const g = ctx.createLinearGradient(0, worldH - 68, 0, worldH);
        g.addColorStop(0, "rgba(251, 191, 36, 0)");
        g.addColorStop(1, accentColor);
        ctx.globalAlpha = 0.24 + pulse * 0.16;
        ctx.fillStyle = g;
        ctx.fillRect(leftX, worldH - 68, span.widthPx, 68);

        // Carved glowing stone arch-pillars flanking the floor drop shaft
        ctx.globalAlpha = 0.85;
        ctx.fillStyle = "#1e1b18";
        ctx.fillRect(leftX - 8, worldH - 52, 8, 22);
        ctx.fillRect(rightX, worldH - 52, 8, 22);
        ctx.fillStyle = accentColor;
        ctx.fillRect(leftX - 6, worldH - 48, 4, 14);
        ctx.fillRect(rightX + 2, worldH - 48, 4, 14);

        ctx.globalAlpha = 0.92;
        ctx.fillStyle = "#fef08a";
        ctx.font = "bold 15px sans-serif";
        ctx.textAlign = "center";
        ctx.fillText("▼", span.centerX, worldH - 12 + drift * 0.4);
        ctx.font = "bold 9px sans-serif";
        ctx.fillStyle = "#fde68a";
        ctx.fillText(targetName.toUpperCase(), span.centerX, worldH - 28);
      } else if (ex.dir === "up") {
        const span = findVerticalShaftSpan(room, "up", ex.spawnX);
        const leftX = span.startCol * TILE_SIZE;
        const rightX = (span.endCol + 1) * TILE_SIZE;

        // Soft volumetric light shaft streaming downward from upper chamber!
        ctx.save();
        ctx.globalCompositeOperation = "lighter";
        const beamH = 190;
        const g = ctx.createLinearGradient(0, 0, 0, beamH);
        g.addColorStop(0, accentColor);
        g.addColorStop(0.55, "rgba(253, 224, 71, 0.10)");
        g.addColorStop(1, "rgba(253, 224, 71, 0)");
        ctx.globalAlpha = 0.26 + pulse * 0.14;
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.moveTo(leftX + 4, 0);
        ctx.lineTo(rightX - 4, 0);
        ctx.lineTo(rightX + 28, beamH);
        ctx.lineTo(leftX - 28, beamH);
        ctx.closePath();
        ctx.fill();

        // Upward-drifting luminous dust motes rising smoothly into the ceiling opening
        for (let m = 0; m < 8; m++) {
          const frac = (this.time * 0.42 + m * 0.125) % 1;
          const my = beamH * (1 - frac);
          const mx =
            leftX +
            14 +
            ((m * 37) % Math.max(20, span.widthPx - 28)) +
            Math.sin(this.time * 2.6 + m * 1.9) * 8;
          ctx.globalAlpha = Math.sin(frac * Math.PI) * 0.78;
          ctx.fillStyle = m % 2 === 0 ? "#fef08a" : accentColor;
          ctx.beginPath();
          ctx.arc(mx, my, 1.8 + (m % 3) * 0.7, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();

        // Glowing carved stone arch-markers framing left & right of ceiling opening
        ctx.globalAlpha = 0.9;
        ctx.fillStyle = "#1c1917";
        ctx.fillRect(leftX - 10, 0, 10, 34);
        ctx.fillRect(rightX, 0, 10, 34);
        ctx.fillStyle = accentColor;
        ctx.fillRect(leftX - 7, 6, 4, 22);
        ctx.fillRect(rightX + 3, 6, 4, 22);

        ctx.globalAlpha = 0.94;
        ctx.fillStyle = "#fef08a";
        ctx.font = "bold 16px sans-serif";
        ctx.textAlign = "center";
        ctx.fillText("▲", span.centerX, 24 - drift * 0.4);
        ctx.font = "bold 9px sans-serif";
        ctx.fillStyle = "#fde68a";
        ctx.fillText(targetName.toUpperCase(), span.centerX, 40);
      }
    }
    ctx.restore();
  }

  private drawWorldProps(
    ctx: CanvasRenderingContext2D,
    engine: MetroidvaniaEngine,
    focusP: PlayerState
  ) {
    const room = engine.getRoom();

    // 1. Solar Ley-Gate Shrine
    if (room.shrine) {
      const s = room.shrine;
      const pulse = 0.5 + 0.5 * Math.sin(this.time * 3.2);
      const grad = ctx.createRadialGradient(s.x, s.y - 44, 6, s.x, s.y - 44, 64 + pulse * 14);
      grad.addColorStop(0, "rgba(251, 191, 36, 0.45)");
      grad.addColorStop(1, "rgba(251, 191, 36, 0)");
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(s.x, s.y - 44, 78, 0, Math.PI * 2);
      ctx.fill();

      const img = this.getImg("/assets/prop_shrine.png");
      if (img) ctx.drawImage(img, s.x - 42, s.y - 84, 84, 84);
    }

    // 2. Carved Lore Tablet
    {
      const lt = room.loreTablet;
      const read = engine.progress.discoveredLore.includes(lt.loreId);
      const pulse = 0.5 + 0.5 * Math.sin(this.time * 3.8);
      if (!read) {
        const grad = ctx.createRadialGradient(lt.x, lt.y - 34, 4, lt.x, lt.y - 34, 46);
        grad.addColorStop(0, `rgba(45, 212, 191, ${0.32 + pulse * 0.2})`);
        grad.addColorStop(1, "rgba(45, 212, 191, 0)");
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(lt.x, lt.y - 34, 46, 0, Math.PI * 2);
        ctx.fill();
      }
      const img = this.getImg("/assets/prop_tablet.png");
      if (img) ctx.drawImage(img, lt.x - 32, lt.y - 64, 64, 64);
    }

    // 3. Weapon Chests
    for (const ch of room.chests) {
      const opened = engine.progress.openedChests.includes(ch.id);
      if (!opened) {
        const col = RARITY_COLORS[ch.rarity];
        ctx.save();
        ctx.globalAlpha = 0.22 + 0.14 * Math.sin(this.time * 4.5);
        ctx.fillStyle = col;
        ctx.fillRect(ch.x - 16, ch.y - 86, 32, 86);
        ctx.restore();
      }
      const img = this.getImg("/assets/prop_chest.png");
      if (img) {
        ctx.save();
        if (opened) ctx.globalAlpha = 0.45;
        ctx.drawImage(img, ch.x - 30, ch.y - 54, 60, 54);
        ctx.restore();
      }
    }

    // 4. Grapple Serpent Rings
    const grappleRange = engine.progress.unlockedRelics.includes("grapple") ? 380 : 210;
    const grImg = this.getImg("/assets/prop_grapple.png");
    for (const gr of room.grappleRings) {
      const inRange = Math.hypot(gr.x - focusP.x, gr.y - (focusP.y - 28)) <= grappleRange;
      if (inRange) {
        ctx.save();
        ctx.strokeStyle = "#fde047";
        ctx.lineWidth = 2;
        ctx.setLineDash([4, 4]);
        ctx.beginPath();
        ctx.arc(gr.x, gr.y, 24 + Math.sin(this.time * 7) * 3, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }
      if (grImg) ctx.drawImage(grImg, gr.x - 20, gr.y - 20, 40, 40);
    }

    // 5. Traversal Relic Pedestal
    if (room.relicPedestal && !engine.progress.unlockedRelics.includes(room.relicPedestal.relic)) {
      const rp = room.relicPedestal;
      const bob = Math.sin(this.time * 4) * 6;
      const grad = ctx.createRadialGradient(rp.x, rp.y - 34 + bob, 4, rp.x, rp.y - 34 + bob, 52);
      grad.addColorStop(0, "rgba(45, 212, 191, 0.65)");
      grad.addColorStop(1, "rgba(45, 212, 191, 0)");
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(rp.x, rp.y - 34 + bob, 52, 0, Math.PI * 2);
      ctx.fill();

      ctx.save();
      ctx.strokeStyle = "#2dd4bf";
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(rp.x, rp.y - 34 + bob, 18, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = "#fde047";
      ctx.font = "bold 11px sans-serif";
      ctx.textAlign = "center";
      ctx.fillText(rp.name.toUpperCase(), rp.x, rp.y - 60 + bob);
      ctx.restore();
    }

    // 6. Collectible Historical Artifacts
    for (const artRef of room.artifacts) {
      if (engine.progress.collectedArtifacts.includes(artRef.artifactId)) continue;
      const def = ARTIFACTS.find((a) => a.id === artRef.artifactId);
      if (!def) continue;
      const bob = Math.sin(this.time * 3.6) * 5;
      const grad = ctx.createRadialGradient(artRef.x, artRef.y - 30 + bob, 4, artRef.x, artRef.y - 30 + bob, 48);
      grad.addColorStop(0, "rgba(253, 224, 71, 0.58)");
      grad.addColorStop(1, "rgba(253, 224, 71, 0)");
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(artRef.x, artRef.y - 30 + bob, 48, 0, Math.PI * 2);
      ctx.fill();

      const img = this.getImg(def.icon);
      if (img) ctx.drawImage(img, artRef.x - 24, artRef.y - 54 + bob, 48, 48);
    }

    // 7. Dropped Co-op Weapons
    for (const d of engine.drops) {
      const w = WEAPONS[d.weaponId];
      const bob = Math.sin(d.bobPhase) * 4;
      const col = RARITY_COLORS[d.rarity];
      ctx.save();
      ctx.fillStyle = col;
      ctx.shadowColor = col;
      ctx.shadowBlur = 12;
      ctx.beginPath();
      ctx.arc(d.x, d.y + bob, 11, 0, Math.PI * 2);
      ctx.fill();
      ctx.shadowBlur = 0;
      ctx.fillStyle = "#f8fafc";
      ctx.font = "bold 10px sans-serif";
      ctx.textAlign = "center";
      ctx.fillText(w?.name ?? "Weapon", d.x, d.y - 18 + bob);
      ctx.restore();
    }
  }

  private drawPlayer(ctx: CanvasRenderingContext2D, p: PlayerState, isCoop: boolean, dt: number) {
    const rigId = p.id === 1 ? "p1" : "p2";
    const rig = this.rigs[p.id - 1];
    const weaponId = p.activeWeaponDisplay || p.primary.id;
    const isDashingOrGrappling = p.dashTimer > 0 || p.grappleActive;

    // Update smooth pose blending + 6-node Verlet cape physics
    const solved = rig.update({
      animState: p.animState ?? "IDLE",
      animProgress: p.animProgress ?? 0,
      weaponId,
      worldX: p.x,
      worldY: p.y,
      vx: p.vx,
      vy: p.vy,
      facing: p.facing,
      onGround: p.onGround,
      dashingOrGrappling: isDashingOrGrappling,
      isSprinting: p.isSprinting,
      isSliding: p.isSliding,
      jumpPhase: p.jumpPhase,
      aimAngle: p.aimAngle ?? 0,
      dt: Math.max(dt, 1 / 120),
    });

    // Grapple tether line anchored cleanly to outstretched front hand bone!
    if (p.grappleActive) {
      ctx.save();
      ctx.strokeStyle = "#fde047";
      ctx.lineWidth = 3;
      ctx.shadowColor = "#f59e0b";
      ctx.shadowBlur = 10;
      ctx.beginPath();
      ctx.moveTo(solved.handFX, solved.handFY);
      ctx.lineTo(p.grappleTargetX, p.grappleTargetY);
      ctx.stroke();
      ctx.restore();
    }

    // Articulated skeletal Dash / Grapple afterimages
    for (const af of p.afterimages) {
      const ghostPose = sampleAnimationPose(
        p.grappleActive ? "GRAPPLE_ZIP" : "DASH",
        this.time,
        0,
        getWeaponAnimStyle(af.weaponId ?? weaponId)
      );
      const ghostSolved = solveSkeletonFK(rigId, af.x, af.y, af.facing, ghostPose);
      drawCutoutSkeleton(ctx, rigId, ghostSolved, af.facing, af.weaponId ?? weaponId, (s) => this.getImg(s), {
        alpha: Math.max(0, af.alpha * 0.45),
        dashing: true,
      });
    }

    // Soft two-layer Silksong ground contact shadow (wider when sliding low, fades subtly when airborne)
    ctx.save();
    const shScale = p.onGround ? 1.0 : 0.72;
    ctx.fillStyle = "rgba(0, 0, 0, 0.24)";
    ctx.beginPath();
    ctx.ellipse(p.x, p.y - 1, (p.isSliding ? 31 : 24) * shScale, 6.5 * shScale, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "rgba(0, 0, 0, 0.50)";
    ctx.beginPath();
    ctx.ellipse(p.x, p.y - 1, (p.isSliding ? 21 : 14) * shScale, 3.8 * shScale, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    // Parry shield halo
    if (p.parryTimer > 0) {
      ctx.save();
      ctx.strokeStyle = "#fde047";
      ctx.lineWidth = 3.5;
      ctx.shadowColor = "#fbbf24";
      ctx.shadowBlur = 14;
      ctx.beginPath();
      ctx.arc(
        p.x + p.facing * 14,
        p.y - 32,
        32,
        p.facing === 1 ? -1.1 : Math.PI - 1.1,
        p.facing === 1 ? 1.1 : Math.PI + 1.1
      );
      ctx.stroke();
      ctx.restore();
    }

    // Draw full articulated cutout skeletal character + Verlet flowing cape + socketed weapon
    let heroAlpha = 1;
    if (p.invulnTimer > 0 && Math.floor(this.time * 22) % 2 === 0 && p.dashTimer <= 0) {
      heroAlpha = 0.55;
    }
    if (p.downed) heroAlpha = 0.72;

    drawCutoutSkeleton(ctx, rigId, solved, p.facing, weaponId, (s) => this.getImg(s), {
      cape: rig.cape,
      capeStyle: rig.capeStyle,
      dashing: isDashingOrGrappling || p.isSliding,
      alpha: heroAlpha,
      hurtFlash: p.hurtFlash > 0,
    });

    // Orbiting golden stun stars above Perfect-Parried PvP opponent!
    if (p.pvpStaggerTimer > 0) {
      ctx.save();
      ctx.fillStyle = "#fde047";
      ctx.shadowColor = "#f59e0b";
      ctx.shadowBlur = 8;
      for (let s = 0; s < 3; s++) {
        const ang = this.time * 7 + (s * Math.PI * 2) / 3;
        const sx = p.x + Math.cos(ang) * 18;
        const sy = p.y - 68 + Math.sin(ang) * 5;
        ctx.beginPath();
        ctx.arc(sx, sy, 3.2, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    // Co-op / PvP P1/P2 marker tag & Revive ring
    if (isCoop) {
      ctx.save();
      const tagColor = p.id === 1 ? "#2dd4bf" : "#fbbf24";
      const tagY = p.isSliding ? p.y - 54 : p.y - 86;
      ctx.fillStyle = "rgba(10, 14, 24, 0.78)";
      ctx.fillRect(p.x - 16, tagY, 32, 14);
      ctx.strokeStyle = tagColor;
      ctx.lineWidth = 1;
      ctx.strokeRect(p.x - 16, tagY, 32, 14);
      ctx.fillStyle = tagColor;
      ctx.font = "bold 9px sans-serif";
      ctx.textAlign = "center";
      ctx.fillText(p.id === 1 ? "P1" : "P2", p.x, tagY + 10);
      ctx.restore();
    }

    if (p.downed) {
      ctx.save();
      ctx.strokeStyle = "rgba(248, 113, 113, 0.4)";
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(p.x, p.y - 34, 26, 0, Math.PI * 2);
      ctx.stroke();

      ctx.strokeStyle = "#4ade80";
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(p.x, p.y - 34, 26, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * p.reviveProgress);
      ctx.stroke();

      ctx.fillStyle = "#fca5a5";
      ctx.font = "bold 10px sans-serif";
      ctx.textAlign = "center";
      ctx.fillText("REVIVE", p.x, p.y - 64);
      ctx.restore();
    }
  }

  /**
   * Renders a high-contrast 2-row x 8-pose animation contact sheet directly with our live
   * Canvas2D FK skeleton & Verlet cape engine (used by Playwright visual QA to produce qa/rig_animations_sheet.png).
   */
  public renderAnimationContactSheet(targetCanvas: HTMLCanvasElement) {
    const poses: Array<{ state: AnimState; label: string; progress: number; vx: number; vy: number; dash?: boolean }> = [
      { state: "IDLE", label: "IDLE", progress: 0, vx: 0, vy: 0 },
      { state: "RUN", label: "RUN", progress: 0, vx: 315, vy: 0 },
      { state: "JUMP_RISE", label: "JUMP_RISE", progress: 0, vx: 180, vy: -480 },
      { state: "DASH", label: "DASH", progress: 0, vx: 760, vy: 0, dash: true },
      { state: "COMBO_1", label: "COMBO_1", progress: 0.42, vx: 120, vy: 0 },
      { state: "COMBO_2", label: "COMBO_2", progress: 0.44, vx: 110, vy: -80 },
      { state: "COMBO_3", label: "COMBO_3", progress: 0.6, vx: 170, vy: 120 },
      { state: "AERIAL_POGO", label: "AERIAL_POGO", progress: 0.42, vx: 90, vy: 220 },
    ];

    const cellW = 190;
    const cellH = 210;
    const W = cellW * poses.length;
    const H = cellH * 2 + 44;
    targetCanvas.width = W;
    targetCanvas.height = H;
    const ctx = targetCanvas.getContext("2d");
    if (!ctx) return;

    ctx.fillStyle = "#0e1220";
    ctx.fillRect(0, 0, W, H);

    ctx.fillStyle = "#fde047";
    ctx.font = "900 18px sans-serif";
    ctx.textAlign = "left";
    ctx.fillText(
      "SUN & STONE — 2D HIERARCHICAL CUTOUT SKELETAL RIG, 3-HIT COMBOS & VERLET CAPE PHYSICS SHEET",
      18,
      28
    );

    const heroRows: Array<{ rigId: "p1" | "p2"; weaponId: string; title: string; style: typeof P1_CAPE_STYLE }> = [
      { rigId: "p1", weaponId: "macuahuitl", title: "P1 AZTEC (MACUAHUITL)", style: P1_CAPE_STYLE },
      { rigId: "p2", weaponId: "zulu_iklwa", title: "P2 AFRICAN (ZULU IKLWA + SHIELD)", style: P2_CAPE_STYLE },
    ];

    heroRows.forEach((hr, rowIdx) => {
      const yTop = 44 + rowIdx * cellH;
      poses.forEach((ps, colIdx) => {
        const x0 = colIdx * cellW;
        ctx.fillStyle = (rowIdx + colIdx) % 2 === 0 ? "#13192b" : "#171e33";
        ctx.fillRect(x0 + 2, yTop + 2, cellW - 4, cellH - 4);
        ctx.strokeStyle = "rgba(251, 191, 36, 0.25)";
        ctx.lineWidth = 1;
        ctx.strokeRect(x0 + 2, yTop + 2, cellW - 4, cellH - 4);

        const groundY = yTop + cellH - 36;
        ctx.strokeStyle = "rgba(251, 191, 36, 0.55)";
        ctx.beginPath();
        ctx.moveTo(x0 + 14, groundY);
        ctx.lineTo(x0 + cellW - 14, groundY);
        ctx.stroke();

        // Render scaled up 1.95x for crystal-clear limb/socket inspection!
        const scale = 1.95;
        const rootX = x0 + cellW * 0.52;
        const rootY = ps.state === "JUMP_RISE" || ps.state === "AERIAL_POGO" ? groundY - 24 : groundY;
        const pose = sampleAnimationPose(
          ps.state,
          ps.state === "RUN" ? 0.14 : 0.4,
          ps.progress,
          getWeaponAnimStyle(hr.weaponId)
        );
        const solved = solveSkeletonFK(hr.rigId, rootX / scale, rootY / scale, 1, pose);

        // Warm up Verlet cape chain for 18 frames so it trails naturally for each velocity state
        const cape = new CapeClothChain();
        cape.reset(solved.capeX, solved.capeY, 1);
        for (let k = 0; k < 18; k++) {
          cape.update(solved.capeX, solved.capeY, ps.vx, ps.vy, 1, !!ps.dash, 1 / 60);
        }

        ctx.save();
        ctx.scale(scale, scale);
        drawCutoutSkeleton(ctx, hr.rigId, solved, 1, hr.weaponId, (s) => this.getImg(s), {
          cape,
          capeStyle: hr.style,
          dashing: !!ps.dash,
        });
        ctx.restore();

        // Combo slash smear preview on combat cells
        if (ps.state.startsWith("COMBO_") || ps.state === "AERIAL_POGO") {
          ctx.save();
          ctx.strokeStyle = ps.state === "COMBO_3" ? "#fde047" : hr.rigId === "p1" ? "#2dd4bf" : "#fb923c";
          ctx.shadowColor = ctx.strokeStyle;
          ctx.shadowBlur = 10;
          ctx.lineWidth = 4;
          ctx.beginPath();
          if (ps.state === "AERIAL_POGO") {
            ctx.arc(rootX, rootY - 6, 44, 0.35, Math.PI - 0.35);
          } else if (ps.state === "COMBO_2") {
            ctx.arc(rootX + 8, rootY - 58, 52, -1.65, 0.25);
          } else {
            ctx.arc(rootX + 10, rootY - 52, 54, -1.0, 0.85);
          }
          ctx.stroke();
          ctx.restore();
        }

        ctx.fillStyle = "#e2e8f0";
        ctx.font = "bold 11px sans-serif";
        ctx.textAlign = "center";
        ctx.fillText(ps.label, x0 + cellW / 2, yTop + cellH - 12);
        if (colIdx === 0) {
          ctx.fillStyle = hr.rigId === "p1" ? "#2dd4bf" : "#fbbf24";
          ctx.font = "bold 10px sans-serif";
          ctx.textAlign = "left";
          ctx.fillText(hr.title, x0 + 10, yTop + 18);
        }
      });
    });
  }

  /**
   * Renders the multi-boss 4-phase telegraphed attack QA sheet (WINDUP ! glints vs ACTIVE_STRIKE snaps).
   */
  public renderBossTelegraphSheet(targetCanvas: HTMLCanvasElement) {
    drawBossTelegraphSheet(targetCanvas, (s) => this.getImg(s));
  }

  private drawEnemy(ctx: CanvasRenderingContext2D, e: EnemyState, dt: number) {
    let rt = this.enemyRuntimes.get(e.id);
    if (!rt) {
      rt = {
        blendedPose: createNeutralPose(),
        prevPose: createNeutralPose(),
        lastPhase: e.animPhase ?? "IDLE",
        blendTimer: 1,
      };
      this.enemyRuntimes.set(e.id, rt);
    }

    drawEnemyCutoutRig(ctx, e, rt, Math.max(dt, 1 / 120), (s) => this.getImg(s));

    const hover = e.floating ? Math.sin(e.animTime * 3.5) * 7 : 0;

    // Non-boss compact HP bar & elemental status pills
    if (!e.isBoss && e.hp < e.maxHp) {
      const bw = 42;
      ctx.fillStyle = "rgba(0,0,0,0.72)";
      ctx.fillRect(e.x - bw / 2, e.y - e.h - 14 + hover, bw, 5);
      ctx.fillStyle = "#f43f5e";
      ctx.fillRect(e.x - bw / 2, e.y - e.h - 14 + hover, bw * Math.max(0, e.hp / e.maxHp), 5);
    }

    if (e.statuses.length > 0) {
      let ox = e.x - (e.statuses.length * 16) / 2;
      for (const st of e.statuses) {
        const meta = AFFIX_META[st.affix];
        ctx.fillStyle = meta.color;
        ctx.beginPath();
        ctx.arc(ox + 7, e.y - e.h - 24 + hover, 5, 0, Math.PI * 2);
        ctx.fill();
        ox += 16;
      }
    }
  }

  /**
   * Renders the 2x5 Polished Motion & Multi-Layer Slash VFX Verification Sheet against
   * the Silksong Tenochtitlan backdrop (used by Playwright to generate qa/polished_motion_vfx_sheet.png).
   */
  public renderPolishedMotionVfxSheet(targetCanvas: HTMLCanvasElement) {
    type CellSpec = {
      label: string;
      sub: string;
      state: AnimState;
      progress: number;
      vx: number;
      vy: number;
      isSprinting?: boolean;
      jumpPhase?: string;
      liftY?: number;
      comboSlash?: 1 | 2 | 3;
      ring?: "launch" | "double_jump" | "slam_crack";
      heelDust?: boolean;
      dualLandDust?: boolean;
      windStreaks?: boolean;
    };

    const cells: CellSpec[] = [
      { label: "WALK (GEAR 1)", sub: "8 deg upright jog", state: "WALK", progress: 0, vx: 170, vy: 0 },
      {
        label: "FULL SPRINT (1.35x)",
        sub: "28 deg lean + horiz cape",
        state: "SPRINT",
        progress: 0,
        vx: 360,
        vy: 0,
        isSprinting: true,
        heelDust: true,
        windStreaks: true,
      },
      {
        label: "JUMP LAUNCH",
        sub: "1.16x stretch + dust ring",
        state: "JUMP_LAUNCH",
        progress: 0.6,
        vx: 160,
        vy: -560,
        jumpPhase: "launch",
        liftY: 22,
        ring: "launch",
      },
      {
        label: "JUMP APEX TUCK",
        sub: "weightless mid-air coil",
        state: "JUMP_APEX",
        progress: 0,
        vx: 140,
        vy: 0,
        jumpPhase: "apex",
        liftY: 30,
      },
      {
        label: "FALL FAST",
        sub: "arms wide + overhead cape",
        state: "FALL_FAST",
        progress: 0,
        vx: 120,
        vy: 480,
        jumpPhase: "fall",
        liftY: 24,
      },
      {
        label: "LAND SQUASH",
        sub: "1.18x W / 0.82x H + dust",
        state: "LAND_SQUASH",
        progress: 0.35,
        vx: 40,
        vy: 0,
        jumpPhase: "land",
        dualLandDust: true,
      },
      {
        label: "DOUBLE-JUMP FLIP",
        sub: "360 somersault + wind ring",
        state: "DOUBLE_JUMP_FLIP",
        progress: 0.36,
        vx: 190,
        vy: -420,
        jumpPhase: "flip",
        liftY: 32,
        ring: "double_jump",
      },
      {
        label: "COMBO 1 CLEAVE",
        sub: "3-layer tapered crescent",
        state: "COMBO_1",
        progress: 0.42,
        vx: 220,
        vy: 0,
        comboSlash: 1,
      },
      {
        label: "COMBO 2 UPPERCUT",
        sub: "reverse upward sweep",
        state: "COMBO_2",
        progress: 0.44,
        vx: 200,
        vy: -60,
        comboSlash: 2,
      },
      {
        label: "COMBO 3 FINISHER",
        sub: "200 deg slam + shockwave",
        state: "COMBO_3",
        progress: 0.56,
        vx: 260,
        vy: 90,
        comboSlash: 3,
        ring: "slam_crack",
      },
    ];

    const cols = 5;
    const rows = 2;
    const cellW = 290;
    const cellH = 244;
    const W = cols * cellW;
    const H = rows * cellH + 46;
    targetCanvas.width = W;
    targetCanvas.height = H;
    const ctx = targetCanvas.getContext("2d");
    if (!ctx) return;

    ctx.fillStyle = "#0b0e19";
    ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = "#fde047";
    ctx.font = "900 17px sans-serif";
    ctx.textAlign = "left";
    ctx.fillText(
      "SUN & STONE — ANALOG SPRINT, EXAGGERATED JUMPING, MULTI-LAYER 3-HIT SLASH VFX & COMBO JUICE",
      18,
      30
    );

    const bgImg = this.getImg(BIOMES.tenochtitlan.bgImage);
    const surfImg = this.getImg("/assets/level/surface_tenochtitlan.jpg");

    cells.forEach((cell, idx) => {
      const c = idx % cols;
      const r = Math.floor(idx / cols);
      const x0 = c * cellW;
      const y0 = 46 + r * cellH;
      const groundY = y0 + cellH - 46;

      ctx.save();
      ctx.beginPath();
      ctx.rect(x0 + 3, y0 + 3, cellW - 6, cellH - 6);
      ctx.clip();

      // Draw actual Silksong Tenochtitlan sunset backdrop inside each cell for true contrast verification!
      if (bgImg) {
        ctx.drawImage(bgImg, x0 + 3 - c * 40, y0 + 3, cellW * 1.45, cellH);
        ctx.fillStyle = "rgba(8, 11, 22, 0.42)";
        ctx.fillRect(x0 + 3, y0 + 3, cellW - 6, cellH - 6);
      } else {
        ctx.fillStyle = "#141b2e";
        ctx.fillRect(x0 + 3, y0 + 3, cellW - 6, cellH - 6);
      }

      // Ground stone floor strip using seamless Tenochtitlan masonry texture
      if (surfImg) {
        ctx.drawImage(surfImg, x0 + 3, groundY, cellW - 6, 44);
      } else {
        ctx.fillStyle = "#3b2c20";
        ctx.fillRect(x0 + 3, groundY, cellW - 6, 44);
      }
      ctx.fillStyle = "#d6b37d";
      ctx.fillRect(x0 + 3, groundY, cellW - 6, 3);

      const scale = 1.85;
      const rootX = x0 + cellW * (cell.comboSlash ? 0.36 : 0.48);
      const rootY = groundY - (cell.liftY ?? 0);
      const wx = rootX / scale;
      const wy = rootY / scale;

      const pose = sampleAnimationPose(
        cell.state,
        cell.state === "SPRINT" ? 0.11 : cell.state === "WALK" ? 0.16 : 0.35,
        cell.progress,
        "cleave"
      );
      const solved = solveSkeletonFK("p1", wx, wy, 1, pose);

      // Warm up Verlet cape chain for 20 frames with exact sprint/apex/fall/combo physics
      const cape = new CapeClothChain();
      cape.reset(solved.capeX, solved.capeY, 1);
      for (let k = 0; k < 20; k++) {
        cape.update(solved.capeX, solved.capeY, cell.vx, cell.vy, 1, false, 1 / 60, {
          isSprinting: cell.isSprinting,
          jumpPhase: cell.jumpPhase,
          slashImpulse: cell.comboSlash ? (cell.comboSlash === 3 ? 1.6 : 1.0) : 0,
        });
      }

      ctx.save();
      ctx.scale(scale, scale);

      // Ring bursts (Jump Launch / Double-Jump Flip / Hit-3 Ground Shockwave Crack)
      if (cell.ring) {
        drawRingBursts(ctx, [
          {
            x: cell.ring === "slam_crack" ? wx + 36 : wx,
            y: cell.ring === "double_jump" ? wy + 8 : groundY / scale - 2,
            color:
              cell.ring === "double_jump"
                ? "#2dd4bf"
                : cell.ring === "slam_crack"
                  ? "#FF8C1A"
                  : "#e2e8f0",
            radius: 12,
            maxRadius: cell.ring === "slam_crack" ? 56 : 36,
            flatY: 0.32,
            timer: 0.14,
            maxTimer: 0.28,
            kind: cell.ring,
          },
        ]);
      }

      // Draw articulated hero + Verlet cape + Macuahuitl
      drawCutoutSkeleton(ctx, "p1", solved, 1, "macuahuitl", (s) => this.getImg(s), {
        cape,
        capeStyle: P1_CAPE_STYLE,
      });

      // Sprint wind-streak lines & heel dust bursts
      if (cell.windStreaks) {
        ctx.strokeStyle = "rgba(248, 250, 252, 0.58)";
        ctx.lineWidth = 1.4;
        for (let i = 0; i < 3; i++) {
          ctx.beginPath();
          ctx.moveTo(wx - 12 - i * 8, wy - 12 - i * 14);
          ctx.lineTo(wx - 36 - i * 10, wy - 12 - i * 14);
          ctx.stroke();
        }
      }
      if (cell.heelDust) {
        for (let k = 0; k < 5; k++) {
          ctx.fillStyle = k % 2 === 0 ? "#fde68a" : "#e2e8f0";
          ctx.globalAlpha = 0.8 - k * 0.12;
          ctx.beginPath();
          ctx.arc(wx - 14 - k * 5.5, wy - 3 - k * 2.4, 3.2 - k * 0.35, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.globalAlpha = 1;
      }
      if (cell.dualLandDust) {
        for (const side of [-1, 1]) {
          for (let k = 0; k < 4; k++) {
            ctx.fillStyle = "#e2e8f0";
            ctx.globalAlpha = 0.85 - k * 0.15;
            ctx.beginPath();
            ctx.arc(wx + side * (12 + k * 6), wy - 2 - k * 2, 3.5 - k * 0.4, 0, Math.PI * 2);
            ctx.fill();
          }
        }
        ctx.globalAlpha = 1;
      }

      // Multi-layer 3-layer tapered crescent slash VFX + impact starburst for COMBO 1/2/3!
      if (cell.comboSlash) {
        const previewArc: SlashArc = {
          x: wx,
          y: wy - 28,
          facing: 1,
          dir: cell.comboSlash === 2 ? "up" : "front",
          radius: cell.comboSlash === 3 ? 64 : 50,
          color: "#FF8C1A",
          glowColor: "#FFF8E7",
          timer: 0.17,
          maxTimer: 0.24,
          comboStep: cell.comboSlash,
          weaponId: "macuahuitl",
          weaponStyle: "cleave",
          isPogo: false,
        };
        drawTaperedSlashVfx(ctx, [previewArc]);
        drawImpactStarbursts(ctx, [
          {
            x: wx + (cell.comboSlash === 3 ? 44 : 38),
            y: wy - (cell.comboSlash === 2 ? 42 : cell.comboSlash === 3 ? 16 : 28),
            color: "#FF8C1A",
            coreColor: "#FFF8E7",
            radius: cell.comboSlash === 3 ? 22 : 16,
            rot: 0.35,
            timer: 0.09,
            maxTimer: 0.14,
          },
        ]);
      }

      ctx.restore();

      // Clean dark header & footer pills for crystal-clear cell labeling
      ctx.fillStyle = "rgba(8, 12, 24, 0.78)";
      ctx.fillRect(x0 + 3, y0 + 3, cellW - 6, 24);
      ctx.fillRect(x0 + 3, y0 + cellH - 25, cellW - 6, 22);
      ctx.fillStyle = cell.comboSlash ? "#FF8C1A" : "#fde047";
      ctx.font = "900 11px sans-serif";
      ctx.textAlign = "center";
      ctx.fillText(cell.label, x0 + cellW / 2, y0 + 19);
      ctx.fillStyle = "#cbd5e1";
      ctx.font = "bold 10px sans-serif";
      ctx.fillText(cell.sub, x0 + cellW / 2, y0 + cellH - 10);

      ctx.restore();
      ctx.strokeStyle = "rgba(251, 191, 36, 0.35)";
      ctx.lineWidth = 1.2;
      ctx.strokeRect(x0 + 3, y0 + 3, cellW - 6, cellH - 6);
    });
  }

  private drawProjectiles(ctx: CanvasRenderingContext2D, engine: MetroidvaniaEngine) {
    for (const pr of engine.projectiles) {
      ctx.save();
      ctx.translate(pr.x, pr.y);
      ctx.fillStyle = pr.color;
      ctx.shadowColor = pr.color;
      ctx.shadowBlur = 12;

      if (pr.boomerang || pr.ricochet) {
        ctx.rotate(this.time * 18);
        ctx.strokeStyle = pr.color;
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(0, 0, pr.radius, 0, Math.PI * 1.6);
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(-pr.radius, 0);
        ctx.lineTo(pr.radius, 0);
        ctx.stroke();
      } else {
        const ang = Math.atan2(pr.vy, pr.vx);
        ctx.rotate(ang);
        ctx.beginPath();
        ctx.ellipse(0, 0, pr.radius * 1.7, pr.radius * 0.6, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = "#ffffff";
        ctx.beginPath();
        ctx.ellipse(pr.radius * 0.4, 0, pr.radius * 0.8, pr.radius * 0.28, 0, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }
  }

  private drawParticles(ctx: CanvasRenderingContext2D, engine: MetroidvaniaEngine) {
    for (const pt of engine.particles) {
      ctx.save();
      ctx.globalAlpha = Math.max(0, pt.life / pt.maxLife);
      ctx.fillStyle = pt.color;
      if (pt.glow) {
        ctx.shadowColor = pt.color;
        ctx.shadowBlur = 8;
      }
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, pt.size, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }

  private drawPings(ctx: CanvasRenderingContext2D, engine: MetroidvaniaEngine) {
    for (const pg of engine.pings) {
      const alpha = Math.min(1, pg.timer);
      const bob = Math.sin(this.time * 6) * 4;
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.fillStyle = "rgba(15, 23, 42, 0.9)";
      ctx.strokeStyle = "#38bdf8";
      ctx.lineWidth = 1.8;
      const w = 86;
      ctx.beginPath();
      ctx.roundRect(pg.x - w / 2, pg.y - 16 + bob, w, 22, 10);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = "#e0f2fe";
      ctx.font = "bold 10px sans-serif";
      ctx.textAlign = "center";
      ctx.fillText(pg.label, pg.x, pg.y - 2 + bob);
      ctx.restore();
    }
  }

  private drawFloatingTexts(ctx: CanvasRenderingContext2D, engine: MetroidvaniaEngine) {
    for (const ft of engine.floatingTexts) {
      ctx.save();
      ctx.globalAlpha = Math.max(0, Math.min(1, ft.life / (ft.maxLife * 0.55)));
      ctx.font = `900 ${Math.round(14 * ft.scale)}px sans-serif`;
      ctx.textAlign = "center";
      ctx.lineWidth = 3;
      ctx.strokeStyle = "rgba(0,0,0,0.85)";
      ctx.strokeText(ft.text, ft.x, ft.y);
      ctx.fillStyle = ft.color;
      ctx.fillText(ft.text, ft.x, ft.y);
      ctx.restore();
    }
  }
}

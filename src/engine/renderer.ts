import { BIOMES, ROOM_ROWS, TILE_SIZE, type EnemyKind } from "@/data/worldMap";
import { ARTIFACTS } from "@/data/artifactsLore";
import { AFFIX_META, RARITY_COLORS, WEAPONS } from "@/data/weapons";
import { CapeClothChain, P1_CAPE_STYLE, P2_CAPE_STYLE } from "./clothPhysics";
import { sampleAnimationPose, type AnimState } from "./playerAnimations";
import {
  HeroRigInstance,
  drawCutoutSkeleton,
  getAllRigImageUrls,
  getWeaponAnimStyle,
  solveSkeletonFK,
} from "./skeletonRig";
import type { MetroidvaniaEngine } from "./simulation";
import type { EnemyState, PlayerState } from "./types";

interface AmbientMote {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  phase: number;
}

const ENEMY_SPRITE_MAP: Record<EnemyKind, string> = {
  jaguar_warrior: "/assets/enemy_jaguar.png",
  cenote_stalker: "/assets/enemy_cenote_stalker.png",
  granite_sentinel: "/assets/enemy_lion_colossus.png",
  bronze_leopard: "/assets/enemy_bronze_leopard.png",
  boss_jaguar: "/assets/enemy_jaguar.png",
  boss_serpent: "/assets/enemy_serpent.png",
  boss_lion: "/assets/enemy_lion_colossus.png",
  boss_leopard: "/assets/enemy_bronze_leopard.png",
  boss_eclipse: "/assets/boss_eclipse.png",
};

export class MetroidvaniaRenderer {
  private images = new Map<string, HTMLImageElement>();
  private motes: AmbientMote[] = [];
  private time = 0;
  private rigs: [HeroRigInstance, HeroRigInstance] = [
    new HeroRigInstance("p1"),
    new HeroRigInstance("p2"),
  ];

  constructor() {
    for (let i = 0; i < 42; i++) {
      this.motes.push({
        x: Math.random() * 1400,
        y: Math.random() * 680,
        vx: (Math.random() - 0.5) * 28,
        vy: -12 - Math.random() * 24,
        size: 1.5 + Math.random() * 3,
        phase: Math.random() * Math.PI * 2,
      });
    }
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
      ...Object.values(BIOMES).map((b) => b.bgImage),
      ...Object.values(BIOMES).map((b) => b.tileImage),
      ...new Set(Object.values(ENEMY_SPRITE_MAP)),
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
    const biome = BIOMES[room.biome];
    const worldW = room.cols * TILE_SIZE;
    const worldH = ROOM_ROWS * TILE_SIZE;

    // Virtual zoom so 844x390 landscape phones show crisp characters & wide action space
    const targetViewH = 440;
    const scale = Math.max(0.72, Math.min(1.85, canvasH / targetViewH));
    const viewW = canvasW / scale;
    const viewH = canvasH / scale;

    // Smooth camera tracking with look-ahead & boss framing
    const focusP = engine.players[localPlayerId - 1].active
      ? engine.players[localPlayerId - 1]
      : engine.players[0];
    const otherP = engine.players[localPlayerId === 1 ? 1 : 0];
    const activeBoss = engine.enemies.find((e) => e.isBoss && !e.dead);

    let targetCamX = focusP.x + focusP.facing * 65 - viewW * 0.5;
    let targetCamY = focusP.y - 52 - viewH * 0.54;

    if (activeBoss) {
      targetCamX = (focusP.x * 0.6 + activeBoss.x * 0.4) - viewW * 0.5;
      targetCamY = Math.min(worldH - viewH, focusP.y - viewH * 0.62);
    } else if (otherP.active && Math.hypot(otherP.x - focusP.x, otherP.y - focusP.y) < viewW * 0.62) {
      targetCamX = (focusP.x * 0.65 + otherP.x * 0.35) - viewW * 0.5;
    }

    targetCamX = Math.max(0, Math.min(Math.max(0, worldW - viewW), targetCamX));
    targetCamY = Math.max(0, Math.min(Math.max(0, worldH - viewH), targetCamY));

    engine.cameraX += (targetCamX - engine.cameraX) * Math.min(1, dt * 8);
    engine.cameraY += (targetCamY - engine.cameraY) * Math.min(1, dt * 8);

    // Camera micro-shake
    let shakeX = 0;
    let shakeY = 0;
    if (engine.shakeTimer > 0) {
      shakeX = (Math.random() - 0.5) * 2 * engine.shakeIntensity;
      shakeY = (Math.random() - 0.5) * 2 * engine.shakeIntensity;
    }

    // 1. Draw Parallax Background (Screen Space)
    ctx.save();
    ctx.fillStyle = "#0b0d17";
    ctx.fillRect(0, 0, canvasW, canvasH);

    const bgImg = this.getImg(biome.bgImage);
    if (bgImg) {
      const parallaxRatio = 0.22;
      const bgScale = Math.max((canvasW * 1.18) / bgImg.width, (canvasH * 1.12) / bgImg.height);
      const drawW = bgImg.width * bgScale;
      const drawH = bgImg.height * bgScale;
      const maxShiftX = Math.max(0, drawW - canvasW);
      const normX = worldW > viewW ? engine.cameraX / (worldW - viewW) : 0.5;
      const bx = -normX * maxShiftX * parallaxRatio - (drawW - canvasW) * 0.35;
      const by = -(drawH - canvasH) * 0.45;
      ctx.drawImage(bgImg, bx, by, drawW, drawH);

      // Subtle atmospheric scrim so foreground silhouettes pop with Dead Cells contrast
      const grad = ctx.createLinearGradient(0, 0, 0, canvasH);
      grad.addColorStop(0, "rgba(7, 9, 18, 0.30)");
      grad.addColorStop(0.55, "rgba(7, 9, 18, 0.22)");
      grad.addColorStop(1, "rgba(7, 9, 18, 0.55)");
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, canvasW, canvasH);
    }

    // Benin storm occasional lightning glint
    if (biome.particleStyle === "storm" && Math.sin(this.time * 2.1) > 0.975) {
      ctx.fillStyle = "rgba(186, 230, 253, 0.16)";
      ctx.fillRect(0, 0, canvasW, canvasH);
    }
    ctx.restore();

    // 2. Enter World Camera Transform
    ctx.save();
    ctx.scale(scale, scale);
    ctx.translate(-Math.round(engine.cameraX + shakeX), -Math.round(engine.cameraY + shakeY));

    // Ambient biome motes in world space
    this.drawAmbientMotes(ctx, biome.particleStyle, biome.particleColor, worldW, worldH, dt);

    // 3. Draw Tileset
    this.drawTiles(ctx, engine, biome.tileImage, biome.accentColor);

    // 4. Draw Exit Guides
    this.drawExitMarkers(ctx, engine, biome.accentColor);

    // 5. Draw Interactive World Props (Shrine, Tablet, Chests, Grapple Rings, Relics, Artifacts, Drops)
    this.drawWorldProps(ctx, engine, focusP);

    // 6. Draw Enemies & Bosses
    for (const e of engine.enemies) {
      if (!e.dead) this.drawEnemy(ctx, e);
    }

    // 7. Draw Players
    for (const p of engine.players) {
      if (p.active) this.drawPlayer(ctx, p, engine.players[1].active, dt);
    }

    // 8. Draw Slash Arcs, Projectiles & Particles
    this.drawSlashArcs(ctx, engine);
    this.drawProjectiles(ctx, engine);
    this.drawParticles(ctx, engine);
    this.drawPings(ctx, engine);
    this.drawFloatingTexts(ctx, engine);

    ctx.restore();

    // 9. Room transition flash
    if (engine.roomTransitionFlash > 0) {
      ctx.fillStyle = `rgba(10, 12, 22, ${engine.roomTransitionFlash * 2.8})`;
      ctx.fillRect(0, 0, canvasW, canvasH);
    }
  }

  private drawAmbientMotes(
    ctx: CanvasRenderingContext2D,
    style: string,
    color: string,
    worldW: number,
    worldH: number,
    dt: number
  ) {
    ctx.save();
    for (const m of this.motes) {
      m.phase += dt * 2.5;
      if (style === "storm") {
        m.x -= 160 * dt;
        m.y += 420 * dt;
      } else {
        m.x += (m.vx + Math.sin(m.phase) * 14) * dt;
        m.y += m.vy * dt;
      }
      if (m.x < 0) m.x += worldW;
      if (m.x > worldW) m.x -= worldW;
      if (m.y < 0) m.y += worldH;
      if (m.y > worldH) m.y -= worldH;

      const alpha = 0.25 + 0.45 * (0.5 + 0.5 * Math.sin(m.phase));
      ctx.globalAlpha = alpha;
      if (style === "storm") {
        ctx.strokeStyle = "rgba(186, 230, 253, 0.55)";
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.moveTo(m.x, m.y);
        ctx.lineTo(m.x - 5, m.y + 16);
        ctx.stroke();
      } else {
        ctx.fillStyle = color;
        ctx.beginPath();
        ctx.arc(m.x, m.y, m.size, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.restore();
  }

  private drawTiles(
    ctx: CanvasRenderingContext2D,
    engine: MetroidvaniaEngine,
    tileUrl: string,
    accentColor: string
  ) {
    const room = engine.getRoom();
    const tileImg = this.getImg(tileUrl);
    const hasRadar = engine.hasPerk("secret_radar");

    for (let r = 0; r < ROOM_ROWS; r++) {
      for (let c = 0; c < room.cols; c++) {
        const ch = engine.getTile(c, r);
        if (ch === ".") continue;
        const x = c * TILE_SIZE;
        const y = r * TILE_SIZE;

        if (ch === "#" || ch === "B" || ch === "C") {
          if (tileImg) {
            ctx.drawImage(tileImg, x, y, TILE_SIZE, TILE_SIZE);
          } else {
            ctx.fillStyle = "#334155";
            ctx.fillRect(x, y, TILE_SIZE, TILE_SIZE);
          }

          // Dark architectural bevel for crisp Dead Cells separation
          ctx.strokeStyle = "rgba(5, 7, 14, 0.72)";
          ctx.lineWidth = 1.5;
          ctx.strokeRect(x + 0.5, y + 0.5, TILE_SIZE - 1, TILE_SIZE - 1);

          // Top rim highlight if air above
          if (r > 0 && engine.getTile(c, r - 1) === ".") {
            ctx.fillStyle = accentColor;
            ctx.globalAlpha = 0.55;
            ctx.fillRect(x, y, TILE_SIZE, 3);
            ctx.globalAlpha = 1;
          }

          // Breakable secret wall ('B') cracks + shimmer
          if (ch === "B") {
            ctx.save();
            ctx.strokeStyle = hasRadar ? "#fde047" : "rgba(251, 191, 36, 0.7)";
            ctx.lineWidth = hasRadar ? 2.5 : 1.8;
            ctx.beginPath();
            ctx.moveTo(x + 8, y + 6);
            ctx.lineTo(x + 20, y + 18);
            ctx.lineTo(x + 14, y + 32);
            ctx.moveTo(x + 20, y + 18);
            ctx.lineTo(x + 33, y + 25);
            ctx.stroke();
            if (hasRadar) {
              ctx.fillStyle = `rgba(253, 224, 71, ${0.18 + 0.14 * Math.sin(this.time * 5)})`;
              ctx.fillRect(x, y, TILE_SIZE, TILE_SIZE);
            }
            ctx.restore();
          }

          // Cracked Sun-Slam floor ('C')
          if (ch === "C") {
            ctx.save();
            ctx.fillStyle = `rgba(245, 158, 11, ${0.22 + 0.15 * Math.sin(this.time * 6)})`;
            ctx.fillRect(x, y, TILE_SIZE, TILE_SIZE);
            ctx.strokeStyle = "#fde047";
            ctx.lineWidth = 2;
            ctx.beginPath();
            ctx.moveTo(x + 4, y + 10);
            ctx.lineTo(x + 19, y + 22);
            ctx.lineTo(x + 36, y + 12);
            ctx.stroke();
            ctx.restore();
          }
        } else if (ch === "=") {
          // Thin pass-through chinampa / timber / carved stone ledge
          ctx.fillStyle = "#1e293b";
          ctx.fillRect(x, y, TILE_SIZE, 11);
          ctx.fillStyle = accentColor;
          ctx.fillRect(x, y, TILE_SIZE, 3.5);
          ctx.strokeStyle = "rgba(0,0,0,0.75)";
          ctx.lineWidth = 1.5;
          ctx.strokeRect(x + 0.5, y + 0.5, TILE_SIZE - 1, 10);
        } else if (ch === "^") {
          // Razor obsidian/iron spikes (pogo-able!)
          ctx.save();
          ctx.fillStyle = "#0f172a";
          ctx.strokeStyle = "#e2e8f0";
          ctx.lineWidth = 1.4;
          for (let s = 0; s < 3; s++) {
            const sx = x + s * (TILE_SIZE / 3);
            const sw = TILE_SIZE / 3;
            ctx.beginPath();
            ctx.moveTo(sx + 1, y + TILE_SIZE);
            ctx.lineTo(sx + sw / 2, y + 14);
            ctx.lineTo(sx + sw - 1, y + TILE_SIZE);
            ctx.closePath();
            ctx.fill();
            ctx.stroke();
          }
          ctx.restore();
        }
      }
    }
  }

  private drawExitMarkers(
    ctx: CanvasRenderingContext2D,
    engine: MetroidvaniaEngine,
    accentColor: string
  ) {
    const room = engine.getRoom();
    const worldW = room.cols * TILE_SIZE;
    const pulse = 0.5 + 0.5 * Math.sin(this.time * 4);
    ctx.save();
    ctx.fillStyle = accentColor;
    ctx.globalAlpha = 0.35 + pulse * 0.35;
    for (const ex of room.exits) {
      if (ex.dir === "right") {
        ctx.fillRect(worldW - 10, 10 * TILE_SIZE, 10, 4 * TILE_SIZE);
      } else if (ex.dir === "left") {
        ctx.fillRect(0, 10 * TILE_SIZE, 10, 4 * TILE_SIZE);
      } else if (ex.dir === "down") {
        ctx.fillRect(ex.spawnX - 50, ROOM_ROWS * TILE_SIZE - 10, 100, 10);
      } else if (ex.dir === "up") {
        ctx.fillRect(ex.spawnX - 50, 0, 100, 10);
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

    // Ground contact shadow
    ctx.save();
    ctx.fillStyle = "rgba(0,0,0,0.42)";
    ctx.beginPath();
    ctx.ellipse(p.x, p.y - 1, 18, 5, 0, 0, Math.PI * 2);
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
      dashing: isDashingOrGrappling,
      alpha: heroAlpha,
      hurtFlash: p.hurtFlash > 0,
    });

    // Co-op P1/P2 marker tag & Revive ring
    if (isCoop) {
      ctx.save();
      const tagColor = p.id === 1 ? "#2dd4bf" : "#fbbf24";
      ctx.fillStyle = "rgba(10, 14, 24, 0.78)";
      ctx.fillRect(p.x - 16, p.y - 86, 32, 14);
      ctx.strokeStyle = tagColor;
      ctx.lineWidth = 1;
      ctx.strokeRect(p.x - 16, p.y - 86, 32, 14);
      ctx.fillStyle = tagColor;
      ctx.font = "bold 9px sans-serif";
      ctx.textAlign = "center";
      ctx.fillText(p.id === 1 ? "P1" : "P2", p.x, p.y - 76);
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

  private drawEnemy(ctx: CanvasRenderingContext2D, e: EnemyState) {
    const img = this.getImg(ENEMY_SPRITE_MAP[e.kind]);
    const spriteSize = e.isBoss ? 124 : 84;
    const hover = e.floating ? Math.sin(e.animTime * 3.5) * 7 : 0;

    // Ground shadow
    if (!e.floating) {
      ctx.fillStyle = "rgba(0,0,0,0.45)";
      ctx.beginPath();
      ctx.ellipse(e.x, e.y - 1, e.w * 0.48, 6, 0, 0, Math.PI * 2);
      ctx.fill();
    }

    // Dynamic articulated stride/telegraph windup/lunge squash & lean for kinetic enemy readability
    const strideBob = !e.floating && Math.abs(e.vx) > 20 ? Math.abs(Math.sin(e.animTime * 9)) * 4 : Math.sin(e.animTime * 3) * 1.5;
    let lean = Math.max(-0.18, Math.min(0.18, (e.vx / 280) * 0.14));
    let sx = 1;
    let sy = 1;
    if (e.state === "telegraph") {
      lean = -e.facing * 0.22; // wind-up pull back
      sx = 1.08;
      sy = 0.92;
    } else if (e.state === "attack") {
      lean = e.facing * 0.28; // lunge forward
      sx = 1.15;
      sy = 0.88;
    } else if (e.state === "stunned") {
      lean = Math.sin(e.animTime * 22) * 0.1;
    }

    ctx.save();
    ctx.translate(e.x, e.y + hover - strideBob);
    ctx.rotate(lean);
    // Enemy sprites face left by default, flip when facing right
    ctx.scale((e.facing === -1 ? 1 : -1) * sx, sy);

    if (e.state === "telegraph") {
      ctx.shadowColor = e.stateTimer < 0.14 ? "#ef4444" : "#facc15";
      ctx.shadowBlur = 18;
    }

    if (img) {
      ctx.drawImage(img, -spriteSize / 2, -spriteSize + 4, spriteSize, spriteSize);
    } else {
      ctx.fillStyle = "#ef4444";
      ctx.fillRect(-e.w / 2, -e.h, e.w, e.h);
    }
    ctx.restore();

    // Dead Cells Yellow -> Red Attack Telegraph Glint (`!`)
    if (e.state === "telegraph") {
      const urgent = e.stateTimer < 0.15;
      const col = urgent ? "#ef4444" : "#facc15";
      ctx.save();
      ctx.fillStyle = col;
      ctx.shadowColor = col;
      ctx.shadowBlur = 14;
      ctx.font = "900 22px sans-serif";
      ctx.textAlign = "center";
      ctx.fillText("!", e.x, e.y - e.h - 20 + hover);
      ctx.strokeStyle = col;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(e.x, e.y - e.h - 28 + hover, 14 + (1 - e.stateTimer / e.telegraphMax) * 8, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    // Stunned stars
    if (e.state === "stunned") {
      ctx.save();
      ctx.fillStyle = "#fde047";
      ctx.font = "bold 11px sans-serif";
      ctx.textAlign = "center";
      ctx.fillText("STUNNED", e.x, e.y - e.h - 18 + hover);
      ctx.restore();
    }

    // Non-boss compact HP bar & elemental status pills
    if (!e.isBoss && e.hp < e.maxHp) {
      const bw = 42;
      ctx.fillStyle = "rgba(0,0,0,0.7)";
      ctx.fillRect(e.x - bw / 2, e.y - e.h - 12 + hover, bw, 5);
      ctx.fillStyle = "#f43f5e";
      ctx.fillRect(e.x - bw / 2, e.y - e.h - 12 + hover, bw * (e.hp / e.maxHp), 5);
    }

    if (e.statuses.length > 0) {
      let ox = e.x - (e.statuses.length * 16) / 2;
      for (const st of e.statuses) {
        const meta = AFFIX_META[st.affix];
        ctx.fillStyle = meta.color;
        ctx.beginPath();
        ctx.arc(ox + 7, e.y - e.h - 22 + hover, 5, 0, Math.PI * 2);
        ctx.fill();
        ox += 16;
      }
    }
  }

  private drawSlashArcs(ctx: CanvasRenderingContext2D, engine: MetroidvaniaEngine) {
    for (const arc of engine.slashArcs) {
      const prog = 1 - arc.timer / arc.maxTimer;
      ctx.save();
      ctx.translate(arc.x, arc.y);
      ctx.globalAlpha = Math.max(0, 1 - prog * 0.9);
      ctx.strokeStyle = arc.color;
      ctx.shadowColor = arc.glowColor;
      ctx.shadowBlur = 16;
      ctx.lineWidth = 10 * (1 - prog * 0.55);
      ctx.lineCap = "round";

      ctx.beginPath();
      if (arc.dir === "down") {
        ctx.arc(0, 14, arc.radius * 0.68, 0.25, Math.PI - 0.25);
      } else if (arc.dir === "up") {
        ctx.arc(0, -14, arc.radius * 0.68, Math.PI + 0.25, Math.PI * 2 - 0.25);
      } else if (arc.facing === 1) {
        ctx.arc(12, 0, arc.radius * 0.72, -1.05, 0.95);
      } else {
        ctx.arc(-12, 0, arc.radius * 0.72, Math.PI - 0.95, Math.PI + 1.05);
      }
      ctx.stroke();
      ctx.restore();
    }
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

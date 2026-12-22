import rigManifestJson from "@/data/rigManifest.json";
import type { EnemyKind } from "@/data/worldMap";
import { CapeClothChain, type CapeStyle } from "./clothPhysics";
import {
  BOSS_MOVESETS,
  MONSTER_MOVESETS,
  sampleEclipseBossPose,
  sampleHumanoidEnemyPose,
  sampleQuadrupedPose,
  sampleWingedPose,
  type EnemyAnimPhase,
  type EnemyAttackMove,
  type TelegraphType,
} from "./enemyAnimations";
import { createNeutralPose, lerpPose, type BonePose } from "./playerAnimations";
import type { EnemyState } from "./types";

const telegraphGlowCache = new Map<string, HTMLCanvasElement>();

function getTelegraphGlowSprite(kind: "gold" | "red" | "orange"): HTMLCanvasElement | null {
  if (typeof document === "undefined") return null;
  const cached = telegraphGlowCache.get(kind);
  if (cached) return cached;
  const size = 96;
  const c = document.createElement("canvas");
  c.width = size;
  c.height = size;
  const g = c.getContext("2d");
  if (g) {
    const half = size * 0.5;
    const grad = g.createRadialGradient(half, half, 4, half, half, half);
    if (kind === "red") {
      grad.addColorStop(0, "rgba(239, 68, 68, 0.50)");
      grad.addColorStop(0.45, "rgba(220, 38, 38, 0.20)");
      grad.addColorStop(1, "rgba(220, 38, 38, 0)");
    } else if (kind === "gold") {
      grad.addColorStop(0, "rgba(250, 204, 21, 0.48)");
      grad.addColorStop(0.45, "rgba(245, 158, 11, 0.20)");
      grad.addColorStop(1, "rgba(245, 158, 11, 0)");
    } else {
      grad.addColorStop(0, "rgba(249, 115, 22, 0.40)");
      grad.addColorStop(0.5, "rgba(234, 88, 12, 0.15)");
      grad.addColorStop(1, "rgba(234, 88, 12, 0)");
    }
    g.fillStyle = grad;
    g.fillRect(0, 0, size, size);
  }
  telegraphGlowCache.set(kind, c);
  return c;
}

interface EnemyPartSpec {
  src: string;
  naturalW: number;
  naturalH: number;
  drawW: number;
  drawH: number;
  pivotX: number;
  pivotY: number;
}

interface EnemyRigDef {
  id: string;
  category: "bosses" | "enemies";
  archetype: "humanoid" | "quadruped" | "winged" | "serpentine";
  geometry: Record<string, number | number[]>;
  parts: Record<string, EnemyPartSpec>;
}

const ENEMY_RIGS = (rigManifestJson as unknown as { enemyRigs?: Record<string, EnemyRigDef> })
  .enemyRigs ?? {};

export const ENEMY_KIND_TO_RIG_ID: Record<EnemyKind, string> = {
  jaguar_warrior: "shadow_jaguar",
  cenote_stalker: "death_bat",
  granite_sentinel: "tokoloshe",
  bronze_leopard: "bronze_guard",
  sand_wraith: "sand_wraith",
  inkanyamba: "inkanyamba",
  boss_jaguar: "tezcatlipoca",
  boss_serpent: "camazotz",
  boss_sentinel: "stone_sentinel",
  boss_lion: "apedemak",
  boss_leopard: "oba_colossus",
  boss_eclipse: "eclipse_sovereign",
};

const BOSS_CAPE_STYLES: Partial<Record<string, CapeStyle>> = {
  tezcatlipoca: {
    topColor: "#0f172a",
    midColor: "#134e4a",
    hemColor: "#2dd4bf",
    trimColor: "#f59e0b",
    glowColor: "rgba(45, 212, 191, 0.5)",
    featheredHem: true,
  },
  apedemak: {
    topColor: "#7c2d12",
    midColor: "#ea580c",
    hemColor: "#fbbf24",
    trimColor: "#fef08a",
    glowColor: "rgba(251, 191, 36, 0.6)",
    featheredHem: true,
  },
  oba_colossus: {
    topColor: "#7f1d1d",
    midColor: "#b91c1c",
    hemColor: "#38bdf8",
    trimColor: "#f59e0b",
    glowColor: "rgba(56, 189, 248, 0.55)",
    featheredHem: false,
  },
  eclipse_sovereign: {
    topColor: "#1e1b4b",
    midColor: "#312e81",
    hemColor: "#38bdf8",
    trimColor: "#fde047",
    glowColor: "rgba(253, 224, 71, 0.65)",
    featheredHem: true,
  },
};

export function getEnemyRigId(kind: EnemyKind): string {
  return ENEMY_KIND_TO_RIG_ID[kind] ?? "bronze_guard";
}

export function getEnemyMoveset(kind: EnemyKind): EnemyAttackMove[] {
  const rigId = getEnemyRigId(kind);
  return BOSS_MOVESETS[rigId] ?? MONSTER_MOVESETS[rigId] ?? MONSTER_MOVESETS.bronze_guard;
}

export function getAllEnemyRigImageUrls(): string[] {
  const urls: string[] = [];
  for (const r of Object.values(ENEMY_RIGS)) {
    for (const p of Object.values(r.parts)) urls.push(p.src);
  }
  return urls;
}

export interface EnemyRigRuntime {
  blendedPose: BonePose;
  prevPose: BonePose;
  lastPhase: EnemyAnimPhase;
  blendTimer: number;
  cape?: CapeClothChain;
}

function rotPt(
  ox: number,
  oy: number,
  dx: number,
  dy: number,
  ang: number,
  facing: 1 | -1
): [number, number] {
  const ca = Math.cos(ang);
  const sa = Math.sin(ang);
  return [ox + (dx * ca - dy * sa) * facing, oy + (dx * sa + dy * ca)];
}

function drawPart(
  ctx: CanvasRenderingContext2D,
  spec: EnemyPartSpec | undefined,
  wx: number,
  wy: number,
  ang: number,
  facing: 1 | -1,
  getImg: (s: string) => HTMLImageElement | null
) {
  if (!spec) return;
  const img = getImg(spec.src);
  if (!img) return;
  ctx.save();
  ctx.translate(wx, wy);
  ctx.scale(facing, 1);
  ctx.rotate(ang);
  ctx.drawImage(img, -spec.pivotX * spec.drawW, -spec.pivotY * spec.drawH, spec.drawW, spec.drawH);
  ctx.restore();
}

/**
 * Renders any of the 6 Biome Bosses or 6 Core Monsters using its modular cutout rig,
 * Verlet cape (if boss), 4-phase telegraph glint (! Gold parryable / Red unparryable),
 * Phase 2 aura, and Staggered orbiting stars.
 * Returns the world position of the telegraph/weapon strike point for accurate VFX anchoring.
 */
export function drawEnemyCutoutRig(
  ctx: CanvasRenderingContext2D,
  e: EnemyState,
  runtime: EnemyRigRuntime,
  dt: number,
  getImg: (src: string) => HTMLImageElement | null,
  options?: { overrideScale?: number; skipGroundShadow?: boolean }
): { glintX: number; glintY: number } {
  const rigId = getEnemyRigId(e.kind);
  const rig = ENEMY_RIGS[rigId];
  if (!rig) return { glintX: e.x, glintY: e.y - e.h };

  const phase: EnemyAnimPhase = e.animPhase ?? "IDLE";
  const progress = e.phaseProgress ?? 0;
  const moveKind: EnemyAttackMove["kind"] = e.activeMoveKind ?? "melee_overhead";
  const telegraph: TelegraphType = phase === "WINDUP" ? (e.telegraphType ?? "parryable") : "none";
  const isPhase2 = (e.bossPhase ?? 1) === 2;
  const g = rig.geometry;
  const parts = rig.parts;

  // Ground contact shadow
  if (!options?.skipGroundShadow && !e.floating) {
    ctx.save();
    ctx.fillStyle = "rgba(0,0,0,0.46)";
    ctx.beginPath();
    ctx.ellipse(e.x, e.y - 1, e.w * 0.56, 6.5, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  let glintX = e.x + e.facing * 24;
  let glintY = e.y - e.h * 0.78;

  ctx.save();
  if (options?.overrideScale && options.overrideScale !== 1) {
    ctx.translate(e.x, e.y);
    ctx.scale(options.overrideScale, options.overrideScale);
    ctx.translate(-e.x, -e.y);
  }

  // Color-coded Telegraph / Phase 2 Rim Glow (pre-baked soft radial glow sprite — zero hard edges & zero shadowBlur!)
  if (telegraph === "parryable" || telegraph === "unparryable" || isPhase2) {
    const key =
      telegraph === "unparryable" ? "red" : telegraph === "parryable" ? "gold" : "orange";
    const glow = getTelegraphGlowSprite(key);
    if (glow) {
      const rx = e.w * 1.15;
      const ry = e.h * 0.85;
      ctx.save();
      ctx.globalCompositeOperation = "lighter";
      ctx.drawImage(glow, e.x - rx, e.y - e.h * 0.52 - ry, rx * 2, ry * 2);
      ctx.restore();
    }
  }

  if (e.hurtFlash > 0) {
    ctx.globalAlpha = 0.85;
  }

  // =========================================================================
  // ARCHETYPE A — HUMANOID / COLOSSAL BOSS RIG
  // =========================================================================
  if (rig.archetype === "humanoid") {
    const targetPose = sampleHumanoidEnemyPose(phase, moveKind, e.animTime, progress);
    if (phase !== runtime.lastPhase) {
      runtime.prevPose = { ...runtime.blendedPose };
      runtime.lastPhase = phase;
      runtime.blendTimer = 0;
    }
    const blendDur = phase === "ACTIVE_STRIKE" ? 0.055 : 0.1;
    runtime.blendTimer = Math.min(1, runtime.blendTimer + dt / blendDur);
    runtime.blendedPose = lerpPose(runtime.prevPose, targetPose, runtime.blendTimer);
    const p = runtime.blendedPose;

    const pelH = g.pelvisHeight as number;
    const pelX = e.x + p.pelvisX * e.facing;
    const pelY = e.y - (pelH - p.pelvisY) * p.scaleY;

    const aTorso = p.torso;
    const aHead = aTorso + p.head;
    const aUF = aTorso + p.uArmF;
    const aFF = aUF + p.fArmF;
    const aUB = aTorso + p.uArmB;
    const aFB = aUB + p.fArmB;
    const aTF = p.thighF;
    const aSF = aTF + p.shinF;
    const aTB = p.thighB;
    const aSB = aTB + p.shinB;
    const aWpn = aFF + p.weapon;

    const neckOff = g.neckOffset as number[];
    const capeOff = g.capeAnchor as number[];
    const shFOff = g.shoulderFront as number[];
    const shBOff = g.shoulderBack as number[];
    const hipFOff = g.hipFront as number[];
    const hipBOff = g.hipBack as number[];
    const uLen = g.upperArmLen as number;
    const fLen = g.forearmLen as number;
    const tLen = g.thighLen as number;

    const [neckX, neckY] = rotPt(pelX, pelY, neckOff[0], neckOff[1], aTorso, e.facing);
    const [capeX, capeY] = rotPt(pelX, pelY, capeOff[0], capeOff[1], aTorso, e.facing);
    const [shFX, shFY] = rotPt(pelX, pelY, shFOff[0], shFOff[1], aTorso, e.facing);
    const [shBX, shBY] = rotPt(pelX, pelY, shBOff[0], shBOff[1], aTorso, e.facing);
    const [hipFX, hipFY] = rotPt(pelX, pelY, hipFOff[0], hipFOff[1], 0, e.facing);
    const [hipBX, hipBY] = rotPt(pelX, pelY, hipBOff[0], hipBOff[1], 0, e.facing);
    const [elbFX, elbFY] = rotPt(shFX, shFY, 0, uLen, aUF, e.facing);
    const [handFX, handFY] = rotPt(elbFX, elbFY, 0, fLen, aFF, e.facing);
    const [elbBX, elbBY] = rotPt(shBX, shBY, 0, uLen, aUB, e.facing);
    const [handBX, handBY] = rotPt(elbBX, elbBY, 0, fLen, aFB, e.facing);
    const [kneeFX, kneeFY] = rotPt(hipFX, hipFY, 0, tLen, aTF, e.facing);
    const [kneeBX, kneeBY] = rotPt(hipBX, hipBY, 0, tLen, aTB, e.facing);

    // Optional boss Verlet cape/ribbon behind torso
    const capeStyle = BOSS_CAPE_STYLES[rigId];
    if (capeStyle) {
      if (!runtime.cape) runtime.cape = new CapeClothChain();
      runtime.cape.update(capeX, capeY, e.vx, e.vy, e.facing, phase === "ACTIVE_STRIKE", dt);
      runtime.cape.render(ctx, capeStyle, e.facing, phase === "ACTIVE_STRIKE" || isPhase2);
    }

    drawPart(ctx, parts.upper_arm_back, shBX, shBY, aUB, e.facing, getImg);
    drawPart(ctx, parts.forearm_back, elbBX, elbBY, aFB, e.facing, getImg);
    if (parts.offhand_shield) {
      drawPart(ctx, parts.offhand_shield, handBX, handBY, aFB + 0.14, e.facing, getImg);
    }
    drawPart(ctx, parts.thigh_back, hipBX, hipBY, aTB, e.facing, getImg);
    drawPart(ctx, parts.shin_back, kneeBX, kneeBY, aSB, e.facing, getImg);
    drawPart(ctx, parts.torso, pelX, pelY, aTorso, e.facing, getImg);
    if (parts.collar) drawPart(ctx, parts.collar, neckX, neckY + 2, aTorso, e.facing, getImg);
    drawPart(ctx, parts.head, neckX, neckY, aHead, e.facing, getImg);
    drawPart(ctx, parts.thigh_front, hipFX, hipFY, aTF, e.facing, getImg);
    drawPart(ctx, parts.shin_front, kneeFX, kneeFY, aSF, e.facing, getImg);
    drawPart(ctx, parts.upper_arm_front, shFX, shFY, aUF, e.facing, getImg);
    drawPart(ctx, parts.forearm_front, elbFX, elbFY, aFF, e.facing, getImg);
    drawPart(ctx, parts.weapon, handFX, handFY, aWpn, e.facing, getImg);

    glintX = handFX + Math.cos(aWpn) * 26 * e.facing;
    glintY = handFY + Math.sin(aWpn) * 26;
  }

  // =========================================================================
  // ARCHETYPE B — QUADRUPED / PROWLER RIG (Shadow Jaguar & Tokoloshe)
  // =========================================================================
  else if (rig.archetype === "quadruped") {
    const qp = sampleQuadrupedPose(phase, e.animTime, progress);
    const spineH = g.spineHeight as number;
    const cx = e.x;
    const cy = e.y - spineH + qp.bodyY;

    const neckOff = g.neckOffset as number[];
    const jawOff = g.jawOffset as number[];
    const fHipOff = g.frontHip as number[];
    const hHipOff = g.hindHip as number[];
    const tailOff = g.tailOffset as number[];
    const uLen = g.upperLen as number;
    const tailLen = g.tailSegLen as number;

    const [neckX, neckY] = rotPt(cx, cy, neckOff[0], neckOff[1], qp.bodyPitch, e.facing);
    const [jawX, jawY] = rotPt(neckX, neckY, jawOff[0], jawOff[1], qp.bodyPitch + qp.headPitch, e.facing);
    const [fHX, fHY] = rotPt(cx, cy, fHipOff[0], fHipOff[1], qp.bodyPitch, e.facing);
    const [hHX, hHY] = rotPt(cx, cy, hHipOff[0], hHipOff[1], qp.bodyPitch, e.facing);
    const [t1X, t1Y] = rotPt(cx, cy, tailOff[0], tailOff[1], qp.bodyPitch, e.facing);
    const [t2X, t2Y] = rotPt(t1X, t1Y, tailLen, 0, qp.tail1, e.facing);

    const [fKX, fKY] = rotPt(fHX, fHY, 0, uLen, qp.fUpper, e.facing);
    const [hKX, hKY] = rotPt(hHX, hHY, 0, uLen, qp.hUpper, e.facing);
    const [fKXB, fKYB] = rotPt(fHX + 3 * e.facing, fHY, 0, uLen, qp.fUpperB, e.facing);
    const [hKXB, hKYB] = rotPt(hHX + 3 * e.facing, hHY, 0, uLen, qp.hUpperB, e.facing);

    drawPart(ctx, parts.tail_base, t1X, t1Y, qp.tail1, e.facing, getImg);
    if (parts.tail_tip) drawPart(ctx, parts.tail_tip, t2X, t2Y, qp.tail1 + qp.tail2, e.facing, getImg);
    drawPart(ctx, parts.front_upper_b, fHX + 3 * e.facing, fHY, qp.fUpperB, e.facing, getImg);
    drawPart(ctx, parts.front_lower_b, fKXB, fKYB, qp.fUpperB + qp.fLowerB, e.facing, getImg);
    drawPart(ctx, parts.hind_upper_b, hHX + 3 * e.facing, hHY, qp.hUpperB, e.facing, getImg);
    drawPart(ctx, parts.hind_lower_b, hKXB, hKYB, qp.hUpperB + qp.hLowerB, e.facing, getImg);
    drawPart(ctx, parts.torso, cx, cy, qp.bodyPitch, e.facing, getImg);
    drawPart(ctx, parts.jaw, jawX, jawY, qp.bodyPitch + qp.headPitch + qp.jawOpen, e.facing, getImg);
    drawPart(ctx, parts.head, neckX, neckY, qp.bodyPitch + qp.headPitch, e.facing, getImg);
    drawPart(ctx, parts.hind_upper, hHX, hHY, qp.hUpper, e.facing, getImg);
    drawPart(ctx, parts.hind_lower, hKX, hKY, qp.hUpper + qp.hLower, e.facing, getImg);
    drawPart(ctx, parts.front_upper, fHX, fHY, qp.fUpper, e.facing, getImg);
    drawPart(ctx, parts.front_lower, fKX, fKY, qp.fUpper + qp.fLower, e.facing, getImg);
    if (parts.weapon) {
      const [handX, handY] = rotPt(fKX, fKY, 0, g.lowerLen as number, qp.fUpper + qp.fLower, e.facing);
      drawPart(ctx, parts.weapon, handX, handY, qp.fUpper + qp.fLower - 0.35, e.facing, getImg);
    }

    glintX = neckX + 10 * e.facing;
    glintY = neckY - 6;
  }

  // =========================================================================
  // ARCHETYPE C — WINGED / AERIAL PREDATOR RIG (Camazotz & Death-Bat)
  // =========================================================================
  else if (rig.archetype === "winged") {
    const wp = sampleWingedPose(phase, moveKind, e.animTime, progress);
    const hoverH = g.hoverHeight as number;
    const cx = e.x;
    const cy = e.y - hoverH + wp.hoverY;

    const neckOff = g.neckOffset as number[];
    const jawOff = g.jawOffset as number[];
    const wfOff = g.wingFront as number[];
    const wbOff = g.wingBack as number[];
    const talOff = g.talonOffset as number[];
    const tailOff = g.tailOffset as number[];
    const wLen = g.wingInnerLen as number;

    const [neckX, neckY] = rotPt(cx, cy, neckOff[0], neckOff[1], wp.torsoPitch, e.facing);
    const [jawX, jawY] = rotPt(neckX, neckY, jawOff[0], jawOff[1], wp.torsoPitch + wp.headPitch, e.facing);
    const [wfX, wfY] = rotPt(cx, cy, wfOff[0], wfOff[1], wp.torsoPitch, e.facing);
    const [wbX, wbY] = rotPt(cx, cy, wbOff[0], wbOff[1], wp.torsoPitch, e.facing);
    const [talX, talY] = rotPt(cx, cy, talOff[0], talOff[1], wp.torsoPitch, e.facing);
    const [tailX, tailY] = rotPt(cx, cy, tailOff[0], tailOff[1], wp.torsoPitch, e.facing);

    const [wfWX, wfWY] = rotPt(wfX, wfY, wLen, 0, wp.wingFInner, e.facing);
    const [wbWX, wbWY] = rotPt(wbX, wbY, wLen, 0, wp.wingBInner, e.facing);

    drawPart(ctx, parts.wing_b_inner, wbX, wbY, wp.wingBInner, e.facing, getImg);
    drawPart(ctx, parts.wing_b_outer, wbWX, wbWY, wp.wingBInner + wp.wingBOuter, e.facing, getImg);
    drawPart(ctx, parts.tail, tailX, tailY, wp.tail, e.facing, getImg);
    drawPart(ctx, parts.talon_b, talX + 4 * e.facing, talY, wp.talonB, e.facing, getImg);
    drawPart(ctx, parts.torso, cx, cy, wp.torsoPitch, e.facing, getImg);
    drawPart(ctx, parts.jaw, jawX, jawY, wp.torsoPitch + wp.headPitch + wp.jawOpen, e.facing, getImg);
    drawPart(ctx, parts.head, neckX, neckY, wp.torsoPitch + wp.headPitch, e.facing, getImg);
    drawPart(ctx, parts.talon_f, talX - 2 * e.facing, talY, wp.talonF, e.facing, getImg);
    drawPart(ctx, parts.wing_f_inner, wfX, wfY, wp.wingFInner, e.facing, getImg);
    drawPart(ctx, parts.wing_f_outer, wfWX, wfWY, wp.wingFInner + wp.wingFOuter, e.facing, getImg);

    glintX = neckX + 12 * e.facing;
    glintY = neckY - 8;
  }

  // =========================================================================
  // ARCHETYPE D — SERPENTINE / FLOATING CELESTIAL RIG (Eclipse Sovereign & Inkanyamba)
  // =========================================================================
  else if (rig.archetype === "serpentine") {
    if (rigId === "eclipse_sovereign") {
      const ep = sampleEclipseBossPose(phase, moveKind, e.animTime, progress);
      const hoverH = g.hoverHeight as number;
      const cx = e.x;
      const cy = e.y - hoverH + ep.hoverY;

      const neckOff = g.neckOffset as number[];
      const capeOff = g.capeAnchor as number[];
      const shFOff = g.shoulderFront as number[];
      const shBOff = g.shoulderBack as number[];
      const spOff = g.spineOffset as number[];
      const uLen = g.upperArmLen as number;
      const fLen = g.forearmLen as number;

      const [neckX, neckY] = rotPt(cx, cy, neckOff[0], neckOff[1], ep.torsoPitch, e.facing);
      const [capeX, capeY] = rotPt(cx, cy, capeOff[0], capeOff[1], ep.torsoPitch, e.facing);
      const [shFX, shFY] = rotPt(cx, cy, shFOff[0], shFOff[1], ep.torsoPitch, e.facing);
      const [shBX, shBY] = rotPt(cx, cy, shBOff[0], shBOff[1], ep.torsoPitch, e.facing);
      const [spX, spY] = rotPt(cx, cy, spOff[0], spOff[1], ep.torsoPitch, e.facing);

      const aUF = ep.torsoPitch + ep.uArmF;
      const aFF = aUF + ep.fArmF;
      const aUB = ep.torsoPitch + ep.uArmB;
      const aFB = aUB + ep.fArmB;

      const [elbFX, elbFY] = rotPt(shFX, shFY, 0, uLen, aUF, e.facing);
      const [handFX, handFY] = rotPt(elbFX, elbFY, 0, fLen, aFF, e.facing);
      const [elbBX, elbBY] = rotPt(shBX, shBY, 0, uLen, aUB, e.facing);
      const [handBX, handBY] = rotPt(elbBX, elbBY, 0, fLen, aFB, e.facing);

      // Verlet astral ribbons behind Eclipse Sovereign
      const capeStyle = BOSS_CAPE_STYLES.eclipse_sovereign;
      if (capeStyle) {
        if (!runtime.cape) runtime.cape = new CapeClothChain();
        runtime.cape.update(capeX, capeY, e.vx, e.vy, e.facing, phase === "ACTIVE_STRIKE" || isPhase2, dt);
        runtime.cape.render(ctx, capeStyle, e.facing, true);
      }

      drawPart(ctx, parts.halo, cx - 4 * e.facing, cy - 22, ep.haloSpin, e.facing, getImg);
      drawPart(ctx, parts.mantle, capeX, capeY + 4, 0.32 + ep.spineWave * 0.5, e.facing, getImg);
      drawPart(ctx, parts.upper_arm_back, shBX, shBY, aUB, e.facing, getImg);
      drawPart(ctx, parts.forearm_back, elbBX, elbBY, aFB, e.facing, getImg);
      drawPart(ctx, parts.weapon_astral, handBX, handBY, aFB + ep.weaponAstral, e.facing, getImg);
      drawPart(ctx, parts.spine_chain, spX, spY, ep.spineWave, e.facing, getImg);
      drawPart(ctx, parts.torso, cx, cy, ep.torsoPitch, e.facing, getImg);
      drawPart(ctx, parts.head, neckX, neckY, ep.torsoPitch + ep.headPitch, e.facing, getImg);
      drawPart(ctx, parts.upper_arm_front, shFX, shFY, aUF, e.facing, getImg);
      drawPart(ctx, parts.forearm_front, elbFX, elbFY, aFF, e.facing, getImg);
      drawPart(ctx, parts.weapon_solar, handFX, handFY, aFF + ep.weaponSolar, e.facing, getImg);

      glintX = handFX + Math.cos(aFF + ep.weaponSolar) * 24 * e.facing;
      glintY = handFY + Math.sin(aFF + ep.weaponSolar) * 24;
    } else {
      // Inkanyamba 7-segment sinusoidal storm-serpent chain!
      const segCount = (g.segmentCount as number) || 7;
      const spacing = (g.segmentSpacing as number) || 14;
      const hoverH = (g.hoverHeight as number) || 42;
      const headX = e.x;
      const headY = e.y - hoverH + Math.sin(e.animTime * 4.5) * 9;
      const amp = phase === "WINDUP" ? 14 : phase === "ACTIVE_STRIKE" ? 4 : 9;

      // Draw tail-to-head so head overlaps cleanly on top
      const pts: Array<{ x: number; y: number; ang: number }> = [];
      for (let i = 0; i < segCount; i++) {
        const sx = headX - e.facing * i * spacing;
        const sy = headY + Math.sin(e.animTime * 6.5 - i * 0.72) * amp;
        pts.push({ x: sx, y: sy, ang: Math.cos(e.animTime * 6.5 - i * 0.72) * 0.25 });
      }
      for (let i = segCount - 1; i >= 1; i--) {
        const pt = pts[i];
        const key =
          i === segCount - 1
            ? "tail_tip"
            : i >= segCount - 2
            ? "seg_lower"
            : i >= 3
            ? "seg_mid"
            : i === 2
            ? "seg_body"
            : "seg_neck";
        drawPart(ctx, parts[key], pt.x, pt.y, pt.ang, e.facing, getImg);
      }
      const jawOpen = phase === "WINDUP" || phase === "ACTIVE_STRIKE" ? 0.52 : 0.14;
      drawPart(ctx, parts.jaw, headX + 4 * e.facing, headY + 4, jawOpen, e.facing, getImg);
      drawPart(ctx, parts.head, headX, headY, pts[0].ang * 0.5, e.facing, getImg);
      if (phase === "WINDUP" && parts.storm_orb) {
        drawPart(ctx, parts.storm_orb, headX + 20 * e.facing, headY + 4, e.animTime * 8, e.facing, getImg);
      }
      glintX = headX + 16 * e.facing;
      glintY = headY - 6;
    }
  }

  ctx.restore();

  // =========================================================================
  // TELEGRAPH ! GLINT (Gold = Parryable | Crimson = Unparryable)
  // =========================================================================
  if (telegraph !== "none") {
    const col = telegraph === "parryable" ? "#facc15" : "#ef4444";
    const pulse = 0.75 + 0.25 * Math.sin(e.animTime * 34);
    ctx.save();
    ctx.translate(glintX, glintY);
    ctx.fillStyle = col;
    ctx.strokeStyle = "#ffffff";
    ctx.shadowColor = col;
    ctx.shadowBlur = 16;

    // 4-point star glint flash at weapon/eye!
    const r = (12 + progress * 8) * pulse;
    ctx.beginPath();
    for (let i = 0; i < 8; i++) {
      const a = (i * Math.PI) / 4;
      const rad = i % 2 === 0 ? r : r * 0.26;
      if (i === 0) ctx.moveTo(Math.cos(a) * rad, Math.sin(a) * rad);
      else ctx.lineTo(Math.cos(a) * rad, Math.sin(a) * rad);
    }
    ctx.closePath();
    ctx.fill();

    // Bold `!` badge + PARRY / DODGE label
    ctx.font = "900 20px sans-serif";
    ctx.textAlign = "center";
    ctx.lineWidth = 3;
    ctx.strokeStyle = "#090c14";
    ctx.strokeText("!", 0, -14);
    ctx.fillText("!", 0, -14);
    ctx.font = "900 8px sans-serif";
    ctx.fillStyle = telegraph === "parryable" ? "#fef08a" : "#fca5a5";
    ctx.fillText(telegraph === "parryable" ? "PARRY" : "DODGE", 0, -34);
    ctx.restore();
  }

  // Orbiting Stun Stars when STAGGERED (1.5x Crit Window!)
  if (phase === "STAGGERED") {
    ctx.save();
    for (let i = 0; i < 3; i++) {
      const a = e.animTime * 5 + (i * Math.PI * 2) / 3;
      const sx = e.x + Math.cos(a) * 24;
      const sy = e.y - e.h - 14 + Math.sin(a) * 6;
      ctx.fillStyle = "#fde047";
      ctx.shadowColor = "#fbbf24";
      ctx.shadowBlur = 8;
      ctx.beginPath();
      ctx.arc(sx, sy, 3.8, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.font = "900 10px sans-serif";
    ctx.textAlign = "center";
    ctx.fillStyle = "#fde047";
    ctx.fillText("STAGGERED! 1.5x", e.x, e.y - e.h - 26);
    ctx.restore();
  }

  // Phase 2 Enrage Banner Ring
  if (phase === "PHASE_ROAR") {
    ctx.save();
    ctx.strokeStyle = "#f97316";
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(e.x, e.y - e.h * 0.5, 36 + progress * 64, 0, Math.PI * 2);
    ctx.stroke();
    ctx.font = "900 12px sans-serif";
    ctx.textAlign = "center";
    ctx.fillStyle = "#fde047";
    ctx.fillText("PHASE II ENRAGE!", e.x, e.y - e.h - 26);
    ctx.restore();
  }

  return { glintX, glintY };
}

/**
 * Renders qa/boss_telegraph_sheet.png directly from the live skeletal renderer:
 * 4 Bosses (Tezcatlipoca, Camazotz, Apedemak, Eclipse Sovereign) x 2 Phases
 * (Row 1 = WINDUP with Gold/Red ! telegraph & exaggerated coil;
 *  Row 2 = ACTIVE_STRIKE with high-velocity snap, smear arc, & grounded feet).
 */
export function renderBossTelegraphSheet(
  targetCanvas: HTMLCanvasElement,
  getImg: (src: string) => HTMLImageElement | null
) {
  const specs: Array<{
    kind: EnemyKind;
    label: string;
    moveKind: EnemyAttackMove["kind"];
    telegraph: TelegraphType;
    smearColor: string;
  }> = [
    {
      kind: "boss_jaguar",
      label: "TEZCATLIPOCA (GOLD PARRYABLE)",
      moveKind: "melee_overhead",
      telegraph: "parryable",
      smearColor: "#2dd4bf",
    },
    {
      kind: "boss_serpent",
      label: "CAMAZOTZ (RED UNPARRYABLE)",
      moveKind: "ranged_burst",
      telegraph: "unparryable",
      smearColor: "#34d399",
    },
    {
      kind: "boss_lion",
      label: "APEDEMAK (GOLD SPEAR THRUST)",
      moveKind: "melee_thrust",
      telegraph: "parryable",
      smearColor: "#fbbf24",
    },
    {
      kind: "boss_eclipse",
      label: "ECLIPSE SOVEREIGN (CELESTIAL)",
      moveKind: "melee_sweep",
      telegraph: "unparryable",
      smearColor: "#38bdf8",
    },
  ];

  const cellW = 320;
  const cellH = 276;
  const W = cellW * specs.length;
  const H = cellH * 2 + 48;
  targetCanvas.width = W;
  targetCanvas.height = H;
  const ctx = targetCanvas.getContext("2d");
  if (!ctx) return;

  ctx.fillStyle = "#0d111e";
  ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = "#fde047";
  ctx.font = "900 17px sans-serif";
  ctx.textAlign = "left";
  ctx.fillText(
    "SUN & STONE — BOSS SKELETAL TELEGRAPHED ATTACK SHEET (TOP: WINDUP ! GLINT | BOTTOM: ACTIVE_STRIKE SNAP)",
    18,
    30
  );

  const phases: Array<{ phase: EnemyAnimPhase; rowTitle: string; progress: number }> = [
    { phase: "WINDUP", rowTitle: "WINDUP (TELEGRAPH COIL)", progress: 0.85 },
    { phase: "ACTIVE_STRIKE", rowTitle: "ACTIVE_STRIKE (SNAP + SMEAR)", progress: 0.5 },
  ];

  phases.forEach((ph, rIdx) => {
    const yTop = 48 + rIdx * cellH;
    specs.forEach((sp, cIdx) => {
      const x0 = cIdx * cellW;
      ctx.fillStyle = (rIdx + cIdx) % 2 === 0 ? "#13192b" : "#171f35";
      ctx.fillRect(x0 + 3, yTop + 3, cellW - 6, cellH - 6);
      ctx.strokeStyle = "rgba(251, 191, 36, 0.28)";
      ctx.strokeRect(x0 + 3, yTop + 3, cellW - 6, cellH - 6);

      const groundY = yTop + cellH - 42;
      ctx.strokeStyle = "rgba(251, 191, 36, 0.55)";
      ctx.beginPath();
      ctx.moveTo(x0 + 18, groundY);
      ctx.lineTo(x0 + cellW - 18, groundY);
      ctx.stroke();

      const isFloatingBoss = sp.kind === "boss_serpent" || sp.kind === "boss_eclipse";
      const fakeEnemy: EnemyState = {
        id: `preview_${sp.kind}_${rIdx}`,
        kind: sp.kind,
        isBoss: true,
        x: x0 + cellW * 0.46,
        y: isFloatingBoss ? groundY + 12 : groundY,
        vx: ph.phase === "ACTIVE_STRIKE" ? 280 : -60,
        vy: 0,
        w: 76,
        h: 96,
        facing: 1,
        hp: 300,
        maxHp: 500,
        state: ph.phase === "WINDUP" ? "telegraph" : "attack",
        stateTimer: 0.2,
        telegraphMax: 0.45,
        attackKind: "melee",
        hurtFlash: 0,
        statuses: [],
        patrolOriginX: x0 + cellW * 0.46,
        dead: false,
        floating: isFloatingBoss,
        animTime: 0.8,
        animPhase: ph.phase,
        phaseProgress: ph.progress,
        phaseDuration: 0.45,
        telegraphType: sp.telegraph,
        activeMoveKind: sp.moveKind,
        bossPhase: 2,
      };

      const rt: EnemyRigRuntime = {
        blendedPose: createNeutralPose(),
        prevPose: createNeutralPose(),
        lastPhase: ph.phase,
        blendTimer: 1,
      };
      // Warm up pose + Verlet cape
      const previewScale = sp.kind === "boss_serpent" ? 1.24 : 1.32;
      for (let step = 0; step < 10; step++) {
        drawEnemyCutoutRig(ctx, fakeEnemy, rt, 1 / 60, getImg, {
          overrideScale: previewScale,
          skipGroundShadow: step < 9,
        });
        if (step < 9) {
          ctx.fillStyle = (rIdx + cIdx) % 2 === 0 ? "#13192b" : "#171f35";
          ctx.fillRect(x0 + 4, yTop + 4, cellW - 8, cellH - 8);
          ctx.strokeStyle = "rgba(251, 191, 36, 0.55)";
          ctx.beginPath();
          ctx.moveTo(x0 + 18, groundY);
          ctx.lineTo(x0 + cellW - 18, groundY);
          ctx.stroke();
        }
      }

      if (ph.phase === "ACTIVE_STRIKE") {
        ctx.save();
        ctx.strokeStyle = sp.smearColor;
        ctx.shadowColor = sp.smearColor;
        ctx.shadowBlur = 14;
        ctx.lineWidth = 5;
        ctx.beginPath();
        ctx.arc(x0 + cellW * 0.55, groundY - 64, 62, -1.1, 0.92);
        ctx.stroke();
        ctx.restore();
      }

      ctx.fillStyle = "#f8fafc";
      ctx.font = "bold 11px sans-serif";
      ctx.textAlign = "center";
      ctx.fillText(sp.label, x0 + cellW / 2, yTop + 20);
      ctx.fillStyle = ph.phase === "WINDUP" ? "#fde047" : "#fb7185";
      ctx.font = "bold 10px sans-serif";
      ctx.fillText(ph.rowTitle, x0 + cellW / 2, yTop + cellH - 12);
    });
  });
}

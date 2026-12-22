import type { ImpactStarburst, PlayerState, RingBurst, SlashArc } from "./types";

export interface SlashPalette {
  outerGlow: string;
  midBody: string;
  innerCore: string;
  darkStreak: string;
  sparkColor: string;
}

export function getSlashPalette(weaponId?: string, fallbackColor?: string, isEnemy?: boolean): SlashPalette {
  if (isEnemy) {
    const isRed = fallbackColor === "#ef4444";
    return isRed
      ? {
          outerGlow: "#ef4444",
          midBody: "#dc2626",
          innerCore: "#fef2f2",
          darkStreak: "rgba(69, 10, 10, 0.6)",
          sparkColor: "#fca5a5",
        }
      : {
          outerGlow: "#fbbf24",
          midBody: "#f59e0b",
          innerCore: "#fffbeb",
          darkStreak: "rgba(69, 26, 3, 0.55)",
          sparkColor: "#fde047",
        };
  }

  switch (weaponId) {
    case "macuahuitl":
      return {
        outerGlow: "#FF8C1A",
        midBody: "#FF5E14",
        innerCore: "#FFF8E7",
        darkStreak: "rgba(28, 12, 8, 0.55)", // volcanic obsidian core streak
        sparkColor: "#FFB347",
      };
    case "jade_daggers":
      return {
        outerGlow: "#2EE8C8",
        midBody: "#14B8A6",
        innerCore: "#ECFEFF",
        darkStreak: "rgba(6, 78, 59, 0.45)",
        sparkColor: "#5EEAD4",
      };
    case "shango_oshe":
      return {
        outerGlow: "#4DD2FF",
        midBody: "#0EA5E9",
        innerCore: "#F0F9FF",
        darkStreak: "rgba(12, 74, 110, 0.45)",
        sparkColor: "#7DD3FC",
      };
    case "zulu_iklwa":
      return {
        outerGlow: "#FFE27A",
        midBody: "#F59E0B",
        innerCore: "#FFFDF0",
        darkStreak: "rgba(120, 53, 15, 0.35)",
        sparkColor: "#FEF08A",
      };
    case "benin_halberd":
      return {
        outerGlow: "#F59E0B",
        midBody: "#D97706",
        innerCore: "#FFFBEB",
        darkStreak: "rgba(69, 26, 3, 0.5)",
        sparkColor: "#FDE047",
      };
    case "lalibela_glaive":
      return {
        outerGlow: "#FB7185",
        midBody: "#F43F5E",
        innerCore: "#FFF8E7",
        darkStreak: "rgba(76, 5, 25, 0.5)",
        sparkColor: "#FDE047",
      };
    default:
      return {
        outerGlow: fallbackColor ?? "#FF8C1A",
        midBody: fallbackColor ?? "#F97316",
        innerCore: "#FFF8E7",
        darkStreak: "rgba(24, 14, 10, 0.48)",
        sparkColor: "#FDE047",
      };
  }
}

/**
 * Builds a razor-tapered crescent ribbon polygon path sweeping from startAng to endAng.
 * Thickest near the leading edge, tapering cleanly to sharp needle tips at both ends.
 */
function traceTaperedCrescent(
  ctx: CanvasRenderingContext2D,
  radius: number,
  startAng: number,
  endAng: number,
  maxThickness: number,
  leadBias = 0.68,
  steps = 22
) {
  const outerPts: Array<[number, number]> = [];
  const innerPts: Array<[number, number]> = [];

  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const ang = startAng + (endAng - startAng) * t;
    // Skewed bell curve: needle sharp at tail (t=0) and tip (t=1), thickest near leadBias!
    const bell = Math.sin(Math.PI * Math.pow(t, leadBias));
    const thick = maxThickness * Math.pow(Math.max(0, bell), 0.82);

    const rOut = radius + thick * 0.24;
    const rIn = Math.max(4, radius - thick * 0.76);
    outerPts.push([Math.cos(ang) * rOut, Math.sin(ang) * rOut]);
    innerPts.push([Math.cos(ang) * rIn, Math.sin(ang) * rIn]);
  }

  ctx.beginPath();
  ctx.moveTo(outerPts[0][0], outerPts[0][1]);
  for (let i = 1; i < outerPts.length; i++) {
    ctx.lineTo(outerPts[i][0], outerPts[i][1]);
  }
  for (let i = innerPts.length - 1; i >= 0; i--) {
    ctx.lineTo(innerPts[i][0], innerPts[i][1]);
  }
  ctx.closePath();
}

/**
 * Renders a layered horizontal needle-pierce shock-cone + velocity speed rings for thrust weapons (Zulu Iklwa).
 */
function drawThrustShockCone(
  ctx: CanvasRenderingContext2D,
  arc: SlashArc,
  prog: number,
  pal: SlashPalette
) {
  const alpha = Math.max(0, 1 - Math.pow(prog, 1.35));
  const len = arc.radius * (0.95 + prog * 0.35);
  const spread = (arc.comboStep === 3 ? 24 : 16) * (1 - prog * 0.32);

  ctx.save();
  ctx.translate(arc.x, arc.y);
  ctx.scale(arc.facing, 1);

  // Layer 1: Additive outer golden aura lance
  ctx.save();
  ctx.globalCompositeOperation = "lighter";
  ctx.globalAlpha = alpha * 0.68;
  ctx.fillStyle = pal.outerGlow;
  ctx.beginPath();
  ctx.moveTo(-4, -spread * 1.25);
  ctx.lineTo(len * 1.18, 0);
  ctx.lineTo(-4, spread * 1.25);
  ctx.lineTo(14, 0);
  ctx.closePath();
  ctx.fill();
  ctx.restore();

  // Layer 2: Mid painterly spear smear + carved trailing speed lines
  ctx.save();
  ctx.globalAlpha = alpha * 0.92;
  ctx.fillStyle = pal.midBody;
  ctx.beginPath();
  ctx.moveTo(4, -spread * 0.62);
  ctx.lineTo(len * 1.06, 0);
  ctx.lineTo(4, spread * 0.62);
  ctx.lineTo(22, 0);
  ctx.closePath();
  ctx.fill();

  // 2 Expanding velocity shock rings around the thrust axis!
  ctx.strokeStyle = pal.outerGlow;
  ctx.lineWidth = 2.4;
  for (let r = 0; r < 2; r++) {
    const rx = 24 + r * 30 + prog * 18;
    const ry = (11 + r * 5) * (0.7 + prog * 0.55);
    ctx.beginPath();
    ctx.ellipse(rx, 0, 5, ry, 0, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.restore();

  // Layer 3: Razor-bright white-gold piercing core
  const coreAlpha = Math.max(0, 1 - prog * 1.7);
  if (coreAlpha > 0.02) {
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    ctx.globalAlpha = coreAlpha;
    ctx.fillStyle = pal.innerCore;
    ctx.beginPath();
    ctx.moveTo(10, -spread * 0.25);
    ctx.lineTo(len * 1.12, 0);
    ctx.lineTo(10, spread * 0.25);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  ctx.restore();
}

/**
 * Draws every melee slash as a rich 3-layer tapered Dead Cells / Silksong crescent ribbon
 * (or layered shock-cone for thrust spears), completely replacing flat single-stroke arcs!
 */
export function drawTaperedSlashVfx(ctx: CanvasRenderingContext2D, arcs: SlashArc[]) {
  for (const arc of arcs) {
    const prog = Math.max(0, Math.min(1, 1 - arc.timer / Math.max(0.001, arc.maxTimer)));
    const pal = getSlashPalette(arc.weaponId, arc.color, arc.isEnemy);

    // Thrust weapons (Zulu Iklwa) & Dash-Lunge get sharp needle-pierce shock-cones!
    const vk = arc.vfxKind ?? "default";

    // 1. ZULU IKLWA THRUST / PIERCE LUNGE / TRIPLE-JAB FLURRY
    if (vk === "iklwa_flurry") {
      // 3 staggered golden piercing spear needle-lances firing rapidly at low, mid, high offsets!
      for (let j = 0; j < 3; j++) {
        const localP = Math.max(0, Math.min(1, (prog - j * 0.14) / 0.72));
        if (localP <= 0 || localP >= 1) continue;
        ctx.save();
        ctx.translate(0, (j - 1) * 14);
        drawThrustShockCone(
          ctx,
          { ...arc, radius: arc.radius * (0.86 + j * 0.1), comboStep: 1 },
          localP,
          pal
        );
        ctx.restore();
      }
      continue;
    }
    if (
      vk === "iklwa_thrust" ||
      vk === "iklwa_lunge" ||
      arc.attackDir === "dash_lunge" ||
      (vk === "default" &&
        arc.weaponStyle === "thrust" &&
        arc.dir !== "down" &&
        arc.attackDir !== "up" &&
        arc.attackDir !== "slide_uppercut" &&
        !arc.isPogo &&
        arc.comboStep !== 3)
    ) {
      drawThrustShockCone(ctx, arc, prog, pal);
      continue;
    }

    // 2. POLEARM / HALBERD 360° HELICOPTER CLEAVE (Hits BOTH front & back with gold-bronze ring!)
    if (vk === "polearm_360") {
      const alpha360 = Math.max(0, 1 - Math.pow(prog, 1.45));
      const r360 = arc.radius * (0.94 + prog * 0.12);
      const rotSpin = prog * Math.PI * 2.4 * arc.facing;
      ctx.save();
      ctx.translate(arc.x, arc.y - 4);
      ctx.scale(1, 0.48); // Dramatic perspective ellipse wrapping front AND back of hero!
      ctx.rotate(rotSpin);

      ctx.save();
      ctx.globalCompositeOperation = "lighter";
      ctx.globalAlpha = alpha360 * 0.62;
      ctx.fillStyle = "#f59e0b";
      traceTaperedCrescent(ctx, r360 + 6, 0, Math.PI * 1.92, 30, 0.55);
      ctx.fill();
      ctx.restore();

      ctx.globalAlpha = alpha360 * 0.92;
      ctx.fillStyle = "#fbbf24";
      traceTaperedCrescent(ctx, r360, 0.15, Math.PI * 1.85, 20, 0.62);
      ctx.fill();

      ctx.globalCompositeOperation = "lighter";
      ctx.globalAlpha = alpha360 * 0.95;
      ctx.fillStyle = "#FFFBEB";
      traceTaperedCrescent(ctx, r360 + 2, 0.4, Math.PI * 1.65, 8, 0.72);
      ctx.fill();
      ctx.restore();
      continue;
    }

    // 3. JADE DAGGERS HIT 3 CROSS-X REND & HIT 4 ACROBATIC SPIN-DASH CROSS-CUT
    if (vk === "dagger_cross" || vk === "dagger_spindash") {
      const alphaD = Math.max(0, 1 - Math.pow(prog, 1.45));
      const rD = arc.radius * (0.95 + prog * 0.14);
      ctx.save();
      ctx.translate(arc.x + arc.facing * (vk === "dagger_spindash" ? 8 : 26), arc.y - 4);
      ctx.scale(arc.facing, 1);

      // Blistering Cross-X twin turquoise slashes!
      for (const tilt of [-0.62, 0.62]) {
        ctx.save();
        ctx.rotate(tilt);
        ctx.globalCompositeOperation = "lighter";
        ctx.globalAlpha = alphaD * 0.68;
        ctx.fillStyle = "#2EE8C8";
        ctx.beginPath();
        ctx.ellipse(0, 0, rD * 0.85, 13 * (1 - prog * 0.45), 0, 0, Math.PI * 2);
        ctx.fill();

        ctx.globalAlpha = alphaD * 0.95;
        ctx.fillStyle = "#ECFEFF";
        ctx.beginPath();
        ctx.ellipse(0, 0, rD * 0.78, 4.5 * (1 - prog * 0.4), 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      if (vk === "dagger_spindash") {
        // Spinning turquoise cyclone ring around the acrobatic cross-cut!
        ctx.save();
        ctx.globalCompositeOperation = "lighter";
        ctx.globalAlpha = alphaD * 0.85;
        ctx.strokeStyle = "#2EE8C8";
        ctx.lineWidth = 4.5 * (1 - prog * 0.5);
        ctx.beginPath();
        ctx.arc(0, 0, rD * 0.78, prog * 5, prog * 5 + Math.PI * 1.65);
        ctx.stroke();
        ctx.restore();
      }
      ctx.restore();
      continue;
    }

    // 4. SHANGO DOUBLE-AXE HIT 2: SKY-TO-GROUND CRACKLING CYAN LIGHTNING BOLT + MASSIVE OVERHEAD SLAM!
    if (vk === "shango_thunder") {
      const strikeX = arc.x + arc.facing * 56;
      const strikeY = arc.y + 26;
      const boltAlpha = Math.max(0, 1 - prog * 1.45);
      if (boltAlpha > 0.02) {
        ctx.save();
        ctx.globalCompositeOperation = "lighter";
        const drawBolt = (width: number, color: string, alphaVal: number) => {
          ctx.globalAlpha = alphaVal;
          ctx.strokeStyle = color;
          ctx.lineWidth = width;
          ctx.lineCap = "round";
          ctx.lineJoin = "round";
          ctx.beginPath();
          let bx = strikeX - arc.facing * 18;
          let by = strikeY - 240;
          ctx.moveTo(bx, by);
          for (let s = 1; s <= 7; s++) {
            const frac = s / 7;
            const jitter = (s % 2 === 0 ? 1 : -1) * (16 - s * 1.6) * arc.facing;
            bx = strikeX + (s === 7 ? 0 : jitter);
            by = strikeY - 240 * (1 - frac);
            ctx.lineTo(bx, by);
          }
          ctx.stroke();
        };
        drawBolt(16, "#0ea5e9", boltAlpha * 0.45);
        drawBolt(7, "#4DD2FF", boltAlpha * 0.88);
        drawBolt(2.6, "#FFFFFF", boltAlpha);
        ctx.restore();
      }
      // Fall through to also render the massive cyan overhead slam crescent!
    }

    const alpha = Math.max(0, 1 - Math.pow(prog, 1.55));
    const combo = arc.comboStep ?? 1;
    const isPogo = !!arc.isPogo || arc.dir === "down" || arc.attackDir === "down";
    const isUpSlash = arc.attackDir === "up";
    const isSlideUppercut = arc.attackDir === "slide_uppercut";
    const isHit2 = !isPogo && !isUpSlash && !isSlideUppercut && (combo === 2 || arc.dir === "up");
    const isHit3 =
      !isPogo &&
      !isUpSlash &&
      !isSlideUppercut &&
      (combo >= 3 || vk === "shango_thunder" || vk === "polearm_slam" || vk === "macuahuitl_exec");

    // Distinct sweep geometry per attack direction, weapon class & combo hit!
    let startAng = -1.35;
    let endAng = 1.05;
    let radius = arc.radius * 0.78;
    let maxThick = 24;
    let ox = 10;
    let oy = -2;
    let leadBias = 0.65;

    if (isPogo) {
      startAng = 0.14;
      endAng = Math.PI - 0.14;
      radius = arc.radius * 0.72;
      maxThick = 25;
      ox = 0;
      oy = 14;
      leadBias = 0.5;
    } else if (isSlideUppercut) {
      startAng = 1.25;
      endAng = -1.85;
      radius = arc.radius * 0.96;
      maxThick = 34;
      ox = 14;
      oy = -10;
      leadBias = 0.72;
    } else if (isUpSlash) {
      startAng = -2.85;
      endAng = -0.25;
      radius = arc.radius * 0.84;
      maxThick = 28;
      ox = 6;
      oy = -18;
      leadBias = 0.58;
    } else if (vk === "polearm_sweep") {
      // Extra-wide, elongated horizontal bronze sweep!
      startAng = -0.95;
      endAng = 0.82;
      radius = arc.radius * 1.08;
      maxThick = 24;
      ox = 22;
      oy = -2;
      leadBias = 0.74;
    } else if (vk === "shango_cleave") {
      // Heavy juggernaut wide sweeping arc!
      startAng = -1.65;
      endAng = 1.22;
      radius = arc.radius * 0.98;
      maxThick = 38;
      ox = 14;
      oy = -2;
      leadBias = 0.7;
    } else if (vk === "mambele_throw") {
      // Side-arm emerald spin-release arc!
      startAng = -1.1;
      endAng = 0.95;
      radius = arc.radius * 0.9;
      maxThick = 22;
      ox = 16;
      oy = -4;
      leadBias = 0.78;
    } else if (isHit3) {
      // Massive 200-deg vertical-to-ground overhead finisher slam!
      startAng = -2.25;
      endAng = 1.28;
      radius = arc.radius * 1.06;
      maxThick = 36;
      ox = 14;
      oy = -6;
      leadBias = 0.72;
    } else if (isHit2) {
      // Reverse low-front to high-overhead uppercut curve!
      startAng = 1.12;
      endAng = -1.52;
      radius = arc.radius * 0.84;
      maxThick = 27;
      ox = 12;
      oy = -4;
      leadBias = 0.7;
    } else {
      // Hit 1: Crisp forward cleave angled slightly downward
      startAng = -1.25;
      endAng = 1.08;
      radius = arc.radius * (vk === "dagger_fast" ? 0.74 : 0.84);
      maxThick = vk === "dagger_fast" ? 19 : 26;
      ox = 12;
      oy = 0;
      leadBias = 0.68;
    }

    // Dynamic sweep-out animation: leading tip rockets forward on early frames, tail peels away cleanly!
    const sweepTail = startAng + (endAng - startAng) * Math.max(0, (prog - 0.18) * 0.82);
    const sweepHead = startAng + (endAng - startAng) * Math.min(1, 0.52 + prog * 0.95);
    const liveThick = maxThick * (1 - prog * 0.42);
    const liveRadius = radius * (0.94 + prog * 0.12);

    ctx.save();
    ctx.translate(arc.x, arc.y);
    if (!isPogo) ctx.scale(arc.facing, 1);
    ctx.translate(ox, oy);

    // -------------------------------------------------------------------------
    // LAYER 1: OUTER ADDITIVE BLOOM AURA (Wide glowing cultural element aura)
    // -------------------------------------------------------------------------
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    ctx.globalAlpha = alpha * 0.58;
    ctx.fillStyle = pal.outerGlow;
    traceTaperedCrescent(ctx, liveRadius + 4, sweepTail, sweepHead, liveThick * 1.48, leadBias);
    ctx.fill();
    ctx.restore();

    // -------------------------------------------------------------------------
    // LAYER 2: BOLD PAINTERLY MID-BODY SMEAR + CARVED MOTION SPEED-LINES
    // -------------------------------------------------------------------------
    ctx.save();
    ctx.globalAlpha = alpha * 0.95;
    ctx.fillStyle = pal.midBody;
    traceTaperedCrescent(ctx, liveRadius, sweepTail, sweepHead, liveThick, leadBias);
    ctx.fill();

    // Dark volcanic/elemental motion streak carved inside the trailing body for Dead Cells contrast
    ctx.globalAlpha = alpha * 0.72;
    ctx.fillStyle = pal.darkStreak;
    traceTaperedCrescent(ctx, liveRadius - liveThick * 0.22, sweepTail, sweepHead - (sweepHead - sweepTail) * 0.14, liveThick * 0.36, 0.55);
    ctx.fill();

    // 2 crisp trailing speed-line ribbons inside the arc
    ctx.strokeStyle = pal.outerGlow;
    ctx.lineWidth = isHit3 ? 2.6 : 1.9;
    ctx.lineCap = "round";
    for (let s = 0; s < 2; s++) {
      const sr = liveRadius - liveThick * (0.28 + s * 0.28);
      if (sr < 8) continue;
      const a0 = sweepTail + (sweepHead - sweepTail) * (0.1 + s * 0.12);
      const a1 = sweepHead - (sweepHead - sweepTail) * (0.06 + s * 0.12);
      ctx.beginPath();
      ctx.arc(0, 0, sr, Math.min(a0, a1), Math.max(a0, a1));
      ctx.stroke();
    }
    ctx.restore();

    // -------------------------------------------------------------------------
    // LAYER 3: RAZOR-BRIGHT WHITE-GOLD INNER LEADING CORE (Flashes crisp then peels)
    // -------------------------------------------------------------------------
    const coreAlpha = Math.max(0, 1 - prog * 1.48);
    if (coreAlpha > 0.02) {
      ctx.save();
      ctx.globalCompositeOperation = "lighter";
      ctx.globalAlpha = coreAlpha;
      ctx.fillStyle = pal.innerCore;
      const coreTail = sweepTail + (sweepHead - sweepTail) * 0.18;
      traceTaperedCrescent(ctx, liveRadius + 1.5, coreTail, sweepHead, liveThick * 0.36, 0.78);
      ctx.fill();
      ctx.restore();
    }

    // Directional tip spark streaks flying off the leading edge of the arc!
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    ctx.globalAlpha = alpha * 0.92;
    ctx.strokeStyle = pal.sparkColor;
    ctx.lineWidth = 2.0;
    ctx.lineCap = "round";
    const dirSign = sweepHead >= sweepTail ? 1 : -1;
    for (let k = 0; k < (isHit3 ? 5 : 3); k++) {
      const spAng = sweepHead - dirSign * (0.08 + k * 0.16);
      const sr = liveRadius + (k % 2 === 0 ? 6 : -4) + prog * 14;
      const px = Math.cos(spAng) * sr;
      const py = Math.sin(spAng) * sr;
      const tx = -Math.sin(spAng) * dirSign * (10 + k * 4);
      const ty = Math.cos(spAng) * dirSign * (10 + k * 4);
      ctx.beginPath();
      ctx.moveTo(px, py);
      ctx.lineTo(px + tx, py + ty);
      ctx.stroke();
    }
    ctx.restore();

    ctx.restore();
  }
}

/**
 * Renders bright multi-point star-burst impact flashes at exact enemy contact points.
 */
export function drawImpactStarbursts(ctx: CanvasRenderingContext2D, bursts: ImpactStarburst[]) {
  for (const b of bursts) {
    const prog = Math.max(0, Math.min(1, 1 - b.timer / Math.max(0.001, b.maxTimer)));
    const alpha = Math.max(0, 1 - prog * 1.15);
    const rad = b.radius * (0.55 + prog * 0.75);

    ctx.save();
    ctx.translate(b.x, b.y);
    ctx.rotate(b.rot);
    ctx.globalCompositeOperation = "lighter";

    // Outer colored 4-point star
    ctx.globalAlpha = alpha * 0.88;
    ctx.fillStyle = b.color;
    ctx.beginPath();
    const pts = 8;
    for (let i = 0; i < pts; i++) {
      const ang = (i / pts) * Math.PI * 2;
      const r = i % 2 === 0 ? rad : rad * 0.24;
      if (i === 0) ctx.moveTo(Math.cos(ang) * r, Math.sin(ang) * r);
      else ctx.lineTo(Math.cos(ang) * r, Math.sin(ang) * r);
    }
    ctx.closePath();
    ctx.fill();

    // Blinding white-gold center flash
    ctx.globalAlpha = Math.max(0, 1 - prog * 1.6);
    ctx.fillStyle = b.coreColor;
    ctx.beginPath();
    ctx.arc(0, 0, rad * 0.34, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();
  }
}

/**
 * Renders jump launch dust rings, double-jump glowing turquoise/gold wind rings,
 * pogo bounce rings, and Hit-3 ground shockwave cracks.
 */
export function drawRingBursts(ctx: CanvasRenderingContext2D, rings: RingBurst[]) {
  for (const r of rings) {
    const prog = Math.max(0, Math.min(1, 1 - r.timer / Math.max(0.001, r.maxTimer)));
    const alpha = Math.max(0, 1 - prog);
    const curR = r.radius + (r.maxRadius - r.radius) * Math.pow(prog, 0.65);

    ctx.save();
    ctx.translate(r.x, r.y);
    if (
      r.kind === "double_jump" ||
      r.kind === "pogo" ||
      r.kind === "clash" ||
      r.kind === "parry_ring"
    ) {
      ctx.globalCompositeOperation = "lighter";
    }

    ctx.globalAlpha = alpha * 0.92;
    ctx.strokeStyle = r.color;
    ctx.lineWidth = (r.kind === "slam_crack" || r.kind === "clash" ? 4.4 : 3.2) * (1 - prog * 0.62);
    ctx.beginPath();
    ctx.ellipse(0, 0, curR, curR * r.flatY, 0, 0, Math.PI * 2);
    ctx.stroke();

    // Inner bright metallic ring + cross-gleam for Blade Clash & Perfect Parry!
    if (r.kind === "clash" || r.kind === "parry_ring") {
      ctx.strokeStyle = r.kind === "clash" ? "#ffffff" : "#FFF8E7";
      ctx.lineWidth = 2.2 * (1 - prog * 0.5);
      ctx.beginPath();
      ctx.ellipse(0, 0, curR * 0.68, curR * 0.68 * r.flatY, 0, 0, Math.PI * 2);
      ctx.stroke();

      if (r.kind === "clash") {
        const beamLen = curR * 1.35 * (1 - prog * 0.35);
        ctx.strokeStyle = "#FFF8E7";
        ctx.lineWidth = 3.2 * (1 - prog);
        ctx.beginPath();
        ctx.moveTo(-beamLen, 0);
        ctx.lineTo(beamLen, 0);
        ctx.moveTo(0, -beamLen * 0.85);
        ctx.lineTo(0, beamLen * 0.85);
        ctx.stroke();
      }
    }

    // Hit 3 Ground Impact Shockwave Crack lines radiating out along the stone!
    if (r.kind === "slam_crack") {
      ctx.strokeStyle = "#FFF8E7";
      ctx.lineWidth = 2.2 * (1 - prog * 0.5);
      for (const dir of [-1, 1]) {
        ctx.beginPath();
        ctx.moveTo(dir * 8, 0);
        ctx.lineTo(dir * (curR * 0.55), -5 * (1 - prog));
        ctx.lineTo(dir * curR, 2);
        ctx.stroke();
      }
    }

    ctx.restore();
  }
}

/**
 * Draws crisp subtle white aerodynamic wind-streak lines rushing past sprinting heroes.
 */
export function drawSprintWindStreaks(ctx: CanvasRenderingContext2D, players: PlayerState[], time: number) {
  ctx.save();
  for (const p of players) {
    if (!p.active || !p.isSprinting || !p.onGround || Math.abs(p.vx) < 280) continue;
    ctx.strokeStyle = "rgba(248, 250, 252, 0.45)";
    ctx.lineWidth = 1.6;
    ctx.lineCap = "round";
    for (let i = 0; i < 3; i++) {
      const phase = ((time * 9 + i * 0.37) % 1);
      const sx = p.x - p.facing * (10 + phase * 42);
      const sy = p.y - 14 - i * 16 + Math.sin(time * 12 + i) * 2;
      const len = 18 + (1 - phase) * 16;
      ctx.globalAlpha = (1 - phase) * 0.62;
      ctx.beginPath();
      ctx.moveTo(sx, sy);
      ctx.lineTo(sx - p.facing * len, sy);
      ctx.stroke();
    }
  }
  ctx.restore();
}

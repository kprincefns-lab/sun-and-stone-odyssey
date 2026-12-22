import rigManifestJson from "@/data/rigManifest.json";
import {
  CapeClothChain,
  P1_CAPE_STYLE,
  P2_CAPE_STYLE,
  type CapeStyle,
} from "./clothPhysics";
import {
  createNeutralPose,
  layerUpperBodyAim,
  lerpPose,
  sampleAnimationPose,
  type AnimState,
  type BonePose,
  type WeaponAnimStyle,
} from "./playerAnimations";

interface PartSpec {
  src: string;
  naturalW: number;
  naturalH: number;
  drawW: number;
  drawH: number;
  pivotX: number;
  pivotY: number;
}

interface RigGeometry {
  pelvisHeight: number;
  neckOffset: [number, number];
  capeAnchor: [number, number];
  shoulderFront: [number, number];
  shoulderBack: [number, number];
  hipFront: [number, number];
  hipBack: [number, number];
  upperArmLen: number;
  forearmLen: number;
  thighLen: number;
  shinLen: number;
}

interface RigDef {
  id: string;
  drawOrder: string[];
  geometry: RigGeometry;
  parts: Record<string, PartSpec>;
}

interface WeaponSpriteSpec {
  src: string;
  naturalW: number;
  naturalH: number;
  drawW: number;
  drawH: number;
  gripX: number;
  gripY: number;
  style: WeaponAnimStyle;
}

interface RigManifest {
  version: number;
  rigs: Record<"p1" | "p2", RigDef>;
  weapons: Record<string, WeaponSpriteSpec>;
}

export const RIG_MANIFEST = rigManifestJson as unknown as RigManifest;

export interface SolvedSkeleton {
  rootX: number;
  rootY: number;
  pelvisX: number;
  pelvisY: number;
  neckX: number;
  neckY: number;
  capeX: number;
  capeY: number;
  shFX: number;
  shFY: number;
  elbFX: number;
  elbFY: number;
  handFX: number;
  handFY: number;
  shBX: number;
  shBY: number;
  elbBX: number;
  elbBY: number;
  handBX: number;
  handBY: number;
  hipFX: number;
  hipFY: number;
  kneeFX: number;
  kneeFY: number;
  hipBX: number;
  hipBY: number;
  kneeBX: number;
  kneeBY: number;
  aTorso: number;
  aHead: number;
  aUArmF: number;
  aFArmF: number;
  aUArmB: number;
  aFArmB: number;
  aThighF: number;
  aShinF: number;
  aThighB: number;
  aShinB: number;
  aWeapon: number;
  bodySpin: number;
  scaleX: number;
  scaleY: number;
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
  const lx = dx * ca - dy * sa;
  const ly = dx * sa + dy * ca;
  return [ox + lx * facing, oy + ly];
}

/**
 * Forward Kinematics solver mapping a BonePose + world foot position into exact world joint coordinates.
 */
export function solveSkeletonFK(
  rigId: "p1" | "p2",
  worldX: number,
  worldY: number,
  facing: 1 | -1,
  pose: BonePose,
  extraScaleX = 1,
  extraScaleY = 1
): SolvedSkeleton {
  const g = RIG_MANIFEST.rigs[rigId].geometry;
  const sy = pose.scaleY * extraScaleY;
  const sx = pose.scaleX * extraScaleX;

  const pelvisX = worldX + pose.pelvisX * facing * sx;
  const pelvisY = worldY - (g.pelvisHeight - pose.pelvisY) * sy;

  const aTorso = pose.torso;
  const aHead = aTorso + pose.head;
  const aUArmF = aTorso + pose.uArmF;
  const aFArmF = aUArmF + pose.fArmF;
  const aUArmB = aTorso + pose.uArmB;
  const aFArmB = aUArmB + pose.fArmB;
  const aThighF = pose.thighF;
  const aShinF = aThighF + pose.shinF;
  const aThighB = pose.thighB;
  const aShinB = aThighB + pose.shinB;
  const aWeapon = aFArmF + pose.weapon;

  const [neckX, neckY] = rotPt(pelvisX, pelvisY, g.neckOffset[0] * sx, g.neckOffset[1] * sy, aTorso, facing);
  const [capeX, capeY] = rotPt(pelvisX, pelvisY, g.capeAnchor[0] * sx, g.capeAnchor[1] * sy, aTorso, facing);
  const [shFX, shFY] = rotPt(pelvisX, pelvisY, g.shoulderFront[0] * sx, g.shoulderFront[1] * sy, aTorso, facing);
  const [shBX, shBY] = rotPt(pelvisX, pelvisY, g.shoulderBack[0] * sx, g.shoulderBack[1] * sy, aTorso, facing);

  const [hipFX, hipFY] = rotPt(pelvisX, pelvisY, g.hipFront[0] * sx, g.hipFront[1] * sy, 0, facing);
  const [hipBX, hipBY] = rotPt(pelvisX, pelvisY, g.hipBack[0] * sx, g.hipBack[1] * sy, 0, facing);

  const [elbFX, elbFY] = rotPt(shFX, shFY, 0, g.upperArmLen * sy, aUArmF, facing);
  const [handFX, handFY] = rotPt(elbFX, elbFY, 0, g.forearmLen * sy, aFArmF, facing);

  const [elbBX, elbBY] = rotPt(shBX, shBY, 0, g.upperArmLen * sy, aUArmB, facing);
  const [handBX, handBY] = rotPt(elbBX, elbBY, 0, g.forearmLen * sy, aFArmB, facing);

  const [kneeFX, kneeFY] = rotPt(hipFX, hipFY, 0, g.thighLen * sy, aThighF, facing);
  const [kneeBX, kneeBY] = rotPt(hipBX, hipBY, 0, g.thighLen * sy, aThighB, facing);

  return {
    rootX: worldX,
    rootY: worldY,
    pelvisX,
    pelvisY,
    neckX,
    neckY,
    capeX,
    capeY,
    shFX,
    shFY,
    elbFX,
    elbFY,
    handFX,
    handFY,
    shBX,
    shBY,
    elbBX,
    elbBY,
    handBX,
    handBY,
    hipFX,
    hipFY,
    kneeFX,
    kneeFY,
    hipBX,
    hipBY,
    kneeBX,
    kneeBY,
    aTorso,
    aHead,
    aUArmF,
    aFArmF,
    aUArmB,
    aFArmB,
    aThighF,
    aShinF,
    aThighB,
    aShinB,
    aWeapon,
    bodySpin: pose.bodySpin ?? 0,
    scaleX: sx,
    scaleY: sy,
  };
}

/**
 * Per-hero stateful rig animator managing smooth 70-100ms cross-fade pose blending
 * and live 6-node Verlet cape physics.
 */
export class HeroRigInstance {
  public readonly rigId: "p1" | "p2";
  public readonly capeStyle: CapeStyle;
  public readonly cape = new CapeClothChain();

  private currentState: AnimState = "IDLE";
  private prevPose: BonePose = createNeutralPose();
  public blendedPose: BonePose = createNeutralPose();
  private blendTimer = 1;
  private blendDuration = 0.095;
  private clock = 0;

  constructor(rigId: "p1" | "p2") {
    this.rigId = rigId;
    this.capeStyle = rigId === "p1" ? P1_CAPE_STYLE : P2_CAPE_STYLE;
  }

  public update(params: {
    animState: AnimState;
    animProgress: number;
    weaponId: string;
    worldX: number;
    worldY: number;
    vx: number;
    vy: number;
    facing: 1 | -1;
    onGround: boolean;
    dashingOrGrappling: boolean;
    isSprinting?: boolean;
    isSliding?: boolean;
    jumpPhase?: string;
    aimAngle?: number;
    dt: number;
    instantPose?: boolean;
  }): SolvedSkeleton {
    this.clock += params.dt;
    const wMeta = RIG_MANIFEST.weapons[params.weaponId];
    const wStyle: WeaponAnimStyle = wMeta?.style ?? "cleave";

    if (params.animState !== this.currentState) {
      this.prevPose = { ...this.blendedPose };
      this.currentState = params.animState;
      this.blendTimer = params.instantPose ? 1 : 0;
      this.blendDuration =
        params.animState.startsWith("COMBO_") ||
        params.animState === "DASH" ||
        params.animState === "SLIDE" ||
        params.animState === "SLIDE_UPPERCUT" ||
        params.animState === "UP_SLASH" ||
        params.animState === "DASH_LUNGE" ||
        params.animState === "JUMP_LAUNCH" ||
        params.animState === "DOUBLE_JUMP_FLIP" ||
        params.animState === "LAND_SQUASH"
          ? 0.05
          : 0.09;
    }

    let targetPose = sampleAnimationPose(
      params.animState,
      this.clock,
      params.animProgress,
      wStyle,
      params.aimAngle,
      params.weaponId
    );

    // Upper-body layering: keep legs walking/sprinting/jumping while aiming RANGED_SHOT or GRAPPLE_ZIP
    if (
      (params.animState === "RANGED_SHOT" || params.animState === "GRAPPLE_ZIP") &&
      (Math.abs(params.vx) > 25 || !params.onGround)
    ) {
      const locoState: AnimState = !params.onGround
        ? params.vy < 0
          ? "JUMP_LAUNCH"
          : "FALL_FAST"
        : params.isSprinting
          ? "SPRINT"
          : "WALK";
      const locoPose = sampleAnimationPose(locoState, this.clock, 0.5, wStyle);
      targetPose = layerUpperBodyAim(locoPose, targetPose, 1.0);
    }

    if (
      params.instantPose ||
      params.animState === "DOUBLE_JUMP_FLIP" ||
      params.animState === "COMBO_4"
    ) {
      this.blendedPose = targetPose;
      this.blendTimer = 1;
    } else {
      this.blendTimer = Math.min(1, this.blendTimer + params.dt / this.blendDuration);
      this.blendedPose = lerpPose(this.prevPose, targetPose, this.blendTimer);
    }

    const solved = solveSkeletonFK(
      this.rigId,
      params.worldX,
      params.worldY,
      params.facing,
      this.blendedPose
    );

    // Violent cape snap impulse during the snap phase of combo/uppercut/lunge swings!
    const isAttackSnap =
      (params.animState.startsWith("COMBO_") ||
        params.animState === "SLIDE_UPPERCUT" ||
        params.animState === "UP_SLASH" ||
        params.animState === "DASH_LUNGE") &&
      params.animProgress >= 0.14 &&
      params.animProgress <= 0.62;
    const slashImpulse = isAttackSnap
      ? params.animState === "COMBO_3" || params.animState === "SLIDE_UPPERCUT"
        ? 1.55
        : 1.05
      : 0;

    this.cape.update(
      solved.capeX,
      solved.capeY,
      params.vx,
      params.vy,
      params.facing,
      params.dashingOrGrappling,
      params.dt,
      {
        isSprinting: params.isSprinting || params.animState === "SPRINT",
        isSliding: params.isSliding || params.animState === "SLIDE",
        jumpPhase: params.jumpPhase,
        slashImpulse,
      }
    );

    return solved;
  }
}

export function getWeaponAnimStyle(weaponId: string): WeaponAnimStyle {
  return RIG_MANIFEST.weapons[weaponId]?.style ?? "cleave";
}

export function getAllRigImageUrls(): string[] {
  const urls: string[] = [];
  for (const r of Object.values(RIG_MANIFEST.rigs)) {
    for (const p of Object.values(r.parts)) urls.push(p.src);
  }
  for (const w of Object.values(RIG_MANIFEST.weapons)) urls.push(w.src);
  return urls;
}

/**
 * Draws the complete articulated cutout skeleton, flowing Verlet cape, and weapon snapped to hand_front.
 */
export function drawCutoutSkeleton(
  ctx: CanvasRenderingContext2D,
  rigId: "p1" | "p2",
  solved: SolvedSkeleton,
  facing: 1 | -1,
  weaponId: string,
  getImg: (src: string) => HTMLImageElement | null,
  options?: {
    cape?: CapeClothChain;
    capeStyle?: CapeStyle;
    dashing?: boolean;
    alpha?: number;
    hurtFlash?: boolean;
    debugJoints?: boolean;
    scaleMul?: number;
  }
) {
  const rig = RIG_MANIFEST.rigs[rigId];
  const parts = rig.parts;
  const sMul = options?.scaleMul ?? 1;

  ctx.save();
  if (options?.alpha !== undefined) ctx.globalAlpha *= options.alpha;

  // 1. Physics Cape behind body (stays in world space so it trails cleanly even during somersaults!)
  if (options?.cape && options?.capeStyle) {
    options.cape.render(ctx, options.capeStyle, facing, !!options.dashing);
  }

  // Optional 360-degree tucked somersault spin cleanly around pelvis pivot (zero limb detachment!)
  if (Math.abs(solved.bodySpin) > 0.001) {
    ctx.translate(solved.pelvisX, solved.pelvisY);
    ctx.rotate(solved.bodySpin * facing);
    ctx.translate(-solved.pelvisX, -solved.pelvisY);
  }

  const drawPart = (key: string, wx: number, wy: number, ang: number) => {
    const spec = parts[key];
    if (!spec) return;
    const img = getImg(spec.src);
    if (!img) return;
    const dw = spec.drawW * sMul;
    const dh = spec.drawH * sMul;
    ctx.save();
    ctx.translate(wx, wy);
    ctx.scale(facing, 1);
    ctx.rotate(ang);
    ctx.drawImage(img, -spec.pivotX * dw, -spec.pivotY * dh, dw, dh);
    ctx.restore();
  };

  // 2. Strict Hierarchical Draw Order (back -> torso -> head -> front limbs -> weapon)
  drawPart("upper_arm_back", solved.shBX, solved.shBY, solved.aUArmB);
  drawPart("forearm_back", solved.elbBX, solved.elbBY, solved.aFArmB);
  if (parts.offhand_shield) {
    drawPart("offhand_shield", solved.handBX, solved.handBY, solved.aFArmB + 0.12);
  }
  drawPart("thigh_back", solved.hipBX, solved.hipBY, solved.aThighB);
  drawPart("shin_back", solved.kneeBX, solved.kneeBY, solved.aShinB);
  drawPart("torso", solved.pelvisX, solved.pelvisY, solved.aTorso);
  drawPart("cape_collar", solved.neckX, solved.neckY + 2 * sMul, solved.aTorso);
  drawPart("head", solved.neckX, solved.neckY, solved.aHead);
  drawPart("thigh_front", solved.hipFX, solved.hipFY, solved.aThighF);
  drawPart("shin_front", solved.kneeFX, solved.kneeFY, solved.aShinF);
  drawPart("upper_arm_front", solved.shFX, solved.shFY, solved.aUArmF);
  drawPart("forearm_front", solved.elbFX, solved.elbFY, solved.aFArmF);

  // 3. Weapon snapped cleanly to hand_front weapon_socket at (gripX, gripY)
  const wSpec = RIG_MANIFEST.weapons[weaponId] ?? RIG_MANIFEST.weapons.macuahuitl;
  if (wSpec) {
    const wImg = getImg(wSpec.src);
    if (wImg) {
      const dw = wSpec.drawW * sMul;
      const dh = wSpec.drawH * sMul;
      ctx.save();
      ctx.translate(solved.handFX, solved.handFY);
      ctx.scale(facing, 1);
      ctx.rotate(solved.aWeapon);
      ctx.drawImage(wImg, -wSpec.gripX * dw, -wSpec.gripY * dh, dw, dh);
      ctx.restore();
    }
  }

  // Hurt crimson flash pulse
  if (options?.hurtFlash) {
    ctx.fillStyle = "rgba(251, 113, 133, 0.35)";
    ctx.beginPath();
    ctx.arc(solved.pelvisX, solved.pelvisY - 8, 28 * sMul, 0, Math.PI * 2);
    ctx.fill();
  }

  // Optional joint debug dots
  if (options?.debugJoints) {
    const pts: Array<[number, number]> = [
      [solved.rootX, solved.rootY],
      [solved.pelvisX, solved.pelvisY],
      [solved.neckX, solved.neckY],
      [solved.shFX, solved.shFY],
      [solved.elbFX, solved.elbFY],
      [solved.handFX, solved.handFY],
      [solved.hipFX, solved.hipFY],
      [solved.kneeFX, solved.kneeFY],
    ];
    ctx.fillStyle = "#ff2828";
    ctx.strokeStyle = "#ffffff";
    ctx.lineWidth = 1;
    for (const [jx, jy] of pts) {
      ctx.beginPath();
      ctx.arc(jx, jy, 3, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
  }

  ctx.restore();
}

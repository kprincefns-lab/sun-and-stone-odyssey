import { sampleWeaponComboPose } from "./weaponCombos";

export type AnimState =
  | "IDLE"
  | "WALK"
  | "SPRINT"
  | "RUN"
  | "TURN_SKID"
  | "JUMP_LAUNCH"
  | "JUMP_RISE"
  | "JUMP_APEX"
  | "DOUBLE_JUMP_FLIP"
  | "FALL_FAST"
  | "FALL"
  | "LAND_SQUASH"
  | "LAND"
  | "WALL_SLIDE"
  | "LEDGE_MANTLE"
  | "DASH"
  | "SLIDE"
  | "SLIDE_UPPERCUT"
  | "UP_SLASH"
  | "DASH_LUNGE"
  | "COMBO_1"
  | "COMBO_2"
  | "COMBO_3"
  | "COMBO_4"
  | "AERIAL_SLASH"
  | "AERIAL_POGO"
  | "RANGED_SHOT"
  | "GRAPPLE_ZIP"
  | "PARRY_STANCE"
  | "PVP_STAGGERED"
  | "HEAL_GOURD"
  | "HURT_RECOIL"
  | "DOWNED_KNEEL";

export type WeaponAnimStyle = "cleave" | "thrust" | "heavy" | "flurry" | "ranged" | "bow";

/**
 * Bone angles in radians (Canvas2D CW positive when facing RIGHT).
 * Zero-angle convention: limbs point straight DOWN.
 * Anatomical invariants enforced across all keyframes:
 *  - shinF >= 0, shinB >= 0 (knees only bend naturally backward)
 *  - fArmF <= 0, fArmB <= 0 (elbows only bend naturally forward/up)
 */
export interface BonePose {
  pelvisX: number;
  pelvisY: number; // vertical offset from neutral pelvisHeight (+ = crouch down, - = stretch up)
  scaleX: number;
  scaleY: number;
  bodySpin?: number; // full-body somersault rotation around pelvis (rad, CW when facing right)
  torso: number;
  head: number;
  uArmF: number;
  fArmF: number;
  uArmB: number;
  fArmB: number;
  thighF: number;
  shinF: number;
  thighB: number;
  shinB: number;
  weapon: number; // rotation relative to forearm_front
  weaponExtend: number; // extra forward thrust px (kept 0 so grip stays locked in fist)
}

export function createNeutralPose(): BonePose {
  return {
    pelvisX: 0,
    pelvisY: 0,
    scaleX: 1,
    scaleY: 1,
    bodySpin: 0,
    torso: 0.05,
    head: -0.02,
    uArmF: -0.22,
    fArmF: -0.68,
    uArmB: 0.24,
    fArmB: -0.45,
    thighF: -0.22,
    shinF: 0.24,
    thighB: 0.20,
    shinB: 0.14,
    weapon: -0.25,
    weaponExtend: 0,
  };
}

export function cubicEaseInOut(t: number): number {
  const c = Math.max(0, Math.min(1, t));
  return c < 0.5 ? 4 * c * c * c : 1 - Math.pow(-2 * c + 2, 3) / 2;
}

export function lerpPose(a: BonePose, b: BonePose, t: number): BonePose {
  const e = cubicEaseInOut(t);
  const sA = a.bodySpin ?? 0;
  const sB = b.bodySpin ?? 0;
  return {
    pelvisX: a.pelvisX + (b.pelvisX - a.pelvisX) * e,
    pelvisY: a.pelvisY + (b.pelvisY - a.pelvisY) * e,
    scaleX: a.scaleX + (b.scaleX - a.scaleX) * e,
    scaleY: a.scaleY + (b.scaleY - a.scaleY) * e,
    bodySpin: sA + (sB - sA) * e,
    torso: a.torso + (b.torso - a.torso) * e,
    head: a.head + (b.head - a.head) * e,
    uArmF: a.uArmF + (b.uArmF - a.uArmF) * e,
    fArmF: Math.min(0, a.fArmF + (b.fArmF - a.fArmF) * e),
    uArmB: a.uArmB + (b.uArmB - a.uArmB) * e,
    fArmB: Math.min(0, a.fArmB + (b.fArmB - a.fArmB) * e),
    thighF: a.thighF + (b.thighF - a.thighF) * e,
    shinF: Math.max(0, a.shinF + (b.shinF - a.shinF) * e),
    thighB: a.thighB + (b.thighB - a.thighB) * e,
    shinB: Math.max(0, a.shinB + (b.shinB - a.shinB) * e),
    weapon: a.weapon + (b.weapon - a.weapon) * e,
    weaponExtend: a.weaponExtend + (b.weaponExtend - a.weaponExtend) * e,
  };
}

function evalKeyframes(frames: Array<{ t: number; p: BonePose }>, progress: number): BonePose {
  const u = Math.max(0, Math.min(1, progress));
  for (let i = 0; i < frames.length - 1; i++) {
    const a = frames[i];
    const b = frames[i + 1];
    if (u >= a.t && u <= b.t) {
      const span = Math.max(0.0001, b.t - a.t);
      return lerpPose(a.p, b.p, (u - a.t) / span);
    }
  }
  return frames[frames.length - 1].p;
}

/**
 * Computes exact bone pose for any locomotion, acrobatics, or 3-hit combat state.
 * `time` is continuous clock/cycle time (seconds); `stateProgress` is 0..1 for one-shot actions.
 */
export function sampleAnimationPose(
  state: AnimState,
  time: number,
  stateProgress: number,
  weaponStyle: WeaponAnimStyle = "cleave",
  aimAngle?: number,
  weaponId?: string
): BonePose {
  const base = createNeutralPose();

  switch (state) {
    case "IDLE": {
      const b = Math.sin(time * 2.8);
      const b2 = Math.sin(time * 2.8 - 0.6);
      return {
        ...base,
        pelvisY: 1.4 + b * 1.1,
        torso: 0.06 + b * 0.03,
        head: -0.04 - b * 0.025,
        uArmF: -0.18 + b2 * 0.05,
        fArmF: -0.62 - b2 * 0.06,
        uArmB: 0.24 - b2 * 0.04,
        fArmB: -0.42,
        thighF: -0.24 - b * 0.03,
        shinF: 0.28 + b * 0.04,
        thighB: 0.20 + b * 0.02,
        shinB: 0.16 + b * 0.03,
        weapon: -0.18 + b * 0.04,
      };
    }

    case "WALK": {
      // Gear 1: Upright controlled explorer jog (~8 deg torso lean, relaxed stride)
      const c = time * 8.6;
      const s = Math.sin(c);
      const sOpp = Math.sin(c + Math.PI);
      const bounce = -Math.abs(Math.cos(c)) * 2.2 + 1.5;
      const kneeF = Math.max(0.06, 0.36 + Math.cos(c) * 0.32);
      const kneeB = Math.max(0.06, 0.36 + Math.cos(c + Math.PI) * 0.32);

      return {
        ...base,
        pelvisY: bounce,
        torso: 0.14 + Math.sin(c * 2) * 0.02, // ~8 deg upright explorer lean
        head: -0.10,
        thighF: s * 0.52 - 0.04,
        shinF: kneeF,
        thighB: sOpp * 0.52 - 0.04,
        shinB: kneeB,
        uArmF: sOpp * 0.38 - 0.08,
        fArmF: -0.68 - Math.max(0, -sOpp) * 0.16,
        uArmB: s * 0.44 + 0.04,
        fArmB: -0.62 - Math.max(0, -s) * 0.18,
        weapon: -0.10 + sOpp * 0.08,
      };
    }

    case "SPRINT":
    case "RUN": {
      // Gear 2: Aggressive 28 deg forward-leaning Dead Cells / Silksong athletic sprint!
      // High front knee drive, long back-leg push-off, weapon held swept back behind the hip!
      const c = time * 15.2;
      const s = Math.sin(c);
      const sOpp = Math.sin(c + Math.PI);
      const bounce = -Math.abs(Math.cos(c)) * 4.8 + 3.6;

      const kneeF = Math.max(0.10, 0.72 + Math.cos(c) * 0.74);
      const kneeB = Math.max(0.10, 0.72 + Math.cos(c + Math.PI) * 0.74);

      return {
        ...base,
        pelvisX: 3.5,
        pelvisY: bounce,
        scaleX: 1.04,
        scaleY: 0.96,
        torso: 0.49 + Math.sin(c * 2) * 0.04, // ~28 deg aggressive athletic forward pitch!
        head: -0.34, // head tucked forward locking eyes on horizon
        thighF: s * 0.96 - 0.14,
        shinF: kneeF,
        thighB: sOpp * 0.96 - 0.14,
        shinB: kneeB,
        // Weapon arm swept back behind hip (Dead Cells / anime sword-sprint)
        uArmF: 0.68 + sOpp * 0.24,
        fArmF: -0.26 - Math.max(0, -sOpp) * 0.18,
        // Opposite arm pumps sharply forward/back
        uArmB: s * 0.88 - 0.12,
        fArmB: -1.08 - Math.max(0, -s) * 0.28,
        weapon: 0.62 + sOpp * 0.12,
      };
    }

    case "TURN_SKID": {
      // Crisp 120ms leaning-back heel-skid brake pose!
      return {
        ...base,
        pelvisX: -3,
        pelvisY: 5.5,
        scaleX: 1.08,
        scaleY: 0.92,
        torso: -0.28, // dramatic lean back braking against momentum
        head: 0.22,
        thighF: -0.82, // front leg thrust ahead planting heel into stone
        shinF: 0.18,
        thighB: 0.42,
        shinB: 0.86,
        uArmF: 0.52,
        fArmF: -0.32,
        uArmB: -0.78,
        fArmB: -0.65,
        weapon: 0.48,
      };
    }

    case "JUMP_LAUNCH":
    case "JUMP_RISE": {
      // Explosive Launch: frame-1 launch squash (0.88x H / 1.15x W) -> immediate 1.16x vertical rocket stretch!
      const u = Math.max(0, Math.min(1, stateProgress));
      const isAnticipation = state === "JUMP_LAUNCH" && u < 0.22;
      if (isAnticipation) {
        return {
          ...base,
          pelvisY: 5.5,
          scaleX: 1.15,
          scaleY: 0.88,
          torso: 0.26,
          head: -0.14,
          thighF: -0.76,
          shinF: 0.94,
          thighB: 0.36,
          shinB: 0.72,
          uArmF: 0.42,
          fArmF: -0.75,
          uArmB: 0.52,
          fArmB: -0.72,
          weapon: 0.18,
        };
      }
      return {
        ...base,
        pelvisY: -5.2,
        scaleX: 0.88,
        scaleY: 1.16, // unmistakable 1.16x vertical stretch as character rockets upward!
        torso: 0.18,
        head: -0.22,
        thighF: -1.16, // front knee driven sharply up toward chest
        shinF: 1.34,
        thighB: 0.36, // back leg extended straight down toward ground
        shinB: 0.10,
        uArmF: -1.68, // weapon arm thrown upward/back
        fArmF: -0.45,
        uArmB: 0.74,
        fArmB: -0.62,
        weapon: -0.62,
      };
    }

    case "JUMP_APEX": {
      // Compact, weightless acrobatic mid-air tuck when |vy| < 120
      const hover = Math.sin(time * 8) * 0.04;
      return {
        ...base,
        pelvisY: -2.0,
        scaleX: 1.06,
        scaleY: 0.94,
        torso: 0.42 + hover, // coiled forward tuck
        head: -0.24,
        thighF: -1.32, // knees pulled high into chest
        shinF: 1.56,
        thighB: -0.92,
        shinB: 1.48,
        uArmF: -0.65,
        fArmF: -1.15,
        uArmB: 0.55,
        fArmB: -1.10,
        weapon: 0.25,
      };
    }

    case "DOUBLE_JUMP_FLIP": {
      // Fast, readable 360-degree tucked somersault!
      const spin = Math.max(0, Math.min(1, stateProgress)) * Math.PI * 2;
      return {
        ...base,
        pelvisY: -2.5,
        scaleX: 1.04,
        scaleY: 0.96,
        bodySpin: spin,
        torso: 0.48,
        head: -0.26,
        thighF: -1.38,
        shinF: 1.65,
        thighB: -1.08,
        shinB: 1.62,
        uArmF: -0.45,
        fArmF: -1.25,
        uArmB: 0.35,
        fArmB: -1.20,
        weapon: 0.35,
      };
    }

    case "FALL_FAST":
    case "FALL": {
      // Dynamic Freefall: arms thrown wide/upward for balance, split legs, stretched torso!
      const flutter = Math.sin(time * 13) * 0.08;
      const isFast = state === "FALL_FAST";
      return {
        ...base,
        pelvisY: -2.5,
        scaleX: isFast ? 0.92 : 0.96,
        scaleY: isFast ? 1.10 : 1.04,
        torso: -0.06,
        head: 0.14,
        thighF: -0.66 + flutter,
        shinF: 0.52,
        thighB: 0.44 - flutter,
        shinB: 0.38,
        uArmF: -2.18 + flutter, // arms thrown high/wide catching rushing air!
        fArmF: -0.35,
        uArmB: -1.85 - flutter,
        fArmB: -0.42,
        weapon: -0.78,
      };
    }

    case "LAND_SQUASH":
    case "LAND": {
      // Heavy Landing Absorb (110ms): deep knee-bend crouch, 1.18x W / 0.82x H squash!
      const absorb = Math.sin(Math.min(1, stateProgress) * Math.PI);
      const peak = Math.max(absorb, state === "LAND_SQUASH" && stateProgress < 0.45 ? 0.92 : 0);
      return {
        ...base,
        pelvisY: 9.5 * peak,
        scaleX: 1 + 0.18 * peak,
        scaleY: 1 - 0.18 * peak,
        torso: 0.44 * peak + 0.06,
        head: -0.24 * peak,
        thighF: -0.96 * peak - 0.2,
        shinF: 1.24 * peak + 0.22,
        thighB: 0.46 * peak + 0.16,
        shinB: 0.98 * peak + 0.14,
        uArmF: 0.36 * peak - 0.15,
        fArmF: -0.78,
        uArmB: 0.62 * peak + 0.18,
        fArmB: -0.72,
        weapon: 0.42 * peak, // weapon dips low toward stone floor
      };
    }

    case "WALL_SLIDE": {
      // Front hand & foot braced against the wall
      return {
        ...base,
        pelvisX: 2,
        pelvisY: 1,
        torso: -0.14,
        head: 0.12,
        thighF: -0.72,
        shinF: 0.92,
        thighB: -0.18,
        shinB: 0.48,
        uArmF: -1.55,
        fArmF: -0.22,
        uArmB: 0.45,
        fArmB: -0.78,
        weapon: 0.45,
      };
    }

    case "LEDGE_MANTLE": {
      // Two-hand pull-up vault arc
      return evalKeyframes(
        [
          {
            t: 0,
            p: {
              ...base,
              pelvisY: 5,
              torso: 0.42,
              head: -0.18,
              uArmF: -1.8,
              fArmF: -0.35,
              uArmB: -1.65,
              fArmB: -0.4,
              thighF: -0.95,
              shinF: 1.25,
              thighB: 0.2,
              shinB: 0.55,
              weapon: 0.35,
            },
          },
          {
            t: 1,
            p: {
              ...base,
              pelvisY: -1,
              torso: 0.2,
              head: -0.1,
              uArmF: -0.45,
              fArmF: -0.7,
              uArmB: 0.2,
              fArmB: -0.5,
              thighF: -0.32,
              shinF: 0.34,
              thighB: 0.26,
              shinB: 0.22,
              weapon: -0.2,
            },
          },
        ],
        stateProgress
      );
    }

    case "DASH": {
      // Hyper-compressed horizontal Silksong/Dead Cells wind-lunge
      return {
        ...base,
        pelvisX: 4,
        pelvisY: 5.5,
        scaleX: 1.18,
        scaleY: 0.86,
        torso: 0.62,
        head: -0.48,
        thighF: -0.92,
        shinF: 0.88,
        thighB: 0.88,
        shinB: 0.35,
        uArmF: 0.78,
        fArmF: -0.55,
        uArmB: 0.96,
        fArmB: -0.42,
        weapon: 0.72,
      };
    }

    case "SLIDE": {
      // Low-profile baseball/shinobi tactical slide:
      // front leg extended straight forward, back knee tucked low, torso leaned back ~35 deg, weapon swept low behind hip!
      const jitter = Math.sin(time * 26) * 0.03;
      return {
        ...base,
        pelvisX: 4,
        pelvisY: 16.5, // drops body height by ~50% so character cleanly ducks under projectiles & 1-tile stone tunnels!
        scaleX: 1.14,
        scaleY: 0.86,
        torso: -0.62 + jitter, // ~35 deg lean back
        head: 0.36, // eyes locked straight ahead
        thighF: -1.42, // front leg extended straight forward along ground
        shinF: 0.08, // anatomical invariant >= 0
        thighB: 0.28,
        shinB: 1.66, // back knee tucked low under pelvis
        uArmF: 0.94, // weapon swept low behind the hip
        fArmF: -0.22,
        uArmB: -0.88, // lead balance arm reaching ahead
        fArmB: -0.36,
        weapon: 0.78,
        weaponExtend: 0,
      };
    }

    case "SLIDE_UPPERCUT": {
      // Explosive launcher cancel out of slide: springs from low crouch straight upward into a soaring rising uppercut!
      return evalKeyframes(
        [
          {
            t: 0,
            p: {
              ...base,
              pelvisX: 4,
              pelvisY: 13.5,
              scaleX: 1.14,
              scaleY: 0.86,
              torso: 0.42,
              head: -0.24,
              thighF: -1.08,
              shinF: 1.05,
              thighB: 0.46,
              shinB: 1.15,
              uArmF: 0.92,
              fArmF: -0.22,
              uArmB: 0.56,
              fArmB: -0.88,
              weapon: 0.88,
            },
          },
          {
            t: 0.38,
            p: {
              ...base,
              pelvisX: 13,
              pelvisY: -6.2,
              scaleX: 0.88,
              scaleY: 1.18,
              torso: -0.34,
              head: -0.18,
              thighF: -1.12,
              shinF: 1.24,
              thighB: 0.42,
              shinB: 0.14,
              uArmF: -2.76, // blazing vertical rising sword-uppercut!
              fArmF: -0.06,
              uArmB: 0.96,
              fArmB: -0.58,
              weapon: -0.96,
              weaponExtend: 0,
            },
          },
          {
            t: 0.78,
            p: {
              ...base,
              pelvisX: 9,
              pelvisY: -3.2,
              scaleX: 0.94,
              scaleY: 1.08,
              torso: -0.22,
              head: -0.10,
              thighF: -0.84,
              shinF: 0.96,
              thighB: 0.44,
              shinB: 0.24,
              uArmF: -2.46,
              fArmF: -0.22,
              uArmB: 0.78,
              fArmB: -0.66,
              weapon: -0.78,
            },
          },
          {
            t: 1,
            p: {
              ...base,
              pelvisX: 2,
              pelvisY: -0.5,
              torso: -0.06,
              uArmF: -1.7,
              fArmF: -0.45,
              weapon: -0.45,
            },
          },
        ],
        stateProgress
      );
    }

    case "UP_SLASH": {
      // Crisp Silksong overhead upward crescent swipe for flying foes & aerial juggles!
      return evalKeyframes(
        [
          {
            t: 0,
            p: {
              ...base,
              pelvisX: -2,
              pelvisY: 3.5,
              scaleX: 1.06,
              scaleY: 0.94,
              torso: 0.22,
              head: -0.22,
              thighF: -0.48,
              shinF: 0.56,
              thighB: 0.36,
              shinB: 0.34,
              uArmF: -0.45,
              fArmF: -0.58,
              uArmB: 0.48,
              fArmB: -0.78,
              weapon: 0.35,
            },
          },
          {
            t: 0.38,
            p: {
              ...base,
              pelvisX: 3,
              pelvisY: -4.2,
              scaleX: 0.92,
              scaleY: 1.12,
              torso: -0.34,
              head: -0.28,
              thighF: -0.54,
              shinF: 0.44,
              thighB: 0.44,
              shinB: 0.22,
              uArmF: -2.86, // razor-high overhead arc
              fArmF: -0.10,
              uArmB: 0.84,
              fArmB: -0.65,
              weapon: -0.88,
              weaponExtend: 0,
            },
          },
          {
            t: 0.78,
            p: {
              ...base,
              pelvisX: 2,
              pelvisY: -1.8,
              torso: -0.20,
              head: -0.16,
              uArmF: -2.55,
              fArmF: -0.28,
              uArmB: 0.72,
              fArmB: -0.70,
              weapon: -0.68,
            },
          },
          {
            t: 1,
            p: {
              ...base,
              pelvisY: 0,
              torso: -0.04,
              uArmF: -1.65,
              fArmF: -0.52,
              weapon: -0.35,
            },
          },
        ],
        stateProgress
      );
    }

    case "DASH_LUNGE": {
      // High-speed forward piercing dash-strike with full horizontal reach!
      return evalKeyframes(
        [
          {
            t: 0,
            p: {
              ...base,
              pelvisX: 4,
              pelvisY: 5.5,
              scaleX: 1.16,
              scaleY: 0.88,
              torso: 0.52,
              head: -0.38,
              thighF: -0.96,
              shinF: 0.92,
              thighB: 0.84,
              shinB: 0.24,
              uArmF: 0.84,
              fArmF: -1.35,
              uArmB: 0.92,
              fArmB: -0.68,
              weapon: 0.92,
            },
          },
          {
            t: 0.36,
            p: {
              ...base,
              pelvisX: 15,
              pelvisY: 4.5,
              scaleX: 1.22,
              scaleY: 0.86,
              torso: 0.56,
              head: -0.40,
              thighF: -0.98,
              shinF: 0.72,
              thighB: 0.96,
              shinB: 0.14,
              uArmF: -1.78,
              fArmF: -0.04,
              uArmB: 1.04,
              fArmB: -0.55,
              weapon: 1.44, // level piercing lance!
              weaponExtend: 0,
            },
          },
          {
            t: 0.78,
            p: {
              ...base,
              pelvisX: 10,
              pelvisY: 3.5,
              scaleX: 1.08,
              scaleY: 0.94,
              torso: 0.40,
              head: -0.28,
              thighF: -0.78,
              shinF: 0.68,
              thighB: 0.76,
              shinB: 0.22,
              uArmF: -1.58,
              fArmF: -0.18,
              weapon: 1.32,
            },
          },
          {
            t: 1,
            p: {
              ...base,
              pelvisX: 3,
              pelvisY: 1.5,
              torso: 0.20,
              uArmF: -0.88,
              fArmF: -0.46,
              weapon: 0.65,
            },
          },
        ],
        stateProgress
      );
    }

    case "COMBO_1": {
      if (weaponId) {
        return sampleWeaponComboPose(weaponId, 1, stateProgress);
      }
      // Hit 1: Anticipation (0-20%) -> Explosive Snap (20-45%) -> Follow-Through Hold & Wrist Settle (45-100%)
      if (weaponStyle === "thrust") {
        return evalKeyframes(
          [
            {
              t: 0,
              p: {
                ...base,
                pelvisX: -5,
                pelvisY: 3.5,
                scaleX: 0.94,
                scaleY: 1.04,
                torso: -0.24,
                head: 0.14,
                uArmF: 0.85,
                fArmF: -1.55,
                uArmB: -0.62,
                fArmB: -0.95,
                thighF: -0.35,
                shinF: 0.42,
                thighB: 0.42,
                shinB: 0.30,
                weapon: 0.92,
                weaponExtend: 0,
              },
            },
            {
              t: 0.2,
              p: {
                ...base,
                pelvisX: -6,
                pelvisY: 4.5,
                scaleX: 0.92,
                scaleY: 1.06,
                torso: -0.28,
                head: 0.18,
                uArmF: 0.92,
                fArmF: -1.62,
                uArmB: -0.68,
                fArmB: -1.0,
                thighF: -0.38,
                shinF: 0.48,
                thighB: 0.46,
                shinB: 0.34,
                weapon: 0.96,
                weaponExtend: 0,
              },
            },
            {
              t: 0.42,
              p: {
                ...base,
                pelvisX: 11,
                pelvisY: 4.2,
                scaleX: 1.12,
                scaleY: 0.92,
                torso: 0.42,
                head: -0.30,
                uArmF: -1.76,
                fArmF: -0.05,
                uArmB: 0.78,
                fArmB: -0.82,
                thighF: -0.84,
                shinF: 0.72,
                thighB: 0.82,
                shinB: 0.18,
                weapon: 1.41, // dead-level horizontal spear lunge!
                weaponExtend: 0,
              },
            },
            {
              t: 0.78,
              p: {
                ...base,
                pelvisX: 9,
                pelvisY: 3.5,
                scaleX: 1.04,
                scaleY: 0.96,
                torso: 0.34,
                head: -0.22,
                uArmF: -1.62,
                fArmF: -0.14,
                uArmB: 0.68,
                fArmB: -0.80,
                thighF: -0.74,
                shinF: 0.64,
                thighB: 0.72,
                shinB: 0.22,
                weapon: 1.38,
                weaponExtend: 0,
              },
            },
            {
              t: 1,
              p: {
                ...base,
                pelvisX: 2,
                pelvisY: 1.5,
                torso: 0.16,
                uArmF: -0.95,
                fArmF: -0.48,
                weapon: 0.95,
                weaponExtend: 0,
              },
            },
          ],
          stateProgress
        );
      }

      const heavyScale = weaponStyle === "heavy" ? 1.18 : weaponStyle === "flurry" ? 0.88 : 1.0;
      return evalKeyframes(
        [
          {
            t: 0,
            p: {
              ...base,
              pelvisX: -5,
              pelvisY: 3,
              scaleX: 0.94,
              scaleY: 1.06,
              torso: -0.28 * heavyScale,
              head: 0.16,
              uArmF: -2.48,
              fArmF: -0.78,
              uArmB: 0.52,
              fArmB: -0.85,
              thighF: -0.32,
              shinF: 0.38,
              thighB: 0.38,
              shinB: 0.28,
              weapon: -0.58,
            },
          },
          {
            t: 0.2,
            p: {
              ...base,
              pelvisX: -6,
              pelvisY: 3.8,
              scaleX: 0.92,
              scaleY: 1.08,
              torso: -0.32 * heavyScale,
              head: 0.18,
              uArmF: -2.62,
              fArmF: -0.82,
              uArmB: 0.58,
              fArmB: -0.9,
              thighF: -0.36,
              shinF: 0.44,
              thighB: 0.42,
              shinB: 0.32,
              weapon: -0.68,
            },
          },
          {
            t: 0.42,
            p: {
              ...base,
              pelvisX: 11,
              pelvisY: 4.5,
              scaleX: 1.12,
              scaleY: 0.92,
              torso: 0.46,
              head: -0.34,
              uArmF: -0.38,
              fArmF: -0.10,
              uArmB: 0.92,
              fArmB: -0.72,
              thighF: -0.72,
              shinF: 0.68,
              thighB: 0.72,
              shinB: 0.20,
              weapon: 0.62,
            },
          },
          {
            t: 0.78,
            p: {
              ...base,
              pelvisX: 8,
              pelvisY: 3.5,
              scaleX: 1.04,
              scaleY: 0.97,
              torso: 0.36,
              head: -0.26,
              uArmF: -0.12,
              fArmF: -0.24,
              uArmB: 0.78,
              fArmB: -0.76,
              thighF: -0.62,
              shinF: 0.58,
              thighB: 0.60,
              shinB: 0.24,
              weapon: 0.52,
            },
          },
          {
            t: 1,
            p: {
              ...base,
              pelvisX: 2,
              pelvisY: 2,
              torso: 0.22,
              uArmF: 0.18,
              fArmF: -0.42,
              weapon: 0.38,
            },
          },
        ],
        stateProgress
      );
    }

    case "COMBO_2": {
      if (weaponId) {
        return sampleWeaponComboPose(weaponId, 2, stateProgress);
      }
      // Hit 2: Deep low coil (0-20%) -> Explosive Reverse Uppercut Snap (20-46%) -> High Follow-Through Hold!
      return evalKeyframes(
        [
          {
            t: 0,
            p: {
              ...base,
              pelvisX: 2,
              pelvisY: 7.5,
              scaleX: 1.08,
              scaleY: 0.92,
              torso: 0.46,
              head: -0.30,
              uArmF: 0.76,
              fArmF: -0.22,
              uArmB: 0.58,
              fArmB: -0.92,
              thighF: -0.76,
              shinF: 0.92,
              thighB: 0.60,
              shinB: 0.54,
              weapon: 0.82,
            },
          },
          {
            t: 0.2,
            p: {
              ...base,
              pelvisX: 0,
              pelvisY: 8.5,
              scaleX: 1.10,
              scaleY: 0.90,
              torso: 0.50,
              head: -0.34,
              uArmF: 0.86,
              fArmF: -0.18,
              uArmB: 0.64,
              fArmB: -0.95,
              thighF: -0.82,
              shinF: 0.98,
              thighB: 0.64,
              shinB: 0.58,
              weapon: 0.90,
            },
          },
          {
            t: 0.44,
            p: {
              ...base,
              pelvisX: 11,
              pelvisY: -3.8,
              scaleX: 0.92,
              scaleY: 1.12,
              torso: -0.26,
              head: 0.12,
              uArmF: -2.56,
              fArmF: -0.12,
              uArmB: 0.94,
              fArmB: -0.62,
              thighF: -0.42,
              shinF: 0.22,
              thighB: 0.54,
              shinB: 0.14,
              weapon: -0.84,
              weaponExtend: 0,
            },
          },
          {
            t: 0.78,
            p: {
              ...base,
              pelvisX: 8,
              pelvisY: -1.8,
              scaleX: 0.96,
              scaleY: 1.04,
              torso: -0.18,
              head: 0.08,
              uArmF: -2.35,
              fArmF: -0.26,
              uArmB: 0.82,
              fArmB: -0.66,
              thighF: -0.38,
              shinF: 0.26,
              thighB: 0.46,
              shinB: 0.18,
              weapon: -0.72,
              weaponExtend: 0,
            },
          },
          {
            t: 1,
            p: {
              ...base,
              pelvisX: 2,
              pelvisY: 0,
              torso: -0.05,
              uArmF: -1.9,
              fArmF: -0.45,
              weapon: -0.55,
            },
          },
        ],
        stateProgress
      );
    }

    case "COMBO_3": {
      if (weaponId) {
        return sampleWeaponComboPose(weaponId, 3, stateProgress);
      }
      // Hit 3: Dramatic leaping overhead windup (0-26%) -> Colossal Overhead Ground-Slam Finisher (26-58%) -> Heavy Ground Hold!
      return evalKeyframes(
        [
          {
            t: 0,
            p: {
              ...base,
              pelvisX: -5,
              pelvisY: -5.5,
              scaleX: 0.90,
              scaleY: 1.12,
              torso: -0.38,
              head: 0.18,
              uArmF: -2.84,
              fArmF: -0.76,
              uArmB: -2.42,
              fArmB: -0.78,
              thighF: -0.92,
              shinF: 1.12,
              thighB: 0.40,
              shinB: 0.30,
              weapon: -0.82,
            },
          },
          {
            t: 0.26,
            p: {
              ...base,
              pelvisX: 3,
              pelvisY: -8.5,
              scaleX: 0.88,
              scaleY: 1.16,
              torso: -0.22,
              head: 0.06,
              uArmF: -2.74,
              fArmF: -0.32,
              uArmB: -1.95,
              fArmB: -0.55,
              thighF: -1.04,
              shinF: 1.06,
              thighB: 0.52,
              shinB: 0.26,
              weapon: -0.56,
            },
          },
          {
            t: 0.56,
            p: {
              ...base,
              pelvisX: 16,
              pelvisY: 8.8,
              scaleX: 1.18,
              scaleY: 0.84,
              torso: 0.64,
              head: -0.42,
              uArmF: -0.42,
              fArmF: -0.06,
              uArmB: 1.02,
              fArmB: -0.68,
              thighF: -0.88,
              shinF: 0.98,
              thighB: 0.84,
              shinB: 0.38,
              weapon: 0.92,
              weaponExtend: 0,
            },
          },
          {
            t: 0.82,
            p: {
              ...base,
              pelvisX: 12,
              pelvisY: 6.5,
              scaleX: 1.08,
              scaleY: 0.92,
              torso: 0.50,
              head: -0.32,
              uArmF: -0.36,
              fArmF: -0.22,
              uArmB: 0.86,
              fArmB: -0.72,
              thighF: -0.72,
              shinF: 0.78,
              thighB: 0.68,
              shinB: 0.32,
              weapon: 0.78,
              weaponExtend: 0,
            },
          },
          {
            t: 1,
            p: {
              ...base,
              pelvisX: 3,
              pelvisY: 3.0,
              torso: 0.28,
              head: -0.16,
              uArmF: -0.3,
              fArmF: -0.45,
              thighF: -0.45,
              shinF: 0.48,
              thighB: 0.4,
              shinB: 0.25,
              weapon: 0.48,
            },
          },
        ],
        stateProgress
      );
    }

    case "COMBO_4": {
      return sampleWeaponComboPose(weaponId ?? "jade_daggers", 4, stateProgress);
    }

    case "AERIAL_SLASH": {
      return evalKeyframes(
        [
          {
            t: 0,
            p: {
              ...base,
              pelvisY: -2,
              torso: -0.15,
              uArmF: -2.35,
              fArmF: -0.45,
              thighF: -0.78,
              shinF: 0.96,
              thighB: 0.28,
              shinB: 0.32,
              weapon: -0.55,
            },
          },
          {
            t: 0.5,
            p: {
              ...base,
              pelvisY: -1,
              torso: 0.34,
              uArmF: -0.35,
              fArmF: -0.14,
              thighF: -0.55,
              shinF: 0.72,
              thighB: 0.45,
              shinB: 0.28,
              weapon: 0.58,
            },
          },
          {
            t: 1,
            p: {
              ...base,
              pelvisY: -1,
              torso: 0.14,
              uArmF: -0.65,
              fArmF: -0.52,
              thighF: -0.52,
              shinF: 0.65,
              weapon: 0.1,
            },
          },
        ],
        stateProgress
      );
    }

    case "AERIAL_POGO": {
      // Mid-air downward thrusting strike straight beneath the feet!
      return evalKeyframes(
        [
          {
            t: 0,
            p: {
              ...base,
              pelvisY: -2,
              torso: 0.34,
              head: 0.22,
              uArmF: -0.58,
              fArmF: -0.42,
              uArmB: -1.45,
              fArmB: -0.45,
              thighF: -0.82,
              shinF: 1.15,
              thighB: 0.32,
              shinB: 0.75,
              weapon: 1.52,
            },
          },
          {
            t: 0.42,
            p: {
              ...base,
              pelvisY: -3,
              torso: 0.36,
              head: 0.26,
              uArmF: -0.34,
              fArmF: -0.08,
              uArmB: -1.65,
              fArmB: -0.35,
              thighF: -0.74,
              shinF: 1.05,
              thighB: 0.48,
              shinB: 0.68,
              weapon: 1.56, // sum ~= +1.50 rad -> razor-straight downward pogo stab!
              weaponExtend: 0,
            },
          },
          {
            t: 1,
            p: {
              ...base,
              pelvisY: -2,
              torso: 0.22,
              uArmF: -0.35,
              fArmF: -0.45,
              thighF: -0.6,
              shinF: 0.85,
              weapon: 1.15,
            },
          },
        ],
        stateProgress
      );
    }

    case "RANGED_SHOT": {
      // Back-arm draw + torso recoil; upper body rotates with aimAngle
      const recoil = Math.sin(Math.min(1, stateProgress) * Math.PI);
      const aim = aimAngle ?? 0;
      return {
        ...base,
        pelvisY: 1.8,
        torso: -0.14 * recoil + aim * 0.25,
        head: aim * 0.45,
        uArmF: -1.48 + aim - recoil * 0.22,
        fArmF: -0.12,
        uArmB: 0.55 - recoil * 0.5,
        fArmB: -1.45,
        thighF: -0.36,
        shinF: 0.38,
        thighB: 0.34,
        shinB: 0.2,
        weapon: -0.12 + aim * 0.15,
      };
    }

    case "GRAPPLE_ZIP": {
      // Outstretched grapple arm aiming toward tether target
      const aim = aimAngle ?? -0.5;
      return {
        ...base,
        pelvisY: -3,
        scaleX: 1.12,
        scaleY: 0.9,
        torso: 0.42 + aim * 0.2,
        head: -0.2 + aim * 0.3,
        uArmF: -1.55 + aim,
        fArmF: -0.06,
        uArmB: 0.85,
        fArmB: -0.35,
        thighF: -0.42,
        shinF: 0.82,
        thighB: 0.72,
        shinB: 0.52,
        weapon: 0.55,
      };
    }

    case "PARRY_STANCE": {
      return {
        ...base,
        pelvisX: -2,
        pelvisY: 3.5,
        torso: -0.12,
        head: 0.06,
        uArmF: -1.15,
        fArmF: -1.22,
        uArmB: -1.35,
        fArmB: -0.65,
        thighF: -0.48,
        shinF: 0.52,
        thighB: 0.42,
        shinB: 0.32,
        weapon: -0.78,
      };
    }

    case "PVP_STAGGERED": {
      // Wide-armed parried/staggered recoil with dazed head sway!
      const sway = Math.sin(time * 14) * 0.08;
      return {
        ...base,
        pelvisX: -5,
        pelvisY: 3.2,
        scaleX: 0.96,
        scaleY: 1.04,
        torso: -0.44 + sway,
        head: -0.32 - sway,
        uArmF: 0.96 + sway,
        fArmF: -0.35,
        uArmB: -1.25 - sway,
        fArmB: -0.45,
        thighF: -0.32,
        shinF: 0.48,
        thighB: 0.36,
        shinB: 0.42,
        weapon: 0.65,
      };
    }

    case "HEAL_GOURD": {
      const lift = Math.sin(Math.min(1, stateProgress) * Math.PI);
      return {
        ...base,
        pelvisY: 1.5,
        torso: -0.12 * lift,
        head: -0.25 * lift,
        uArmF: -0.45 - 0.65 * lift,
        fArmF: -1.45,
        uArmB: -0.65 * lift,
        fArmB: -1.15,
        weapon: 0.4,
      };
    }

    case "HURT_RECOIL": {
      return {
        ...base,
        pelvisX: -4,
        pelvisY: 2.0,
        torso: -0.38,
        head: -0.25,
        uArmF: 0.55,
        fArmF: -0.65,
        uArmB: -0.65,
        fArmB: -0.55,
        thighF: -0.35,
        shinF: 0.55,
        thighB: 0.15,
        shinB: 0.48,
        weapon: 0.45,
      };
    }

    case "DOWNED_KNEEL": {
      const breath = Math.sin(time * 2.2) * 0.04;
      return {
        ...base,
        pelvisY: 13.5,
        torso: 0.38 + breath,
        head: 0.32 + breath,
        uArmF: -0.25,
        fArmF: -0.48,
        uArmB: 0.25,
        fArmB: -0.52,
        thighF: -1.18,
        shinF: 1.48,
        thighB: 0.42,
        shinB: 1.38,
        weapon: 0.85,
      };
    }
  }
}

/**
 * Upper-body layering: preserves running/jumping legs while rotating torso, head, and front arm
 * cleanly toward an aim angle during RANGED_SHOT or GRAPPLE_ZIP.
 */
export function layerUpperBodyAim(
  locomotionPose: BonePose,
  upperPose: BonePose,
  blend = 1.0
): BonePose {
  const b = cubicEaseInOut(blend);
  return {
    ...locomotionPose,
    torso: locomotionPose.torso + (upperPose.torso - locomotionPose.torso) * b,
    head: locomotionPose.head + (upperPose.head - locomotionPose.head) * b,
    uArmF: locomotionPose.uArmF + (upperPose.uArmF - locomotionPose.uArmF) * b,
    fArmF: Math.min(0, locomotionPose.fArmF + (upperPose.fArmF - locomotionPose.fArmF) * b),
    uArmB: locomotionPose.uArmB + (upperPose.uArmB - locomotionPose.uArmB) * b,
    fArmB: Math.min(0, locomotionPose.fArmB + (upperPose.fArmB - locomotionPose.fArmB) * b),
    weapon: locomotionPose.weapon + (upperPose.weapon - locomotionPose.weapon) * b,
    weaponExtend: upperPose.weaponExtend * b,
  };
}

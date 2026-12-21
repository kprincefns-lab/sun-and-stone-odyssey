export type AnimState =
  | "IDLE"
  | "RUN"
  | "JUMP_RISE"
  | "FALL"
  | "LAND"
  | "WALL_SLIDE"
  | "LEDGE_MANTLE"
  | "DASH"
  | "COMBO_1"
  | "COMBO_2"
  | "COMBO_3"
  | "AERIAL_SLASH"
  | "AERIAL_POGO"
  | "RANGED_SHOT"
  | "GRAPPLE_ZIP"
  | "PARRY_STANCE"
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
  weaponExtend: number; // extra forward thrust px (used for Zulu Iklwa spear thrusts)
}

export function createNeutralPose(): BonePose {
  return {
    pelvisX: 0,
    pelvisY: 0,
    scaleX: 1,
    scaleY: 1,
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
  return {
    pelvisX: a.pelvisX + (b.pelvisX - a.pelvisX) * e,
    pelvisY: a.pelvisY + (b.pelvisY - a.pelvisY) * e,
    scaleX: a.scaleX + (b.scaleX - a.scaleX) * e,
    scaleY: a.scaleY + (b.scaleY - a.scaleY) * e,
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
  aimAngle?: number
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

    case "RUN": {
      // High-energy Silksong/Dead Cells athletic sprint (18 deg forward torso pitch)
      const c = time * 12.5;
      const s = Math.sin(c);
      const sOpp = Math.sin(c + Math.PI);
      const bounce = -Math.abs(Math.cos(c)) * 3.8 + 2.4;

      const kneeF = Math.max(0.08, 0.55 + Math.cos(c) * 0.58);
      const kneeB = Math.max(0.08, 0.55 + Math.cos(c + Math.PI) * 0.58);

      return {
        ...base,
        pelvisY: bounce,
        torso: 0.31 + Math.sin(c * 2) * 0.03, // ~18 deg athletic forward pitch
        head: -0.22,
        thighF: s * 0.78 - 0.08,
        shinF: kneeF,
        thighB: sOpp * 0.78 - 0.08,
        shinB: kneeB,
        uArmF: sOpp * 0.62 + 0.18,
        fArmF: -0.82 - Math.max(0, -sOpp) * 0.28,
        uArmB: s * 0.72 + 0.06,
        fArmB: -0.92 - Math.max(0, -s) * 0.3,
        weapon: 0.25 + sOpp * 0.15,
      };
    }

    case "JUMP_RISE": {
      // Explosive upward stretch: front knee tucked high, back leg extended down
      return {
        ...base,
        pelvisY: -3.5,
        scaleX: 0.92,
        scaleY: 1.08,
        torso: 0.16,
        head: -0.14,
        thighF: -0.98,
        shinF: 1.18,
        thighB: 0.34,
        shinB: 0.18,
        uArmF: -1.15,
        fArmF: -0.55,
        uArmB: 0.58,
        fArmB: -0.65,
        weapon: -0.45,
      };
    }

    case "FALL": {
      const flutter = Math.sin(time * 9) * 0.06;
      return {
        ...base,
        pelvisY: -1.0,
        torso: 0.08,
        head: 0.08,
        thighF: -0.48 + flutter,
        shinF: 0.62,
        thighB: 0.16 - flutter,
        shinB: 0.44,
        uArmF: -1.45 + flutter,
        fArmF: -0.45,
        uArmB: -1.15 - flutter,
        fArmB: -0.5,
        weapon: -0.65,
      };
    }

    case "LAND": {
      // Crisp 100ms crouch-absorb pose
      const absorb = Math.sin(Math.min(1, stateProgress) * Math.PI);
      return {
        ...base,
        pelvisY: 6.5 * absorb,
        scaleX: 1 + 0.12 * absorb,
        scaleY: 1 - 0.1 * absorb,
        torso: 0.26 * absorb + 0.05,
        head: -0.12 * absorb,
        thighF: -0.68 * absorb - 0.2,
        shinF: 0.85 * absorb + 0.22,
        thighB: 0.32 * absorb + 0.18,
        shinB: 0.65 * absorb + 0.14,
        uArmF: 0.28 * absorb - 0.18,
        fArmF: -0.82,
        uArmB: 0.45 * absorb + 0.2,
        fArmB: -0.65,
        weapon: 0.12,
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

    case "COMBO_1": {
      // Hit 1: Quick wind-up -> forward horizontal slash (or thrust for spear!)
      if (weaponStyle === "thrust") {
        return evalKeyframes(
          [
            {
              t: 0,
              p: {
                ...base,
                pelvisX: -3,
                pelvisY: 2.5,
                torso: -0.18,
                head: 0.1,
                uArmF: 0.72,
                fArmF: -1.45,
                uArmB: -0.55,
                fArmB: -0.9,
                thighF: -0.35,
                shinF: 0.38,
                thighB: 0.38,
                shinB: 0.25,
                weapon: 0.92,
                weaponExtend: 0,
              },
            },
            {
              t: 0.38,
              p: {
                ...base,
                pelvisX: 8,
                pelvisY: 3.5,
                torso: 0.34,
                head: -0.24,
                uArmF: -1.68,
                fArmF: -0.06,
                uArmB: 0.62,
                fArmB: -0.85,
                thighF: -0.72,
                shinF: 0.64,
                thighB: 0.72,
                shinB: 0.22,
                weapon: 1.42, // sum(torso+uArmF+fArmF+weapon) ~= +0.02 rad -> dead-level horizontal spear thrust!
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
              pelvisX: -3,
              pelvisY: 2,
              torso: -0.22 * heavyScale,
              head: 0.12,
              uArmF: -2.35,
              fArmF: -0.65,
              uArmB: 0.45,
              fArmB: -0.8,
              thighF: -0.32,
              shinF: 0.35,
              thighB: 0.32,
              shinB: 0.24,
              weapon: -0.45,
            },
          },
          {
            t: 0.42,
            p: {
              ...base,
              pelvisX: 5,
              pelvisY: 3.5,
              torso: 0.38,
              head: -0.28,
              uArmF: -0.45,
              fArmF: -0.18,
              uArmB: 0.78,
              fArmB: -0.75,
              thighF: -0.58,
              shinF: 0.56,
              thighB: 0.58,
              shinB: 0.24,
              weapon: 0.55,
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
      // Hit 2: Low crouch follow-through -> fast upward reverse diagonal cleave!
      return evalKeyframes(
        [
          {
            t: 0,
            p: {
              ...base,
              pelvisX: 2,
              pelvisY: 6.5,
              torso: 0.42,
              head: -0.26,
              uArmF: 0.65,
              fArmF: -0.28,
              uArmB: 0.48,
              fArmB: -0.85,
              thighF: -0.65,
              shinF: 0.78,
              thighB: 0.54,
              shinB: 0.48,
              weapon: 0.72,
            },
          },
          {
            t: 0.44,
            p: {
              ...base,
              pelvisX: 5,
              pelvisY: -2.0,
              torso: -0.18,
              head: 0.08,
              uArmF: -2.42,
              fArmF: -0.16,
              uArmB: 0.82,
              fArmB: -0.65,
              thighF: -0.35,
              shinF: 0.24,
              thighB: 0.42,
              shinB: 0.16,
              weapon: -0.78,
              weaponExtend: weaponStyle === "thrust" ? 7 : 0,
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
      // Hit 3: 90ms dramatic anticipation wind-up -> leaping overhead finisher slam!
      return evalKeyframes(
        [
          {
            t: 0,
            p: {
              ...base,
              pelvisX: -4,
              pelvisY: -4.5,
              scaleX: 0.92,
              scaleY: 1.08,
              torso: -0.32,
              head: 0.14,
              uArmF: -2.75,
              fArmF: -0.68,
              uArmB: -2.3,
              fArmB: -0.72,
              thighF: -0.78,
              shinF: 0.96,
              thighB: 0.35,
              shinB: 0.28,
              weapon: -0.72,
            },
          },
          {
            t: 0.32,
            p: {
              ...base,
              pelvisX: 2,
              pelvisY: -6.0,
              torso: -0.1,
              head: 0.02,
              uArmF: -2.6,
              fArmF: -0.25,
              uArmB: -1.75,
              fArmB: -0.55,
              thighF: -0.88,
              shinF: 0.85,
              thighB: 0.45,
              shinB: 0.3,
              weapon: -0.45,
            },
          },
          {
            t: 0.62,
            p: {
              ...base,
              pelvisX: 8,
              pelvisY: 7.0,
              scaleX: 1.14,
              scaleY: 0.88,
              torso: 0.56,
              head: -0.36,
              uArmF: -0.55,
              fArmF: -0.1,
              uArmB: 0.85,
              fArmB: -0.7,
              thighF: -0.74,
              shinF: 0.84,
              thighB: 0.72,
              shinB: 0.38,
              weapon: 0.86,
              weaponExtend: weaponStyle === "thrust" ? 12 : 4,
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

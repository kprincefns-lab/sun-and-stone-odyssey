import type { BonePose } from "./playerAnimations";
import type { SlashArc } from "./types";

export type WeaponComboClass =
  | "polearm"
  | "macuahuitl"
  | "iklwa"
  | "jade_daggers"
  | "shango_axe"
  | "mambele";

export type ComboStepNum = 1 | 2 | 3 | 4;

export interface WeaponComboHitDef {
  step: ComboStepNum;
  name: string;
  vfxKind: NonNullable<SlashArc["vfxKind"]>;
  duration: number; // animation duration (s)
  cooldown: number; // time until next combo tap / attack (s)
  damageMult: number;
  rangeMult: number;
  forwardMomentum: number; // vx impulse on snap
  verticalLift?: number; // vy impulse (e.g. vaulting slam or execution leap)
  knockbackMult: number;
  hitStop: number; // seconds (e.g. 0.055 = 55ms)
  hitBothSides?: boolean; // 360-degree helicopter cleave (Benin Halberd / Glaive Hit 2)
  flurryCount?: number; // triple-jab flurry (Zulu Iklwa Hit 2)
  armorPierce?: number; // e.g. 0.25 = +25% effective dmg vs armored/boss targets
  dashThrough?: boolean; // Jade Daggers Hit 4 acrobatic spin-dash through enemy
  groundShockwave?: boolean; // Polearm Hit 3 & Shango Hit 2
  lightningStrike?: boolean; // Shango Hit 2 sky-to-ground cyan lightning bolt
  boomerangThrow?: boolean; // Mambele Hit 3 220px boomerang spin-throw with return pull
  vfxDuration: number;
  arcRadiusMult: number;
  accentColor: string;
  coreColor: string;
}

export interface WeaponComboTree {
  weaponClass: WeaponComboClass;
  maxHits: 2 | 3 | 4;
  comboWindow: number; // seconds to chain into next hit
  hits: WeaponComboHitDef[];
}

export function getWeaponComboClass(weaponId: string): WeaponComboClass {
  if (weaponId === "benin_halberd" || weaponId === "lalibela_glaive") return "polearm";
  if (weaponId === "zulu_iklwa") return "iklwa";
  if (weaponId === "jade_daggers") return "jade_daggers";
  if (weaponId === "shango_oshe") return "shango_axe";
  if (weaponId === "mambele_kpinga") return "mambele";
  return "macuahuitl"; // macuahuitl, kush_shotel, default
}

export const WEAPON_COMBO_TREES: Record<WeaponComboClass, WeaponComboTree> = {
  // 1. GLAIVE / BENIN CAST-BRONZE HALBERD (Long-Reach Polearm — 3-Hit)
  polearm: {
    weaponClass: "polearm",
    maxHits: 3,
    comboWindow: 0.72,
    hits: [
      {
        step: 1,
        name: "Extended Bronze Sweep",
        vfxKind: "polearm_sweep",
        duration: 0.27,
        cooldown: 0.24,
        damageMult: 1.0,
        rangeMult: 1.45,
        forwardMomentum: 145,
        knockbackMult: 1.05,
        hitStop: 0.036,
        vfxDuration: 0.22,
        arcRadiusMult: 1.38,
        accentColor: "#f59e0b",
        coreColor: "#FFF8E7",
      },
      {
        step: 2,
        name: "360° Helicopter Cleave",
        vfxKind: "polearm_360",
        duration: 0.3,
        cooldown: 0.26,
        damageMult: 1.18,
        rangeMult: 1.32,
        forwardMomentum: 110,
        knockbackMult: 1.2,
        hitStop: 0.042,
        hitBothSides: true,
        vfxDuration: 0.26,
        arcRadiusMult: 1.32,
        accentColor: "#fbbf24",
        coreColor: "#FFFBEB",
      },
      {
        step: 3,
        name: "Vaulting Polearm Slam",
        vfxKind: "polearm_slam",
        duration: 0.36,
        cooldown: 0.34,
        damageMult: 1.55,
        rangeMult: 1.42,
        forwardMomentum: 215,
        verticalLift: -210,
        knockbackMult: 1.75,
        hitStop: 0.055,
        groundShockwave: true,
        vfxDuration: 0.3,
        arcRadiusMult: 1.5,
        accentColor: "#fb923c",
        coreColor: "#FFF8E7",
      },
    ],
  },

  // 2. AZTEC MACUAHUITL (Brutal Obsidian Cleaver — 3-Hit)
  macuahuitl: {
    weaponClass: "macuahuitl",
    maxHits: 3,
    comboWindow: 0.68,
    hits: [
      {
        step: 1,
        name: "Obsidian Down-Chop",
        vfxKind: "macuahuitl_chop",
        duration: 0.24,
        cooldown: 0.21,
        damageMult: 1.0,
        rangeMult: 1.05,
        forwardMomentum: 155,
        knockbackMult: 1.0,
        hitStop: 0.035,
        vfxDuration: 0.2,
        arcRadiusMult: 1.08,
        accentColor: "#FF8C1A",
        coreColor: "#FFF8E7",
      },
      {
        step: 2,
        name: "Reverse Rip-Slash",
        vfxKind: "macuahuitl_rip",
        duration: 0.24,
        cooldown: 0.21,
        damageMult: 1.15,
        rangeMult: 1.1,
        forwardMomentum: 165,
        knockbackMult: 1.12,
        hitStop: 0.038,
        vfxDuration: 0.21,
        arcRadiusMult: 1.14,
        accentColor: "#f43f5e",
        coreColor: "#FFF8E7",
      },
      {
        step: 3,
        name: "Obsidian Execution Cleave",
        vfxKind: "macuahuitl_exec",
        duration: 0.34,
        cooldown: 0.31,
        damageMult: 1.62,
        rangeMult: 1.34,
        forwardMomentum: 250,
        verticalLift: -165,
        knockbackMult: 1.85,
        hitStop: 0.055,
        groundShockwave: true,
        vfxDuration: 0.28,
        arcRadiusMult: 1.44,
        accentColor: "#FF5E1A",
        coreColor: "#FFF8E7",
      },
    ],
  },

  // 3. ZULU IKLWA SPEAR (Precision Piercer — 3-Hit)
  iklwa: {
    weaponClass: "iklwa",
    maxHits: 3,
    comboWindow: 0.66,
    hits: [
      {
        step: 1,
        name: "Quick Spear Thrust",
        vfxKind: "iklwa_thrust",
        duration: 0.2,
        cooldown: 0.17,
        damageMult: 0.96,
        rangeMult: 1.22,
        forwardMomentum: 170,
        knockbackMult: 0.85,
        hitStop: 0.032,
        vfxDuration: 0.18,
        arcRadiusMult: 1.24,
        accentColor: "#FFE27A",
        coreColor: "#FFFFFF",
      },
      {
        step: 2,
        name: "Triple-Jab Flurry",
        vfxKind: "iklwa_flurry",
        duration: 0.26,
        cooldown: 0.22,
        damageMult: 0.52, // x3 micro-hits in 220ms = 1.56x total!
        rangeMult: 1.28,
        forwardMomentum: 120,
        knockbackMult: 0.72,
        hitStop: 0.022,
        flurryCount: 3,
        vfxDuration: 0.24,
        arcRadiusMult: 1.28,
        accentColor: "#fbbf24",
        coreColor: "#FFFDF5",
      },
      {
        step: 3,
        name: "Impaling Piercing Lunge",
        vfxKind: "iklwa_lunge",
        duration: 0.3,
        cooldown: 0.27,
        damageMult: 1.5,
        rangeMult: 1.48,
        forwardMomentum: 320,
        knockbackMult: 1.55,
        hitStop: 0.052,
        armorPierce: 0.25,
        vfxDuration: 0.26,
        arcRadiusMult: 1.48,
        accentColor: "#f97316",
        coreColor: "#FFFFFF",
      },
    ],
  },

  // 4. JADE CENOTE TWIN-DAGGERS (Ultra-Fast Silksong Blender — 4-Hit!)
  jade_daggers: {
    weaponClass: "jade_daggers",
    maxHits: 4,
    comboWindow: 0.62,
    hits: [
      {
        step: 1,
        name: "Jade Snap-Slash",
        vfxKind: "dagger_fast",
        duration: 0.15,
        cooldown: 0.12,
        damageMult: 0.85,
        rangeMult: 1.0,
        forwardMomentum: 135,
        knockbackMult: 0.6,
        hitStop: 0.024,
        vfxDuration: 0.15,
        arcRadiusMult: 1.04,
        accentColor: "#2EE8C8",
        coreColor: "#ECFEFF",
      },
      {
        step: 2,
        name: "Reverse Twin-Cut",
        vfxKind: "dagger_fast",
        duration: 0.15,
        cooldown: 0.12,
        damageMult: 0.92,
        rangeMult: 1.04,
        forwardMomentum: 155,
        knockbackMult: 0.62,
        hitStop: 0.026,
        vfxDuration: 0.15,
        arcRadiusMult: 1.08,
        accentColor: "#34d399",
        coreColor: "#ECFEFF",
      },
      {
        step: 3,
        name: "Jade Cross-X Rend",
        vfxKind: "dagger_cross",
        duration: 0.18,
        cooldown: 0.14,
        damageMult: 1.15,
        rangeMult: 1.12,
        forwardMomentum: 185,
        knockbackMult: 0.78,
        hitStop: 0.032,
        vfxDuration: 0.19,
        arcRadiusMult: 1.18,
        accentColor: "#14b8a6",
        coreColor: "#FFFFFF",
      },
      {
        step: 4,
        name: "Spin-Dash Cross-Cut",
        vfxKind: "dagger_spindash",
        duration: 0.25,
        cooldown: 0.22,
        damageMult: 1.48,
        rangeMult: 1.32,
        forwardMomentum: 490,
        knockbackMult: 1.15,
        hitStop: 0.048,
        dashThrough: true,
        hitBothSides: true,
        vfxDuration: 0.24,
        arcRadiusMult: 1.36,
        accentColor: "#2EE8C8",
        coreColor: "#FFFFFF",
      },
    ],
  },

  // 5. YORUBA SHANGO DOUBLE-AXE (Heavy Juggernaut — 2-Hit Devastator!)
  shango_axe: {
    weaponClass: "shango_axe",
    maxHits: 2,
    comboWindow: 0.78,
    hits: [
      {
        step: 1,
        name: "Juggernaut Storm Cleave",
        vfxKind: "shango_cleave",
        duration: 0.34,
        cooldown: 0.3,
        damageMult: 1.28,
        rangeMult: 1.24,
        forwardMomentum: 130,
        knockbackMult: 1.75,
        hitStop: 0.046,
        vfxDuration: 0.27,
        arcRadiusMult: 1.34,
        accentColor: "#38bdf8",
        coreColor: "#F0F9FF",
      },
      {
        step: 2,
        name: "Shango Thunder-Slam",
        vfxKind: "shango_thunder",
        duration: 0.42,
        cooldown: 0.38,
        damageMult: 1.82,
        rangeMult: 1.42,
        forwardMomentum: 175,
        verticalLift: -185,
        knockbackMult: 2.15,
        hitStop: 0.058,
        groundShockwave: true,
        lightningStrike: true,
        vfxDuration: 0.34,
        arcRadiusMult: 1.54,
        accentColor: "#4DD2FF",
        coreColor: "#FFFFFF",
      },
    ],
  },

  // 6. CENTRAL AFRICAN MAMBELE / KPINGA (Curved Throwing-Blade — 3-Hit)
  mambele: {
    weaponClass: "mambele",
    maxHits: 3,
    comboWindow: 0.68,
    hits: [
      {
        step: 1,
        name: "Curved Hook-Slash",
        vfxKind: "mambele_arc",
        duration: 0.21,
        cooldown: 0.18,
        damageMult: 0.96,
        rangeMult: 1.05,
        forwardMomentum: 145,
        knockbackMult: 0.85,
        hitStop: 0.032,
        vfxDuration: 0.19,
        arcRadiusMult: 1.08,
        accentColor: "#4ade80",
        coreColor: "#F0FDF4",
      },
      {
        step: 2,
        name: "Reverse Arc-Cut",
        vfxKind: "mambele_arc",
        duration: 0.21,
        cooldown: 0.18,
        damageMult: 1.08,
        rangeMult: 1.1,
        forwardMomentum: 155,
        knockbackMult: 0.92,
        hitStop: 0.035,
        vfxDuration: 0.2,
        arcRadiusMult: 1.14,
        accentColor: "#10b981",
        coreColor: "#ECFDF5",
      },
      {
        step: 3,
        name: "Boomerang Spin-Throw",
        vfxKind: "mambele_throw",
        duration: 0.28,
        cooldown: 0.26,
        damageMult: 1.25,
        rangeMult: 1.18,
        forwardMomentum: 95,
        knockbackMult: 0.65,
        hitStop: 0.04,
        boomerangThrow: true,
        vfxDuration: 0.24,
        arcRadiusMult: 1.22,
        accentColor: "#22c55e",
        coreColor: "#FFFFFF",
      },
    ],
  },
};

export function getWeaponComboHit(weaponId: string, step: number): WeaponComboHitDef {
  const cls = getWeaponComboClass(weaponId);
  const tree = WEAPON_COMBO_TREES[cls];
  const clamped = Math.max(1, Math.min(tree.maxHits, step));
  return tree.hits[clamped - 1];
}

export function getWeaponComboTree(weaponId: string): WeaponComboTree {
  return WEAPON_COMBO_TREES[getWeaponComboClass(weaponId)];
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function easeOutCubic(t: number): number {
  const k = Math.max(0, Math.min(1, t));
  return 1 - (1 - k) * (1 - k) * (1 - k);
}

function easeInOutQuad(t: number): number {
  const k = Math.max(0, Math.min(1, t));
  return k < 0.5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2;
}

/**
 * Generates unmistakably distinct skeletal bone keyframes for each of the 6 weapon classes
 * across all combo steps (Hits 1–4), honoring anatomical joint limits (shin >= 0, fArm <= 0).
 */
export function sampleWeaponComboPose(
  weaponId: string,
  step: number,
  progress: number
): BonePose {
  const cls = getWeaponComboClass(weaponId);
  const p = Math.max(0, Math.min(1, progress));

  // Helper for standard 3-phase anticipation -> snap -> follow-through blending
  const phaseBlend = (
    windEnd: number,
    snapEnd: number,
    wind: BonePose,
    snap: BonePose,
    follow: BonePose
  ): BonePose => {
    const blendP = (a: BonePose, b: BonePose, t: number): BonePose => ({
      pelvisX: lerp(a.pelvisX, b.pelvisX, t),
      pelvisY: lerp(a.pelvisY, b.pelvisY, t),
      scaleX: lerp(a.scaleX, b.scaleX, t),
      scaleY: lerp(a.scaleY, b.scaleY, t),
      bodySpin: lerp(a.bodySpin ?? 0, b.bodySpin ?? 0, t),
      torso: lerp(a.torso, b.torso, t),
      head: lerp(a.head, b.head, t),
      uArmF: lerp(a.uArmF, b.uArmF, t),
      fArmF: Math.min(0, lerp(a.fArmF, b.fArmF, t)),
      uArmB: lerp(a.uArmB, b.uArmB, t),
      fArmB: Math.min(0, lerp(a.fArmB, b.fArmB, t)),
      thighF: lerp(a.thighF, b.thighF, t),
      shinF: Math.max(0, lerp(a.shinF, b.shinF, t)),
      thighB: lerp(a.thighB, b.thighB, t),
      shinB: Math.max(0, lerp(a.shinB, b.shinB, t)),
      weapon: lerp(a.weapon, b.weapon, t),
      weaponExtend: 0,
    });
    if (p < windEnd) return wind;
    if (p < snapEnd) return blendP(wind, snap, easeOutCubic((p - windEnd) / Math.max(0.01, snapEnd - windEnd)));
    return blendP(snap, follow, easeInOutQuad((p - snapEnd) / Math.max(0.01, 1 - snapEnd)));
  };

  // =========================================================================
  // 1. POLEARM (Benin Cast-Bronze Halberd / Lalibela Solar Glaive)
  // =========================================================================
  if (cls === "polearm") {
    if (step === 1) {
      // Extended horizontal forward sweep (deep lunging two-hand polearm reach!)
      return phaseBlend(
        0.22,
        0.54,
        {
          pelvisX: -8, pelvisY: 4, scaleX: 0.96, scaleY: 1.03,
          torso: -0.24, head: 0.1,
          uArmF: 0.95, fArmF: -0.95, uArmB: 0.55, fArmB: -0.65,
          thighF: -0.35, shinF: 0.42, thighB: 0.42, shinB: 0.3,
          weapon: -0.95, weaponExtend: 0,
        },
        {
          pelvisX: 16, pelvisY: 6, scaleX: 1.12, scaleY: 0.93,
          torso: 0.42, head: -0.24,
          uArmF: -1.48, fArmF: -0.1, uArmB: -0.92, fArmB: -0.35,
          thighF: -0.82, shinF: 0.52, thighB: 0.78, shinB: 0.25,
          weapon: -0.05, weaponExtend: 0,
        },
        {
          pelvisX: 10, pelvisY: 4, scaleX: 1.02, scaleY: 0.98,
          torso: 0.26, head: -0.12,
          uArmF: -1.12, fArmF: -0.28, uArmB: -0.5, fArmB: -0.45,
          thighF: -0.55, shinF: 0.42, thighB: 0.58, shinB: 0.28,
          weapon: 0.2, weaponExtend: 0,
        }
      );
    }
    if (step === 2) {
      // 360° Helicopter Cleave! Full spinning torso whirl holding polearm outstretched horizontally!
      const spin = easeOutCubic(p) * Math.PI * 2;
      return {
        pelvisX: Math.sin(p * Math.PI) * 10,
        pelvisY: -4 + Math.sin(p * Math.PI) * -6,
        scaleX: 1.12,
        scaleY: 0.92,
        bodySpin: spin * 0.22,
        torso: 0.22 * Math.cos(spin),
        head: -0.1,
        uArmF: -1.55 + Math.sin(spin) * 0.35,
        fArmF: -0.08,
        uArmB: 1.35 - Math.sin(spin) * 0.3,
        fArmB: -0.18,
        thighF: -0.68,
        shinF: 0.62,
        thighB: 0.64,
        shinB: 0.45,
        weapon: Math.sin(spin) * 0.55,
        weaponExtend: 0,
      };
    }
    // Hit 3: Vaulting Overhead Polearm Slam!
    return phaseBlend(
      0.28,
      0.62,
      {
        pelvisX: -4, pelvisY: -16, scaleX: 0.92, scaleY: 1.14,
        torso: -0.32, head: -0.25,
        uArmF: -2.72, fArmF: -0.32, uArmB: -2.42, fArmB: -0.45,
        thighF: -0.95, shinF: 1.05, thighB: 0.45, shinB: 0.65,
        weapon: -0.55, weaponExtend: 0,
      },
      {
        pelvisX: 18, pelvisY: 14, scaleX: 1.18, scaleY: 0.84,
        torso: 0.66, head: -0.22,
        uArmF: -0.68, fArmF: -0.12, uArmB: -0.42, fArmB: -0.25,
        thighF: -0.98, shinF: 0.95, thighB: 0.84, shinB: 0.32,
        weapon: 0.58, weaponExtend: 0,
      },
      {
        pelvisX: 14, pelvisY: 10, scaleX: 1.06, scaleY: 0.94,
        torso: 0.48, head: -0.18,
        uArmF: -0.74, fArmF: -0.22, uArmB: -0.3, fArmB: -0.35,
        thighF: -0.78, shinF: 0.72, thighB: 0.68, shinB: 0.32,
        weapon: 0.42, weaponExtend: 0,
      }
    );
  }

  // =========================================================================
  // 2. ZULU IKLWA SPEAR (Precision Piercer — Thrust / Triple-Jab / Impaling Lunge)
  // =========================================================================
  if (cls === "iklwa") {
    if (step === 1) {
      // Lightning-fast horizontal spear thrust (shield arm forward-guarding!)
      return phaseBlend(
        0.16,
        0.48,
        {
          pelvisX: -8, pelvisY: 5, scaleX: 0.95, scaleY: 1.03,
          torso: -0.12, head: 0.06,
          uArmF: 0.65, fArmF: -1.45, uArmB: -0.85, fArmB: -0.75,
          thighF: -0.45, shinF: 0.55, thighB: 0.48, shinB: 0.32,
          weapon: -0.15, weaponExtend: 0,
        },
        {
          pelvisX: 18, pelvisY: 5, scaleX: 1.16, scaleY: 0.91,
          torso: 0.38, head: -0.24,
          uArmF: -1.56, fArmF: -0.04, uArmB: 0.62, fArmB: -0.85,
          thighF: -0.88, shinF: 0.56, thighB: 0.84, shinB: 0.22,
          weapon: 0.0, weaponExtend: 0,
        },
        {
          pelvisX: 10, pelvisY: 3, scaleX: 1.03, scaleY: 0.98,
          torso: 0.22, head: -0.12,
          uArmF: -1.15, fArmF: -0.38, uArmB: 0.25, fArmB: -0.65,
          thighF: -0.58, shinF: 0.45, thighB: 0.58, shinB: 0.26,
          weapon: 0.06, weaponExtend: 0,
        }
      );
    }
    if (step === 2) {
      // Rapid TRIPLE-JAB FLURRY (3 distinct piston spear thrusts over 0..1!)
      const jabOsc = Math.sin(p * Math.PI * 6); // 3 full forward-back peaks!
      const ext = Math.max(0, jabOsc);
      const pitchOff = (Math.floor(p * 3) - 1) * 0.16; // low -> mid -> high jab angles
      return {
        pelvisX: 6 + ext * 11,
        pelvisY: 5,
        scaleX: 1.04 + ext * 0.1,
        scaleY: 0.96 - ext * 0.05,
        torso: 0.28 + ext * 0.12,
        head: -0.18,
        uArmF: lerp(-0.55, -1.56 + pitchOff, ext),
        fArmF: lerp(-1.25, -0.05, ext),
        uArmB: 0.48 - ext * 0.2,
        fArmB: -0.95,
        thighF: -0.68 - ext * 0.14,
        shinF: 0.58,
        thighB: 0.68 + ext * 0.14,
        shinB: 0.28,
        weapon: pitchOff * 0.45,
        weaponExtend: 0,
      };
    }
    // Hit 3: Advancing Impaling Piercing Lunge (hyper-stretched horizontal spear bullet!)
    return phaseBlend(
      0.2,
      0.52,
      {
        pelvisX: -12, pelvisY: 11, scaleX: 0.9, scaleY: 1.06,
        torso: 0.15, head: -0.1,
        uArmF: 0.92, fArmF: -1.62, uArmB: -0.75, fArmB: -0.95,
        thighF: -0.82, shinF: 1.02, thighB: 0.62, shinB: 0.65,
        weapon: -0.08, weaponExtend: 0,
      },
      {
        pelvisX: 24, pelvisY: 7, scaleX: 1.24, scaleY: 0.86,
        torso: 0.56, head: -0.34,
        uArmF: -1.62, fArmF: -0.02, uArmB: 1.15, fArmB: -0.45,
        thighF: -1.04, shinF: 0.62, thighB: 1.02, shinB: 0.18,
        weapon: 0.02, weaponExtend: 0,
      },
      {
        pelvisX: 15, pelvisY: 5, scaleX: 1.05, scaleY: 0.96,
        torso: 0.34, head: -0.2,
        uArmF: -1.22, fArmF: -0.26, uArmB: 0.65, fArmB: -0.55,
        thighF: -0.72, shinF: 0.52, thighB: 0.72, shinB: 0.26,
        weapon: 0.08, weaponExtend: 0,
      }
    );
  }

  // =========================================================================
  // 3. JADE CENOTE TWIN-DAGGERS (4-Hit Silksong Blender + Acrobatic Spin-Dash!)
  // =========================================================================
  if (cls === "jade_daggers") {
    if (step === 1) {
      // Blistering forward low crouch-slash
      return phaseBlend(
        0.14,
        0.48,
        {
          pelvisX: -4, pelvisY: 8, scaleX: 0.96, scaleY: 0.98,
          torso: 0.24, head: -0.12,
          uArmF: 0.72, fArmF: -1.1, uArmB: -0.85, fArmB: -0.72,
          thighF: -0.58, shinF: 0.68, thighB: 0.52, shinB: 0.42,
          weapon: -0.45, weaponExtend: 0,
        },
        {
          pelvisX: 14, pelvisY: 9, scaleX: 1.12, scaleY: 0.9,
          torso: 0.48, head: -0.28,
          uArmF: -1.65, fArmF: -0.15, uArmB: 0.85, fArmB: -0.65,
          thighF: -0.84, shinF: 0.65, thighB: 0.82, shinB: 0.32,
          weapon: 0.38, weaponExtend: 0,
        },
        {
          pelvisX: 9, pelvisY: 7, scaleX: 1.03, scaleY: 0.96,
          torso: 0.32, head: -0.16,
          uArmF: -1.25, fArmF: -0.35, uArmB: 0.45, fArmB: -0.55,
          thighF: -0.62, shinF: 0.52, thighB: 0.6, shinB: 0.32,
          weapon: 0.2, weaponExtend: 0,
        }
      );
    }
    if (step === 2) {
      // Rapid alternating reverse backhand upward flick (both arms scissoring!)
      return phaseBlend(
        0.14,
        0.48,
        {
          pelvisX: 4, pelvisY: 11, scaleX: 1.04, scaleY: 0.92,
          torso: 0.42, head: -0.2,
          uArmF: -0.32, fArmF: -0.55, uArmB: -1.45, fArmB: -0.35,
          thighF: -0.78, shinF: 0.85, thighB: 0.62, shinB: 0.45,
          weapon: 0.55, weaponExtend: 0,
        },
        {
          pelvisX: 12, pelvisY: -4, scaleX: 0.95, scaleY: 1.09,
          torso: -0.16, head: -0.22,
          uArmF: -2.42, fArmF: -0.18, uArmB: 0.95, fArmB: -0.45,
          thighF: -0.45, shinF: 0.38, thighB: 0.72, shinB: 0.32,
          weapon: -0.42, weaponExtend: 0,
        },
        {
          pelvisX: 8, pelvisY: 2, scaleX: 1.0, scaleY: 1.0,
          torso: 0.08, head: -0.06,
          uArmF: -1.9, fArmF: -0.42, uArmB: 0.55, fArmB: -0.42,
          thighF: -0.38, shinF: 0.35, thighB: 0.52, shinB: 0.28,
          weapon: -0.2, weaponExtend: 0,
        }
      );
    }
    if (step === 3) {
      // Cross-X Twin-Blade Rend (both arms slam across X-pattern!)
      return phaseBlend(
        0.16,
        0.52,
        {
          pelvisX: -5, pelvisY: 4, scaleX: 0.94, scaleY: 1.04,
          torso: -0.18, head: 0.08,
          uArmF: -2.35, fArmF: -0.42, uArmB: -2.15, fArmB: -0.52,
          thighF: -0.52, shinF: 0.58, thighB: 0.58, shinB: 0.36,
          weapon: -0.62, weaponExtend: 0,
        },
        {
          pelvisX: 16, pelvisY: 10, scaleX: 1.16, scaleY: 0.88,
          torso: 0.52, head: -0.28,
          uArmF: -0.68, fArmF: -0.18, uArmB: -0.82, fArmB: -0.22,
          thighF: -0.88, shinF: 0.78, thighB: 0.85, shinB: 0.34,
          weapon: 0.62, weaponExtend: 0,
        },
        {
          pelvisX: 10, pelvisY: 7, scaleX: 1.04, scaleY: 0.96,
          torso: 0.32, head: -0.16,
          uArmF: -0.92, fArmF: -0.32, uArmB: -0.55, fArmB: -0.35,
          thighF: -0.65, shinF: 0.55, thighB: 0.62, shinB: 0.32,
          weapon: 0.38, weaponExtend: 0,
        }
      );
    }
    // Hit 4: Acrobatic SPIN-DASH CROSS-CUT (full-body Silksong somersault cutting straight through!)
    const spin = easeOutCubic(p) * Math.PI * 2;
    return {
      pelvisX: 14,
      pelvisY: -6,
      scaleX: 1.18,
      scaleY: 0.85,
      bodySpin: spin,
      torso: 0.55,
      head: -0.22,
      uArmF: -1.85,
      fArmF: -0.18,
      uArmB: 1.05,
      fArmB: -0.35,
      thighF: -1.05,
      shinF: 1.25,
      thighB: -0.52,
      shinB: 1.15,
      weapon: 0.45,
      weaponExtend: 0,
    };
  }

  // =========================================================================
  // 4. YORUBA SHANGO DOUBLE-AXE (2-Hit Heavy Juggernaut + Thunder-Slam!)
  // =========================================================================
  if (cls === "shango_axe") {
    if (step === 1) {
      // Massive slow-windup wide cleave with torso coiled far back!
      return phaseBlend(
        0.32,
        0.64,
        {
          pelvisX: -12, pelvisY: 6, scaleX: 0.92, scaleY: 1.06,
          torso: -0.38, head: 0.18,
          uArmF: 1.28, fArmF: -0.68, uArmB: 0.92, fArmB: -0.78,
          thighF: -0.38, shinF: 0.48, thighB: 0.52, shinB: 0.38,
          weapon: -0.92, weaponExtend: 0,
        },
        {
          pelvisX: 18, pelvisY: 9, scaleX: 1.18, scaleY: 0.88,
          torso: 0.54, head: -0.26,
          uArmF: -1.58, fArmF: -0.1, uArmB: -1.08, fArmB: -0.28,
          thighF: -0.88, shinF: 0.64, thighB: 0.88, shinB: 0.28,
          weapon: 0.48, weaponExtend: 0,
        },
        {
          pelvisX: 12, pelvisY: 6, scaleX: 1.04, scaleY: 0.96,
          torso: 0.34, head: -0.16,
          uArmF: -1.18, fArmF: -0.28, uArmB: -0.62, fArmB: -0.4,
          thighF: -0.64, shinF: 0.5, thighB: 0.65, shinB: 0.3,
          weapon: 0.35, weaponExtend: 0,
        }
      );
    }
    // Hit 2: Overhead SHANGO THUNDER-SLAM (raises double-axe skyward to catch lightning, then crushes earth!)
    return phaseBlend(
      0.34,
      0.66,
      {
        pelvisX: -6, pelvisY: -18, scaleX: 0.9, scaleY: 1.16,
        torso: -0.38, head: -0.34,
        uArmF: -2.85, fArmF: -0.2, uArmB: -2.65, fArmB: -0.3,
        thighF: -0.95, shinF: 1.12, thighB: 0.48, shinB: 0.72,
        weapon: -0.65, weaponExtend: 0,
      },
      {
        pelvisX: 20, pelvisY: 16, scaleX: 1.24, scaleY: 0.8,
        torso: 0.72, head: -0.22,
        uArmF: -0.58, fArmF: -0.14, uArmB: -0.45, fArmB: -0.25,
        thighF: -1.04, shinF: 1.05, thighB: 0.88, shinB: 0.38,
        weapon: 0.68, weaponExtend: 0,
      },
      {
        pelvisX: 16, pelvisY: 12, scaleX: 1.08, scaleY: 0.92,
        torso: 0.52, head: -0.18,
        uArmF: -0.66, fArmF: -0.24, uArmB: -0.35, fArmB: -0.36,
        thighF: -0.82, shinF: 0.78, thighB: 0.72, shinB: 0.35,
        weapon: 0.48, weaponExtend: 0,
      }
    );
  }

  // =========================================================================
  // 5. CENTRAL AFRICAN MAMBELE / KPINGA (Curved Arcs + Boomerang Spin-Throw!)
  // =========================================================================
  if (cls === "mambele") {
    if (step === 3) {
      // Hit 3: Boomerang Spin-Throw! Deep side-arm discus hurl!
      return phaseBlend(
        0.24,
        0.54,
        {
          pelvisX: -10, pelvisY: 5, scaleX: 0.95, scaleY: 1.03,
          torso: -0.32, head: 0.16,
          uArmF: 1.15, fArmF: -0.55, uArmB: -1.05, fArmB: -0.42,
          thighF: -0.42, shinF: 0.48, thighB: 0.55, shinB: 0.34,
          weapon: -0.78, weaponExtend: 0,
        },
        {
          pelvisX: 14, pelvisY: 3, scaleX: 1.12, scaleY: 0.94,
          torso: 0.38, head: -0.22,
          uArmF: -1.68, fArmF: -0.06, uArmB: 0.95, fArmB: -0.42,
          thighF: -0.76, shinF: 0.45, thighB: 0.82, shinB: 0.25,
          weapon: 0.22, weaponExtend: 0,
        },
        {
          pelvisX: 8, pelvisY: 2, scaleX: 1.02, scaleY: 0.98,
          torso: 0.18, head: -0.1,
          uArmF: -1.35, fArmF: -0.24, uArmB: 0.55, fArmB: -0.45,
          thighF: -0.48, shinF: 0.38, thighB: 0.56, shinB: 0.25,
          weapon: 0.12, weaponExtend: 0,
        }
      );
    }
    // Hits 1-2: Snappy curved reverse-arc slashes
    if (step === 1) {
      return phaseBlend(
        0.18,
        0.5,
        {
          pelvisX: -5, pelvisY: 4, scaleX: 0.97, scaleY: 1.02,
          torso: -0.16, head: 0.08,
          uArmF: -2.15, fArmF: -0.55, uArmB: 0.55, fArmB: -0.72,
          thighF: -0.44, shinF: 0.46, thighB: 0.46, shinB: 0.28,
          weapon: -0.62, weaponExtend: 0,
        },
        {
          pelvisX: 12, pelvisY: 6, scaleX: 1.1, scaleY: 0.93,
          torso: 0.36, head: -0.2,
          uArmF: -0.82, fArmF: -0.22, uArmB: 0.72, fArmB: -0.68,
          thighF: -0.74, shinF: 0.54, thighB: 0.72, shinB: 0.28,
          weapon: 0.52, weaponExtend: 0,
        },
        {
          pelvisX: 7, pelvisY: 4, scaleX: 1.02, scaleY: 0.98,
          torso: 0.22, head: -0.1,
          uArmF: -0.95, fArmF: -0.35, uArmB: 0.45, fArmB: -0.55,
          thighF: -0.52, shinF: 0.42, thighB: 0.52, shinB: 0.26,
          weapon: 0.32, weaponExtend: 0,
        }
      );
    }
    return phaseBlend(
      0.18,
      0.5,
      {
        pelvisX: 4, pelvisY: 9, scaleX: 1.04, scaleY: 0.93,
        torso: 0.36, head: -0.16,
        uArmF: -0.35, fArmF: -0.52, uArmB: 0.78, fArmB: -0.68,
        thighF: -0.72, shinF: 0.78, thighB: 0.58, shinB: 0.42,
        weapon: 0.58, weaponExtend: 0,
      },
      {
        pelvisX: 13, pelvisY: -3, scaleX: 0.95, scaleY: 1.08,
        torso: -0.14, head: -0.22,
        uArmF: -2.42, fArmF: -0.2, uArmB: 0.85, fArmB: -0.45,
        thighF: -0.42, shinF: 0.34, thighB: 0.7, shinB: 0.28,
        weapon: -0.42, weaponExtend: 0,
      },
      {
        pelvisX: 8, pelvisY: 2, scaleX: 1.0, scaleY: 1.0,
        torso: 0.08, head: -0.06,
        uArmF: -1.88, fArmF: -0.42, uArmB: 0.52, fArmB: -0.45,
        thighF: -0.38, shinF: 0.34, thighB: 0.52, shinB: 0.26,
        weapon: -0.2, weaponExtend: 0,
      }
    );
  }

  // =========================================================================
  // 6. AZTEC MACUAHUITL (Brutal Obsidian Cleaver — Chop / Rip / Execution Cleave)
  // =========================================================================
  if (step === 1) {
    // Heavy diagonal downward obsidian chop
    return phaseBlend(
      0.22,
      0.54,
      {
        pelvisX: -8, pelvisY: 4, scaleX: 0.94, scaleY: 1.05,
        torso: -0.24, head: 0.1,
        uArmF: -2.48, fArmF: -0.55, uArmB: 0.65, fArmB: -0.78,
        thighF: -0.38, shinF: 0.45, thighB: 0.48, shinB: 0.32,
        weapon: -0.78, weaponExtend: 0,
      },
      {
        pelvisX: 14, pelvisY: 8, scaleX: 1.14, scaleY: 0.9,
        torso: 0.48, head: -0.24,
        uArmF: -0.78, fArmF: -0.14, uArmB: 0.85, fArmB: -0.68,
        thighF: -0.82, shinF: 0.62, thighB: 0.82, shinB: 0.28,
        weapon: 0.58, weaponExtend: 0,
      },
      {
        pelvisX: 9, pelvisY: 5, scaleX: 1.03, scaleY: 0.97,
        torso: 0.28, head: -0.14,
        uArmF: -0.96, fArmF: -0.32, uArmB: 0.48, fArmB: -0.58,
        thighF: -0.58, shinF: 0.46, thighB: 0.58, shinB: 0.28,
        weapon: 0.38, weaponExtend: 0,
      }
    );
  }
  if (step === 2) {
    // Brutal reverse upward rip-slash
    return phaseBlend(
      0.2,
      0.54,
      {
        pelvisX: 2, pelvisY: 12, scaleX: 1.08, scaleY: 0.9,
        torso: 0.46, head: -0.2,
        uArmF: -0.3, fArmF: -0.58, uArmB: 0.82, fArmB: -0.78,
        thighF: -0.82, shinF: 0.88, thighB: 0.65, shinB: 0.48,
        weapon: 0.68, weaponExtend: 0,
      },
      {
        pelvisX: 14, pelvisY: -5, scaleX: 0.94, scaleY: 1.1,
        torso: -0.2, head: -0.26,
        uArmF: -2.55, fArmF: -0.16, uArmB: 0.92, fArmB: -0.45,
        thighF: -0.46, shinF: 0.36, thighB: 0.78, shinB: 0.3,
        weapon: -0.46, weaponExtend: 0,
      },
      {
        pelvisX: 9, pelvisY: 2, scaleX: 1.0, scaleY: 1.0,
        torso: 0.08, head: -0.06,
        uArmF: -1.96, fArmF: -0.42, uArmB: 0.56, fArmB: -0.48,
        thighF: -0.4, shinF: 0.35, thighB: 0.55, shinB: 0.28,
        weapon: -0.22, weaponExtend: 0,
      }
    );
  }
  // Hit 3: Two-handed Leaping Obsidian Execution Cleave!
  return phaseBlend(
    0.28,
    0.6,
    {
      pelvisX: -8, pelvisY: -16, scaleX: 0.9, scaleY: 1.15,
      torso: -0.36, head: -0.28,
      uArmF: -2.82, fArmF: -0.34, uArmB: -2.52, fArmB: -0.48,
      thighF: -0.96, shinF: 1.1, thighB: 0.44, shinB: 0.68,
      weapon: -0.72, weaponExtend: 0,
    },
    {
      pelvisX: 22, pelvisY: 15, scaleX: 1.22, scaleY: 0.82,
      torso: 0.68, head: -0.24,
      uArmF: -0.62, fArmF: -0.14, uArmB: -0.42, fArmB: -0.26,
      thighF: -1.02, shinF: 0.98, thighB: 0.86, shinB: 0.35,
      weapon: 0.65, weaponExtend: 0,
    },
    {
      pelvisX: 15, pelvisY: 11, scaleX: 1.07, scaleY: 0.93,
      torso: 0.48, head: -0.18,
      uArmF: -0.7, fArmF: -0.24, uArmB: -0.32, fArmB: -0.36,
      thighF: -0.8, shinF: 0.74, thighB: 0.7, shinB: 0.32,
      weapon: 0.45, weaponExtend: 0,
    }
  );
}

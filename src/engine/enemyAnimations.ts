import type { BonePose } from "./playerAnimations";
import { createNeutralPose, cubicEaseInOut } from "./playerAnimations";

export type EnemyAnimPhase =
  | "IDLE"
  | "MOVE"
  | "WINDUP"
  | "ACTIVE_STRIKE"
  | "RECOVERY"
  | "STAGGERED"
  | "HURT"
  | "PHASE_ROAR"
  | "DEATH";

export type TelegraphType = "none" | "parryable" | "unparryable";

export interface EnemyAttackMove {
  id: string;
  name: string;
  telegraph: TelegraphType; // gold = parryable, red = unparryable
  windupDur: number;
  strikeDur: number;
  recoveryDur: number;
  range: number;
  damage: number;
  kind: "melee_overhead" | "melee_sweep" | "melee_thrust" | "lunge_charge" | "ranged_burst" | "shockwave_slam" | "swoop_dive";
  lungeSpeed?: number;
  projectileCount?: number;
  projectileColor?: string;
}

export const BOSS_MOVESETS: Record<string, EnemyAttackMove[]> = {
  tezcatlipoca: [
    {
      id: "obsidian_cleave",
      name: "Obsidian Cleave",
      telegraph: "parryable",
      windupDur: 0.46,
      strikeDur: 0.2,
      recoveryDur: 0.42,
      range: 130,
      damage: 20,
      kind: "melee_overhead",
      lungeSpeed: 260,
    },
    {
      id: "shadow_lunge",
      name: "Jaguar Shadow-Lunge",
      telegraph: "parryable",
      windupDur: 0.42,
      strikeDur: 0.24,
      recoveryDur: 0.38,
      range: 220,
      damage: 18,
      kind: "melee_thrust",
      lungeSpeed: 480,
    },
    {
      id: "smoking_mirror_burst",
      name: "Smoking Mirror Burst",
      telegraph: "parryable",
      windupDur: 0.5,
      strikeDur: 0.22,
      recoveryDur: 0.44,
      range: 360,
      damage: 16,
      kind: "ranged_burst",
      projectileCount: 3,
      projectileColor: "#2dd4bf",
    },
  ],
  camazotz: [
    {
      id: "talon_dive",
      name: "Swooping Talon Dive",
      telegraph: "parryable",
      windupDur: 0.44,
      strikeDur: 0.26,
      recoveryDur: 0.36,
      range: 280,
      damage: 20,
      kind: "swoop_dive",
      lungeSpeed: 440,
    },
    {
      id: "sonic_wing_clap",
      name: "Sonic Wing-Clap",
      telegraph: "unparryable",
      windupDur: 0.54,
      strikeDur: 0.22,
      recoveryDur: 0.46,
      range: 380,
      damage: 22,
      kind: "ranged_burst",
      projectileCount: 3,
      projectileColor: "#34d399",
    },
    {
      id: "ceiling_ambush",
      name: "Xibalba Ambush",
      telegraph: "unparryable",
      windupDur: 0.52,
      strikeDur: 0.26,
      recoveryDur: 0.48,
      range: 240,
      damage: 24,
      kind: "shockwave_slam",
      lungeSpeed: 320,
    },
  ],
  stone_sentinel: [
    {
      id: "granite_crush",
      name: "Granite Overhead Crush",
      telegraph: "unparryable",
      windupDur: 0.6,
      strikeDur: 0.22,
      recoveryDur: 0.55,
      range: 145,
      damage: 26,
      kind: "shockwave_slam",
      lungeSpeed: 180,
    },
    {
      id: "monolith_sweep",
      name: "Spinning Monolith Sweep",
      telegraph: "parryable",
      windupDur: 0.46,
      strikeDur: 0.22,
      recoveryDur: 0.42,
      range: 155,
      damage: 21,
      kind: "melee_sweep",
      lungeSpeed: 280,
    },
    {
      id: "boulder_toss",
      name: "Granite Boulder Toss",
      telegraph: "parryable",
      windupDur: 0.52,
      strikeDur: 0.22,
      recoveryDur: 0.44,
      range: 360,
      damage: 20,
      kind: "ranged_burst",
      projectileCount: 2,
      projectileColor: "#f59e0b",
    },
  ],
  apedemak: [
    {
      id: "triple_solar_thrust",
      name: "Triple Solar Spear Thrust",
      telegraph: "parryable",
      windupDur: 0.42,
      strikeDur: 0.25,
      recoveryDur: 0.4,
      range: 180,
      damage: 20,
      kind: "melee_thrust",
      lungeSpeed: 420,
    },
    {
      id: "lion_roar_wave",
      name: "Lion's Roar Shockwave",
      telegraph: "unparryable",
      windupDur: 0.54,
      strikeDur: 0.24,
      recoveryDur: 0.48,
      range: 300,
      damage: 22,
      kind: "ranged_burst",
      projectileCount: 3,
      projectileColor: "#fb923c",
    },
    {
      id: "leaping_sun_slam",
      name: "Leaping Sun-Slam",
      telegraph: "unparryable",
      windupDur: 0.58,
      strikeDur: 0.24,
      recoveryDur: 0.52,
      range: 200,
      damage: 26,
      kind: "shockwave_slam",
      lungeSpeed: 340,
    },
  ],
  oba_colossus: [
    {
      id: "halberd_cleave",
      name: "Bronze Halberd Cleave",
      telegraph: "parryable",
      windupDur: 0.46,
      strikeDur: 0.22,
      recoveryDur: 0.44,
      range: 160,
      damage: 22,
      kind: "melee_sweep",
      lungeSpeed: 280,
    },
    {
      id: "shield_bulldoze",
      name: "Shield-Charge Bulldoze",
      telegraph: "unparryable",
      windupDur: 0.5,
      strikeDur: 0.28,
      recoveryDur: 0.48,
      range: 240,
      damage: 24,
      kind: "lunge_charge",
      lungeSpeed: 500,
    },
    {
      id: "monsoon_lightning_slam",
      name: "Monsoon Lightning Slam",
      telegraph: "unparryable",
      windupDur: 0.62,
      strikeDur: 0.24,
      recoveryDur: 0.55,
      range: 220,
      damage: 26,
      kind: "shockwave_slam",
      lungeSpeed: 200,
    },
  ],
  eclipse_sovereign: [
    {
      id: "twin_blade_cross",
      name: "Orbiting Twin-Blade Cross-Slash",
      telegraph: "parryable",
      windupDur: 0.44,
      strikeDur: 0.22,
      recoveryDur: 0.4,
      range: 180,
      damage: 24,
      kind: "melee_sweep",
      lungeSpeed: 380,
    },
    {
      id: "astral_serpent_beam",
      name: "Astral Serpent Volley",
      telegraph: "unparryable",
      windupDur: 0.52,
      strikeDur: 0.24,
      recoveryDur: 0.44,
      range: 420,
      damage: 22,
      kind: "ranged_burst",
      projectileCount: 4,
      projectileColor: "#38bdf8",
    },
    {
      id: "celestial_sky_strike",
      name: "Celestial Sky-Strike",
      telegraph: "parryable",
      windupDur: 0.46,
      strikeDur: 0.24,
      recoveryDur: 0.46,
      range: 240,
      damage: 26,
      kind: "melee_overhead",
      lungeSpeed: 460,
    },
  ],
};

export const MONSTER_MOVESETS: Record<string, EnemyAttackMove[]> = {
  shadow_jaguar: [
    {
      id: "jaguar_pounce",
      name: "Shadow Pounce",
      telegraph: "parryable",
      windupDur: 0.38,
      strikeDur: 0.22,
      recoveryDur: 0.4,
      range: 140,
      damage: 14,
      kind: "lunge_charge",
      lungeSpeed: 390,
    },
  ],
  death_bat: [
    {
      id: "venom_spit",
      name: "Venom Fang Swoop",
      telegraph: "parryable",
      windupDur: 0.4,
      strikeDur: 0.2,
      recoveryDur: 0.45,
      range: 290,
      damage: 13,
      kind: "ranged_burst",
      projectileCount: 1,
      projectileColor: "#34d399",
    },
  ],
  tokoloshe: [
    {
      id: "dagger_ambush",
      name: "Bone Dagger Ambush",
      telegraph: "parryable",
      windupDur: 0.36,
      strikeDur: 0.2,
      recoveryDur: 0.38,
      range: 115,
      damage: 13,
      kind: "melee_thrust",
      lungeSpeed: 340,
    },
  ],
  sand_wraith: [
    {
      id: "shotel_hook",
      name: "Shotel Crescent Hook",
      telegraph: "parryable",
      windupDur: 0.4,
      strikeDur: 0.2,
      recoveryDur: 0.42,
      range: 110,
      damage: 15,
      kind: "melee_overhead",
      lungeSpeed: 220,
    },
  ],
  bronze_guard: [
    {
      id: "bronze_halberd_thrust",
      name: "Palace Halberd Thrust",
      telegraph: "parryable",
      windupDur: 0.42,
      strikeDur: 0.2,
      recoveryDur: 0.44,
      range: 120,
      damage: 16,
      kind: "melee_thrust",
      lungeSpeed: 260,
    },
  ],
  inkanyamba: [
    {
      id: "storm_bolt",
      name: "Storm-Serpent Bolt",
      telegraph: "parryable",
      windupDur: 0.44,
      strikeDur: 0.22,
      recoveryDur: 0.48,
      range: 320,
      damage: 15,
      kind: "ranged_burst",
      projectileCount: 2,
      projectileColor: "#38bdf8",
    },
  ],
};

// =========================================================================
// ARCHETYPE A — HUMANOID / COLOSSAL BOSS POSE SAMPLER
// =========================================================================
export function sampleHumanoidEnemyPose(
  phase: EnemyAnimPhase,
  moveKind: EnemyAttackMove["kind"],
  time: number,
  progress: number
): BonePose {
  const base = createNeutralPose();
  const u = cubicEaseInOut(progress);

  switch (phase) {
    case "IDLE": {
      const b = Math.sin(time * 2.6);
      return {
        ...base,
        pelvisY: 1.5 + b * 1.4,
        torso: 0.06 + b * 0.03,
        head: -0.02 - b * 0.02,
        uArmF: -0.22 + b * 0.05,
        fArmF: -0.64,
        uArmB: 0.24 - b * 0.04,
        fArmB: -0.46,
        thighF: -0.24,
        shinF: 0.26,
        thighB: 0.22,
        shinB: 0.16,
        weapon: -0.22 + b * 0.04,
      };
    }

    case "MOVE": {
      const c = time * 8.5;
      const s = Math.sin(c);
      const sOpp = Math.sin(c + Math.PI);
      return {
        ...base,
        pelvisY: -Math.abs(Math.cos(c)) * 3.2 + 2.2,
        torso: 0.22,
        head: -0.14,
        thighF: s * 0.62 - 0.05,
        shinF: Math.max(0.08, 0.48 + Math.cos(c) * 0.42),
        thighB: sOpp * 0.62 - 0.05,
        shinB: Math.max(0.08, 0.48 + Math.cos(c + Math.PI) * 0.42),
        uArmF: sOpp * 0.42 - 0.12,
        fArmF: -0.72,
        uArmB: s * 0.45 + 0.18,
        fArmB: -0.62,
        weapon: -0.12,
      };
    }

    case "WINDUP": {
      // Exaggerated readable Dead Cells coil-back anticipation!
      if (moveKind === "melee_thrust" || moveKind === "lunge_charge") {
        return {
          ...base,
          pelvisX: -7 * u,
          pelvisY: 6.5 * u,
          torso: (moveKind === "lunge_charge" ? 0.36 : -0.22) * u,
          head: -0.12 * u,
          uArmF: 0.82 * u,
          fArmF: -1.48,
          uArmB: moveKind === "lunge_charge" ? -1.45 * u : -0.45,
          fArmB: -0.55,
          thighF: -0.62 * u - 0.2,
          shinF: 0.78 * u + 0.22,
          thighB: 0.56 * u + 0.2,
          shinB: 0.42 * u + 0.16,
          weapon: 0.85,
        };
      }
      if (moveKind === "ranged_burst") {
        return {
          ...base,
          pelvisY: -2.0 * u,
          torso: -0.26 * u,
          head: -0.22 * u,
          uArmF: -2.15 * u,
          fArmF: -0.32,
          uArmB: -1.85 * u,
          fArmB: -0.38,
          thighF: -0.35,
          shinF: 0.35,
          thighB: 0.35,
          shinB: 0.22,
          weapon: -0.4,
        };
      }
      // Overhead / Shockwave / Sweep high pull-back!
      return {
        ...base,
        pelvisX: -6 * u,
        pelvisY: 4.0 * u,
        scaleX: 1 - 0.06 * u,
        scaleY: 1 + 0.06 * u,
        torso: -0.38 * u,
        head: 0.16 * u,
        uArmF: -2.85 * u - 0.1,
        fArmF: -0.58,
        uArmB: -1.85 * u,
        fArmB: -0.75,
        thighF: -0.48 * u - 0.2,
        shinF: 0.56 * u + 0.2,
        thighB: 0.46 * u + 0.18,
        shinB: 0.32 * u + 0.14,
        weapon: -0.62 * u,
      };
    }

    case "ACTIVE_STRIKE": {
      if (moveKind === "melee_thrust" || moveKind === "lunge_charge") {
        return {
          ...base,
          pelvisX: 12,
          pelvisY: 5.5,
          scaleX: 1.12,
          scaleY: 0.92,
          torso: 0.42,
          head: -0.28,
          uArmF: -1.72,
          fArmF: -0.06,
          uArmB: moveKind === "lunge_charge" ? -1.42 : 0.72,
          fArmB: -0.45,
          thighF: -0.76,
          shinF: 0.68,
          thighB: 0.76,
          shinB: 0.24,
          weapon: 1.38, // level horizontal spear/blade thrust!
        };
      }
      if (moveKind === "ranged_burst") {
        return {
          ...base,
          pelvisX: 4,
          pelvisY: 2.5,
          torso: 0.26,
          head: -0.14,
          uArmF: -1.45,
          fArmF: -0.08,
          uArmB: -1.25,
          fArmB: -0.12,
          thighF: -0.45,
          shinF: 0.48,
          thighB: 0.45,
          shinB: 0.25,
          weapon: 0.35,
        };
      }
      // Massive overhead crush / sweep slam!
      return {
        ...base,
        pelvisX: 10,
        pelvisY: 8.5,
        scaleX: 1.14,
        scaleY: 0.88,
        torso: 0.54,
        head: -0.34,
        uArmF: -0.42,
        fArmF: -0.1,
        uArmB: 0.88,
        fArmB: -0.65,
        thighF: -0.72,
        shinF: 0.82,
        thighB: 0.68,
        shinB: 0.42,
        weapon: 0.82,
      };
    }

    case "RECOVERY": {
      // Weapon planted / follow-through punish window!
      const rec = 1 - u * 0.45;
      return {
        ...base,
        pelvisX: 6 * rec,
        pelvisY: 6.5 * rec,
        torso: 0.42 * rec,
        head: -0.15 * rec,
        uArmF: -0.22 * rec,
        fArmF: -0.26,
        uArmB: 0.58 * rec,
        fArmB: -0.65,
        thighF: -0.58 * rec - 0.18,
        shinF: 0.64 * rec + 0.2,
        thighB: 0.52 * rec + 0.16,
        shinB: 0.34 * rec + 0.14,
        weapon: 0.68 * rec,
      };
    }

    case "STAGGERED": {
      // Parried / 3rd-hit stunned: arms flung wide, head tilted back, vulnerable!
      const wobble = Math.sin(time * 16) * 0.08;
      return {
        ...base,
        pelvisX: -5,
        pelvisY: 4.5,
        torso: -0.36 + wobble,
        head: -0.42 + wobble,
        uArmF: 0.92 + wobble,
        fArmF: -0.35,
        uArmB: -1.15 - wobble,
        fArmB: -0.35,
        thighF: -0.44,
        shinF: 0.56,
        thighB: 0.42,
        shinB: 0.44,
        weapon: 0.55,
      };
    }

    case "PHASE_ROAR": {
      // Dramatic 50% HP Phase 2 transformation roar!
      const shake = Math.sin(time * 32) * 0.06;
      return {
        ...base,
        pelvisY: -3.5,
        scaleX: 1.08,
        scaleY: 1.08,
        torso: -0.34 + shake,
        head: -0.45,
        uArmF: -2.45 + shake,
        fArmF: -0.45,
        uArmB: 1.15 - shake,
        fArmB: -0.45,
        thighF: -0.48,
        shinF: 0.48,
        thighB: 0.48,
        shinB: 0.28,
        weapon: -0.55,
      };
    }

    case "HURT": {
      return {
        ...base,
        pelvisX: -4,
        pelvisY: 2.5,
        torso: -0.28,
        head: -0.24,
        uArmF: 0.45,
        fArmF: -0.55,
        uArmB: -0.55,
        fArmB: -0.55,
        weapon: 0.35,
      };
    }

    case "DEATH": {
      return {
        ...base,
        pelvisY: 18 * u,
        torso: 0.85 * u,
        head: 0.45 * u,
        uArmF: 0.65 * u,
        fArmF: -0.15,
        uArmB: -0.85 * u,
        fArmB: -0.2,
        thighF: -0.95 * u,
        shinF: 1.35 * u,
        thighB: 0.45 * u,
        shinB: 1.15 * u,
        weapon: 0.95,
      };
    }
  }
}

// =========================================================================
// ARCHETYPE B — QUADRUPED / PROWLER POSE SAMPLER
// =========================================================================
export interface QuadrupedPose {
  bodyY: number;
  bodyPitch: number;
  headPitch: number;
  jawOpen: number;
  fUpper: number;
  fLower: number;
  hUpper: number;
  hLower: number;
  fUpperB: number;
  fLowerB: number;
  hUpperB: number;
  hLowerB: number;
  tail1: number;
  tail2: number;
}

export function sampleQuadrupedPose(
  phase: EnemyAnimPhase,
  time: number,
  progress: number
): QuadrupedPose {
  const u = cubicEaseInOut(progress);
  const wag = Math.sin(time * 5.2) * 0.24;

  switch (phase) {
    case "MOVE": {
      const c = time * 11.5;
      const s = Math.sin(c);
      const s2 = Math.sin(c + Math.PI);
      return {
        bodyY: -Math.abs(Math.cos(c)) * 4 + 2,
        bodyPitch: Math.cos(c) * 0.1,
        headPitch: -0.06,
        jawOpen: 0.14,
        fUpper: s * 0.68 - 0.12,
        fLower: Math.max(0.05, 0.42 + Math.cos(c) * 0.38),
        hUpper: s2 * 0.65 + 0.15,
        hLower: Math.max(0.05, 0.42 + Math.cos(c + Math.PI) * 0.38),
        fUpperB: s2 * 0.62 - 0.12,
        fLowerB: Math.max(0.05, 0.42 + Math.cos(c + Math.PI) * 0.35),
        hUpperB: s * 0.62 + 0.15,
        hLowerB: Math.max(0.05, 0.42 + Math.cos(c) * 0.35),
        tail1: 2.6 + Math.sin(c) * 0.28,
        tail2: Math.sin(c - 0.8) * 0.45,
      };
    }
    case "WINDUP":
      // Low crouched coiled pounce with jaw snapping wide!
      return {
        bodyY: 8.5 * u,
        bodyPitch: -0.2 * u,
        headPitch: 0.14 * u,
        jawOpen: 0.58 * u,
        fUpper: -0.68 * u,
        fLower: 1.05 * u,
        hUpper: -0.45 * u,
        hLower: 1.15 * u,
        fUpperB: -0.52 * u,
        fLowerB: 0.9 * u,
        hUpperB: -0.38 * u,
        hLowerB: 1.05 * u,
        tail1: 2.25 - 0.4 * u,
        tail2: -0.55 * u,
      };
    case "ACTIVE_STRIKE":
      return {
        bodyY: -4,
        bodyPitch: 0.18,
        headPitch: -0.1,
        jawOpen: 0.65,
        fUpper: -1.15,
        fLower: 0.25,
        hUpper: 0.88,
        hLower: 0.2,
        fUpperB: -0.88,
        fLowerB: 0.35,
        hUpperB: 0.75,
        hLowerB: 0.25,
        tail1: 3.05,
        tail2: 0.18,
      };
    case "STAGGERED":
      return {
        bodyY: 5,
        bodyPitch: -0.32,
        headPitch: -0.35,
        jawOpen: 0.45,
        fUpper: -0.5,
        fLower: 0.75,
        hUpper: 0.35,
        hLower: 0.65,
        fUpperB: -0.3,
        fLowerB: 0.65,
        hUpperB: 0.25,
        hLowerB: 0.55,
        tail1: 2.8,
        tail2: 0.4,
      };
    default:
      return {
        bodyY: Math.sin(time * 2.8) * 1.4,
        bodyPitch: 0,
        headPitch: Math.sin(time * 2.8) * 0.04,
        jawOpen: 0.12 + Math.max(0, Math.sin(time * 2.8)) * 0.1,
        fUpper: -0.15,
        fLower: 0.18,
        hUpper: 0.18,
        hLower: 0.18,
        fUpperB: 0.08,
        fLowerB: 0.14,
        hUpperB: -0.08,
        hLowerB: 0.22,
        tail1: 2.7 + wag,
        tail2: wag * 1.3,
      };
  }
}

// =========================================================================
// ARCHETYPE C — WINGED / AERIAL PREDATOR POSE SAMPLER (Camazotz & Death-Bat)
// =========================================================================
export interface WingedPose {
  hoverY: number;
  torsoPitch: number;
  headPitch: number;
  jawOpen: number;
  wingFInner: number;
  wingFOuter: number;
  wingBInner: number;
  wingBOuter: number;
  talonF: number;
  talonB: number;
  tail: number;
}

export function sampleWingedPose(
  phase: EnemyAnimPhase,
  moveKind: EnemyAttackMove["kind"],
  time: number,
  progress: number
): WingedPose {
  const flap = Math.sin(time * 7.2);
  const u = cubicEaseInOut(progress);

  switch (phase) {
    case "WINDUP":
      if (moveKind === "swoop_dive") {
        // Wings tuck tight, body coils up ready to dive!
        return {
          hoverY: -12 * u,
          torsoPitch: -0.35 * u,
          headPitch: 0.25 * u,
          jawOpen: 0.55 * u,
          wingFInner: -2.45 * u - 0.2,
          wingFOuter: 0.72 * u,
          wingBInner: -2.25 * u - 0.2,
          wingBOuter: 0.65 * u,
          talonF: -0.85 * u,
          talonB: -0.55 * u,
          tail: 2.35,
        };
      }
      // Sonic Wing-Clap: wings flare dramatically WIDE behind!
      return {
        hoverY: -8 * u,
        torsoPitch: -0.26 * u,
        headPitch: -0.25 * u,
        jawOpen: 0.68 * u,
        wingFInner: -2.75 * u - 0.2,
        wingFOuter: -0.45 * u,
        wingBInner: -1.15 * u,
        wingBOuter: -0.28 * u,
        talonF: 0.35,
        talonB: 0.52,
        tail: 2.55,
      };

    case "ACTIVE_STRIKE":
      if (moveKind === "swoop_dive") {
        return {
          hoverY: 14,
          torsoPitch: 0.62,
          headPitch: -0.28,
          jawOpen: 0.65,
          wingFInner: -2.85,
          wingFOuter: 0.25,
          wingBInner: -2.65,
          wingBOuter: 0.2,
          talonF: -0.95,
          talonB: -0.65,
          tail: 2.95,
        };
      }
      // Violent forward wing clap!
      return {
        hoverY: 4,
        torsoPitch: 0.42,
        headPitch: -0.15,
        jawOpen: 0.55,
        wingFInner: -0.18,
        wingFOuter: 0.42,
        wingBInner: -0.45,
        wingBOuter: 0.32,
        talonF: -0.45,
        talonB: 0.25,
        tail: 2.85,
      };

    case "STAGGERED":
      return {
        hoverY: 16,
        torsoPitch: -0.45,
        headPitch: -0.35,
        jawOpen: 0.5,
        wingFInner: -2.2 + Math.sin(time * 18) * 0.25,
        wingFOuter: 0.65,
        wingBInner: -1.1,
        wingBOuter: 0.55,
        talonF: 0.45,
        talonB: 0.55,
        tail: 2.4,
      };

    case "PHASE_ROAR":
      return {
        hoverY: -10,
        torsoPitch: -0.38,
        headPitch: -0.42,
        jawOpen: 0.78,
        wingFInner: -2.65,
        wingFOuter: -0.35,
        wingBInner: -0.95,
        wingBOuter: -0.2,
        talonF: -0.35,
        talonB: 0.25,
        tail: 2.6,
      };

    default:
      // Graceful predatory wingbeat keeping face clearly framed!
      return {
        hoverY: flap * 7,
        torsoPitch: 0.14 + flap * 0.06,
        headPitch: -0.08 - flap * 0.04,
        jawOpen: 0.14 + Math.max(0, flap) * 0.12,
        wingFInner: -2.15 + flap * 0.68,
        wingFOuter: -0.15 + Math.cos(time * 7.2) * 0.42,
        wingBInner: -1.15 - flap * 0.55,
        wingBOuter: 0.22 - Math.cos(time * 7.2) * 0.35,
        talonF: -0.12 + flap * 0.12,
        talonB: 0.24 - flap * 0.1,
        tail: 2.75 + Math.sin(time * 5) * 0.22,
      };
  }
}

// =========================================================================
// ARCHETYPE D — ECLIPSE SOVEREIGN FLOATING + SERPENTINE POSE SAMPLER
// =========================================================================
export interface CelestialBossPose {
  hoverY: number;
  haloSpin: number;
  torsoPitch: number;
  headPitch: number;
  uArmF: number;
  fArmF: number;
  weaponSolar: number;
  uArmB: number;
  fArmB: number;
  weaponAstral: number;
  spineWave: number;
}

export function sampleEclipseBossPose(
  phase: EnemyAnimPhase,
  moveKind: EnemyAttackMove["kind"],
  time: number,
  progress: number
): CelestialBossPose {
  const u = cubicEaseInOut(progress);
  const hover = Math.sin(time * 3.1) * 6;
  const spineWave = Math.sin(time * 4.5) * 0.22;

  switch (phase) {
    case "WINDUP":
      if (moveKind === "ranged_burst") {
        // Arms frame a charging celestial eclipse orb!
        return {
          hoverY: -8 * u,
          haloSpin: time * 2.5,
          torsoPitch: -0.18 * u,
          headPitch: -0.1 * u,
          uArmF: -1.95 * u,
          fArmF: -0.45,
          weaponSolar: -0.55,
          uArmB: -1.15 * u,
          fArmB: -0.65,
          weaponAstral: 0.45,
          spineWave: spineWave * 1.6,
        };
      }
      // Twin-blade cross-slash wide coil!
      return {
        hoverY: -6 * u,
        haloSpin: time * 3.0,
        torsoPitch: -0.28 * u,
        headPitch: 0.1 * u,
        uArmF: -2.65 * u,
        fArmF: -0.48,
        weaponSolar: -0.65,
        uArmB: 0.95 * u,
        fArmB: -0.82,
        weaponAstral: -0.42,
        spineWave: spineWave * 1.5,
      };

    case "ACTIVE_STRIKE":
      return {
        hoverY: 4,
        haloSpin: time * 5.2,
        torsoPitch: 0.36,
        headPitch: -0.22,
        uArmF: -0.35,
        fArmF: -0.1,
        weaponSolar: 0.72,
        uArmB: -1.62,
        fArmB: -0.12,
        weaponAstral: 1.25,
        spineWave: -0.35,
      };

    case "STAGGERED":
      return {
        hoverY: 14,
        haloSpin: time * 0.4,
        torsoPitch: -0.38,
        headPitch: -0.35,
        uArmF: 0.85,
        fArmF: -0.35,
        weaponSolar: 0.65,
        uArmB: -1.25,
        fArmB: -0.35,
        weaponAstral: -0.55,
        spineWave: Math.sin(time * 16) * 0.25,
      };

    case "PHASE_ROAR":
      return {
        hoverY: -12,
        haloSpin: time * 6.5,
        torsoPitch: -0.32,
        headPitch: -0.38,
        uArmF: -2.35,
        fArmF: -0.25,
        weaponSolar: -0.45,
        uArmB: 1.1,
        fArmB: -0.25,
        weaponAstral: 0.45,
        spineWave: Math.sin(time * 14) * 0.35,
      };

    default:
      return {
        hoverY: hover,
        haloSpin: time * 0.75,
        torsoPitch: 0.05 + Math.sin(time * 2.4) * 0.04,
        headPitch: -0.02,
        uArmF: -0.36 + Math.sin(time * 2.8) * 0.1,
        fArmF: -0.64,
        weaponSolar: -0.18,
        uArmB: 0.32 - Math.sin(time * 2.8) * 0.1,
        fArmB: -0.72,
        weaponAstral: -0.12,
        spineWave,
      };
  }
}

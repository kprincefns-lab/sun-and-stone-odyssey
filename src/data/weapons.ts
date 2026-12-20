export type WeaponSlot = "primary" | "secondary";
export type WeaponRarity = "Common" | "Rare" | "Relic";
export type ElementAffix = "bleed" | "venom" | "solar" | "shock";

export interface WeaponDef {
  id: string;
  name: string;
  origin: string;
  slot: WeaponSlot;
  rarity: WeaponRarity;
  affix: ElementAffix;
  damage: number;
  cooldown: number; // seconds
  range: number; // px for melee, max travel px for ranged
  projectileSpeed?: number;
  arcColor: string;
  glowColor: string;
  pogoBonus?: number; // extra pogo multiplier
  parryCapable?: boolean;
  boomerang?: boolean;
  ricochet?: boolean;
  pierce?: boolean;
  aoeRadius?: number;
  description: string;
  historicalNote: string;
}

export const RARITY_MULT: Record<WeaponRarity, number> = {
  Common: 1.0,
  Rare: 1.22,
  Relic: 1.45,
};

export const RARITY_COLORS: Record<WeaponRarity, string> = {
  Common: "#cbd5e1",
  Rare: "#38bdf8",
  Relic: "#fbbf24",
};

export const AFFIX_META: Record<
  ElementAffix,
  { label: string; color: string; short: string }
> = {
  bleed: { label: "Bleed", color: "#f43f5e", short: "BLD" },
  venom: { label: "Venom", color: "#10b981", short: "VNM" },
  solar: { label: "Solar Burn", color: "#f59e0b", short: "SOL" },
  shock: { label: "Shock", color: "#38bdf8", short: "SHK" },
};

export const WEAPONS: Record<string, WeaponDef> = {
  macuahuitl: {
    id: "macuahuitl",
    name: "Aztec Macuahuitl",
    origin: "Tenochtitlan",
    slot: "primary",
    rarity: "Common",
    affix: "bleed",
    damage: 26,
    cooldown: 0.32,
    range: 76,
    arcColor: "#fbbf24",
    glowColor: "#f43f5e",
    description: "Hardwood war-club edged with razor volcanic obsidian blades. Wide cleave inflicts stacking Bleed.",
    historicalNote: "Spanish chronicles noted a single macuahuitl strike could shear straight through dense armor with prismatic obsidian edges.",
  },
  jade_daggers: {
    id: "jade_daggers",
    name: "Jade Cenote Twin-Daggers",
    origin: "Tikal",
    slot: "primary",
    rarity: "Rare",
    affix: "venom",
    damage: 17,
    cooldown: 0.18,
    range: 56,
    arcColor: "#34d399",
    glowColor: "#10b981",
    pogoBonus: 1.4,
    description: "Silksong-swift twin jade blades. Blistering attack cadence with +40% aerial downward pogo-strike damage.",
    historicalNote: "Maya artisans prized imperial green jadeite as a sacred symbol of water, breath, and perpetual life.",
  },
  zulu_iklwa: {
    id: "zulu_iklwa",
    name: "Zulu Iklwa & Hide Shield",
    origin: "Southern Africa",
    slot: "primary",
    rarity: "Rare",
    affix: "bleed",
    damage: 24,
    cooldown: 0.26,
    range: 82,
    arcColor: "#fde68a",
    glowColor: "#f97316",
    parryCapable: true,
    description: "Lightning-fast stabbing spear paired with an isihlangu shield. Enables crisp directional Parry-Stun counters.",
    historicalNote: "Forged for close-quarters agility, the broad-bladed iklwa transformed Southern African tactical combat.",
  },
  shango_oshe: {
    id: "shango_oshe",
    name: "Yoruba Shango Double-Axe (Oshé)",
    origin: "Yorubaland / Benin",
    slot: "primary",
    rarity: "Relic",
    affix: "shock",
    damage: 40,
    cooldown: 0.46,
    range: 86,
    arcColor: "#38bdf8",
    glowColor: "#0ea5e9",
    aoeRadius: 96,
    description: "Ceremonial thunder-axe of Shango. Unleashes a ground-shaking arc that chains Shock lightning to nearby foes.",
    historicalNote: "The double-headed oshé dance wand embodies lightning, justice, and royal authority across Yoruba visual culture.",
  },
  benin_halberd: {
    id: "benin_halberd",
    name: "Benin Cast-Bronze Halberd",
    origin: "Benin Empire",
    slot: "primary",
    rarity: "Rare",
    affix: "solar",
    damage: 32,
    cooldown: 0.38,
    range: 102,
    arcColor: "#fb923c",
    glowColor: "#ea580c",
    description: "Long royal bronze polearm forged by Edo guild masters. Vast sweeping arc hits overhead & front simultaneously.",
    historicalNote: "Guilds of Igun Street in Benin City mastered lost-wax brass and bronze casting for ceremonial arms and palace plaques.",
  },
  kush_shotel: {
    id: "kush_shotel",
    name: "Kushite Iron Shotel",
    origin: "Meroë / Nubia",
    slot: "primary",
    rarity: "Rare",
    affix: "solar",
    damage: 27,
    cooldown: 0.29,
    range: 72,
    arcColor: "#f59e0b",
    glowColor: "#ef4444",
    pierce: true,
    description: "Sickle-curved smelted iron blade from Meroë's legendary furnaces. Hooks past enemy guards and ignites Solar Burn.",
    historicalNote: "Meroë was an ancient ironworking powerhouse along the Nile, surrounded by towering slag mounds from centuries of smelting.",
  },
  lalibela_glaive: {
    id: "lalibela_glaive",
    name: "Lalibela Solar Glaive",
    origin: "Lalibela",
    slot: "primary",
    rarity: "Relic",
    affix: "solar",
    damage: 36,
    cooldown: 0.34,
    range: 98,
    arcColor: "#fef08a",
    glowColor: "#eab308",
    pogoBonus: 1.25,
    description: "Radiant crescent pole-blade etched with celestial Aksumite geometry. Projects a golden wave on every swing.",
    historicalNote: "Inspired by the sunlit stonework and intricate brass ceremonial metalwork of medieval highland Ethiopia.",
  },
  mayan_atlatl: {
    id: "mayan_atlatl",
    name: "Mayan Atlatl",
    origin: "Tikal",
    slot: "secondary",
    rarity: "Common",
    affix: "bleed",
    damage: 23,
    cooldown: 0.36,
    range: 540,
    projectileSpeed: 760,
    arcColor: "#f87171",
    glowColor: "#ef4444",
    pierce: true,
    description: "Leveraged spear-thrower launching armor-piercing obsidian-tipped darts across entire chambers.",
    historicalNote: "Used across Mesoamerica for millennia, the atlatl acts as an arm extension multiplying dart velocity and kinetic impact.",
  },
  mambele_kpinga: {
    id: "mambele_kpinga",
    name: "Central African Mambele (Kpinga)",
    origin: "Central Africa",
    slot: "secondary",
    rarity: "Rare",
    affix: "venom",
    damage: 21,
    cooldown: 0.42,
    range: 340,
    projectileSpeed: 540,
    arcColor: "#4ade80",
    glowColor: "#10b981",
    boomerang: true,
    pierce: true,
    description: "Curved multi-pronged throwing iron that boomerangs through ranks of enemies, hitting both outbound and returning.",
    historicalNote: "Forged by master smiths of Central Africa, multi-bladed throwing knives were prized both as prestige regalia and spinning projectiles.",
  },
  nubian_bow: {
    id: "nubian_bow",
    name: "Nubian Composite Bow",
    origin: "Kingdom of Kush",
    slot: "secondary",
    rarity: "Relic",
    affix: "solar",
    damage: 25,
    cooldown: 0.28,
    range: 640,
    projectileSpeed: 840,
    arcColor: "#fbbf24",
    glowColor: "#f59e0b",
    pierce: true,
    description: "Renowned bow of Ta-Seti ('Land of the Bow'). Fires rapid blazing arrows that pierce foes in a golden streak.",
    historicalNote: "Ancient Egypt called Nubia Ta-Seti—Land of the Bow—honoring Kushite archers' legendary range and accuracy.",
  },
  obsidian_sling: {
    id: "obsidian_sling",
    name: "Tenochca Obsidian Sling",
    origin: "Tenochtitlan",
    slot: "secondary",
    rarity: "Common",
    affix: "solar",
    damage: 28,
    cooldown: 0.44,
    range: 420,
    projectileSpeed: 560,
    arcColor: "#fb923c",
    glowColor: "#f97316",
    aoeRadius: 72,
    description: "Woven maguey-fiber sling hurling blazing volcanic glass orbs that burst in a fiery splash on impact.",
    historicalNote: "Aztec slingers rained high-velocity stone projectiles from lake causeways and temple terraces.",
  },
  zimbabwe_chakram: {
    id: "zimbabwe_chakram",
    name: "Soapstone Sun-Chakram",
    origin: "Great Zimbabwe",
    slot: "secondary",
    rarity: "Rare",
    affix: "shock",
    damage: 22,
    cooldown: 0.34,
    range: 520,
    projectileSpeed: 640,
    arcColor: "#7dd3fc",
    glowColor: "#38bdf8",
    ricochet: true,
    description: "Carved ceremonial disc inlaid with copper-gold wire. Ricochets cleanly off granite walls to strike hidden foes.",
    historicalNote: "Great Zimbabwe's gold and copper trade networks connected Southern African highlands to Indian Ocean ports.",
  },
};

export interface SynergyDef {
  id: string;
  name: string;
  pair: [ElementAffix, ElementAffix];
  bonusDamage: number;
  color: string;
  stunDuration: number;
  description: string;
}

export const ELEMENTAL_SYNERGIES: SynergyDef[] = [
  {
    id: "storm_detonation",
    name: "STORM DETONATION",
    pair: ["venom", "shock"],
    bonusDamage: 48,
    color: "#2dd4bf",
    stunDuration: 1.2,
    description: "Venom + Shock erupts in an electrified emerald shockwave!",
  },
  {
    id: "crimson_flare",
    name: "CRIMSON FLARE",
    pair: ["bleed", "solar"],
    bonusDamage: 54,
    color: "#fb7185",
    stunDuration: 0.7,
    description: "Bleed + Solar Burn triggers an explosive solar hemorrhage!",
  },
  {
    id: "supernova_arc",
    name: "SUPERNOVA ARC",
    pair: ["shock", "solar"],
    bonusDamage: 44,
    color: "#fde047",
    stunDuration: 0.9,
    description: "Shock + Solar Burn chains radiant lightning across nearby foes!",
  },
  {
    id: "miasma_rupture",
    name: "MIASMA RUPTURE",
    pair: ["venom", "bleed"],
    bonusDamage: 46,
    color: "#a3e635",
    stunDuration: 0.8,
    description: "Venom + Bleed ruptures into a corrosive toxic burst!",
  },
];

export function checkElementalSynergy(
  existing: ElementAffix[],
  incoming: ElementAffix
): SynergyDef | null {
  for (const syn of ELEMENTAL_SYNERGIES) {
    const [a, b] = syn.pair;
    if ((incoming === a && existing.includes(b)) || (incoming === b && existing.includes(a))) {
      return syn;
    }
  }
  return null;
}

export function getWeaponDamage(w: WeaponDef, rarityOverride?: WeaponRarity): number {
  const r = rarityOverride ?? w.rarity;
  return Math.round(w.damage * RARITY_MULT[r]);
}

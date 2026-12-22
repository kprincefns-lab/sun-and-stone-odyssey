import type { WeaponRarity } from "./weapons";

export const TILE_SIZE = 40;
export const ROOM_ROWS = 16;

export type BiomeId =
  | "tenochtitlan"
  | "tikal"
  | "zimbabwe"
  | "meroe"
  | "benin"
  | "lalibela";

export type EnemyKind =
  | "jaguar_warrior"
  | "cenote_stalker"
  | "granite_sentinel"
  | "bronze_leopard"
  | "sand_wraith"
  | "inkanyamba"
  | "boss_jaguar"
  | "boss_serpent"
  | "boss_sentinel"
  | "boss_lion"
  | "boss_leopard"
  | "boss_eclipse";

export type RelicId = "dash" | "grapple" | "slam";

export interface BiomeConfig {
  id: BiomeId;
  name: string;
  subtitle: string;
  bgImage: string;
  tileImage: string;
  bgmTrack: "mesoamerica" | "africa_sun" | "sanctum_boss";
  ambientColor: string;
  accentColor: string;
  particleColor: string;
  particleStyle: "embers" | "fireflies" | "dust" | "stars" | "storm" | "runes";
  mapColor: string;
}

export const BIOMES: Record<BiomeId, BiomeConfig> = {
  tenochtitlan: {
    id: "tenochtitlan",
    name: "Causeways of Tenochtitlan",
    subtitle: "Aztec Floating Metropolis",
    bgImage: "/assets/bg_tenochtitlan.jpg",
    tileImage: "/assets/tile_tenochtitlan.png",
    bgmTrack: "mesoamerica",
    ambientColor: "rgba(245, 158, 11, 0.14)",
    accentColor: "#f59e0b",
    particleColor: "#fbbf24",
    particleStyle: "embers",
    mapColor: "#f59e0b",
  },
  tikal: {
    id: "tikal",
    name: "Cenotes & Canopy of Tikal",
    subtitle: "Maya Jungle Pyramids",
    bgImage: "/assets/bg_tikal.jpg",
    tileImage: "/assets/tile_tikal.png",
    bgmTrack: "mesoamerica",
    ambientColor: "rgba(16, 185, 129, 0.14)",
    accentColor: "#10b981",
    particleColor: "#2dd4bf",
    particleStyle: "fireflies",
    mapColor: "#10b981",
  },
  zimbabwe: {
    id: "zimbabwe",
    name: "Granite Enclosures of Great Zimbabwe",
    subtitle: "Southern African Stone Citadels",
    bgImage: "/assets/bg_zimbabwe.jpg",
    tileImage: "/assets/tile_zimbabwe.png",
    bgmTrack: "africa_sun",
    ambientColor: "rgba(217, 119, 6, 0.13)",
    accentColor: "#eab308",
    particleColor: "#fde047",
    particleStyle: "dust",
    mapColor: "#eab308",
  },
  meroe: {
    id: "meroe",
    name: "Starlit Tombs of Meroë",
    subtitle: "Kingdom of Kush / Nubia",
    bgImage: "/assets/bg_meroe.jpg",
    tileImage: "/assets/tile_meroe.png",
    bgmTrack: "sanctum_boss",
    ambientColor: "rgba(59, 130, 246, 0.16)",
    accentColor: "#60a5fa",
    particleColor: "#fb923c",
    particleStyle: "stars",
    mapColor: "#6366f1",
  },
  benin: {
    id: "benin",
    name: "Bronze Ramparts of Benin",
    subtitle: "Edo Empire Storm Bastions",
    bgImage: "/assets/bg_benin.jpg",
    tileImage: "/assets/tile_benin.png",
    bgmTrack: "africa_sun",
    ambientColor: "rgba(220, 38, 38, 0.15)",
    accentColor: "#f97316",
    particleColor: "#38bdf8",
    particleStyle: "storm",
    mapColor: "#ea580c",
  },
  lalibela: {
    id: "lalibela",
    name: "Sanctuaries of Lalibela & Timbuktu",
    subtitle: "Rock-Hewn Vaults & Star Manuscripts",
    bgImage: "/assets/bg_lalibela.jpg",
    tileImage: "/assets/tile_lalibela.png",
    bgmTrack: "sanctum_boss",
    ambientColor: "rgba(168, 85, 247, 0.16)",
    accentColor: "#c084fc",
    particleColor: "#fde047",
    particleStyle: "runes",
    mapColor: "#a855f7",
  },
};

export interface RoomExit {
  dir: "left" | "right" | "up" | "down";
  targetRoom: string;
  spawnX: number;
  spawnY: number;
}

export interface RoomChest {
  id: string;
  x: number;
  y: number;
  weaponId: string;
  rarity: WeaponRarity;
}

export interface RoomArtifact {
  artifactId: string;
  x: number;
  y: number;
}

export interface RoomRelic {
  relic: RelicId;
  name: string;
  subtitle: string;
  x: number;
  y: number;
}

export interface RoomEnemySpawn {
  id: string;
  kind: EnemyKind;
  x: number;
  y: number;
  isBoss?: boolean;
  bossTitle?: string;
}

export interface RoomDef {
  id: string;
  name: string;
  biome: BiomeId;
  gx: number;
  gy: number;
  cols: number;
  grid: string[];
  exits: RoomExit[];
  shrine?: { x: number; y: number };
  grappleRings: { x: number; y: number }[];
  chests: RoomChest[];
  artifacts: RoomArtifact[];
  relicPedestal?: RoomRelic;
  loreTablet: { loreId: string; x: number; y: number };
  enemies: RoomEnemySpawn[];
}

/**
 * Helper to construct a clean, verified 16-row tile grid with exact doorway openings,
 * interior platforms, spikes, breakable walls ('B'), and cracked sun-slam floors ('C').
 */
interface GridSpec {
  cols?: number;
  openLeft?: boolean;
  openRight?: boolean;
  openTop?: [number, number];
  openBottom?: [number, number];
  platforms?: Array<[number, number, number, string?]>; // [row, c0, c1, char='=']
  walls?: Array<[number, number, number, string?]>; // [col, r0, r1, char='#']
  spikes?: Array<[number, number, number]>; // [row, c0, c1]
  crackedFloors?: Array<[number, number, number]>; // [row, c0, c1]
  floorGaps?: Array<[number, number]>;
}

function buildGrid(spec: GridSpec): string[] {
  const cols = spec.cols ?? 28;
  const g: string[][] = Array.from({ length: ROOM_ROWS }, () =>
    Array.from({ length: cols }, () => ".")
  );

  // Outer borders: ceiling rows 0, floor rows 14-15, side walls cols 0 and cols-1
  for (let c = 0; c < cols; c++) {
    g[0][c] = "#";
    g[14][c] = "#";
    g[15][c] = "#";
  }
  for (let r = 0; r < ROOM_ROWS; r++) {
    g[r][0] = "#";
    g[r][cols - 1] = "#";
  }

  // Doorway openings
  if (spec.openLeft) {
    for (let r = 10; r <= 13; r++) g[r][0] = ".";
  }
  if (spec.openRight) {
    for (let r = 10; r <= 13; r++) g[r][cols - 1] = ".";
  }
  if (spec.openTop) {
    for (let c = spec.openTop[0]; c <= spec.openTop[1]; c++) g[0][c] = ".";
  }
  if (spec.openBottom) {
    for (let c = spec.openBottom[0]; c <= spec.openBottom[1]; c++) {
      g[14][c] = ".";
      g[15][c] = ".";
    }
  }
  if (spec.floorGaps) {
    for (const [c0, c1] of spec.floorGaps) {
      for (let c = c0; c <= c1; c++) {
        g[14][c] = ".";
        g[15][c] = ".";
      }
    }
  }

  for (const [row, c0, c1, ch = "="] of spec.platforms ?? []) {
    for (let c = c0; c <= c1; c++) {
      if (row >= 0 && row < ROOM_ROWS && c >= 0 && c < cols) g[row][c] = ch;
    }
  }
  for (const [col, r0, r1, ch = "#"] of spec.walls ?? []) {
    for (let r = r0; r <= r1; r++) {
      if (r >= 0 && r < ROOM_ROWS && col >= 0 && col < cols) g[r][col] = ch;
    }
  }
  for (const [row, c0, c1] of spec.spikes ?? []) {
    for (let c = c0; c <= c1; c++) {
      if (row >= 0 && row < ROOM_ROWS && c >= 0 && c < cols) g[row][c] = "^";
    }
  }
  for (const [row, c0, c1] of spec.crackedFloors ?? []) {
    for (let c = c0; c <= c1; c++) {
      if (row >= 0 && row < ROOM_ROWS && c >= 0 && c < cols) g[row][c] = "C";
    }
  }

  return g.map((row) => row.join(""));
}

const tx = (col: number) => col * TILE_SIZE + TILE_SIZE / 2;
const ty = (row: number) => row * TILE_SIZE;

export const WORLD_ROOMS: Record<string, RoomDef> = {
  // =========================================================================
  // BIOME 1: CAUSEWAYS OF TENOCHTITLAN (AZTEC) — (0,0), (1,0), (2,0)
  // =========================================================================
  tenoch_plaza: {
    id: "tenoch_plaza",
    name: "Tenochtitlan Solar Plaza",
    biome: "tenochtitlan",
    gx: 0,
    gy: 0,
    cols: 28,
    grid: buildGrid({
      openRight: true,
      platforms: [
        [11, 6, 10, "="],
        [9, 12, 16, "="],
        [7, 16, 23, "#"],
        [11, 20, 24, "="],
        [12, 20, 23, "#"], // 1-tile carved stone slide tunnel (40px clearance) along the causeway floor
        [6, 3, 7, "="],
      ],
      walls: [
        [18, 4, 6, "B"], // Breakable stucco secret wall guarding Piedra del Sol
        [11, 10, 13, "#"], // Wall-jump practice pillar
      ],
      spikes: [[13, 14, 15]],
    }),
    exits: [
      { dir: "right", targetRoom: "tenoch_causeway", spawnX: 72, spawnY: ty(13) },
    ],
    shrine: { x: tx(3), y: ty(14) },
    grappleRings: [
      { x: tx(10), y: ty(5) },
      { x: tx(16), y: ty(5) },
    ],
    chests: [
      {
        id: "chest_tenoch_atlatl",
        x: tx(16),
        y: ty(14),
        weaponId: "mayan_atlatl",
        rarity: "Rare",
      },
    ],
    artifacts: [
      { artifactId: "piedra_sol", x: tx(21), y: ty(7) },
    ],
    loreTablet: { loreId: "lore_01", x: tx(7), y: ty(14) },
    enemies: [
      { id: "e_tp_1", kind: "jaguar_warrior", x: tx(13), y: ty(14) },
      { id: "e_tp_2", kind: "cenote_stalker", x: tx(22), y: ty(11) },
    ],
  },

  tenoch_causeway: {
    id: "tenoch_causeway",
    name: "Chinampa Causeway",
    biome: "tenochtitlan",
    gx: 1,
    gy: 0,
    cols: 28,
    grid: buildGrid({
      openLeft: true,
      openRight: true,
      openBottom: [12, 15],
      platforms: [
        [11, 4, 8, "="],
        [9, 10, 14, "="],
        [11, 17, 21, "="],
        [6, 18, 25, "#"],
        [8, 2, 5, "="],
      ],
      walls: [
        [20, 3, 5, "B"], // Breakable wall hiding Coyolxauhqui disc
      ],
      spikes: [[13, 9, 10]],
    }),
    exits: [
      { dir: "left", targetRoom: "tenoch_plaza", spawnX: tx(26), spawnY: ty(13) },
      { dir: "right", targetRoom: "tenoch_temple", spawnX: 72, spawnY: ty(13) },
      { dir: "down", targetRoom: "tikal_canopy", spawnX: tx(13), spawnY: ty(2) },
    ],
    grappleRings: [
      { x: tx(15), y: ty(6) },
      { x: tx(19), y: ty(4) },
    ],
    relicPedestal: {
      relic: "dash",
      name: "Jaguar Wind-Dash",
      subtitle: "Invulnerable obsidian wind-burst through foes & hazards",
      x: tx(12),
      y: ty(9),
    },
    chests: [
      {
        id: "chest_tenoch_sling",
        x: tx(4),
        y: ty(8),
        weaponId: "obsidian_sling",
        rarity: "Rare",
      },
    ],
    artifacts: [
      { artifactId: "coyolxauhqui", x: tx(23), y: ty(6) },
    ],
    loreTablet: { loreId: "lore_02", x: tx(6), y: ty(14) },
    enemies: [
      { id: "e_tc_1", kind: "jaguar_warrior", x: tx(18), y: ty(14) },
      { id: "e_tc_2", kind: "cenote_stalker", x: tx(19), y: ty(11) },
    ],
  },

  tenoch_temple: {
    id: "tenoch_temple",
    name: "Temple of Quetzalcoatl",
    biome: "tenochtitlan",
    gx: 2,
    gy: 0,
    cols: 32,
    grid: buildGrid({
      cols: 32,
      openLeft: true,
      openRight: true,
      openBottom: [14, 17],
      platforms: [
        [10, 5, 10, "="],
        [10, 21, 26, "="],
        [7, 13, 18, "="],
      ],
    }),
    exits: [
      { dir: "left", targetRoom: "tenoch_causeway", spawnX: tx(26), spawnY: ty(13) },
      { dir: "right", targetRoom: "zimbabwe_approach", spawnX: 72, spawnY: ty(13) },
      { dir: "down", targetRoom: "tikal_cenote", spawnX: tx(14), spawnY: ty(2) },
    ],
    grappleRings: [
      { x: tx(11), y: ty(5) },
      { x: tx(20), y: ty(5) },
    ],
    chests: [
      {
        id: "chest_zulu_iklwa",
        x: tx(16),
        y: ty(7),
        weaponId: "zulu_iklwa",
        rarity: "Rare",
      },
    ],
    artifacts: [],
    loreTablet: { loreId: "lore_03", x: tx(4), y: ty(14) },
    enemies: [
      {
        id: "boss_obsidian_jaguar",
        kind: "boss_jaguar",
        x: tx(20),
        y: ty(14),
        isBoss: true,
        bossTitle: "TEZCATLIPOCA'S OBSIDIAN AVATAR",
      },
    ],
  },

  // =========================================================================
  // BIOME 2: CENOTES & CANOPY OF TIKAL (MAYA) — (1,1), (2,1), (1,2)
  // =========================================================================
  tikal_canopy: {
    id: "tikal_canopy",
    name: "Tikal Canopy Steps",
    biome: "tikal",
    gx: 1,
    gy: 1,
    cols: 28,
    grid: buildGrid({
      openTop: [12, 15],
      openRight: true,
      openBottom: [12, 15],
      platforms: [
        [2, 11, 14, "="], // Top stepping ledge directly beneath ceiling exit (<=0.6x jump)
        [4, 13, 17, "="],
        [6, 10, 14, "="],
        [7, 4, 9, "="],
        [7, 18, 23, "="],
        [8, 14, 18, "="],
        [10, 9, 18, "="],
        [12, 3, 7, "="],
        [12, 16, 19, "="],
      ],
      walls: [[8, 8, 12, "#"]],
      spikes: [[13, 19, 21]],
    }),
    exits: [
      { dir: "up", targetRoom: "tenoch_causeway", spawnX: tx(13), spawnY: ty(13) },
      { dir: "right", targetRoom: "tikal_cenote", spawnX: 72, spawnY: ty(13) },
      { dir: "down", targetRoom: "tikal_sanctum", spawnX: tx(13), spawnY: ty(2) },
    ],
    shrine: { x: tx(5), y: ty(14) },
    grappleRings: [
      { x: tx(13.5), y: ty(2) },
      { x: tx(21), y: ty(5) },
    ],
    chests: [
      {
        id: "chest_jade_daggers",
        x: tx(6),
        y: ty(7),
        weaponId: "jade_daggers",
        rarity: "Rare",
      },
    ],
    artifacts: [],
    loreTablet: { loreId: "lore_04", x: tx(21), y: ty(7) },
    enemies: [
      { id: "e_tk_1", kind: "cenote_stalker", x: tx(14), y: ty(10) },
      { id: "e_tk_2", kind: "jaguar_warrior", x: tx(22), y: ty(14) },
    ],
  },

  tikal_cenote: {
    id: "tikal_cenote",
    name: "Glowing Cenote Vault",
    biome: "tikal",
    gx: 2,
    gy: 1,
    cols: 28,
    grid: buildGrid({
      openLeft: true,
      openTop: [12, 15],
      platforms: [
        [2, 11, 14, "="],
        [4, 13, 17, "="],
        [6, 10, 14, "="],
        [8, 13, 16, "="],
        [9, 4, 8, "="],
        [9, 17, 25, "#"],
        [11, 11, 16, "="],
        [12, 5, 8, "="],
        [12, 19, 22, "#"], // 1-tile mossy stone slide crawlway
      ],
      walls: [
        [19, 6, 8, "B"], // Mossy breakable wall guarding Dresden Codex
      ],
      spikes: [[13, 10, 17]],
    }),
    exits: [
      { dir: "left", targetRoom: "tikal_canopy", spawnX: tx(26), spawnY: ty(13) },
      { dir: "up", targetRoom: "tenoch_temple", spawnX: tx(15), spawnY: ty(13) },
    ],
    grappleRings: [
      { x: tx(10), y: ty(6) },
      { x: tx(16), y: ty(6) },
      { x: tx(13.5), y: ty(2) },
    ],
    relicPedestal: {
      relic: "grapple",
      name: "Obsidian Silk-Grapple",
      subtitle: "Latch onto carved serpent rings & aerial foes to zip across chasms",
      x: tx(14),
      y: ty(11),
    },
    chests: [],
    artifacts: [
      { artifactId: "dresden_codex", x: tx(23), y: ty(9) },
    ],
    loreTablet: { loreId: "lore_05", x: tx(5), y: ty(14) },
    enemies: [
      { id: "e_tcen_1", kind: "cenote_stalker", x: tx(6), y: ty(9) },
      { id: "e_tcen_2", kind: "cenote_stalker", x: tx(22), y: ty(14) },
    ],
  },

  tikal_sanctum: {
    id: "tikal_sanctum",
    name: "Jade Serpent Sanctum",
    biome: "tikal",
    gx: 1,
    gy: 2,
    cols: 32,
    grid: buildGrid({
      cols: 32,
      openTop: [12, 15],
      platforms: [
        [2, 12, 15, "="],
        [4, 10, 13, "="],
        [6, 14, 18, "="],
        [8, 10, 14, "="],
        [10, 4, 9, "="],
        [10, 14, 18, "="],
        [10, 22, 27, "="],
        [12, 10, 14, "="],
        [7, 23, 29, "#"],
      ],
    }),
    exits: [
      { dir: "up", targetRoom: "tikal_canopy", spawnX: tx(13), spawnY: ty(13) },
    ],
    grappleRings: [
      { x: tx(13.5), y: ty(2) },
      { x: tx(10), y: ty(6) },
      { x: tx(21), y: ty(6) },
    ],
    chests: [],
    artifacts: [
      { artifactId: "pakal_mask", x: tx(27), y: ty(7) },
      { artifactId: "palenque_sun", x: tx(6), y: ty(10) },
    ],
    loreTablet: { loreId: "lore_06", x: tx(4), y: ty(14) },
    enemies: [
      {
        id: "boss_feathered_serpent",
        kind: "boss_serpent",
        x: tx(20),
        y: ty(9),
        isBoss: true,
        bossTitle: "CAMAZOTZ, LORD OF XIBALBA",
      },
    ],
  },

  // =========================================================================
  // BIOME 3: GRANITE ENCLOSURES OF GREAT ZIMBABWE — (3,0), (4,0), (5,0)
  // =========================================================================
  zimbabwe_approach: {
    id: "zimbabwe_approach",
    name: "Conical Tower Approach",
    biome: "zimbabwe",
    gx: 3,
    gy: 0,
    cols: 28,
    grid: buildGrid({
      openLeft: true,
      openRight: true,
      platforms: [
        [11, 7, 12, "="],
        [8, 14, 20, "#"],
        [12, 15, 18, "#"], // 1-tile dry-stone granite slide passage
        [11, 21, 25, "="],
      ],
      walls: [[14, 9, 13, "#"]],
    }),
    exits: [
      { dir: "left", targetRoom: "tenoch_temple", spawnX: tx(30), spawnY: ty(13) },
      { dir: "right", targetRoom: "zimbabwe_enclosure", spawnX: 72, spawnY: ty(13) },
    ],
    shrine: { x: tx(4), y: ty(14) },
    grappleRings: [{ x: tx(12), y: ty(5) }],
    chests: [
      {
        id: "chest_mambele",
        x: tx(18),
        y: ty(8),
        weaponId: "mambele_kpinga",
        rarity: "Rare",
      },
    ],
    artifacts: [],
    loreTablet: { loreId: "lore_07", x: tx(9), y: ty(14) },
    enemies: [
      { id: "e_za_1", kind: "granite_sentinel", x: tx(19), y: ty(14) },
      { id: "e_za_2", kind: "inkanyamba", x: tx(22), y: ty(9) },
    ],
  },

  zimbabwe_enclosure: {
    id: "zimbabwe_enclosure",
    name: "Great Enclosure Passage",
    biome: "zimbabwe",
    gx: 4,
    gy: 0,
    cols: 28,
    grid: buildGrid({
      openLeft: true,
      openRight: true,
      platforms: [
        [11, 3, 7, "="],
        [9, 11, 16, "="],
        [5, 11, 17, "#"],
        [11, 20, 24, "="],
      ],
      spikes: [[13, 9, 18]],
    }),
    exits: [
      { dir: "left", targetRoom: "zimbabwe_approach", spawnX: tx(26), spawnY: ty(13) },
      { dir: "right", targetRoom: "zimbabwe_watch", spawnX: 72, spawnY: ty(13) },
    ],
    grappleRings: [
      { x: tx(9), y: ty(7) },
      { x: tx(18), y: ty(7) },
      { x: tx(14), y: ty(3) },
    ],
    chests: [
      {
        id: "chest_chakram",
        x: tx(22),
        y: ty(11),
        weaponId: "zimbabwe_chakram",
        rarity: "Rare",
      },
    ],
    artifacts: [
      { artifactId: "zimbabwe_bird", x: tx(14), y: ty(5) },
    ],
    loreTablet: { loreId: "lore_08", x: tx(5), y: ty(14) },
    enemies: [
      { id: "e_ze_1", kind: "granite_sentinel", x: tx(14), y: ty(9) },
      { id: "e_ze_2", kind: "inkanyamba", x: tx(23), y: ty(10) },
    ],
  },

  zimbabwe_watch: {
    id: "zimbabwe_watch",
    name: "Savanna Watchtower",
    biome: "zimbabwe",
    gx: 5,
    gy: 0,
    cols: 32,
    grid: buildGrid({
      cols: 32,
      openLeft: true,
      openRight: true,
      openBottom: [14, 17],
      platforms: [
        [10, 5, 10, "="],
        [10, 21, 26, "="],
        [7, 13, 18, "="],
      ],
    }),
    exits: [
      { dir: "left", targetRoom: "zimbabwe_enclosure", spawnX: tx(26), spawnY: ty(13) },
      { dir: "right", targetRoom: "benin_ramparts", spawnX: 72, spawnY: ty(13) },
      { dir: "down", targetRoom: "meroe_vault", spawnX: tx(15), spawnY: ty(2) },
    ],
    grappleRings: [
      { x: tx(11), y: ty(5) },
      { x: tx(20), y: ty(5) },
    ],
    chests: [
      {
        id: "chest_nubian_bow",
        x: tx(16),
        y: ty(7),
        weaponId: "nubian_bow",
        rarity: "Relic",
      },
    ],
    artifacts: [],
    loreTablet: { loreId: "lore_09", x: tx(4), y: ty(14) },
    enemies: [
      {
        id: "boss_stone_sentinel",
        kind: "boss_sentinel",
        x: tx(21),
        y: ty(14),
        isBoss: true,
        bossTitle: "THE STONE-WALL SENTINEL",
      },
    ],
  },

  // =========================================================================
  // BIOME 4: STARLIT TOMBS OF MEROË (KUSH / NUBIA) — (3,1), (4,1), (5,1)
  // =========================================================================
  meroe_descent: {
    id: "meroe_descent",
    name: "Nubian Pyramid Descent",
    biome: "meroe",
    gx: 3,
    gy: 1,
    cols: 28,
    grid: buildGrid({
      openRight: true,
      platforms: [
        [11, 4, 10, "="],
        [8, 12, 18, "="],
        [5, 4, 10, "#"],
      ],
      spikes: [[13, 12, 16]],
    }),
    exits: [
      { dir: "right", targetRoom: "meroe_chamber", spawnX: 72, spawnY: ty(13) },
    ],
    shrine: { x: tx(4), y: ty(14) },
    grappleRings: [
      { x: tx(11), y: ty(5) },
      { x: tx(20), y: ty(6) },
    ],
    chests: [
      {
        id: "chest_kush_shotel",
        x: tx(7),
        y: ty(5),
        weaponId: "kush_shotel",
        rarity: "Rare",
      },
    ],
    artifacts: [],
    loreTablet: { loreId: "lore_10", x: tx(8), y: ty(14) },
    enemies: [
      { id: "e_md_1", kind: "sand_wraith", x: tx(15), y: ty(8) },
      { id: "e_md_2", kind: "sand_wraith", x: tx(22), y: ty(14) },
    ],
  },

  meroe_chamber: {
    id: "meroe_chamber",
    name: "Starlit Burial Chamber",
    biome: "meroe",
    gx: 4,
    gy: 1,
    cols: 28,
    grid: buildGrid({
      openLeft: true,
      openRight: true,
      platforms: [
        [12, 5, 8, "="],
        [9, 4, 9, "#"],
        [9, 15, 24, "#"],
        [6, 10, 14, "="],
      ],
      crackedFloors: [[9, 10, 14]], // Shatter with Apedemak Sun-Slam!
    }),
    exits: [
      { dir: "left", targetRoom: "meroe_descent", spawnX: tx(26), spawnY: ty(13) },
      { dir: "right", targetRoom: "meroe_vault", spawnX: 72, spawnY: ty(13) },
    ],
    grappleRings: [{ x: tx(12), y: ty(3) }],
    relicPedestal: {
      relic: "slam",
      name: "Apedemak Sun-Slam",
      subtitle: "Press Down + Skill mid-air to dive-slam and shatter cracked stone floors",
      x: tx(7),
      y: ty(9),
    },
    chests: [],
    artifacts: [
      { artifactId: "kush_armlet", x: tx(12), y: ty(14) },
    ],
    loreTablet: { loreId: "lore_11", x: tx(20), y: ty(9) },
    enemies: [
      { id: "e_mc_1", kind: "granite_sentinel", x: tx(21), y: ty(14) },
      { id: "e_mc_2", kind: "cenote_stalker", x: tx(18), y: ty(9) },
    ],
  },

  meroe_vault: {
    id: "meroe_vault",
    name: "Royal Vault of Kush",
    biome: "meroe",
    gx: 5,
    gy: 1,
    cols: 32,
    grid: buildGrid({
      cols: 32,
      openLeft: true,
      openTop: [14, 17],
      platforms: [
        [2, 14, 17, "="], // Top stepping ledge directly beneath ceiling exit
        [4, 12, 15, "="],
        [6, 16, 20, "="],
        [8, 12, 16, "="],
        [10, 5, 10, "="],
        [10, 16, 20, "="],
        [10, 21, 26, "="],
        [12, 11, 15, "="],
      ],
    }),
    exits: [
      { dir: "left", targetRoom: "meroe_chamber", spawnX: tx(26), spawnY: ty(13) },
      { dir: "up", targetRoom: "zimbabwe_watch", spawnX: tx(15), spawnY: ty(13) },
    ],
    grappleRings: [
      { x: tx(15.5), y: ty(2) },
      { x: tx(11), y: ty(5) },
      { x: tx(20), y: ty(5) },
    ],
    chests: [],
    artifacts: [
      { artifactId: "meroe_ankh", x: tx(25), y: ty(10) },
    ],
    loreTablet: { loreId: "lore_12", x: tx(5), y: ty(14) },
    enemies: [
      {
        id: "boss_apedemak_lion",
        kind: "boss_lion",
        x: tx(22),
        y: ty(14),
        isBoss: true,
        bossTitle: "APEDEMAK, LION-HEADED WAR GOD",
      },
    ],
  },

  // =========================================================================
  // BIOME 5: BRONZE RAMPARTS OF BENIN (WEST AFRICA) — (6,0), (7,0), (7,1)
  // =========================================================================
  benin_ramparts: {
    id: "benin_ramparts",
    name: "Red-Earth Ramparts",
    biome: "benin",
    gx: 6,
    gy: 0,
    cols: 28,
    grid: buildGrid({
      openLeft: true,
      openRight: true,
      platforms: [
        [11, 5, 10, "="],
        [8, 12, 17, "="],
        [11, 19, 24, "="],
      ],
      spikes: [[13, 13, 16]],
    }),
    exits: [
      { dir: "left", targetRoom: "zimbabwe_watch", spawnX: tx(30), spawnY: ty(13) },
      { dir: "right", targetRoom: "benin_plaques", spawnX: 72, spawnY: ty(13) },
    ],
    shrine: { x: tx(4), y: ty(14) },
    grappleRings: [
      { x: tx(11), y: ty(5) },
      { x: tx(18), y: ty(5) },
    ],
    chests: [
      {
        id: "chest_benin_halberd",
        x: tx(15),
        y: ty(8),
        weaponId: "benin_halberd",
        rarity: "Rare",
      },
    ],
    artifacts: [],
    loreTablet: { loreId: "lore_13", x: tx(8), y: ty(14) },
    enemies: [
      { id: "e_br_1", kind: "bronze_leopard", x: tx(20), y: ty(14) },
      { id: "e_br_2", kind: "inkanyamba", x: tx(22), y: ty(9) },
    ],
  },

  benin_plaques: {
    id: "benin_plaques",
    name: "Hall of Bronze Plaques",
    biome: "benin",
    gx: 7,
    gy: 0,
    cols: 28,
    grid: buildGrid({
      openLeft: true,
      openBottom: [12, 15],
      platforms: [
        [10, 4, 8, "="],
        [7, 10, 15, "="],
        [6, 18, 26, "#"],
        [11, 18, 24, "="],
      ],
      walls: [
        [20, 3, 5, "B"], // Breakable bronze relief wall hiding Queen Idia mask
      ],
    }),
    exits: [
      { dir: "left", targetRoom: "benin_ramparts", spawnX: tx(26), spawnY: ty(13) },
      { dir: "down", targetRoom: "benin_citadel", spawnX: tx(14), spawnY: ty(2) },
    ],
    grappleRings: [
      { x: tx(9), y: ty(4) },
      { x: tx(17), y: ty(4) },
    ],
    chests: [
      {
        id: "chest_shango_oshe",
        x: tx(13),
        y: ty(7),
        weaponId: "shango_oshe",
        rarity: "Relic",
      },
    ],
    artifacts: [
      { artifactId: "idia_mask", x: tx(23), y: ty(6) },
    ],
    loreTablet: { loreId: "lore_14", x: tx(5), y: ty(14) },
    enemies: [
      { id: "e_bp_1", kind: "bronze_leopard", x: tx(18), y: ty(14) },
      { id: "e_bp_2", kind: "bronze_leopard", x: tx(21), y: ty(11) },
    ],
  },

  benin_citadel: {
    id: "benin_citadel",
    name: "Oba's Storm Citadel",
    biome: "benin",
    gx: 7,
    gy: 1,
    cols: 32,
    grid: buildGrid({
      cols: 32,
      openTop: [12, 15],
      openLeft: true,
      platforms: [
        [2, 12, 15, "="],
        [4, 10, 13, "="],
        [6, 14, 18, "="],
        [8, 10, 14, "="],
        [10, 5, 10, "="],
        [10, 14, 18, "="],
        [10, 21, 26, "="],
        [12, 10, 14, "="],
      ],
    }),
    exits: [
      { dir: "up", targetRoom: "benin_plaques", spawnX: tx(13), spawnY: ty(13) },
      { dir: "left", targetRoom: "lalibela_descent", spawnX: tx(26), spawnY: ty(13) },
    ],
    grappleRings: [
      { x: tx(13.5), y: ty(2) },
      { x: tx(10), y: ty(5) },
      { x: tx(21), y: ty(5) },
    ],
    chests: [],
    artifacts: [
      { artifactId: "ife_head", x: tx(25), y: ty(10) },
    ],
    loreTablet: { loreId: "lore_15", x: tx(27), y: ty(14) },
    enemies: [
      {
        id: "boss_storm_leopard",
        kind: "boss_leopard",
        x: tx(19),
        y: ty(14),
        isBoss: true,
        bossTitle: "THE OBA'S IRON COLOSSUS",
      },
    ],
  },

  // =========================================================================
  // BIOME 6: SANCTUARIES OF LALIBELA & TIMBUKTU — (6,1), (6,2), (7,2)
  // =========================================================================
  lalibela_descent: {
    id: "lalibela_descent",
    name: "Lalibela Rock-Hewn Descent",
    biome: "lalibela",
    gx: 6,
    gy: 1,
    cols: 28,
    grid: buildGrid({
      openRight: true,
      openBottom: [12, 15],
      platforms: [
        [10, 4, 9, "="],
        [7, 11, 16, "="],
        [10, 18, 23, "="],
      ],
      crackedFloors: [[14, 12, 15]],
    }),
    exits: [
      { dir: "right", targetRoom: "benin_citadel", spawnX: 72, spawnY: ty(13) },
      { dir: "down", targetRoom: "timbuktu_vault", spawnX: tx(13), spawnY: ty(2) },
    ],
    grappleRings: [
      { x: tx(10), y: ty(4) },
      { x: tx(17), y: ty(4) },
    ],
    chests: [
      {
        id: "chest_lalibela_glaive",
        x: tx(6),
        y: ty(10),
        weaponId: "lalibela_glaive",
        rarity: "Relic",
      },
    ],
    artifacts: [],
    loreTablet: { loreId: "lore_16", x: tx(21), y: ty(14) },
    enemies: [
      { id: "e_ld_1", kind: "granite_sentinel", x: tx(14), y: ty(7) },
      { id: "e_ld_2", kind: "bronze_leopard", x: tx(8), y: ty(14) },
    ],
  },

  timbuktu_vault: {
    id: "timbuktu_vault",
    name: "Sankore Star-Manuscript Vault",
    biome: "lalibela",
    gx: 6,
    gy: 2,
    cols: 28,
    grid: buildGrid({
      openTop: [12, 15],
      openRight: true,
      platforms: [
        [2, 12, 15, "="],
        [4, 10, 13, "="],
        [6, 14, 17, "="],
        [8, 10, 14, "="],
        [9, 4, 9, "#"],
        [9, 18, 24, "#"],
        [10, 13, 17, "="],
        [12, 10, 13, "="],
      ],
    }),
    exits: [
      { dir: "up", targetRoom: "lalibela_descent", spawnX: tx(13), spawnY: ty(13) },
      { dir: "right", targetRoom: "eclipse_altar", spawnX: 72, spawnY: ty(13) },
    ],
    shrine: { x: tx(14), y: ty(14) },
    grappleRings: [{ x: tx(13.5), y: ty(2) }],
    chests: [],
    artifacts: [
      { artifactId: "timbuktu_scroll", x: tx(6), y: ty(9) },
      { artifactId: "lalibela_cross", x: tx(21), y: ty(9) },
    ],
    loreTablet: { loreId: "lore_17", x: tx(18), y: ty(14) },
    enemies: [
      { id: "e_tv_1", kind: "cenote_stalker", x: tx(21), y: ty(14) },
    ],
  },

  eclipse_altar: {
    id: "eclipse_altar",
    name: "Celestial Convergence Altar",
    biome: "lalibela",
    gx: 7,
    gy: 2,
    cols: 32,
    grid: buildGrid({
      cols: 32,
      openLeft: true,
      platforms: [
        [10, 5, 10, "="],
        [10, 21, 26, "="],
        [6, 13, 18, "="],
      ],
    }),
    exits: [
      { dir: "left", targetRoom: "timbuktu_vault", spawnX: tx(26), spawnY: ty(13) },
    ],
    grappleRings: [
      { x: tx(11), y: ty(4) },
      { x: tx(20), y: ty(4) },
    ],
    chests: [
      {
        id: "chest_eclipse_relic",
        x: tx(28),
        y: ty(14),
        weaponId: "lalibela_glaive",
        rarity: "Relic",
      },
    ],
    artifacts: [],
    loreTablet: { loreId: "lore_18", x: tx(4), y: ty(14) },
    enemies: [
      {
        id: "boss_eclipse_sovereign",
        kind: "boss_eclipse",
        x: tx(21),
        y: ty(9),
        isBoss: true,
        bossTitle: "ECLIPSE SOVEREIGN OF SUN & STONE",
      },
    ],
  },

  // =========================================================================
  // 1v1 DUEL ARENA — Symmetrical competitive arena with flanking slide tunnel
  // =========================================================================
  duel_arena: {
    id: "duel_arena",
    name: "Solar Crucible — 1v1 Duel Arena",
    biome: "tenochtitlan",
    gx: -1,
    gy: -1,
    cols: 28,
    grid: buildGrid({
      cols: 28,
      platforms: [
        [10, 3, 7, "="], // Symmetrical P1 spawn platform
        [10, 20, 24, "="], // Symmetrical P2 spawn platform
        [7, 10, 17, "="], // High central bridge
        [12, 11, 16, "#"], // Central 1-tile flanking stone slide tunnel (40px clearance)
      ],
    }),
    exits: [],
    grappleRings: [
      { x: tx(9), y: ty(4) },
      { x: tx(18), y: ty(4) },
    ],
    chests: [],
    artifacts: [],
    loreTablet: { loreId: "lore_01", x: -9999, y: -9999 },
    enemies: [],
  },
};

export const ROOM_LIST = Object.values(WORLD_ROOMS).filter((r) => r.id !== "duel_arena");
export const START_ROOM_ID = "tenoch_plaza";
export const DUEL_ARENA_ROOM_ID = "duel_arena";

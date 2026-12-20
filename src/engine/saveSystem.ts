import type { RelicId } from "@/data/worldMap";
import type { WeaponRarity } from "@/data/weapons";

export const SAVE_KEY = "sun_and_stone_save_v1";

export interface SavedProgress {
  version: number;
  currentRoomId: string;
  discoveredRooms: string[];
  unlockedRelics: RelicId[];
  collectedArtifacts: string[];
  equippedArtifacts: string[]; // max 3
  discoveredLore: string[];
  openedChests: string[];
  brokenTiles: string[]; // `${roomId}:${col}:${row}`
  defeatedBosses: string[];
  p1Primary: { id: string; rarity: WeaponRarity };
  p1Secondary: { id: string; rarity: WeaponRarity };
  p2Primary: { id: string; rarity: WeaponRarity };
  p2Secondary: { id: string; rarity: WeaponRarity };
  gold: number;
}

export function createDefaultSave(): SavedProgress {
  return {
    version: 1,
    currentRoomId: "tenoch_plaza",
    discoveredRooms: ["tenoch_plaza"],
    unlockedRelics: [],
    collectedArtifacts: [],
    equippedArtifacts: [],
    discoveredLore: [],
    openedChests: [],
    brokenTiles: [],
    defeatedBosses: [],
    p1Primary: { id: "macuahuitl", rarity: "Common" },
    p1Secondary: { id: "obsidian_sling", rarity: "Common" },
    p2Primary: { id: "zulu_iklwa", rarity: "Common" },
    p2Secondary: { id: "mayan_atlatl", rarity: "Common" },
    gold: 0,
  };
}

export function loadProgress(): SavedProgress {
  if (typeof window === "undefined") return createDefaultSave();
  try {
    const raw = window.localStorage.getItem(SAVE_KEY);
    if (!raw) return createDefaultSave();
    const parsed = JSON.parse(raw) as Partial<SavedProgress>;
    return { ...createDefaultSave(), ...parsed };
  } catch {
    return createDefaultSave();
  }
}

export function saveProgress(data: SavedProgress): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(SAVE_KEY, JSON.stringify(data));
  } catch {
    // ignore storage quota errors
  }
}

export function exportSaveCode(data: SavedProgress): string {
  const json = JSON.stringify(data);
  if (typeof window === "undefined") return json;
  return btoa(unescape(encodeURIComponent(json)));
}

export function importSaveCode(code: string): SavedProgress | null {
  try {
    const json = decodeURIComponent(escape(atob(code.trim())));
    const parsed = JSON.parse(json) as Partial<SavedProgress>;
    if (!parsed || typeof parsed.currentRoomId !== "string") return null;
    const merged: SavedProgress = { ...createDefaultSave(), ...parsed };
    saveProgress(merged);
    return merged;
  } catch {
    return null;
  }
}

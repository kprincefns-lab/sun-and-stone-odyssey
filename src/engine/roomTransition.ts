import { ROOM_ROWS, TILE_SIZE, type RoomDef, type RoomExit } from "@/data/worldMap";
import type { PlayerState } from "./types";

export const CEILING_POPUP_VY = -520;
export const CEILING_POPUP_NUDGE_VX = 195;
export const DOWNWARD_TRANSITION_LOCK_SEC = 0.35; // 350ms immunity from immediately falling back down

export interface VerticalShaftSpan {
  startCol: number;
  endCol: number;
  centerX: number;
  widthPx: number;
}

/**
 * Finds the exact open tile span on row 0 ("up") or row ROOM_ROWS-1 ("down").
 */
export function findVerticalShaftSpan(
  room: RoomDef,
  dir: "up" | "down",
  fallbackX: number
): VerticalShaftSpan {
  const rowIdx = dir === "up" ? 0 : ROOM_ROWS - 1;
  const row = room.grid[rowIdx] || "";
  const fallbackCol = Math.max(1, Math.min(room.cols - 2, Math.floor(fallbackX / TILE_SIZE)));

  // Find contiguous '.' span closest to fallbackCol
  let bestStart = -1;
  let bestEnd = -1;
  let bestDist = Infinity;

  let c = 0;
  while (c < room.cols) {
    if (row[c] !== ".") {
      c++;
      continue;
    }
    const s = c;
    while (c < room.cols && row[c] === ".") c++;
    const e = c - 1;
    const mid = (s + e) * 0.5;
    const dist = Math.abs(mid - fallbackCol);
    if (dist < bestDist) {
      bestDist = dist;
      bestStart = s;
      bestEnd = e;
    }
  }

  if (bestStart === -1) {
    const sc = Math.max(1, fallbackCol - 1);
    const ec = Math.min(room.cols - 2, fallbackCol + 1);
    return {
      startCol: sc,
      endCol: ec,
      centerX: ((sc + ec + 1) * 0.5) * TILE_SIZE,
      widthPx: (ec - sc + 1) * TILE_SIZE,
    };
  }

  return {
    startCol: bestStart,
    endCol: bestEnd,
    centerX: ((bestStart + bestEnd + 1) * 0.5) * TILE_SIZE,
    widthPx: (bestEnd - bestStart + 1) * TILE_SIZE,
  };
}

/**
 * Computes the optimal entry spawn + horizontal nudge direction when popping UP into an upper room.
 * Automatically locates the nearest solid floor or safe landing ledge flanking the bottom shaft
 * so the player arches cleanly onto safe ground and NEVER falls straight back through the floor!
 */
export function computeCeilingPopUpEntry(
  targetRoom: RoomDef,
  exit: RoomExit
): {
  spawnX: number;
  spawnY: number;
  nudgeDir: 1 | -1;
  safeLandingX: number;
} {
  const bottomShaft = findVerticalShaftSpan(targetRoom, "down", exit.spawnX);
  const shaftCenterX = bottomShaft.centerX;
  const leftSafeCol = Math.max(1, bottomShaft.startCol - 2);
  const rightSafeCol = Math.min(targetRoom.cols - 2, bottomShaft.endCol + 2);

  // Check which flanking side has solid floor (row 14) and clear headroom (rows 11..13)
  const isSafeSide = (col: number) => {
    const floorCh = targetRoom.grid[ROOM_ROWS - 2]?.[col] ?? "#";
    const head1 = targetRoom.grid[ROOM_ROWS - 3]?.[col] ?? ".";
    const head2 = targetRoom.grid[ROOM_ROWS - 4]?.[col] ?? ".";
    const solidUnder =
      floorCh === "#" || floorCh === "=" || (targetRoom.grid[ROOM_ROWS - 1]?.[col] ?? "#") === "#";
    const clearAbove = head1 !== "#" && head2 !== "#";
    return solidUnder && clearAbove;
  };

  const rightOk = isSafeSide(rightSafeCol);
  const leftOk = isSafeSide(leftSafeCol);

  let nudgeDir: 1 | -1 = 1;
  let safeLandingX = (rightSafeCol + 0.5) * TILE_SIZE;
  if (rightOk && !leftOk) {
    nudgeDir = 1;
    safeLandingX = (rightSafeCol + 0.5) * TILE_SIZE;
  } else if (leftOk && !rightOk) {
    nudgeDir = -1;
    safeLandingX = (leftSafeCol + 0.5) * TILE_SIZE;
  } else {
    // Both sides safe: pick whichever side is closer to exit.spawnX (default right)
    if (exit.spawnX < shaftCenterX) {
      nudgeDir = -1;
      safeLandingX = (leftSafeCol + 0.5) * TILE_SIZE;
    } else {
      nudgeDir = 1;
      safeLandingX = (rightSafeCol + 0.5) * TILE_SIZE;
    }
  }

  // Spawn biased toward the safe flanking ledge at bottom of the upper room so the pop-up arc lands squarely on solid ground
  const spawnX = shaftCenterX + nudgeDir * (bottomShaft.widthPx * 0.34);
  const spawnY = (ROOM_ROWS - 2) * TILE_SIZE - 4; // Just clearing the floor lip of the upper room!

  return { spawnX, spawnY, nudgeDir, safeLandingX };
}

/**
 * Applies the Silksong / Dead Cells ceiling pop-up arc and 350ms downward-transition lock
 * to all active players upon entering an upper room from below.
 */
export function applyCeilingPopUpBoost(
  players: [PlayerState, PlayerState],
  nudgeDir: 1 | -1
) {
  for (const p of players) {
    if (!p.active) continue;
    p.vy = CEILING_POPUP_VY;
    p.vx = nudgeDir * CEILING_POPUP_NUDGE_VX;
    p.facing = nudgeDir;
    p.onGround = false;
    p.downwardTransitionLock = DOWNWARD_TRANSITION_LOCK_SEC;
    p.airJumpsLeft = Math.max(p.airJumpsLeft, 1);
    p.jumpPhase = "launch";
    p.animState = "JUMP_LAUNCH";
  }
}

/**
 * Checks whether a player is crossing any room exit (horizontal or vertical), respecting
 * the 350ms downwardTransitionLock so upward pop-ups never bounce back down.
 */
export function detectPlayerRoomExit(
  room: RoomDef,
  p: PlayerState
): RoomExit | null {
  if (!p.active || p.downed) return null;
  const maxW = room.cols * TILE_SIZE;
  const maxH = ROOM_ROWS * TILE_SIZE;
  const bodyRow = Math.max(0, Math.min(ROOM_ROWS - 1, Math.floor((p.y - 20) / TILE_SIZE)));
  const bodyCol = Math.max(0, Math.min(room.cols - 1, Math.floor(p.x / TILE_SIZE)));

  for (const ex of room.exits) {
    if (ex.dir === "right" && p.x >= maxW - 18 && room.grid[bodyRow]?.[room.cols - 1] === ".") {
      return ex;
    }
    if (ex.dir === "left" && p.x <= 18 && room.grid[bodyRow]?.[0] === ".") {
      return ex;
    }
    if (
      ex.dir === "down" &&
      p.downwardTransitionLock <= 0 &&
      p.y >= maxH - 12 &&
      room.grid[ROOM_ROWS - 1]?.[bodyCol] === "."
    ) {
      return ex;
    }
    if (ex.dir === "up") {
      // Trigger smoothly as soon as head/body enters the ceiling opening shaft!
      const inTopShaft =
        room.grid[0]?.[bodyCol] === "." ||
        room.grid[0]?.[Math.max(0, bodyCol - 1)] === "." ||
        room.grid[0]?.[Math.min(room.cols - 1, bodyCol + 1)] === ".";
      const headY = p.y - (p.isSliding ? 27 : 54);
      if (inTopShaft && (headY < 4 || p.y <= 58)) {
        return ex;
      }
    }
  }
  return null;
}

import { NextRequest, NextResponse } from "next/server";

interface RelayRoom {
  hostAliveAt: number;
  guestAliveAt: number;
  snapshot: unknown | null;
  latestInput: unknown | null;
  pendingDiscreteInputs: unknown[];
}

// Persist across Next.js hot reloads in dev
const globalStore = globalThis as unknown as {
  __sunStoneCoopRooms?: Map<string, RelayRoom>;
};
const rooms = (globalStore.__sunStoneCoopRooms ??= new Map<string, RelayRoom>());

function cleanupOldRooms() {
  const now = Date.now();
  for (const [code, r] of rooms.entries()) {
    if (now - Math.max(r.hostAliveAt, r.guestAliveAt) > 120_000) {
      rooms.delete(code);
    }
  }
}

export async function POST(req: NextRequest) {
  cleanupOldRooms();
  try {
    const body = await req.json();
    const { action, roomCode, payload } = body as {
      action: "host_init" | "guest_join" | "host_snap" | "guest_input";
      roomCode: string;
      payload?: unknown;
    };
    if (!roomCode || typeof roomCode !== "string") {
      return NextResponse.json({ ok: false, error: "missing roomCode" }, { status: 400 });
    }
    const code = roomCode.toUpperCase();
    const now = Date.now();

    if (action === "host_init") {
      const room: RelayRoom = {
        hostAliveAt: now,
        guestAliveAt: 0,
        snapshot: payload ?? null,
        latestInput: null,
        pendingDiscreteInputs: [],
      };
      rooms.set(code, room);
      return NextResponse.json({ ok: true, guestConnected: false });
    }

    const room = rooms.get(code);
    if (!room) {
      return NextResponse.json({ ok: false, error: "room_not_found" }, { status: 404 });
    }

    if (action === "guest_join") {
      room.guestAliveAt = now;
      return NextResponse.json({ ok: true, snapshot: room.snapshot });
    }

    if (action === "host_snap") {
      room.hostAliveAt = now;
      room.snapshot = payload;
      const guestConnected = now - room.guestAliveAt < 10_000;
      const discrete = room.pendingDiscreteInputs.splice(0, room.pendingDiscreteInputs.length);
      return NextResponse.json({
        ok: true,
        guestConnected,
        latestInput: room.latestInput,
        discreteInputs: discrete,
      });
    }

    if (action === "guest_input") {
      room.guestAliveAt = now;
      if (payload) {
        room.latestInput = payload;
        const p = payload as Record<string, unknown>;
        if (
          p.jumpPressed ||
          p.dashPressed ||
          p.atk1Pressed ||
          p.atk2Pressed ||
          p.grapplePressed ||
          p.interactPressed ||
          p.healPressed ||
          p.dropPressed ||
          p.warpPressed ||
          p.ping
        ) {
          room.pendingDiscreteInputs.push(payload);
          if (room.pendingDiscreteInputs.length > 20) room.pendingDiscreteInputs.shift();
        }
      }
      return NextResponse.json({
        ok: true,
        hostConnected: now - room.hostAliveAt < 10_000,
        snapshot: room.snapshot,
      });
    }

    return NextResponse.json({ ok: false, error: "invalid_action" }, { status: 400 });
  } catch {
    return NextResponse.json({ ok: false, error: "bad_request" }, { status: 400 });
  }
}

import { NextRequest, NextResponse } from "next/server";

interface RelayRoom {
  hostAliveAt: number;
  guestAliveAt: number;
  snapshot: unknown | null;
  progress: unknown | null;
  pendingEventsForGuest: unknown[];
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
    const { action, roomCode, payload, events, progress } = body as {
      action: "host_init" | "guest_join" | "host_snap" | "guest_input";
      roomCode: string;
      payload?: unknown;
      events?: unknown[];
      progress?: unknown;
    };
    if (!roomCode || typeof roomCode !== "string") {
      return NextResponse.json({ ok: false, error: "missing roomCode" }, { status: 400 });
    }
    const code = roomCode.toUpperCase();
    const now = Date.now();

    if (action === "host_init") {
      const initEvs = Array.isArray(events) ? events : [];
      const room: RelayRoom = {
        hostAliveAt: now,
        guestAliveAt: 0,
        snapshot: payload ?? null,
        progress: initEvs[0] ?? progress ?? null,
        pendingEventsForGuest: [],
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
      return NextResponse.json({
        ok: true,
        snapshot: room.snapshot,
        progress: room.progress,
      });
    }

    if (action === "host_snap") {
      room.hostAliveAt = now;
      room.snapshot = payload;
      if (progress) room.progress = progress;
      if (Array.isArray(events) && events.length > 0) {
        for (const ev of events) room.pendingEventsForGuest.push(ev);
        if (room.pendingEventsForGuest.length > 24) {
          room.pendingEventsForGuest.splice(0, room.pendingEventsForGuest.length - 24);
        }
      }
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
        const p = payload as { b?: number; pg?: string };
        // Bits 2..13 in CompactInput.b are discrete one-shot pulses
        const hasDiscreteBit = typeof p.b === "number" && (p.b & 0b11111111111100) !== 0;
        if (hasDiscreteBit || p.pg) {
          room.pendingDiscreteInputs.push(payload);
          if (room.pendingDiscreteInputs.length > 20) room.pendingDiscreteInputs.shift();
        }
      }
      const evs = room.pendingEventsForGuest.splice(0, room.pendingEventsForGuest.length);
      return NextResponse.json({
        ok: true,
        hostConnected: now - room.hostAliveAt < 10_000,
        snapshot: room.snapshot,
        events: evs,
      });
    }

    return NextResponse.json({ ok: false, error: "invalid_action" }, { status: 400 });
  } catch {
    return NextResponse.json({ ok: false, error: "bad_request" }, { status: 400 });
  }
}

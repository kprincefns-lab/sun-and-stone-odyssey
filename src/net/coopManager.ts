"use client";

import type { DataConnection, Peer } from "peerjs";
import type { PlayerInput, WorldSnapshot } from "@/engine/types";

export type CoopRole = "solo" | "host" | "guest";
export type CoopTransport = "none" | "webrtc" | "relay";

export interface CoopStatus {
  role: CoopRole;
  roomCode: string;
  connected: boolean;
  transport: CoopTransport;
  statusText: string;
}

const CHARS = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

export function generateRoomCode(): string {
  let s = "";
  for (let i = 0; i < 4; i++) {
    s += CHARS[Math.floor(Math.random() * CHARS.length)];
  }
  return `SUN-${s}`;
}

export class CoopManager {
  public role: CoopRole = "solo";
  public roomCode = "";
  public connected = false;
  public transport: CoopTransport = "none";

  private peer: Peer | null = null;
  private conn: DataConnection | null = null;
  private relayTimer: ReturnType<typeof setInterval> | null = null;
  private latestSnapshotToSend: WorldSnapshot | null = null;
  private latestInputToSend: PlayerInput | null = null;
  private pendingGuestInputBuffer: PlayerInput[] = [];
  private relayBusy = false;

  private onStatus: (st: CoopStatus) => void;
  private onGuestInput: (inp: PlayerInput) => void;
  private onSnapshot: (snap: WorldSnapshot) => void;
  private onPeerConnectChange: (connected: boolean) => void;

  constructor(opts: {
    onStatus: (st: CoopStatus) => void;
    onGuestInput: (inp: PlayerInput) => void;
    onSnapshot: (snap: WorldSnapshot) => void;
    onPeerConnectChange: (connected: boolean) => void;
  }) {
    this.onStatus = opts.onStatus;
    this.onGuestInput = opts.onGuestInput;
    this.onSnapshot = opts.onSnapshot;
    this.onPeerConnectChange = opts.onPeerConnectChange;
  }

  private emitStatus(statusText: string) {
    this.onStatus({
      role: this.role,
      roomCode: this.roomCode,
      connected: this.connected,
      transport: this.transport,
      statusText,
    });
  }

  public async startHost(initialSnapshot: WorldSnapshot, preferredCode?: string): Promise<string> {
    this.disconnect();
    this.role = "host";
    this.roomCode = (preferredCode || generateRoomCode()).toUpperCase();
    this.latestSnapshotToSend = initialSnapshot;
    this.connected = false;
    this.transport = "none";
    this.emitStatus("Hosting room — scan QR to join!");

    // 1. Register room on fallback relay immediately so local / strict-NAT guests can join instantly
    try {
      await fetch("/api/coop", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "host_init",
          roomCode: this.roomCode,
          payload: initialSnapshot,
        }),
      });
    } catch {
      // ignore if offline
    }

    // 2. Start PeerJS WebRTC Host for direct cross-phone P2P over the internet
    this.initPeerJsHost(this.roomCode);

    // 3. Poll relay gently while WebRTC is not yet established (or active as relay transport)
    this.startHostRelayLoop();

    return this.roomCode;
  }

  private async initPeerJsHost(code: string) {
    try {
      const { default: PeerCtor } = await import("peerjs");
      const peerId = `sunstone-v1-${code.toLowerCase()}`;
      const peer = new PeerCtor(peerId, { debug: 0 });
      this.peer = peer;

      peer.on("connection", (connection) => {
        if (this.conn) {
          try {
            this.conn.close();
          } catch {}
        }
        this.conn = connection;
        connection.on("open", () => {
          this.connected = true;
          this.transport = "webrtc";
          this.stopRelayLoop();
          this.emitStatus("Player 2 connected via WebRTC P2P!");
          this.onPeerConnectChange(true);
          if (this.latestSnapshotToSend) {
            try {
              connection.send({ type: "snap", payload: this.latestSnapshotToSend });
            } catch {}
          }
        });
        connection.on("data", (raw) => {
          const msg = raw as { type?: string; payload?: PlayerInput };
          if (msg?.type === "input" && msg.payload) {
            this.onGuestInput(msg.payload);
          } else if (msg?.type === "ready" && this.latestSnapshotToSend) {
            try {
              connection.send({ type: "snap", payload: this.latestSnapshotToSend });
            } catch {}
          }
        });
        connection.on("close", () => {
          if (this.transport === "webrtc") {
            this.connected = false;
            this.onPeerConnectChange(false);
            this.emitStatus("Player 2 disconnected. Waiting for reconnect...");
            this.startHostRelayLoop();
          }
        });
      });

      peer.on("error", () => {
        // Relay loop remains active automatically — no user-facing crash!
      });
    } catch {
      // Relay loop handles sync cleanly
    }
  }

  private startHostRelayLoop() {
    this.stopRelayLoop();
    this.relayTimer = setInterval(async () => {
      if (this.role !== "host" || this.transport === "webrtc" || this.relayBusy) return;
      if (!this.latestSnapshotToSend) return;
      this.relayBusy = true;
      try {
        const res = await fetch("/api/coop", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            action: "host_snap",
            roomCode: this.roomCode,
            payload: this.latestSnapshotToSend,
          }),
        });
        if (res.ok) {
          const data = await res.json();
          const wasConnected = this.connected;
          if (data.guestConnected) {
            this.connected = true;
            this.transport = "relay";
            if (!wasConnected) {
              this.emitStatus("Player 2 connected (Live Sync)!");
              this.onPeerConnectChange(true);
            }
            if (Array.isArray(data.discreteInputs) && data.discreteInputs.length > 0) {
              for (const di of data.discreteInputs) this.onGuestInput(di as PlayerInput);
            } else if (data.latestInput) {
              this.onGuestInput(data.latestInput as PlayerInput);
            }
          } else if (wasConnected && this.transport === "relay") {
            this.connected = false;
            this.onPeerConnectChange(false);
            this.emitStatus("Waiting for Player 2...");
          }
        }
      } catch {
        // ignore transient errors
      } finally {
        this.relayBusy = false;
      }
    }, 45);
  }

  public async joinRoom(roomCode: string) {
    this.disconnect();
    this.role = "guest";
    this.roomCode = roomCode.trim().toUpperCase();
    this.connected = false;
    this.transport = "none";
    this.emitStatus(`Connecting to ${this.roomCode}...`);

    // 1. Try instant same-origin relay handshake first so local / QR-preview joins in <100ms
    let relayJoined = false;
    try {
      const res = await fetch("/api/coop", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "guest_join", roomCode: this.roomCode }),
      });
      if (res.ok) {
        const data = await res.json();
        if (data.ok) {
          relayJoined = true;
          this.connected = true;
          this.transport = "relay";
          this.emitStatus(`Joined ${this.roomCode} as Player 2!`);
          this.onPeerConnectChange(true);
          if (data.snapshot) this.onSnapshot(data.snapshot as WorldSnapshot);
          this.startGuestRelayLoop();
        }
      }
    } catch {
      // fall through to PeerJS WebRTC
    }

    // 2. Also initiate PeerJS WebRTC P2P connection (upgrades cleanly for cross-network phones)
    this.initPeerJsGuest(this.roomCode, relayJoined);
  }

  private async initPeerJsGuest(code: string, alreadyOnRelay: boolean) {
    try {
      const { default: PeerCtor } = await import("peerjs");
      const peer = new PeerCtor({ debug: 0 });
      this.peer = peer;

      peer.on("open", () => {
        const targetId = `sunstone-v1-${code.toLowerCase()}`;
        const connection = peer.connect(targetId, { reliable: true });
        this.conn = connection;

        connection.on("open", () => {
          this.connected = true;
          // Send ready handshake; wait for first WebRTC snapshot before stopping relay so no split-brain can occur!
          try {
            connection.send({ type: "ready" });
          } catch {}
        });

        connection.on("data", (raw) => {
          const msg = raw as { type?: string; payload?: WorldSnapshot };
          if (msg?.type === "snap" && msg.payload) {
            if (this.transport !== "webrtc") {
              this.connected = true;
              this.transport = "webrtc";
              this.stopRelayLoop();
              this.emitStatus(`Connected to ${code} via WebRTC P2P!`);
              this.onPeerConnectChange(true);
            }
            this.onSnapshot(msg.payload);
          }
        });

        connection.on("close", () => {
          if (this.transport === "webrtc") {
            this.transport = "relay";
            this.startGuestRelayLoop();
            this.emitStatus("Reconnecting via Live Sync...");
          }
        });
      });

      peer.on("error", () => {
        if (!alreadyOnRelay && !this.connected) {
          this.emitStatus(`Searching for ${code}...`);
          this.startGuestRelayLoop();
        }
      });
    } catch {
      if (!alreadyOnRelay) this.startGuestRelayLoop();
    }
  }

  private startGuestRelayLoop() {
    this.stopRelayLoop();
    this.relayTimer = setInterval(async () => {
      if (this.role !== "guest" || this.transport === "webrtc" || this.relayBusy) return;
      this.relayBusy = true;
      try {
        const nextDiscrete = this.pendingGuestInputBuffer.shift() ?? this.latestInputToSend;
        const res = await fetch("/api/coop", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            action: "guest_input",
            roomCode: this.roomCode,
            payload: nextDiscrete,
          }),
        });
        if (res.ok) {
          const data = await res.json();
          if (data.ok && data.snapshot) {
            if (!this.connected) {
              this.connected = true;
              this.transport = "relay";
              this.emitStatus(`Joined ${this.roomCode} as Player 2!`);
              this.onPeerConnectChange(true);
            }
            this.onSnapshot(data.snapshot as WorldSnapshot);
          }
        }
      } catch {
        // retry on next tick
      } finally {
        this.relayBusy = false;
      }
    }, 45);
  }

  public sendSnapshot(snap: WorldSnapshot) {
    this.latestSnapshotToSend = snap;
    if (this.role === "host" && this.conn?.open) {
      try {
        this.conn.send({ type: "snap", payload: snap });
      } catch {}
    }
  }

  public sendInput(inp: PlayerInput) {
    this.latestInputToSend = inp;
    const isDiscrete =
      inp.jumpPressed ||
      inp.dashPressed ||
      inp.atk1Pressed ||
      inp.atk2Pressed ||
      inp.grapplePressed ||
      inp.interactPressed ||
      inp.healPressed ||
      inp.dropPressed ||
      inp.warpPressed ||
      inp.ping !== null;

    if (this.role === "guest" && this.transport === "webrtc" && this.conn?.open) {
      try {
        this.conn.send({ type: "input", payload: inp });
      } catch {}
    } else if (this.role === "guest" && isDiscrete) {
      this.pendingGuestInputBuffer.push({ ...inp });
      if (this.pendingGuestInputBuffer.length > 15) this.pendingGuestInputBuffer.shift();
    }
  }

  private stopRelayLoop() {
    if (this.relayTimer) {
      clearInterval(this.relayTimer);
      this.relayTimer = null;
    }
  }

  public disconnect() {
    this.stopRelayLoop();
    if (this.conn) {
      try {
        this.conn.close();
      } catch {}
      this.conn = null;
    }
    if (this.peer) {
      try {
        this.peer.destroy();
      } catch {}
      this.peer = null;
    }
    this.role = "solo";
    this.roomCode = "";
    this.connected = false;
    this.transport = "none";
    this.emitStatus("Solo Expedition");
  }
}

"use client";

import type { DataConnection, Peer } from "peerjs";
import {
  emptyInput,
  type CompactInput,
  type CompactSnapshot,
  type DiscreteNetEvent,
  type NetTelemetry,
  type PlayerInput,
} from "@/engine/types";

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
const BACKPRESSURE_LIMIT_BYTES = 16384; // 16 KB hard guard against SCTP queue stalls

export function generateRoomCode(): string {
  let s = "";
  for (let i = 0; i < 4; i++) {
    s += CHARS[Math.floor(Math.random() * CHARS.length)];
  }
  return `SUN-${s}`;
}

// Compact 14-bit input packing (~45 bytes JSON instead of ~340 bytes)
export function packInput(inp: PlayerInput): CompactInput {
  let b = 0;
  if (inp.sprintHeld) b |= 1 << 0;
  if (inp.jumpHeld) b |= 1 << 1;
  if (inp.jumpPressed) b |= 1 << 2;
  if (inp.dashPressed) b |= 1 << 3;
  if (inp.slidePressed) b |= 1 << 4;
  if (inp.parryPressed) b |= 1 << 5;
  if (inp.atk1Pressed) b |= 1 << 6;
  if (inp.atk2Pressed) b |= 1 << 7;
  if (inp.grapplePressed) b |= 1 << 8;
  if (inp.interactHeld) b |= 1 << 9;
  if (inp.interactPressed) b |= 1 << 10;
  if (inp.healPressed) b |= 1 << 11;
  if (inp.dropPressed) b |= 1 << 12;
  if (inp.warpPressed) b |= 1 << 13;
  const out: CompactInput = {
    q: inp.seq,
    x: Math.round(inp.moveX * 100),
    y: Math.round(inp.moveY * 100),
    b,
  };
  if (inp.ping) out.pg = inp.ping;
  return out;
}

export function unpackInput(c: CompactInput): PlayerInput {
  const b = c.b || 0;
  const inp = emptyInput();
  inp.seq = c.q || 0;
  inp.moveX = (c.x || 0) / 100;
  inp.moveY = (c.y || 0) / 100;
  inp.sprintHeld = !!(b & (1 << 0));
  inp.jumpHeld = !!(b & (1 << 1));
  inp.jumpPressed = !!(b & (1 << 2));
  inp.dashPressed = !!(b & (1 << 3));
  inp.slidePressed = !!(b & (1 << 4));
  inp.parryPressed = !!(b & (1 << 5));
  inp.atk1Pressed = !!(b & (1 << 6));
  inp.atk2Pressed = !!(b & (1 << 7));
  inp.grapplePressed = !!(b & (1 << 8));
  inp.interactHeld = !!(b & (1 << 9));
  inp.interactPressed = !!(b & (1 << 10));
  inp.healPressed = !!(b & (1 << 11));
  inp.dropPressed = !!(b & (1 << 12));
  inp.warpPressed = !!(b & (1 << 13));
  inp.ping = c.pg ?? null;
  return inp;
}

export function hasDiscreteInputFlag(inp: PlayerInput): boolean {
  return !!(
    inp.jumpPressed ||
    inp.dashPressed ||
    inp.slidePressed ||
    inp.parryPressed ||
    inp.atk1Pressed ||
    inp.atk2Pressed ||
    inp.grapplePressed ||
    inp.interactPressed ||
    inp.healPressed ||
    inp.dropPressed ||
    inp.warpPressed ||
    inp.ping !== null
  );
}

type WirePacket =
  | { t: "s"; p: CompactSnapshot }
  | { t: "i"; p: CompactInput }
  | { t: "e"; p: DiscreteNetEvent }
  | { t: "r" }
  | { t: "p"; ts: number }
  | { t: "o"; ts: number };

function getRawDataChannel(conn: DataConnection | null): RTCDataChannel | null {
  if (!conn) return null;
  return (conn as unknown as { dataChannel?: RTCDataChannel }).dataChannel ?? null;
}

// Preserve PeerJS built-in TURN servers (essential for cross-phone 4G/5G/Wi-Fi symmetric NAT!) + multi-STUN!
const PEER_ICE_CONFIG = {
  iceServers: [
    { urls: "stun:stun.l.google.com:19302" },
    { urls: "stun:stun1.l.google.com:19302" },
    { urls: "stun:stun.cloudflare.com:3478" },
    {
      urls: [
        "turn:us-0.turn.peerjs.com:3478",
        "turn:eu-0.turn.peerjs.com:3478",
      ],
      username: "peerjs",
      credential: "peerjsp",
    },
  ],
  sdpSemantics: "unified-plan",
};

/**
 * The in-memory /api/coop relay only shares state on a single-process local/LAN server.
 * On serverless platforms (e.g. Vercel), multiple lambda instances do NOT share memory and
 * calling /api/coop causes split-brain false connections — so remote HTTPS hosts use pure WebRTC P2P!
 */
function canUseLocalRelay(): boolean {
  if (typeof window === "undefined") return false;
  const host = window.location.hostname;
  return (
    host === "localhost" ||
    host === "127.0.0.1" ||
    host === "::1" ||
    /^192\.168\./.test(host) ||
    /^10\./.test(host) ||
    /^172\.(1[6-9]|2\d|3[01])\./.test(host)
  );
}

export class CoopManager {
  public role: CoopRole = "solo";
  public roomCode = "";
  public connected = false;
  public transport: CoopTransport = "none";

  private peer: Peer | null = null;
  // Dual-channel WebRTC:
  //   rtConn (unreliable/unordered JSON for 20Hz snaps & 30Hz inputs)
  //   evConn (reliable JSON for discrete events & button taps, opened AFTER rt proves live data flow)
  // Full bidirectional fallback across both channels guarantees zero black holes on strict mobile NATs!
  private rtConn: DataConnection | null = null;
  private evConn: DataConnection | null = null;

  private fallbackConnTimer: ReturnType<typeof setTimeout> | null = null;
  private retryGuestTimer: ReturnType<typeof setTimeout> | null = null;
  private readyNudgeTimer: ReturnType<typeof setInterval> | null = null;
  private relayTimer: ReturnType<typeof setInterval> | null = null;
  private pingTimer: ReturnType<typeof setInterval> | null = null;
  private latestSnapshotToSend: CompactSnapshot | null = null;
  private latestProgressEvent: DiscreteNetEvent | null = null;
  private pendingRelayEvents: DiscreteNetEvent[] = [];
  private latestInputToSend: CompactInput | null = null;
  private pendingGuestInputBuffer: CompactInput[] = [];
  private relayBusy = false;

  // Out-of-order guard for unordered UDP/SCTP packets
  private lastRecvSnapTick = -1;
  private hasAppliedP2ActiveSnap = false;
  private lastRecvInputSeq = -1;
  public snapRxCount = 0;
  public inputRxCount = 0;

  // Mutable live netcode telemetry (read by throttled 4-5 Hz HUD & QA, never calls setState per packet!)
  public pingMs = 0;
  public lastSnapBytes = 0;
  public avgSnapBytes = 0;
  public lastBufferedAmount = 0;
  public maxBufferedAmount = 0;
  public droppedFrames = 0;
  public kbps = 0;

  private bytesWindow = 0;
  private windowStartMs = typeof performance !== "undefined" ? performance.now() : 0;
  private snapCount = 0;
  private snapBytesTotal = 0;

  private onStatus: (st: CoopStatus) => void;
  private onGuestInput: (inp: PlayerInput) => void;
  private onCompactSnapshot: (snap: CompactSnapshot) => void;
  private onDiscreteEvent: (ev: DiscreteNetEvent) => void;
  private onPeerConnectChange: (connected: boolean) => void;

  constructor(opts: {
    onStatus: (st: CoopStatus) => void;
    onGuestInput: (inp: PlayerInput) => void;
    onCompactSnapshot: (snap: CompactSnapshot) => void;
    onDiscreteEvent: (ev: DiscreteNetEvent) => void;
    onPeerConnectChange: (connected: boolean) => void;
  }) {
    this.onStatus = opts.onStatus;
    this.onGuestInput = opts.onGuestInput;
    this.onCompactSnapshot = opts.onCompactSnapshot;
    this.onDiscreteEvent = opts.onDiscreteEvent;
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

  private recordBytes(byteLen: number) {
    this.bytesWindow += byteLen;
    const now = performance.now();
    const elapsed = now - this.windowStartMs;
    if (elapsed >= 1000) {
      this.kbps = Math.round(((this.bytesWindow / 1024) / (elapsed / 1000)) * 10) / 10;
      this.bytesWindow = 0;
      this.windowStartMs = now;
    }
  }

  private recordSnapSize(byteLen: number) {
    this.lastSnapBytes = byteLen;
    this.snapCount++;
    this.snapBytesTotal += byteLen;
    this.avgSnapBytes = Math.round(this.snapBytesTotal / this.snapCount);
  }

  private getActiveRealtimeConn(): DataConnection | null {
    if (this.rtConn?.open) return this.rtConn;
    if (this.evConn?.open) return this.evConn;
    return null;
  }

  private getActiveReliableConn(): DataConnection | null {
    if (this.evConn?.open) return this.evConn;
    if (this.rtConn?.open) return this.rtConn;
    return null;
  }

  public getTelemetry(fps: number, minFps: number): NetTelemetry {
    const dc = getRawDataChannel(this.getActiveRealtimeConn());
    if (dc) {
      this.lastBufferedAmount = dc.bufferedAmount;
      if (dc.bufferedAmount > this.maxBufferedAmount) {
        this.maxBufferedAmount = dc.bufferedAmount;
      }
    }
    return {
      fps,
      minFps,
      pingMs: this.pingMs,
      kbps: this.kbps,
      avgSnapBytes: this.avgSnapBytes,
      lastSnapBytes: this.lastSnapBytes,
      bufferedAmount: this.lastBufferedAmount,
      maxBufferedAmount: this.maxBufferedAmount,
      droppedFrames: this.droppedFrames,
      transport: this.transport,
    };
  }

  public async startHost(
    initialSnapshot: CompactSnapshot,
    initialProgress: DiscreteNetEvent,
    preferredCode?: string
  ): Promise<string> {
    this.disconnect();
    this.role = "host";
    this.roomCode = (preferredCode || generateRoomCode()).toUpperCase();
    this.latestSnapshotToSend = initialSnapshot;
    this.latestProgressEvent = initialProgress;
    this.connected = false;
    this.transport = "none";
    this.lastRecvInputSeq = -1;
    this.snapRxCount = 0;
    this.inputRxCount = 0;
    this.emitStatus("Hosting room — scan QR to join!");

    const useLocalRelay = canUseLocalRelay();

    // 1. Register room on local single-server relay ONLY when running locally (never on Vercel serverless!)
    if (useLocalRelay) {
      try {
        await fetch("/api/coop", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            action: "host_init",
            roomCode: this.roomCode,
            payload: initialSnapshot,
            events: [initialProgress],
          }),
        });
      } catch {
        // ignore if offline
      }
    }

    // 2. Start PeerJS WebRTC Host with STUN + PeerJS TURN servers
    this.initPeerJsHost(this.roomCode);

    // 3. Local-only fallback relay loop (stops the moment WebRTC connects)
    if (useLocalRelay) {
      this.startHostRelayLoop();
    }

    return this.roomCode;
  }

  private async initPeerJsHost(code: string) {
    try {
      const { default: PeerCtor } = await import("peerjs");
      const peerId = `sunstone-v1-${code.toLowerCase()}`;
      const peer = new PeerCtor(peerId, { debug: 0, config: PEER_ICE_CONFIG });
      this.peer = peer;

      peer.on("disconnected", () => {
        if (this.peer === peer && !peer.destroyed) {
          try {
            peer.reconnect();
          } catch {}
        }
      });

      peer.on("connection", (connection) => {
        const isEventChan = connection.label === "ev";
        if (isEventChan) {
          if (this.evConn && this.evConn !== connection) {
            try {
              this.evConn.close();
            } catch {}
          }
          this.evConn = connection;
        } else {
          if (this.rtConn && this.rtConn !== connection) {
            try {
              this.rtConn.close();
            } catch {}
          }
          this.rtConn = connection;
        }

        const handleOpen = () => {
          const wasConnected = this.connected && this.transport === "webrtc";
          this.connected = true;
          this.transport = "webrtc";
          this.stopRelayLoop();
          this.startPingLoop();
          if (!wasConnected) {
            this.lastRecvInputSeq = -1;
            this.emitStatus("Player 2 connected via WebRTC P2P!");
            this.onPeerConnectChange(true);
          }
          // Immediately hydrate the newly opened channel so Guest snaps to Host's exact room & coordinates!
          if (this.latestProgressEvent) {
            this.sendOnConn(connection, { t: "e", p: this.latestProgressEvent });
          }
          if (this.latestSnapshotToSend) {
            this.sendOnConn(connection, { t: "s", p: this.latestSnapshotToSend });
          }
        };

        if (connection.open) {
          handleOpen();
        } else {
          connection.on("open", handleOpen);
        }

        connection.on("data", (raw) => {
          const msg = raw as WirePacket;
          if (!msg || typeof msg !== "object") return;
          if (msg.t === "i" && msg.p) {
            this.inputRxCount++;
            const bytes = JSON.stringify(msg).length;
            this.recordBytes(bytes);
            const inp = unpackInput(msg.p);
            const discrete = hasDiscreteInputFlag(inp);
            const seqReset = this.lastRecvInputSeq - msg.p.q > 60;
            if (!discrete && !seqReset && msg.p.q <= this.lastRecvInputSeq) return;
            if (seqReset || msg.p.q > this.lastRecvInputSeq) this.lastRecvInputSeq = msg.p.q;
            this.onGuestInput(inp);
          } else if (msg.t === "r") {
            if (this.latestProgressEvent) {
              this.sendOnConn(connection, { t: "e", p: this.latestProgressEvent });
            }
            if (this.latestSnapshotToSend) {
              this.sendOnConn(connection, { t: "s", p: this.latestSnapshotToSend });
            }
          } else if (msg.t === "p") {
            this.sendOnConn(connection, { t: "o", ts: msg.ts });
          } else if (msg.t === "o") {
            this.pingMs = Math.max(1, Math.round(performance.now() - msg.ts));
          }
        });

        connection.on("close", () => {
          if (!isEventChan && this.rtConn === connection) {
            this.rtConn = null;
          }
          if (isEventChan && this.evConn === connection) {
            this.evConn = null;
          }
          if (this.transport === "webrtc" && !this.rtConn?.open && !this.evConn?.open) {
            this.connected = false;
            this.stopPingLoop();
            this.onPeerConnectChange(false);
            this.emitStatus("Player 2 disconnected. Waiting for reconnect...");
            if (canUseLocalRelay()) this.startHostRelayLoop();
          }
        });
      });

      peer.on("error", () => {
        // Keep waiting or local relay running
      });
    } catch {
      // ignore
    }
  }

  private startHostRelayLoop() {
    if (!canUseLocalRelay()) return;
    this.stopRelayLoop();
    this.relayTimer = setInterval(async () => {
      if (this.role !== "host" || this.transport === "webrtc" || this.relayBusy) return;
      if (!this.latestSnapshotToSend) return;
      this.relayBusy = true;
      const sendStart = performance.now();
      try {
        const eventsOut = this.pendingRelayEvents.splice(0, this.pendingRelayEvents.length);
        const bodyStr = JSON.stringify({
          action: "host_snap",
          roomCode: this.roomCode,
          payload: this.latestSnapshotToSend,
          events: eventsOut,
          progress: this.latestProgressEvent,
        });
        this.recordBytes(bodyStr.length);
        const res = await fetch("/api/coop", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: bodyStr,
        });
        if (res.ok) {
          this.pingMs = Math.max(1, Math.round(performance.now() - sendStart));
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
              for (const di of data.discreteInputs) {
                this.inputRxCount++;
                this.onGuestInput(unpackInput(di as CompactInput));
              }
            } else if (data.latestInput) {
              this.inputRxCount++;
              this.onGuestInput(unpackInput(data.latestInput as CompactInput));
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
    }, 50); // Strict 20 Hz
  }

  public async joinRoom(roomCode: string) {
    this.disconnect();
    this.role = "guest";
    this.roomCode = roomCode.trim().toUpperCase();
    this.connected = false;
    this.transport = "none";
    this.lastRecvSnapTick = -1;
    this.hasAppliedP2ActiveSnap = false;
    this.snapRxCount = 0;
    this.inputRxCount = 0;
    this.emitStatus(`Connecting to ${this.roomCode}...`);

    const useLocalRelay = canUseLocalRelay();

    // 1. Local-only instant same-origin relay (disabled on Vercel serverless to prevent split-brain!)
    let relayJoined = false;
    if (useLocalRelay) {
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
            if (data.progress) this.onDiscreteEvent(data.progress as DiscreteNetEvent);
            if (data.snapshot) this.handleIncomingSnapshot(data.snapshot as CompactSnapshot);
            this.startGuestRelayLoop();
          }
        }
      } catch {
        // fall through to PeerJS WebRTC
      }
    }

    // 2. Initiate PeerJS WebRTC P2P connection (STUN + PeerJS TURN servers for cross-phone NAT traversal!)
    this.initPeerJsGuest(this.roomCode, relayJoined, 0);
  }

  private async initPeerJsGuest(code: string, alreadyOnRelay: boolean, attempt: number) {
    try {
      const { default: PeerCtor } = await import("peerjs");
      const peer = new PeerCtor({ debug: 0, config: PEER_ICE_CONFIG });
      this.peer = peer;

      peer.on("disconnected", () => {
        if (this.peer === peer && !peer.destroyed) {
          try {
            peer.reconnect();
          } catch {}
        }
      });

      peer.on("open", () => {
        if (this.peer !== peer || this.role !== "guest") return;
        const targetId = `sunstone-v1-${code.toLowerCase()}`;
        let openedEvAfterLiveSnap = false;

        const openReliableEvChannel = () => {
          if (this.peer !== peer || this.role !== "guest" || this.evConn) return;
          try {
            const ev = peer.connect(targetId, {
              label: "ev",
              reliable: true,
              serialization: "json",
            });
            this.evConn = ev;
            attachGuestConn(ev, true);
          } catch {
            // `rt` carries all traffic cleanly if `ev` cannot open
          }
        };

        const attachGuestConn = (conn: DataConnection, isEventChan: boolean) => {
          const onConnOpen = () => {
            if (this.peer !== peer || this.role !== "guest") return;
            const firstWebRtc = this.transport !== "webrtc";
            this.connected = true;
            this.transport = "webrtc";
            this.stopRelayLoop();
            this.startPingLoop();
            if (this.fallbackConnTimer) {
              clearTimeout(this.fallbackConnTimer);
              this.fallbackConnTimer = null;
            }
            if (firstWebRtc) {
              this.emitStatus(`Connected to ${code} via WebRTC P2P!`);
              this.onPeerConnectChange(true);
            }
            // Immediately request fresh progress + snapshot from Host
            this.sendOnConn(conn, { t: "r" });

            // Keep nudging `{ t: "r" }` every 500ms until our first live snapshot arrives!
            this.stopReadyNudge();
            this.readyNudgeTimer = setInterval(() => {
              if (this.snapRxCount > 0 || this.role !== "guest") {
                this.stopReadyNudge();
                return;
              }
              const active = this.getActiveRealtimeConn();
              if (active) this.sendOnConn(active, { t: "r" });
            }, 500);
          };

          if (conn.open) {
            onConnOpen();
          } else {
            conn.on("open", onConnOpen);
          }

          conn.on("data", (raw) => {
            const msg = raw as WirePacket;
            if (!msg || typeof msg !== "object") return;
            if (this.transport !== "webrtc") {
              this.connected = true;
              this.transport = "webrtc";
              this.stopRelayLoop();
              this.startPingLoop();
              this.emitStatus(`Connected to ${code} via WebRTC P2P!`);
              this.onPeerConnectChange(true);
            }
            if (msg.t === "s" && msg.p) {
              this.snapRxCount++;
              this.stopReadyNudge();
              const bytes = JSON.stringify(msg).length;
              this.recordBytes(bytes);
              this.recordSnapSize(bytes);
              this.handleIncomingSnapshot(msg.p);
              // ONLY open secondary reliable `ev` channel AFTER `rt` has proven live snapshot delivery!
              if (!isEventChan && !openedEvAfterLiveSnap && !this.evConn) {
                openedEvAfterLiveSnap = true;
                openReliableEvChannel();
              }
            } else if (msg.t === "e" && msg.p) {
              this.recordBytes(JSON.stringify(msg).length);
              this.onDiscreteEvent(msg.p);
            } else if (msg.t === "p") {
              this.sendOnConn(conn, { t: "o", ts: msg.ts });
            } else if (msg.t === "o") {
              this.pingMs = Math.max(1, Math.round(performance.now() - msg.ts));
            }
          });

          conn.on("close", () => {
            if (!isEventChan && this.rtConn === conn) this.rtConn = null;
            if (isEventChan && this.evConn === conn) this.evConn = null;
            if (this.transport === "webrtc" && !this.rtConn?.open && !this.evConn?.open) {
              this.connected = false;
              this.transport = "none";
              this.stopPingLoop();
              this.stopReadyNudge();
              this.onPeerConnectChange(false);
              if (canUseLocalRelay()) {
                this.transport = "relay";
                this.startGuestRelayLoop();
                this.emitStatus("Reconnecting via Live Sync...");
              } else {
                this.emitStatus(`Connection lost — reconnecting to ${code}...`);
                this.retryGuestTimer = setTimeout(() => {
                  this.retryGuestTimer = null;
                  if (this.role === "guest" && !this.connected) {
                    try {
                      peer.destroy();
                    } catch {}
                    this.initPeerJsGuest(code, false, 0);
                  }
                }, 1500);
              }
            }
          });

          conn.on("error", () => {
            if (!isEventChan && !this.evConn && this.peer === peer && this.role === "guest") {
              openReliableEvChannel();
            }
          });
        };

        // Open 1 primary unordered/unreliable `rt` channel first (no simultaneous SDP/ICE collision!)
        const rt = peer.connect(targetId, {
          label: "rt",
          reliable: false,
          serialization: "json",
        });
        this.rtConn = rt;
        attachGuestConn(rt, false);

        // Safety fallback: if `rt` hasn't opened & received a snapshot within 3s, open reliable `ev` too!
        this.fallbackConnTimer = setTimeout(() => {
          this.fallbackConnTimer = null;
          if (this.peer === peer && this.role === "guest" && this.snapRxCount === 0 && !this.evConn) {
            openReliableEvChannel();
          }
        }, 3000);
      });

      peer.on("error", () => {
        if (this.peer !== peer || this.role !== "guest") return;
        if (!this.connected && attempt < 6) {
          this.emitStatus(`Searching for ${code} (retry ${attempt + 1})...`);
          this.retryGuestTimer = setTimeout(() => {
            this.retryGuestTimer = null;
            if (this.role === "guest" && !this.connected) {
              try {
                peer.destroy();
              } catch {}
              this.rtConn = null;
              this.evConn = null;
              this.initPeerJsGuest(code, alreadyOnRelay, attempt + 1);
            }
          }, 2000);
        } else if (!alreadyOnRelay && !this.connected && canUseLocalRelay()) {
          this.emitStatus(`Searching for ${code}...`);
          this.startGuestRelayLoop();
        }
      });
    } catch {
      if (!alreadyOnRelay && canUseLocalRelay()) this.startGuestRelayLoop();
    }
  }

  private stopReadyNudge() {
    if (this.readyNudgeTimer) {
      clearInterval(this.readyNudgeTimer);
      this.readyNudgeTimer = null;
    }
  }

  private handleIncomingSnapshot(snap: CompactSnapshot) {
    // Always accept the first snapshot that marks P2 active (even if Host was paused at tick 0 on QR modal!)
    const isInitialActivation = !this.hasAppliedP2ActiveSnap && snap.p?.[1]?.a === 1;
    // Discard stale out-of-order UDP packets from unordered channel (while allowing tick wrap/reset)
    if (
      !isInitialActivation &&
      this.lastRecvSnapTick >= 0 &&
      snap.t <= this.lastRecvSnapTick &&
      this.lastRecvSnapTick - snap.t < 120
    ) {
      return;
    }
    if (snap.p?.[1]?.a === 1) this.hasAppliedP2ActiveSnap = true;
    this.lastRecvSnapTick = snap.t;
    this.onCompactSnapshot(snap);
  }

  private startGuestRelayLoop() {
    if (!canUseLocalRelay()) return;
    this.stopRelayLoop();
    this.relayTimer = setInterval(async () => {
      if (this.role !== "guest" || this.transport === "webrtc" || this.relayBusy) return;
      this.relayBusy = true;
      const sendStart = performance.now();
      try {
        const nextInput = this.pendingGuestInputBuffer.shift() ?? this.latestInputToSend;
        const bodyStr = JSON.stringify({
          action: "guest_input",
          roomCode: this.roomCode,
          payload: nextInput,
        });
        this.recordBytes(bodyStr.length);
        const res = await fetch("/api/coop", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: bodyStr,
        });
        if (res.ok) {
          this.pingMs = Math.max(1, Math.round(performance.now() - sendStart));
          const data = await res.json();
          if (data.ok) {
            if (!this.connected) {
              this.connected = true;
              this.transport = "relay";
              this.emitStatus(`Joined ${this.roomCode} as Player 2!`);
              this.onPeerConnectChange(true);
            }
            if (Array.isArray(data.events)) {
              for (const ev of data.events) this.onDiscreteEvent(ev as DiscreteNetEvent);
            }
            if (data.snapshot) {
              this.snapRxCount++;
              const sBytes = JSON.stringify(data.snapshot).length;
              this.recordBytes(sBytes);
              this.recordSnapSize(sBytes);
              this.handleIncomingSnapshot(data.snapshot as CompactSnapshot);
            }
          }
        }
      } catch {
        // retry next tick
      } finally {
        this.relayBusy = false;
      }
    }, 50); // 20 Hz relay fallback
  }

  private sendOnConn(conn: DataConnection | null, pkt: WirePacket, checkBackpressure = false): number {
    if (!conn?.open) return 0;
    const dc = getRawDataChannel(conn);
    if (dc) {
      this.lastBufferedAmount = dc.bufferedAmount;
      if (dc.bufferedAmount > this.maxBufferedAmount) {
        this.maxBufferedAmount = dc.bufferedAmount;
      }
      // Hard Backpressure Guard: drop stale realtime frame if send queue > 16 KB!
      if (checkBackpressure && dc.bufferedAmount > BACKPRESSURE_LIMIT_BYTES) {
        this.droppedFrames++;
        return 0;
      }
    }
    try {
      const approxBytes = JSON.stringify(pkt).length;
      conn.send(pkt);
      this.recordBytes(approxBytes);
      return approxBytes;
    } catch {
      return 0;
    }
  }

  public sendCompactSnapshot(snap: CompactSnapshot) {
    this.latestSnapshotToSend = snap;
    const conn = this.getActiveRealtimeConn();
    if (this.role === "host" && conn) {
      const bytes = this.sendOnConn(conn, { t: "s", p: snap }, true);
      if (bytes > 0) this.recordSnapSize(bytes);
    } else if (this.role === "host") {
      this.recordSnapSize(JSON.stringify({ t: "s", p: snap }).length);
    }
  }

  public sendDiscreteEvent(ev: DiscreteNetEvent) {
    if (ev.kind === "PROGRESS_SYNC") {
      this.latestProgressEvent = ev;
    }
    if (this.role !== "host") return;
    const conn = this.getActiveReliableConn();
    if (conn) {
      this.sendOnConn(conn, { t: "e", p: ev }, false);
    } else {
      this.pendingRelayEvents.push(ev);
      if (this.pendingRelayEvents.length > 24) this.pendingRelayEvents.shift();
    }
  }

  public sendInput(inp: PlayerInput) {
    const compact = packInput(inp);
    this.latestInputToSend = compact;
    const isDiscrete = hasDiscreteInputFlag(inp);

    if (this.role === "guest") {
      const target = isDiscrete ? this.getActiveReliableConn() : this.getActiveRealtimeConn();
      if (target) {
        this.sendOnConn(target, { t: "i", p: compact }, !isDiscrete);
      } else if (isDiscrete) {
        this.pendingGuestInputBuffer.push(compact);
        if (this.pendingGuestInputBuffer.length > 15) this.pendingGuestInputBuffer.shift();
      }
    }
  }

  private startPingLoop() {
    this.stopPingLoop();
    this.pingTimer = setInterval(() => {
      const conn = this.getActiveRealtimeConn();
      if (conn) {
        this.sendOnConn(conn, { t: "p", ts: performance.now() }, true);
      }
    }, 1000);
  }

  private stopPingLoop() {
    if (this.pingTimer) {
      clearInterval(this.pingTimer);
      this.pingTimer = null;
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
    this.stopPingLoop();
    this.stopReadyNudge();
    if (this.fallbackConnTimer) {
      clearTimeout(this.fallbackConnTimer);
      this.fallbackConnTimer = null;
    }
    if (this.retryGuestTimer) {
      clearTimeout(this.retryGuestTimer);
      this.retryGuestTimer = null;
    }
    if (this.rtConn) {
      try {
        this.rtConn.close();
      } catch {}
      this.rtConn = null;
    }
    if (this.evConn) {
      try {
        this.evConn.close();
      } catch {}
      this.evConn = null;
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
    this.lastRecvSnapTick = -1;
    this.hasAppliedP2ActiveSnap = false;
    this.lastRecvInputSeq = -1;
    this.snapRxCount = 0;
    this.inputRxCount = 0;
    this.pingMs = 0;
    this.kbps = 0;
    this.emitStatus("Solo Expedition");
  }
}

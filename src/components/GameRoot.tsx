"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  Activity,
  BookOpen,
  Compass,
  Maximize2,
  QrCode,
  Repeat,
  RotateCcw,
  Sparkles,
  Swords,
  Users,
  Volume2,
  VolumeX,
  Zap,
} from "lucide-react";
import { BIOMES, ROOM_LIST, type BiomeId } from "@/data/worldMap";
import { AFFIX_META, RARITY_COLORS, WEAPONS } from "@/data/weapons";
import { ARTIFACTS } from "@/data/artifactsLore";
import { soundEngine } from "@/engine/audio";
import { MetroidvaniaRenderer } from "@/engine/renderer";
import { exportSaveCode, importSaveCode } from "@/engine/saveSystem";
import { FIXED_DT, MetroidvaniaEngine } from "@/engine/simulation";
import {
  emptyInput,
  type DiscoveryToast,
  type DuelState,
  type NetTelemetry,
  type PingKind,
  type PlayerInput,
  type PvpMode,
} from "@/engine/types";
import { CoopManager, type CoopStatus } from "@/net/coopManager";
import { CodexModal } from "./CodexModal";
import { CoopModal } from "./CoopModal";
import { TouchControls, type TouchInputRef } from "./TouchControls";
import { WorldMapOverlay } from "./WorldMapOverlay";

interface HudSnapshot {
  roomId: string;
  roomName: string;
  biomeName: string;
  pvpMode: PvpMode;
  duelState: DuelState;
  p1Hp: number;
  p1MaxHp: number;
  p1Gourds: number;
  p1Primary: string;
  p1Secondary: string;
  p1PrimaryRarity: string;
  p1InteractHint: string | null;
  p2Active: boolean;
  p2Hp: number;
  p2MaxHp: number;
  p2Downed: boolean;
  p2Primary: string;
  p2Secondary: string;
  p2InteractHint: string | null;
  activeBoss: { title: string; hp: number; maxHp: number } | null;
  discoveredRooms: string[];
  collectedArtifacts: string[];
  equippedArtifacts: string[];
  discoveredLore: string[];
  unlockedRelics: string[];
  defeatedBosses: string[];
  gold: number;
  toasts: DiscoveryToast[];
}

declare global {
  interface Window {
    __SUN_STONE__?: {
      engine: MetroidvaniaEngine;
      renderer: MetroidvaniaRenderer;
      coop: CoopManager;
      soundManager: typeof soundEngine;
      getNetMetrics: () => NetTelemetry & { hudRenders: number; canvasDpr: number };
      getState: () => {
        roomId: string;
        coopRole: string;
        coopConnected: boolean;
        pvpMode: PvpMode;
        duelState: DuelState;
        clashEvent: { id: number; x: number; y: number; timer: number } | null;
        p1: {
          x: number;
          y: number;
          hp: number;
          primary: string;
          secondary: string;
          animState: string;
          comboStep: number;
          isSliding: boolean;
          attackDir: string;
        };
        p2: {
          active: boolean;
          x: number;
          y: number;
          hp: number;
          animState: string;
          comboStep: number;
          isSliding: boolean;
          attackDir: string;
        };
        enemiesAlive: number;
        openedChests: string[];
        collectedArtifacts: string[];
        discoveredLore: string[];
        discoveredRooms: string[];
      };
    };
  }
}

export function GameRoot() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const engineRef = useRef<MetroidvaniaEngine | null>(null);
  const rendererRef = useRef<MetroidvaniaRenderer | null>(null);
  const coopRef = useRef<CoopManager | null>(null);
  const pausedRef = useRef<boolean>(true);

  const keysRef = useRef<Record<string, boolean>>({});
  const keyPulseRef = useRef<Partial<Record<keyof PlayerInput, boolean>>>({});
  const pendingPingRef = useRef<PingKind | null>(null);
  const guestInputRef = useRef<PlayerInput>(emptyInput());
  const guestDiscreteQueueRef = useRef<PlayerInput[]>([]);
  const seqRef = useRef(1);
  const fpsRef = useRef(60);
  const minFpsRef = useRef(60);
  const hudSigRef = useRef("");
  const hudRenderCountRef = useRef(0);
  const canvasDprRef = useRef(1);
  const telemetryTextRef = useRef<HTMLSpanElement | null>(null);

  const touchInputRef = useRef<TouchInputRef>({
    moveX: 0,
    moveY: 0,
    jumpHeld: false,
    jumpPressed: false,
    dashPressed: false,
    slidePressed: false,
    atk1Pressed: false,
    atk2Pressed: false,
    grapplePressed: false,
    interactHeld: false,
    interactPressed: false,
    healPressed: false,
  });

  const [started, setStarted] = useState(false);
  const [telemetryExpanded, setTelemetryExpanded] = useState(true);
  const [audioSettings, setAudioSettings] = useState(() => soundEngine.getSettings());
  const [audioOpen, setAudioOpen] = useState(false);
  const [mapOpen, setMapOpen] = useState(false);
  const [codexOpen, setCodexOpen] = useState(false);
  const [codexTab, setCodexTab] = useState<"artifacts" | "lore" | "weapons">("artifacts");
  const [codexHighlight, setCodexHighlight] = useState<string | null>(null);
  const [coopOpen, setCoopOpen] = useState(false);
  const [showIosTip, setShowIosTip] = useState(false);
  const [quickJoinCode, setQuickJoinCode] = useState("");
  const [coopStatus, setCoopStatus] = useState<CoopStatus>({
    role: "solo",
    roomCode: "",
    connected: false,
    transport: "none",
    statusText: "Solo Expedition",
  });

  const [hud, setHud] = useState<HudSnapshot>({
    roomId: "tenoch_plaza",
    roomName: "Tenochtitlan Solar Plaza",
    biomeName: "Causeways of Tenochtitlan",
    pvpMode: "coop",
    duelState: {
      round: 1,
      p1Score: 0,
      p2Score: 0,
      bestOf: 5,
      arenaBiome: "tenochtitlan",
      phase: "fighting",
      phaseTimer: 0,
      lastRoundWinner: null,
      matchWinner: null,
      returnRoomId: "tenoch_plaza",
    },
    p1Hp: 100,
    p1MaxHp: 100,
    p1Gourds: 3,
    p1Primary: "macuahuitl",
    p1Secondary: "obsidian_sling",
    p1PrimaryRarity: "Common",
    p1InteractHint: null,
    p2Active: false,
    p2Hp: 100,
    p2MaxHp: 100,
    p2Downed: false,
    p2Primary: "zulu_iklwa",
    p2Secondary: "mayan_atlatl",
    p2InteractHint: null,
    activeBoss: null,
    discoveredRooms: ["tenoch_plaza"],
    collectedArtifacts: [],
    equippedArtifacts: [],
    discoveredLore: [],
    unlockedRelics: [],
    defeatedBosses: [],
    gold: 0,
    toasts: [],
  });

  const unlockAudio = useCallback(() => {
    soundEngine.unlock();
    const eng = engineRef.current;
    if (eng) {
      eng.updateDynamicBiomeAudio();
    }
  }, []);

  // Auto-unlock AudioContext on first user pointerdown/touchstart (iOS Safari & Android Chrome safe)
  useEffect(() => {
    const unsub = soundEngine.onSettingsChange((s) => setAudioSettings(s));
    const onFirstGesture = () => {
      unlockAudio();
      window.removeEventListener("pointerdown", onFirstGesture);
      window.removeEventListener("touchstart", onFirstGesture);
    };
    window.addEventListener("pointerdown", onFirstGesture, { passive: true });
    window.addEventListener("touchstart", onFirstGesture, { passive: true });
    return () => {
      unsub();
      window.removeEventListener("pointerdown", onFirstGesture);
      window.removeEventListener("touchstart", onFirstGesture);
    };
  }, [unlockAudio]);

  // Detect iOS Safari non-standalone for fullscreen tip
  useEffect(() => {
    if (typeof window === "undefined") return;
    const ua = navigator.userAgent;
    const isIos = /iPhone|iPad|iPod/i.test(ua);
    const isStandalone =
      window.matchMedia?.("(display-mode: standalone)").matches ||
      (navigator as unknown as { standalone?: boolean }).standalone === true;
    if (isIos && !isStandalone) {
      setShowIosTip(true);
    }
  }, []);

  // Pause local simulation while on Title screen or Solo modals (never pauses active 2P session)
  useEffect(() => {
    pausedRef.current = !started || (!coopStatus.connected && (coopOpen || codexOpen || mapOpen));
  }, [started, coopStatus.connected, coopOpen, codexOpen, mapOpen]);

  // Request Screen Wake Lock while playing
  useEffect(() => {
    if (!started || typeof navigator === "undefined") return;
    let wakeLock: { release: () => Promise<void> } | null = null;
    const nav = navigator as unknown as {
      wakeLock?: { request: (t: "screen") => Promise<{ release: () => Promise<void> }> };
    };
    nav.wakeLock
      ?.request("screen")
      .then((wl) => {
        wakeLock = wl;
      })
      .catch(() => {});
    return () => {
      wakeLock?.release().catch(() => {});
    };
  }, [started]);

  // Initialize Engine, Renderer, Dual-Channel Co-op Manager, and 60 FPS Fixed-Timestep Loop
  useEffect(() => {
    const engine = new MetroidvaniaEngine({
      onLoreOpen: (loreId) => {
        setCodexHighlight(loreId);
      },
      onArtifactOpen: (artifactId) => {
        setCodexHighlight(artifactId);
      },
      onDiscreteNetEvent: (ev) => {
        coopRef.current?.sendDiscreteEvent(ev);
      },
    });
    const renderer = new MetroidvaniaRenderer();
    const coop = new CoopManager({
      onStatus: (st) => setCoopStatus(st),
      // HARD RULE: Incoming network packets write straight into mutable refs — ZERO React setState!
      onGuestInput: (inp) => {
        const g = guestInputRef.current;
        g.seq = inp.seq;
        g.moveX = inp.moveX;
        g.moveY = inp.moveY;
        g.sprintHeld = inp.sprintHeld;
        g.jumpHeld = inp.jumpHeld;
        g.interactHeld = inp.interactHeld;
        if (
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
          inp.ping
        ) {
          if (guestDiscreteQueueRef.current.length < 16) {
            guestDiscreteQueueRef.current.push(inp);
          }
        }
      },
      onCompactSnapshot: (snap) => {
        engine.applyCompactSnapshot(snap);
      },
      onDiscreteEvent: (ev) => {
        engine.applyDiscreteEvent(ev);
      },
      onPeerConnectChange: (connected) => {
        if (coop.role === "host") {
          if (connected) {
            // Immediately unpause Host (even if QR modal was open!) so snapshots advance immediately
            pausedRef.current = false;
          }
          engine.setPlayer2Active(connected);
          if (connected) {
            engine.tick++;
            coop.sendDiscreteEvent(engine.getProgressSyncEvent());
            coop.sendCompactSnapshot(engine.getCompactSnapshot());
          }
        } else if (coop.role === "guest") {
          // Activate Player 2 immediately on Guest connect so local prediction & camera work right away
          engine.setPlayer2Active(connected);
        }
      },
    });

    engineRef.current = engine;
    rendererRef.current = renderer;
    coopRef.current = coop;

    // Expose clean inspection handle for automated Playwright QA
    window.__SUN_STONE__ = {
      engine,
      renderer,
      coop,
      soundManager: soundEngine,
      getNetMetrics: () => ({
        ...coop.getTelemetry(fpsRef.current, minFpsRef.current),
        hudRenders: hudRenderCountRef.current,
        canvasDpr: canvasDprRef.current,
      }),
      getState: () => ({
        roomId: engine.roomId,
        coopRole: coop.role,
        coopConnected: coop.connected,
        pvpMode: engine.pvpMode,
        duelState: { ...engine.duelState },
        clashEvent: engine.clashEvent ? { ...engine.clashEvent } : null,
        p1: {
          x: Math.round(engine.players[0].x),
          y: Math.round(engine.players[0].y),
          hp: engine.players[0].hp,
          primary: engine.players[0].primary.id,
          secondary: engine.players[0].secondary.id,
          animState: engine.players[0].animState,
          comboStep: engine.players[0].comboStep,
          isSliding: engine.players[0].isSliding,
          attackDir: engine.players[0].attackDir,
        },
        p2: {
          active: engine.players[1].active,
          x: Math.round(engine.players[1].x),
          y: Math.round(engine.players[1].y),
          hp: engine.players[1].hp,
          animState: engine.players[1].animState,
          comboStep: engine.players[1].comboStep,
          isSliding: engine.players[1].isSliding,
          attackDir: engine.players[1].attackDir,
        },
        enemiesAlive: engine.enemies.filter((e) => !e.dead).length,
        openedChests: [...engine.progress.openedChests],
        collectedArtifacts: [...engine.progress.collectedArtifacts],
        discoveredLore: [...engine.progress.discoveredLore],
        discoveredRooms: [...engine.progress.discoveredRooms],
      }),
    };

    // Check ?join=SUN-XXXX in URL for instant QR Code guest auto-connect!
    const params = new URLSearchParams(window.location.search);
    const joinParam = params.get("join");
    if (joinParam && joinParam.trim().length >= 4) {
      setStarted(true);
      engine.isGuestMode = true;
      coop.joinRoom(joinParam.trim());
    }

    // Keyboard Listeners (includes Shift & double-tap Left/Right Full Sprint + Down+Shift/S+K/double-tap Down Slide!)
    let lastDirTapCode = "";
    let lastDirTapTime = 0;
    let doubleTapSprinting = false;
    let lastDownTapTime = 0;

    const onKeyDown = (e: KeyboardEvent) => {
      if (["INPUT", "TEXTAREA"].includes((e.target as HTMLElement)?.tagName)) return;
      const code = e.code;
      const holdingDown = !!(keysRef.current.KeyS || keysRef.current.ArrowDown);
      if (!keysRef.current[code]) {
        if (code === "KeyA" || code === "ArrowLeft" || code === "KeyD" || code === "ArrowRight") {
          const nowMs = performance.now();
          if (code === lastDirTapCode && nowMs - lastDirTapTime < 260) {
            doubleTapSprinting = true;
          }
          lastDirTapCode = code;
          lastDirTapTime = nowMs;
        }
        if (code === "KeyS" || code === "ArrowDown") {
          const nowMs = performance.now();
          const movingHoriz = !!(
            keysRef.current.KeyA ||
            keysRef.current.ArrowLeft ||
            keysRef.current.KeyD ||
            keysRef.current.ArrowRight
          );
          if (nowMs - lastDownTapTime < 260) {
            if (movingHoriz) keyPulseRef.current.slidePressed = true;
            else keyPulseRef.current.jumpPressed = true;
            lastDownTapTime = 0;
          } else {
            lastDownTapTime = nowMs;
          }
        }
        if (code === "Space" || code === "KeyW" || code === "ArrowUp" || code === "KeyZ") {
          if (code === "Space" && holdingDown && (keysRef.current.KeyA || keysRef.current.KeyD || keysRef.current.ArrowLeft || keysRef.current.ArrowRight)) {
            keyPulseRef.current.slidePressed = true;
          } else {
            keyPulseRef.current.jumpPressed = true;
          }
        }
        if (code === "KeyJ" || code === "KeyX" || code === "Enter") {
          keyPulseRef.current.atk1Pressed = true;
        }
        if (code === "KeyK" || code === "KeyC") {
          if (holdingDown && code === "KeyK") {
            keyPulseRef.current.slidePressed = true;
          } else {
            keyPulseRef.current.atk2Pressed = true;
          }
        }
        if (code === "ShiftLeft" || code === "ShiftRight" || code === "KeyL") {
          if (holdingDown) keyPulseRef.current.slidePressed = true;
          else keyPulseRef.current.dashPressed = true;
        }
        if (code === "KeyG" || code === "KeyV") {
          keyPulseRef.current.grapplePressed = true;
        }
        if (code === "KeyE" || code === "KeyF") {
          keyPulseRef.current.interactPressed = true;
        }
        if (code === "KeyQ" || code === "KeyH") {
          keyPulseRef.current.healPressed = true;
        }
        if (code === "KeyM") {
          setMapOpen((prev) => !prev);
        }
        if (code === "Tab") {
          e.preventDefault();
          setCodexOpen((prev) => !prev);
        }
      }
      keysRef.current[code] = true;
    };

    const onKeyUp = (e: KeyboardEvent) => {
      keysRef.current[e.code] = false;
      if (
        !keysRef.current.KeyA &&
        !keysRef.current.ArrowLeft &&
        !keysRef.current.KeyD &&
        !keysRef.current.ArrowRight
      ) {
        doubleTapSprinting = false;
      }
    };

    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);

    // Pre-allocated mutable input buffers (zero per-frame heap allocation / GC churn)
    const localInpBuf: PlayerInput = emptyInput();
    const p1HoldBuf: PlayerInput = emptyInput();
    const p2HoldBuf: PlayerInput = emptyInput();
    const emptyInpBuf: PlayerInput = emptyInput();

    const copyHoldsOnly = (src: PlayerInput, dst: PlayerInput) => {
      dst.seq = src.seq;
      dst.moveX = src.moveX;
      dst.moveY = src.moveY;
      dst.sprintHeld = src.sprintHeld;
      dst.jumpHeld = src.jumpHeld;
      dst.interactHeld = src.interactHeld;
      dst.jumpPressed = false;
      dst.dashPressed = false;
      dst.slidePressed = false;
      dst.parryPressed = false;
      dst.atk1Pressed = false;
      dst.atk2Pressed = false;
      dst.grapplePressed = false;
      dst.interactPressed = false;
      dst.healPressed = false;
      dst.dropPressed = false;
      dst.warpPressed = false;
      dst.ping = null;
    };

    // Build per-tick local input into pre-allocated buffer (zero allocations)
    const readLocalInput = (): PlayerInput => {
      const k = keysRef.current;
      const kp = keyPulseRef.current;
      const t = touchInputRef.current;

      let moveX = t.moveX;
      let moveY = t.moveY;
      if (k.KeyA || k.ArrowLeft) moveX = -1;
      if (k.KeyD || k.ArrowRight) moveX = 1;
      if (k.KeyS || k.ArrowDown) moveY = 1;
      if (k.KeyW || k.ArrowUp) moveY = -1;

      let gpJump = false;
      let gpAtk1 = false;
      let gpAtk2 = false;
      let gpDash = false;
      let gpInteract = false;
      const pads = navigator.getGamepads?.();
      const pad = pads?.[0];
      if (pad) {
        if (Math.abs(pad.axes[0] ?? 0) > 0.2) moveX = pad.axes[0];
        if (Math.abs(pad.axes[1] ?? 0) > 0.25) moveY = pad.axes[1];
        gpJump = !!pad.buttons[0]?.pressed;
        gpAtk1 = !!pad.buttons[2]?.pressed;
        gpAtk2 = !!pad.buttons[1]?.pressed;
        gpDash = !!pad.buttons[5]?.pressed;
        gpInteract = !!pad.buttons[3]?.pressed;
      }

      const sprintHeld =
        !!(k.ShiftLeft || k.ShiftRight) || doubleTapSprinting || Math.abs(moveX) >= 0.72;

      localInpBuf.seq = seqRef.current++;
      localInpBuf.moveX = moveX;
      localInpBuf.moveY = moveY;
      localInpBuf.sprintHeld = sprintHeld;
      localInpBuf.jumpHeld = t.jumpHeld || !!(k.Space || k.KeyW || k.ArrowUp || k.KeyZ) || gpJump;
      localInpBuf.jumpPressed = t.jumpPressed || !!kp.jumpPressed;
      localInpBuf.dashPressed = t.dashPressed || !!kp.dashPressed || gpDash;
      localInpBuf.slidePressed = !!t.slidePressed || !!kp.slidePressed;
      localInpBuf.parryPressed = !!kp.parryPressed;
      localInpBuf.atk1Pressed = t.atk1Pressed || !!kp.atk1Pressed || gpAtk1;
      localInpBuf.atk2Pressed = t.atk2Pressed || !!kp.atk2Pressed || gpAtk2;
      localInpBuf.grapplePressed = t.grapplePressed || !!kp.grapplePressed;
      localInpBuf.interactHeld = t.interactHeld || !!(k.KeyE || k.KeyF) || gpInteract;
      localInpBuf.interactPressed = t.interactPressed || !!kp.interactPressed;
      localInpBuf.healPressed = t.healPressed || !!kp.healPressed;
      localInpBuf.dropPressed = !!kp.dropPressed;
      localInpBuf.warpPressed = !!kp.warpPressed;
      localInpBuf.ping = pendingPingRef.current;

      // Clear one-shot pulses
      t.jumpPressed = false;
      t.dashPressed = false;
      t.slidePressed = false;
      t.atk1Pressed = false;
      t.atk2Pressed = false;
      t.grapplePressed = false;
      t.interactPressed = false;
      t.healPressed = false;
      kp.jumpPressed = false;
      kp.dashPressed = false;
      kp.slidePressed = false;
      kp.parryPressed = false;
      kp.atk1Pressed = false;
      kp.atk2Pressed = false;
      kp.grapplePressed = false;
      kp.interactPressed = false;
      kp.healPressed = false;
      kp.dropPressed = false;
      kp.warpPressed = false;
      pendingPingRef.current = null;
      return localInpBuf;
    };

    // Main 60 FPS fixed-timestep rAF loop (strictly decoupled from WebRTC network timing!)
    let rafId = 0;
    const bootTime = performance.now();
    let lastTime = bootTime;
    let accum = 0;
    let netAccum = 0;
    let hudAccum = 0;
    let fpsWindowStart = bootTime;
    let fpsFrames = 0;

    const frame = (now: number) => {
      // Decoupled simulation dt clamped strictly to <= 0.05s
      const frameDt = Math.min(0.05, Math.max(0, (now - lastTime) / 1000));
      lastTime = now;
      accum += frameDt;
      netAccum += frameDt;
      hudAccum += frameDt;

      // Rolling 1-second FPS telemetry (minFps tracked after 1.5s startup warmup)
      fpsFrames++;
      const fpsElapsed = now - fpsWindowStart;
      if (fpsElapsed >= 1000) {
        const measuredFps = Math.min(120, Math.round((fpsFrames * 1000) / fpsElapsed));
        fpsRef.current = measuredFps;
        if (now - bootTime > 1500) {
          minFpsRef.current = Math.min(minFpsRef.current, measuredFps);
        } else {
          minFpsRef.current = measuredFps;
        }
        fpsFrames = 0;
        fpsWindowStart = now;
      }

      const localInp = readLocalInput();

      if (coop.role === "guest") {
        // Guest -> Host inputs strictly throttled to 30 Hz (every 33.3ms); discrete button presses go immediately on reliable evConn
        const hasDiscrete =
          localInp.jumpPressed ||
          localInp.dashPressed ||
          localInp.slidePressed ||
          localInp.parryPressed ||
          localInp.atk1Pressed ||
          localInp.atk2Pressed ||
          localInp.grapplePressed ||
          localInp.interactPressed ||
          localInp.healPressed ||
          localInp.dropPressed ||
          localInp.warpPressed ||
          localInp.ping !== null;
        if (hasDiscrete || netAccum >= 0.0333) {
          netAccum = 0;
          coop.sendInput(localInp);
        }
        // Guest local 60 FPS client-side prediction for P2 + 60ms-buffered interpolation for P1 & enemies!
        let steppedOnce = false;
        while (accum >= FIXED_DT) {
          accum -= FIXED_DT;
          if (!steppedOnce) {
            engine.step(emptyInpBuf, localInp);
            steppedOnce = true;
          } else {
            copyHoldsOnly(localInp, p2HoldBuf);
            engine.step(emptyInpBuf, p2HoldBuf);
          }
        }
      } else {
        // Solo or Authoritative Host
        let steppedOnce = false;
        while (accum >= FIXED_DT) {
          accum -= FIXED_DT;
          if (pausedRef.current) continue;
          let p1Inp: PlayerInput;
          if (!steppedOnce) {
            p1Inp = localInp;
            steppedOnce = true;
          } else {
            copyHoldsOnly(localInp, p1HoldBuf);
            p1Inp = p1HoldBuf;
          }

          const queuedP2 = guestDiscreteQueueRef.current.shift();
          let p2Inp: PlayerInput;
          if (queuedP2) {
            p2Inp = queuedP2;
          } else {
            copyHoldsOnly(guestInputRef.current, p2HoldBuf);
            p2Inp = p2HoldBuf;
          }
          engine.step(p1Inp, p2Inp);
        }

        // Host -> Guest compact snapshots strictly throttled to 20 Hz (every 50ms)
        if (coop.role === "host" && netAccum >= 0.05) {
          netAccum = 0;
          coop.sendCompactSnapshot(engine.getCompactSnapshot());
        }
      }

      // Render Canvas (Cap DPR to 1.5x during 2P sessions + opaque alpha:false backing store)
      const canvas = canvasRef.current;
      if (canvas) {
        const is2PSession = coop.connected || coop.role !== "solo" || engine.players[1].active;
        const dpr = Math.min(window.devicePixelRatio || 1, is2PSession ? 1.5 : 2);
        canvasDprRef.current = dpr;
        const cssW = canvas.clientWidth || window.innerWidth;
        const cssH = canvas.clientHeight || window.innerHeight;
        const targetW = Math.floor(cssW * dpr);
        const targetH = Math.floor(cssH * dpr);
        if (canvas.width !== targetW || canvas.height !== targetH) {
          canvas.width = targetW;
          canvas.height = targetH;
        }
        const ctx = canvas.getContext("2d", { alpha: false });
        if (ctx) {
          ctx.save();
          ctx.scale(dpr, dpr);
          renderer.render(ctx, cssW, cssH, engine, coop.role === "guest" ? 2 : 1, frameDt);
          ctx.restore();
        }
      }

      // Sync React HUD at max 5 Hz (every 200ms) AND ONLY when a discrete HUD value actually changes!
      if (hudAccum >= 0.2) {
        hudAccum = 0;

        // Direct DOM update for the live netcode telemetry pill (ZERO React re-renders!)
        const telEl = telemetryTextRef.current;
        if (telEl) {
          const tel = coop.getTelemetry(fpsRef.current, minFpsRef.current);
          telEl.textContent = `${tel.fps} FPS | ${tel.pingMs} ms | ${tel.kbps.toFixed(1)} KB/s`;
        }

        const room = engine.getRoom();
        const p1 = engine.players[0];
        const p2 = engine.players[1];
        const boss = engine.enemies.find((e) => e.isBoss && !e.dead);
        const ds = engine.duelState;
        const toastSig = engine.toasts.length > 0 ? engine.toasts.map((t) => t.id).join(",") : "";
        const nextSig = `${room.id}|${engine.pvpMode}|${ds.round}|${ds.p1Score}-${ds.p2Score}|${ds.phase}|${ds.lastRoundWinner ?? 0}|${ds.matchWinner ?? 0}|${ds.arenaBiome}|${p1.hp}/${p1.maxHp}|${p1.gourdCharges}|${p1.primary.id}:${p1.primary.rarity}|${p1.secondary.id}|${p1.interactHint ?? ""}|${p2.active ? 1 : 0}|${p2.hp}/${p2.maxHp}|${p2.downed ? 1 : 0}|${p2.primary.id}|${p2.secondary.id}|${p2.interactHint ?? ""}|${boss ? `${boss.bossTitle}:${Math.round(boss.hp)}` : ""}|${engine.progress.discoveredRooms.length}|${engine.progress.collectedArtifacts.length}|${engine.progress.equippedArtifacts.length}|${engine.progress.discoveredLore.length}|${engine.progress.unlockedRelics.length}|${engine.progress.defeatedBosses.length}|${engine.progress.gold}|${toastSig}`;

        if (nextSig !== hudSigRef.current) {
          hudSigRef.current = nextSig;
          hudRenderCountRef.current++;
          const biome = BIOMES[engine.getActiveBiome()];
          setHud({
            roomId: room.id,
            roomName: room.name,
            biomeName: biome.name,
            pvpMode: engine.pvpMode,
            duelState: { ...ds },
            p1Hp: p1.hp,
            p1MaxHp: p1.maxHp,
            p1Gourds: p1.gourdCharges,
            p1Primary: p1.primary.id,
            p1Secondary: p1.secondary.id,
            p1PrimaryRarity: p1.primary.rarity,
            p1InteractHint: p1.interactHint,
            p2Active: p2.active,
            p2Hp: p2.hp,
            p2MaxHp: p2.maxHp,
            p2Downed: p2.downed,
            p2Primary: p2.primary.id,
            p2Secondary: p2.secondary.id,
            p2InteractHint: p2.interactHint,
            activeBoss: boss
              ? { title: boss.bossTitle ?? "GUARDIAN", hp: boss.hp, maxHp: boss.maxHp }
              : null,
            discoveredRooms: [...engine.progress.discoveredRooms],
            collectedArtifacts: [...engine.progress.collectedArtifacts],
            equippedArtifacts: [...engine.progress.equippedArtifacts],
            discoveredLore: [...engine.progress.discoveredLore],
            unlockedRelics: [...engine.progress.unlockedRelics],
            defeatedBosses: [...engine.progress.defeatedBosses],
            gold: engine.progress.gold,
            toasts: [...engine.toasts],
          });
        }
      }

      rafId = requestAnimationFrame(frame);
    };

    rafId = requestAnimationFrame(frame);
    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
      coop.disconnect();
    };
  }, []);

  const handleFullscreenLandscape = async () => {
    unlockAudio();
    try {
      if (!document.fullscreenElement) {
        await document.documentElement.requestFullscreen?.();
      } else {
        await document.exitFullscreen?.();
      }
      const orient = screen.orientation as unknown as { lock?: (m: string) => Promise<void> };
      await orient?.lock?.("landscape");
    } catch {
      // Safari / unsupported browsers gracefully skip
    }
  };

  const handleHostCoop = async () => {
    unlockAudio();
    setStarted(true);
    const eng = engineRef.current;
    const coop = coopRef.current;
    if (!eng || !coop) return;
    await coop.startHost(eng.getCompactSnapshot(), eng.getProgressSyncEvent());
  };

  const handleJoinCoop = async (code: string) => {
    unlockAudio();
    setStarted(true);
    const eng = engineRef.current;
    const coop = coopRef.current;
    if (!eng || !coop) return;
    eng.isGuestMode = true;
    await coop.joinRoom(code);
    setCoopOpen(false);
  };

  const isGuest = coopStatus.role === "guest";
  const localHp = isGuest ? hud.p2Hp : hud.p1Hp;
  const localMaxHp = isGuest ? hud.p2MaxHp : hud.p1MaxHp;
  const localHint = isGuest ? hud.p2InteractHint : hud.p1InteractHint;
  const primaryW = WEAPONS[isGuest ? hud.p2Primary : hud.p1Primary] ?? WEAPONS.macuahuitl;
  const secondaryW = WEAPONS[isGuest ? hud.p2Secondary : hud.p1Secondary] ?? WEAPONS.obsidian_sling;

  return (
    <main className="fixed inset-0 h-[100dvh] w-[100dvw] overflow-hidden bg-slate-950 select-none touch-none">
      {/* 60 FPS Fullscreen Metroidvania Canvas */}
      <canvas ref={canvasRef} className="block h-full w-full" />
      <div className="pointer-events-none fixed inset-0 z-10 shadow-[inset_0_0_64px_rgba(4,6,14,0.42)]" />

      {/* TOP HUD BAR (Zero overlap with bottom touch controls on 844x390 landscape) */}
      {started && (
        <header
          className="pointer-events-none fixed inset-x-0 top-0 z-30 flex items-start justify-between gap-2 px-2.5 pt-2 sm:px-4"
          style={{
            paddingTop: "max(0.45rem, env(safe-area-inset-top))",
            paddingLeft: "max(0.65rem, env(safe-area-inset-left))",
            paddingRight: "max(0.65rem, env(safe-area-inset-right))",
          }}
        >
          {/* TOP-LEFT: Player Vitals & Weapon Pills */}
          <div className="pointer-events-auto flex flex-col gap-1">
            <div className="flex items-center gap-2 rounded-xl border border-amber-400/35 bg-slate-950/75 px-2.5 py-1 backdrop-blur-md">
              <div className="flex flex-col">
                <div className="flex items-center justify-between gap-2 text-[9px] font-black tracking-wider text-amber-200 uppercase">
                  <span>{isGuest ? "P2 KANDAKE" : "P1 TONATIUH"}</span>
                  <span className="font-mono text-emerald-300">
                    {localHp}/{localMaxHp}
                  </span>
                </div>
                <div className="mt-0.5 h-1.5 w-24 overflow-hidden rounded-full bg-slate-800 sm:w-28">
                  <div
                    className="h-full bg-gradient-to-r from-rose-500 via-amber-400 to-emerald-400 transition-all duration-150"
                    style={{ width: `${Math.max(0, Math.min(100, (localHp / localMaxHp) * 100))}%` }}
                  />
                </div>
              </div>

              {/* Primary + Secondary mini weapon pills */}
              <div className="hidden items-center gap-1 border-l border-slate-700 pl-2 sm:flex">
                <span
                  className="flex items-center gap-1 rounded-md border border-slate-700 bg-slate-900/90 px-1.5 py-0.5 text-[9px] font-extrabold text-slate-100"
                  style={{ borderColor: `${RARITY_COLORS[primaryW.rarity]}66` }}
                >
                  <span
                    className="h-1.5 w-1.5 rounded-full"
                    style={{ backgroundColor: AFFIX_META[primaryW.affix].color }}
                  />
                  {primaryW.name.split(" ").slice(-1)[0]}
                </span>
                <span className="flex items-center gap-1 rounded-md border border-slate-700 bg-slate-900/90 px-1.5 py-0.5 text-[9px] font-bold text-sky-200">
                  <span
                    className="h-1.5 w-1.5 rounded-full"
                    style={{ backgroundColor: AFFIX_META[secondaryW.affix].color }}
                  />
                  {secondaryW.name.split(" ").slice(-1)[0]}
                </span>
              </div>
            </div>

            {/* Co-op / PvP Partner Compact Bar + Live Mode Toggle */}
            {hud.p2Active && (
              <div className="flex flex-nowrap items-center gap-1">
                <div className="flex items-center gap-1 rounded-lg border border-sky-400/40 bg-slate-950/75 px-1.5 py-0.5 text-[8px] font-extrabold text-sky-200">
                  <span>{isGuest ? "P1" : "P2"}</span>
                  <div className="h-1.5 w-11 overflow-hidden rounded-full bg-slate-800">
                    <div
                      className={`h-full ${hud.p2Downed ? "bg-rose-500" : "bg-sky-400"}`}
                      style={{
                        width: `${Math.max(
                          0,
                          Math.min(
                            100,
                            ((isGuest ? hud.p1Hp : hud.p2Hp) / (isGuest ? hud.p1MaxHp : hud.p2MaxHp)) *
                              100
                          )
                        )}%`,
                      }}
                    />
                  </div>
                </div>
                {!isGuest && (
                  <button
                    type="button"
                    data-testid="btn-toggle-pvp-mode"
                    onClick={() => {
                      const next: PvpMode =
                        hud.pvpMode === "coop"
                          ? "sparring"
                          : hud.pvpMode === "sparring"
                            ? "duel"
                            : "coop";
                      engineRef.current?.setPvpMode(next);
                    }}
                    className={`flex items-center gap-0.5 rounded-lg border px-1.5 py-0.5 text-[8px] font-black uppercase active:scale-95 ${
                      hud.pvpMode === "duel"
                        ? "border-rose-400 bg-rose-950/85 text-rose-200"
                        : hud.pvpMode === "sparring"
                          ? "border-amber-400 bg-amber-950/85 text-amber-200"
                          : "border-emerald-400/50 bg-emerald-950/80 text-emerald-200"
                    }`}
                  >
                    <Swords className="h-2.5 w-2.5" />
                    {hud.pvpMode === "duel" ? "Duel" : hud.pvpMode === "sparring" ? "PvP" : "Co-op"}
                  </button>
                )}
                {hud.pvpMode !== "duel" && (
                  <>
                    <button
                      type="button"
                      data-testid="btn-warp-partner"
                      onClick={() => {
                        keyPulseRef.current.warpPressed = true;
                      }}
                      className="flex items-center gap-0.5 rounded-lg border border-amber-400/40 bg-amber-950/80 px-1.5 py-0.5 text-[8px] font-black text-amber-200 active:scale-95"
                    >
                      <Zap className="h-2.5 w-2.5" /> Warp
                    </button>
                    <button
                      type="button"
                      data-testid="btn-trade-weapon"
                      onClick={() => {
                        keyPulseRef.current.dropPressed = true;
                      }}
                      className="flex items-center gap-0.5 rounded-lg border border-teal-400/40 bg-teal-950/80 px-1.5 py-0.5 text-[8px] font-black text-teal-200 active:scale-95"
                    >
                      <Repeat className="h-2.5 w-2.5" /> Trade
                    </button>
                  </>
                )}
                {(["secret", "loot", "heal", "boss"] as PingKind[]).map((pk) => (
                  <button
                    key={pk}
                    type="button"
                    onClick={() => {
                      pendingPingRef.current = pk;
                    }}
                    className="hidden rounded-md border border-slate-700 bg-slate-900/80 px-1 py-0.5 text-[8px] font-bold text-slate-300 uppercase hover:border-sky-400 md:inline-block"
                  >
                    {pk}
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* TOP-CENTER: 1v1 DUEL SCOREBOARD (P1 0 — 0 P2) OR Sleek 1-Line Room Banner + Boss HP */}
          <div className="flex max-w-[230px] flex-col items-center gap-1">
            {hud.pvpMode === "duel" ? (
              <div
                data-testid="duel-scoreboard"
                className="flex items-center gap-2 rounded-full border border-rose-400/60 bg-slate-950/85 px-3 py-1 shadow-lg backdrop-blur-md"
              >
                <span className="text-[10px] font-black text-teal-300">P1</span>
                <span
                  data-testid="duel-score-p1"
                  className="font-mono text-sm font-black text-white"
                >
                  {hud.duelState.p1Score}
                </span>
                <span className="text-[9px] font-black tracking-widest text-rose-300 uppercase">
                  — R{hud.duelState.round} —
                </span>
                <span
                  data-testid="duel-score-p2"
                  className="font-mono text-sm font-black text-white"
                >
                  {hud.duelState.p2Score}
                </span>
                <span className="text-[10px] font-black text-amber-300">P2</span>
              </div>
            ) : (
              <div className="hidden max-w-full items-center gap-1.5 rounded-full border border-amber-400/30 bg-slate-950/75 px-3 py-0.5 text-center backdrop-blur-md sm:flex">
                <span
                  data-testid="hud-room-name"
                  className="block truncate whitespace-nowrap text-[9px] font-black tracking-wider text-amber-200 uppercase"
                >
                  {hud.roomName}
                </span>
                {hud.pvpMode === "sparring" && (
                  <span className="rounded bg-rose-500/30 px-1 text-[8px] font-black text-rose-200 uppercase">
                    PvP
                  </span>
                )}
              </div>
            )}
            {hud.activeBoss && hud.pvpMode !== "duel" && (
              <div className="w-52 rounded-lg border border-rose-500/60 bg-slate-950/85 px-2.5 py-1 shadow-lg">
                <div className="flex justify-between text-[9px] font-black text-rose-300 uppercase">
                  <span className="truncate">{hud.activeBoss.title}</span>
                  <span>{Math.max(0, Math.round(hud.activeBoss.hp))}</span>
                </div>
                <div className="mt-0.5 h-1.5 w-full overflow-hidden rounded-full bg-slate-800">
                  <div
                    className="h-full bg-gradient-to-r from-rose-600 to-amber-400 transition-all"
                    style={{ width: `${(hud.activeBoss.hp / hud.activeBoss.maxHp) * 100}%` }}
                  />
                </div>
              </div>
            )}
          </div>

          {/* TOP-RIGHT: Mini Fog-of-War Minimap + Action Buttons + Live 2P Netcode Telemetry Pill */}
          <div className="pointer-events-auto flex flex-col items-end gap-1">
            <div className="flex items-center gap-1">
              {/* Clickable Live Minimap */}
              <button
                type="button"
                data-testid="btn-open-map"
                onClick={() => setMapOpen(true)}
                title="Open World Map (M)"
                className="flex items-center gap-1 rounded-xl border border-amber-400/35 bg-slate-950/80 p-1.5 backdrop-blur-md hover:border-amber-300"
              >
                <div className="grid grid-cols-8 gap-[2px]">
                  {Array.from({ length: 24 }).map((_, i) => {
                    const gx = i % 8;
                    const gy = Math.floor(i / 8);
                    const r = ROOM_LIST.find((rm) => rm.gx === gx && rm.gy === gy);
                    if (!r) return <span key={i} className="h-1.5 w-2" />;
                    const disc = hud.discoveredRooms.includes(r.id);
                    const cur = r.id === hud.roomId;
                    return (
                      <span
                        key={i}
                        className={`h-1.5 w-2 rounded-[1px] ${cur ? "animate-pulse ring-1 ring-white" : ""}`}
                        style={{
                          backgroundColor: cur
                            ? "#ffffff"
                            : disc
                            ? BIOMES[r.biome].mapColor
                            : "rgba(51,65,85,0.45)",
                        }}
                      />
                    );
                  })}
                </div>
                <Compass className="h-3.5 w-3.5 text-amber-300" />
              </button>

              <button
                type="button"
                data-testid="btn-open-codex"
                onClick={() => {
                  setCodexTab("artifacts");
                  setCodexOpen(true);
                }}
                title="Artifacts & Historical Codex (Tab)"
                className="flex items-center gap-1 rounded-xl border border-amber-400/35 bg-slate-950/80 px-2 py-1.5 text-[10px] font-black text-amber-200 backdrop-blur-md hover:border-amber-300"
              >
                <BookOpen className="h-3.5 w-3.5" />
                <span>
                  {hud.collectedArtifacts.length}/{ARTIFACTS.length}
                </span>
              </button>

              <button
                type="button"
                data-testid="btn-open-coop"
                onClick={() => setCoopOpen(true)}
                title="2-Player QR Co-op & PvP Duel"
                className={`flex items-center gap-1 whitespace-nowrap rounded-xl border px-2 py-1.5 text-[10px] font-black backdrop-blur-md ${
                  coopStatus.connected
                    ? "border-emerald-400 bg-emerald-950/85 text-emerald-200"
                    : "border-sky-400/45 bg-slate-950/80 text-sky-200 hover:border-sky-300"
                }`}
              >
                <Users className="h-3.5 w-3.5" />
                <span>{coopStatus.connected ? "2P LIVE" : "2P QR"}</span>
              </button>

              <button
                type="button"
                onClick={handleFullscreenLandscape}
                title="Fullscreen & Landscape Lock"
                aria-label="Fullscreen"
                className="rounded-xl border border-slate-700 bg-slate-950/80 p-1.5 text-slate-200 hover:border-amber-300"
              >
                <Maximize2 className="h-3.5 w-3.5" />
              </button>

              <div className="relative">
                <button
                  type="button"
                  data-testid="btn-audio-settings"
                  onClick={() => {
                    unlockAudio();
                    setAudioOpen((v) => !v);
                  }}
                  aria-label="Audio Settings"
                  title="Music, Ambience & SFX Mixer"
                  className="rounded-xl border border-slate-700 bg-slate-950/80 p-1.5 text-slate-200 hover:border-amber-300"
                >
                  {audioSettings.muted ? (
                    <VolumeX className="h-3.5 w-3.5 text-rose-400" />
                  ) : (
                    <Volume2 className="h-3.5 w-3.5 text-amber-300" />
                  )}
                </button>

                {audioOpen && (
                  <div
                    data-testid="audio-mixer-popover"
                    className="absolute right-0 top-10 z-50 w-52 rounded-2xl border border-amber-400/40 bg-slate-950/95 p-3 shadow-2xl backdrop-blur-md"
                  >
                    <div className="mb-2 flex items-center justify-between">
                      <span className="text-[10px] font-black tracking-wider text-amber-300">AUDIO MIXER</span>
                      <button
                        type="button"
                        onClick={() => soundEngine.setMuted(!audioSettings.muted)}
                        className={`rounded-lg px-2 py-0.5 text-[10px] font-black ${
                          audioSettings.muted
                            ? "bg-rose-500/20 text-rose-300 border border-rose-400/40"
                            : "bg-emerald-500/20 text-emerald-300 border border-emerald-400/40"
                        }`}
                      >
                        {audioSettings.muted ? "MUTED" : "LIVE"}
                      </button>
                    </div>

                    <div className="space-y-2 text-[10px] text-slate-200">
                      <label className="block">
                        <div className="mb-0.5 flex justify-between font-bold">
                          <span>Music</span>
                          <span className="text-amber-300">{Math.round(audioSettings.musicVol * 100)}%</span>
                        </div>
                        <input
                          type="range"
                          min={0}
                          max={100}
                          value={Math.round(audioSettings.musicVol * 100)}
                          onChange={(e) => soundEngine.updateSettings({ musicVol: Number(e.target.value) / 100 })}
                          className="h-1.5 w-full accent-amber-400"
                        />
                      </label>
                      <label className="block">
                        <div className="mb-0.5 flex justify-between font-bold">
                          <span>Ambience</span>
                          <span className="text-teal-300">{Math.round(audioSettings.ambienceVol * 100)}%</span>
                        </div>
                        <input
                          type="range"
                          min={0}
                          max={100}
                          value={Math.round(audioSettings.ambienceVol * 100)}
                          onChange={(e) => soundEngine.updateSettings({ ambienceVol: Number(e.target.value) / 100 })}
                          className="h-1.5 w-full accent-teal-400"
                        />
                      </label>
                      <label className="block">
                        <div className="mb-0.5 flex justify-between font-bold">
                          <span>Combat SFX</span>
                          <span className="text-sky-300">{Math.round(audioSettings.sfxVol * 100)}%</span>
                        </div>
                        <input
                          type="range"
                          min={0}
                          max={100}
                          value={Math.round(audioSettings.sfxVol * 100)}
                          onChange={(e) => soundEngine.updateSettings({ sfxVol: Number(e.target.value) / 100 })}
                          className="h-1.5 w-full accent-sky-400"
                        />
                      </label>
                    </div>
                  </div>
                )}
              </div>
            </div>

            {/* Toggleable Live Netcode Telemetry Pill (2P sessions only, zero React re-renders!) */}
            {(coopStatus.connected || coopStatus.role !== "solo" || hud.p2Active) && (
              <button
                type="button"
                data-testid="net-telemetry-pill"
                onClick={() => setTelemetryExpanded((v) => !v)}
                title="Toggle 2P Netcode Telemetry"
                className="flex items-center gap-1 rounded-full border border-emerald-400/35 bg-slate-950/75 px-2 py-0.5 font-mono text-[9px] font-bold tracking-tight text-emerald-300 backdrop-blur-md hover:border-emerald-300/70"
              >
                <Activity className="h-2.5 w-2.5 shrink-0 text-emerald-400" />
                {telemetryExpanded ? (
                  <span ref={telemetryTextRef} data-testid="net-telemetry-text">
                    60 FPS | 0 ms | 0.0 KB/s
                  </span>
                ) : (
                  <span>NET</span>
                )}
              </button>
            )}
          </div>
        </header>
      )}

      {/* 1v1 DUEL ROUND-END BANNER & MATCH VICTORY REMATCH OVERLAY */}
      {started && hud.pvpMode === "duel" && hud.duelState.phase === "round_end" && (
        <div className="pointer-events-none fixed left-1/2 top-1/3 z-30 -translate-x-1/2 -translate-y-1/2">
          <div className="rounded-2xl border border-amber-300/70 bg-slate-950/90 px-6 py-3 text-center shadow-2xl backdrop-blur-md">
            <div className="text-[10px] font-black tracking-widest text-amber-300 uppercase">
              Round {hud.duelState.round} Complete
            </div>
            <div className="mt-0.5 text-xl font-black text-white">
              PLAYER {hud.duelState.lastRoundWinner} WINS!
            </div>
            <div className="mt-1 font-mono text-xs font-bold text-slate-300">
              P1 {hud.duelState.p1Score} — {hud.duelState.p2Score} P2 • Next round starting...
            </div>
          </div>
        </div>
      )}

      {started && hud.pvpMode === "duel" && hud.duelState.phase === "match_over" && (
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-slate-950/65 p-4 backdrop-blur-sm">
          <div
            data-testid="duel-match-over"
            className="w-full max-w-sm rounded-2xl border border-amber-400/60 bg-slate-950/95 p-5 text-center shadow-2xl"
          >
            <div className="text-[10px] font-black tracking-widest text-rose-300 uppercase">
              Best-of-5 1v1 Duel Complete
            </div>
            <h2 className="mt-1 bg-gradient-to-r from-amber-200 via-yellow-300 to-orange-400 bg-clip-text text-2xl font-black text-transparent">
              PLAYER {hud.duelState.matchWinner} CHAMPION!
            </h2>
            <div className="mt-2 font-mono text-lg font-black text-white">
              P1 {hud.duelState.p1Score} — {hud.duelState.p2Score} P2
            </div>
            {!isGuest ? (
              <div className="mt-4 flex items-center justify-center gap-2.5">
                <button
                  type="button"
                  data-testid="btn-duel-rematch"
                  onClick={() => engineRef.current?.rematchDuel()}
                  className="flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-amber-400 to-orange-500 px-5 py-2 text-xs font-black text-slate-950 uppercase shadow-lg active:scale-95"
                >
                  <RotateCcw className="h-3.5 w-3.5" /> 1-Tap Rematch
                </button>
                <button
                  type="button"
                  onClick={() => engineRef.current?.setPvpMode("coop")}
                  className="rounded-xl border border-slate-600 bg-slate-800 px-4 py-2 text-xs font-bold text-slate-200 uppercase"
                >
                  Exit to Co-op
                </button>
              </div>
            ) : (
              <p className="mt-3 text-xs text-slate-400">Waiting for Host to start Rematch...</p>
            )}
          </div>
        </div>
      )}

      {/* DISCOVERY TOASTS (Cleanly positioned below top HUD with zero overlap) */}
      {started && hud.toasts.length > 0 && (
        <div className="pointer-events-none fixed left-1/2 top-[60px] z-30 flex -translate-x-1/2 flex-col items-center gap-1">
          {hud.toasts.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => {
                if (t.artifactId) {
                  setCodexTab("artifacts");
                  setCodexHighlight(t.artifactId);
                  setCodexOpen(true);
                } else if (t.loreId) {
                  setCodexTab("lore");
                  setCodexHighlight(t.loreId);
                  setCodexOpen(true);
                }
              }}
              className="pointer-events-auto flex items-center gap-2 rounded-xl border border-amber-300/70 bg-slate-950/90 px-3 py-1.5 text-left shadow-xl backdrop-blur-md"
            >
              {t.icon ? (
                <img src={t.icon} alt="" className="h-7 w-7 object-contain" />
              ) : (
                <Sparkles className="h-4 w-4 shrink-0 text-amber-300" />
              )}
              <div>
                <div className="text-[11px] font-black tracking-wide text-amber-200 uppercase">
                  {t.title}
                </div>
                <div className="text-[10px] text-slate-300">{t.subtitle}</div>
              </div>
            </button>
          ))}
        </div>
      )}

      {/* iOS Safari Add-to-Home-Screen Fullscreen Tip */}
      {showIosTip && started && (
        <div className="fixed bottom-2 left-1/2 z-40 flex -translate-x-1/2 items-center gap-2 rounded-full border border-amber-400/50 bg-slate-950/90 px-3 py-1 text-[10px] text-amber-100">
          <span>Tip: Tap Share → Add to Home Screen for true fullscreen!</span>
          <button
            type="button"
            onClick={() => setShowIosTip(false)}
            className="font-black text-amber-300"
          >
            ✕
          </button>
        </div>
      )}

      {/* MULTI-TOUCH MOBILE CONTROLS */}
      {started && !mapOpen && !codexOpen && !coopOpen && (
        <TouchControls
          inputRef={touchInputRef}
          interactHint={localHint}
          gourdCharges={hud.p1Gourds}
          hasGrapple={hud.unlockedRelics.includes("grapple") || hud.pvpMode === "duel"}
          hasSlam={hud.unlockedRelics.includes("slam")}
          onUnlockAudio={unlockAudio}
        />
      )}

      {/* TITLE / QUICK-LAUNCH OVERLAY */}
      {!started && (
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-slate-950/65 p-4 backdrop-blur-[3px]">
          <div className="w-full max-w-xl rounded-2xl border border-amber-400/50 bg-slate-950/90 p-5 text-center shadow-2xl">
            <div className="inline-flex items-center gap-1.5 rounded-full border border-amber-400/40 bg-amber-500/15 px-3 py-0.5 text-[10px] font-black tracking-widest text-amber-300 uppercase">
              <Sparkles className="h-3 w-3" /> 2-Player Cross-Phone Metroidvania &amp; 1v1 Duel
            </div>
            <h1 className="mt-2 bg-gradient-to-r from-amber-200 via-yellow-400 to-orange-400 bg-clip-text text-3xl font-black tracking-tight text-transparent sm:text-4xl">
              SUN &amp; STONE: ODYSSEY
            </h1>
            <p className="mt-1.5 text-xs text-slate-300">
              Fluid Silksong acrobatics, Tactical Slides &amp; Dead Cells combat across Tenochtitlan, Tikal, Great Zimbabwe, Meroë, Benin &amp; Lalibela.
            </p>

            <div className="mt-4 flex flex-wrap items-center justify-center gap-2.5">
              <button
                type="button"
                data-testid="btn-play-solo"
                onClick={() => {
                  unlockAudio();
                  setStarted(true);
                }}
                className="rounded-xl bg-gradient-to-r from-amber-400 to-orange-500 px-6 py-2.5 text-xs font-black tracking-wider text-slate-950 uppercase shadow-lg active:scale-95"
              >
                Start Expedition
              </button>
              <button
                type="button"
                data-testid="btn-title-host-qr"
                onClick={async () => {
                  await handleHostCoop();
                  setCoopOpen(true);
                }}
                className="flex items-center gap-1.5 rounded-xl border border-sky-400/60 bg-sky-500/20 px-4 py-2.5 text-xs font-black tracking-wider text-sky-200 uppercase active:scale-95"
              >
                <QrCode className="h-4 w-4" /> Host 2P Co-op / Duel (QR)
              </button>
            </div>

            <div className="mx-auto mt-3 flex max-w-xs items-center gap-1.5">
              <input
                type="text"
                value={quickJoinCode}
                onChange={(e) => setQuickJoinCode(e.target.value.toUpperCase())}
                placeholder="Join Room Code (SUN-XXXX)"
                className="w-full rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 font-mono text-[11px] font-bold tracking-wider text-white uppercase focus:border-sky-400 focus:outline-none"
              />
              <button
                type="button"
                onClick={() => {
                  if (quickJoinCode.trim()) handleJoinCoop(quickJoinCode.trim());
                }}
                className="shrink-0 rounded-lg bg-slate-800 px-3 py-1.5 text-[11px] font-extrabold text-sky-300 hover:bg-slate-700"
              >
                Join
              </button>
            </div>

            <div className="mt-3 text-[10px] text-slate-400">
              Touch or Keyboard: <span className="text-amber-200">WASD</span> Move •{" "}
              <span className="text-amber-200">S+Shift</span> Slide •{" "}
              <span className="text-amber-200">Space</span> Jump •{" "}
              <span className="text-amber-200">J</span> Strike/Up/Pogo •{" "}
              <span className="text-amber-200">K</span> Bow/Parry •{" "}
              <span className="text-amber-200">E</span> Interact
            </div>
          </div>
        </div>
      )}

      {/* MODALS */}
      <CoopModal
        open={coopOpen}
        onClose={() => setCoopOpen(false)}
        coopStatus={coopStatus}
        pvpMode={hud.pvpMode}
        duelBiome={hud.duelState.arenaBiome}
        onSelectMode={(mode: PvpMode, arenaBiome?: BiomeId) => {
          engineRef.current?.setPvpMode(mode, arenaBiome);
        }}
        onHost={handleHostCoop}
        onJoin={handleJoinCoop}
        onDisconnect={() => {
          coopRef.current?.disconnect();
          engineRef.current?.setPlayer2Active(false);
          if (engineRef.current) engineRef.current.isGuestMode = false;
        }}
        onExportSave={() =>
          engineRef.current ? exportSaveCode(engineRef.current.progress) : ""
        }
        onImportSave={(code) => {
          const parsed = importSaveCode(code);
          if (!parsed || !engineRef.current) return false;
          engineRef.current.progress = parsed;
          engineRef.current.syncPlayerStatsFromArtifacts();
          engineRef.current.loadRoom(parsed.currentRoomId, 180, 14 * 40, false);
          return true;
        }}
      />

      <WorldMapOverlay
        open={mapOpen}
        onClose={() => setMapOpen(false)}
        currentRoomId={hud.roomId}
        discoveredRooms={hud.discoveredRooms}
        collectedArtifacts={hud.collectedArtifacts}
        defeatedBosses={hud.defeatedBosses}
        onFastTravel={(rid) => {
          if (!isGuest) engineRef.current?.fastTravelToRoom(rid);
        }}
      />

      <CodexModal
        open={codexOpen}
        onClose={() => setCodexOpen(false)}
        collectedArtifacts={hud.collectedArtifacts}
        equippedArtifacts={hud.equippedArtifacts}
        discoveredLore={hud.discoveredLore}
        initialTab={codexTab}
        highlightId={codexHighlight}
        onToggleEquipArtifact={(aid) => engineRef.current?.toggleEquipArtifact(aid)}
      />
    </main>
  );
}

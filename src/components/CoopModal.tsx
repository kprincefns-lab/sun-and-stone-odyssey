"use client";

import React, { useState } from "react";
import { QRCodeSVG } from "qrcode.react";
import { Check, Copy, Download, QrCode, Swords, Upload, Users, Wifi, X } from "lucide-react";
import { BIOMES, type BiomeId } from "@/data/worldMap";
import type { PvpMode } from "@/engine/types";
import type { CoopStatus } from "@/net/coopManager";

interface Props {
  open: boolean;
  onClose: () => void;
  coopStatus: CoopStatus;
  pvpMode: PvpMode;
  duelBiome: BiomeId;
  onSelectMode: (mode: PvpMode, arenaBiome?: BiomeId) => void;
  onHost: () => Promise<void>;
  onJoin: (code: string) => Promise<void>;
  onDisconnect: () => void;
  onExportSave: () => string;
  onImportSave: (code: string) => boolean;
}

const MODE_OPTIONS: Array<{ id: PvpMode; label: string; desc: string; color: string }> = [
  {
    id: "coop",
    label: "CO-OP",
    desc: "Explore & fight bosses together. Partner revives enabled, no friendly fire.",
    color: "border-emerald-400 bg-emerald-500/20 text-emerald-200",
  },
  {
    id: "sparring",
    label: "SPARRING PvP",
    desc: "Open-world FFA! Full PvP damage, Blade Clashes & parrying across all biomes.",
    color: "border-amber-400 bg-amber-500/20 text-amber-200",
  },
  {
    id: "duel",
    label: "1v1 DUEL (Bo5)",
    desc: "Best-of-5 arena match with symmetrical ledges, grapple rings & flanking slide tunnel!",
    color: "border-rose-400 bg-rose-500/20 text-rose-200",
  },
];

const BIOME_LIST: BiomeId[] = ["tenochtitlan", "tikal", "zimbabwe", "meroe", "benin", "lalibela"];

export function CoopModal({
  open,
  onClose,
  coopStatus,
  pvpMode,
  duelBiome,
  onSelectMode,
  onHost,
  onJoin,
  onDisconnect,
  onExportSave,
  onImportSave,
}: Props) {
  const [joinInput, setJoinInput] = useState("");
  const [copied, setCopied] = useState(false);
  const [saveTab, setSaveTab] = useState(false);
  const [saveCode, setSaveCode] = useState("");
  const [saveMsg, setSaveMsg] = useState("");

  if (!open) return null;

  const isGuest = coopStatus.role === "guest";
  const origin =
    typeof window !== "undefined" ? window.location.origin : "https://sun-and-stone.vercel.app";
  const joinUrl = coopStatus.roomCode ? `${origin}/?join=${coopStatus.roomCode}` : "";

  const copyLink = async () => {
    if (!joinUrl) return;
    try {
      await navigator.clipboard.writeText(joinUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {}
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 p-3 backdrop-blur-md">
      <div
        data-testid="coop-modal"
        className="relative flex max-h-[92dvh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-amber-400/40 bg-slate-900/95 text-slate-100 shadow-2xl"
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-700/80 bg-slate-950/70 px-4 py-2.5">
          <div className="flex items-center gap-2">
            <Users className="h-5 w-5 text-amber-400" />
            <h2 className="text-sm font-black tracking-wide text-amber-200 uppercase">
              2-Player Co-op, PvP &amp; 1v1 Duel
            </h2>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                setSaveTab(!saveTab);
                setSaveMsg("");
              }}
              className="rounded-lg border border-slate-600 bg-slate-800 px-2.5 py-1 text-[11px] font-bold text-slate-200 hover:border-amber-400"
            >
              {saveTab ? "QR Lobby" : "Save Code"}
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close Co-op modal"
              className="rounded-lg bg-slate-800 p-1.5 text-slate-300 hover:bg-slate-700"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="overflow-y-auto p-3.5">
          {!saveTab ? (
            <div className="space-y-3">
              {/* 3 Selectable Multiplayer Modes (Host controls live!) */}
              <div className="rounded-xl border border-slate-700/80 bg-slate-950/70 p-2.5">
                <div className="mb-1.5 flex items-center justify-between">
                  <span className="flex items-center gap-1.5 text-[10px] font-black tracking-wider text-amber-300 uppercase">
                    <Swords className="h-3.5 w-3.5" /> Match Mode {isGuest ? "(Host Controlled)" : "(Live Toggle)"}
                  </span>
                  <span className="text-[10px] font-bold text-slate-400">
                    Blade Clash • PvP Parry • Head-Pogo
                  </span>
                </div>
                <div className="grid grid-cols-3 gap-2">
                  {MODE_OPTIONS.map((opt) => {
                    const active = pvpMode === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        disabled={isGuest}
                        data-testid={`btn-mode-${opt.id}`}
                        onClick={() => onSelectMode(opt.id, duelBiome)}
                        className={`rounded-lg border p-2 text-left transition ${
                          active
                            ? opt.color
                            : "border-slate-700 bg-slate-900/80 text-slate-300 hover:border-slate-500"
                        } ${isGuest ? "cursor-not-allowed opacity-75" : ""}`}
                      >
                        <div className="text-[11px] font-black uppercase">{opt.label}</div>
                        <div className="mt-0.5 text-[9px] leading-tight opacity-85">{opt.desc}</div>
                      </button>
                    );
                  })}
                </div>

                {/* 6-Biome Arena Selector for 1v1 DUEL */}
                {pvpMode === "duel" && (
                  <div className="mt-2 border-t border-slate-800 pt-2">
                    <div className="mb-1 text-[9px] font-extrabold tracking-wider text-rose-300 uppercase">
                      Select 1v1 Duel Arena Aesthetic:
                    </div>
                    <div className="grid grid-cols-3 gap-1.5 sm:grid-cols-6">
                      {BIOME_LIST.map((bId) => {
                        const b = BIOMES[bId];
                        const sel = duelBiome === bId;
                        return (
                          <button
                            key={bId}
                            type="button"
                            disabled={isGuest}
                            title={b.name}
                            data-testid={`btn-duel-biome-${bId}`}
                            onClick={() => onSelectMode("duel", bId)}
                            className={`rounded-md border px-1.5 py-1 text-[9px] font-extrabold uppercase ${
                              sel
                                ? "border-amber-300 bg-amber-500/25 text-amber-100"
                                : "border-slate-700 bg-slate-900 text-slate-400 hover:border-slate-500"
                            }`}
                          >
                            {bId === "tenochtitlan"
                              ? "Aztec"
                              : bId === "tikal"
                                ? "Tikal"
                                : bId === "zimbabwe"
                                  ? "Zimbabwe"
                                  : bId === "meroe"
                                    ? "Meroë"
                                    : bId === "benin"
                                      ? "Benin"
                                      : "Lalibela"}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                {/* LEFT: Host Co-op & QR Code */}
                <div className="flex flex-col items-center justify-between rounded-xl border border-amber-400/30 bg-slate-950/60 p-3 text-center">
                  <div className="mb-1.5 flex items-center gap-1.5 text-xs font-extrabold text-amber-300 uppercase">
                    <QrCode className="h-4 w-4" /> Host Live World (P1)
                  </div>

                  {coopStatus.role === "host" && coopStatus.roomCode ? (
                    <>
                      <div className="rounded-xl bg-white p-2 shadow-lg">
                        <QRCodeSVG value={joinUrl} size={110} level="M" />
                      </div>
                      <div className="mt-1.5 flex items-center gap-2">
                        <span
                          data-testid="coop-room-code"
                          className="rounded-lg border border-amber-400/50 bg-amber-500/15 px-3 py-1 font-mono text-sm font-black tracking-widest text-amber-200"
                        >
                          {coopStatus.roomCode}
                        </span>
                        <button
                          type="button"
                          onClick={copyLink}
                          className="flex items-center gap-1 rounded-lg bg-slate-800 px-2.5 py-1 text-[11px] font-bold text-slate-100 hover:bg-slate-700"
                        >
                          {copied ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
                          {copied ? "Copied" : "Link"}
                        </button>
                      </div>
                      <p
                        data-testid="coop-join-url"
                        className="mt-1 max-w-full truncate font-mono text-[9px] text-slate-400"
                      >
                        {joinUrl}
                      </p>
                      <button
                        type="button"
                        onClick={onDisconnect}
                        className="mt-1.5 rounded-lg border border-rose-500/50 bg-rose-950/50 px-3 py-1 text-[10px] font-bold text-rose-200"
                      >
                        Stop Hosting
                      </button>
                    </>
                  ) : (
                    <div className="my-3 flex flex-col items-center gap-2.5">
                      <p className="text-xs text-slate-300">
                        Generate a scannable QR code so Player 2 joins your Co-op world, Sparring match, or 1v1 Duel.
                      </p>
                      <button
                        type="button"
                        data-testid="btn-host-coop"
                        onClick={onHost}
                        className="rounded-xl bg-gradient-to-r from-amber-500 to-orange-600 px-5 py-2 text-xs font-black tracking-wider text-slate-950 uppercase shadow-lg active:scale-95"
                      >
                        Host 2P Session &amp; QR
                      </button>
                    </div>
                  )}
                </div>

                {/* RIGHT: Join Room + Status */}
                <div className="flex flex-col justify-between rounded-xl border border-sky-400/30 bg-slate-950/60 p-3">
                  <div>
                    <div className="mb-1.5 flex items-center gap-1.5 text-xs font-extrabold text-sky-300 uppercase">
                      <Wifi className="h-4 w-4" /> Join Partner (P2)
                    </div>
                    <p className="mb-2 text-xs text-slate-300">
                      Scan Player 1&apos;s QR code with your phone camera, or enter their Room Code below:
                    </p>
                    <div className="flex gap-2">
                      <input
                        type="text"
                        value={joinInput}
                        onChange={(e) => setJoinInput(e.target.value.toUpperCase())}
                        placeholder="SUN-XXXX"
                        className="w-full rounded-lg border border-slate-600 bg-slate-900 px-3 py-1.5 font-mono text-sm font-bold tracking-widest text-white uppercase focus:border-sky-400 focus:outline-none"
                      />
                      <button
                        type="button"
                        data-testid="btn-join-code"
                        onClick={() => {
                          if (joinInput.trim()) onJoin(joinInput.trim());
                        }}
                        className="shrink-0 rounded-lg bg-sky-500 px-4 py-1.5 text-xs font-black text-slate-950 uppercase hover:bg-sky-400"
                      >
                        Join
                      </button>
                    </div>
                  </div>

                  {/* Live Sync Status Card */}
                  <div className="mt-2.5 rounded-lg border border-slate-700 bg-slate-900/90 p-2">
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="font-bold text-slate-400 uppercase">Status</span>
                      <span
                        className={`font-extrabold ${
                          coopStatus.connected ? "text-emerald-400" : "text-amber-300"
                        }`}
                      >
                        {coopStatus.statusText}
                      </span>
                    </div>
                    <div className="mt-1 text-[9px] leading-relaxed text-slate-400">
                      <strong className="text-amber-200">PvP &amp; Slide Tech:</strong> Hold{" "}
                      <span className="text-sky-300">Down + Dash</span> to Slide under arrows &amp; stone tunnels •{" "}
                      <span className="text-amber-300">Strike</span> mid-slide to Launch • Simultaneous swings trigger{" "}
                      <span className="text-white">Blade Clash</span>!
                    </div>
                  </div>
                </div>
              </div>
            </div>
          ) : (
            <div className="space-y-3">
              <p className="text-xs text-slate-300">
                Export your discovered biomes, relics, and Historical Codex as a portable Save Code, or import one from another phone.
              </p>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => {
                    const code = onExportSave();
                    setSaveCode(code);
                    setSaveMsg("Save code exported below!");
                  }}
                  className="flex items-center gap-1.5 rounded-lg bg-amber-500 px-3 py-1.5 text-xs font-black text-slate-950"
                >
                  <Download className="h-3.5 w-3.5" /> Export Save
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const ok = onImportSave(saveCode);
                    setSaveMsg(ok ? "Save imported & restored!" : "Invalid save code.");
                  }}
                  className="flex items-center gap-1.5 rounded-lg bg-emerald-500 px-3 py-1.5 text-xs font-black text-slate-950"
                >
                  <Upload className="h-3.5 w-3.5" /> Import Save
                </button>
              </div>
              <textarea
                rows={4}
                value={saveCode}
                onChange={(e) => setSaveCode(e.target.value)}
                placeholder="Paste exported save code here..."
                className="w-full rounded-lg border border-slate-700 bg-slate-950 p-2 font-mono text-[11px] text-amber-100"
              />
              {saveMsg && <p className="text-xs font-bold text-emerald-300">{saveMsg}</p>}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

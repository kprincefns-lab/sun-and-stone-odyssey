"use client";

import React, { useState } from "react";
import { QRCodeSVG } from "qrcode.react";
import { Check, Copy, Download, QrCode, Upload, Users, Wifi, X } from "lucide-react";
import type { CoopStatus } from "@/net/coopManager";

interface Props {
  open: boolean;
  onClose: () => void;
  coopStatus: CoopStatus;
  onHost: () => Promise<void>;
  onJoin: (code: string) => Promise<void>;
  onDisconnect: () => void;
  onExportSave: () => string;
  onImportSave: (code: string) => boolean;
}

export function CoopModal({
  open,
  onClose,
  coopStatus,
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
              2-Player Cross-Phone Co-op & Save Sync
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
              {saveTab ? "QR Co-op" : "Save Code"}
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
        <div className="overflow-y-auto p-4">
          {!saveTab ? (
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              {/* LEFT: Host Co-op & QR Code */}
              <div className="flex flex-col items-center justify-between rounded-xl border border-amber-400/30 bg-slate-950/60 p-3.5 text-center">
                <div className="mb-2 flex items-center gap-1.5 text-xs font-extrabold text-amber-300 uppercase">
                  <QrCode className="h-4 w-4" /> Host Live World (P1)
                </div>

                {coopStatus.role === "host" && coopStatus.roomCode ? (
                  <>
                    <div className="rounded-xl bg-white p-2.5 shadow-lg">
                      <QRCodeSVG value={joinUrl} size={126} level="M" />
                    </div>
                    <div className="mt-2 flex items-center gap-2">
                      <span
                        data-testid="coop-room-code"
                        className="rounded-lg border border-amber-400/50 bg-amber-500/15 px-3 py-1 font-mono text-base font-black tracking-widest text-amber-200"
                      >
                        {coopStatus.roomCode}
                      </span>
                      <button
                        type="button"
                        onClick={copyLink}
                        className="flex items-center gap-1 rounded-lg bg-slate-800 px-2.5 py-1.5 text-[11px] font-bold text-slate-100 hover:bg-slate-700"
                      >
                        {copied ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
                        {copied ? "Copied" : "Link"}
                      </button>
                    </div>
                    <p
                      data-testid="coop-join-url"
                      className="mt-1 max-w-full truncate font-mono text-[10px] text-slate-400"
                    >
                      {joinUrl}
                    </p>
                    <button
                      type="button"
                      onClick={onDisconnect}
                      className="mt-2 rounded-lg border border-rose-500/50 bg-rose-950/50 px-3 py-1 text-[11px] font-bold text-rose-200"
                    >
                      Stop Hosting
                    </button>
                  </>
                ) : (
                  <div className="my-4 flex flex-col items-center gap-3">
                    <p className="text-xs text-slate-300">
                      Generate a scannable QR code so Player 2 drops straight beside you in Tenochtitlan or any biome.
                    </p>
                    <button
                      type="button"
                      data-testid="btn-host-coop"
                      onClick={onHost}
                      className="rounded-xl bg-gradient-to-r from-amber-500 to-orange-600 px-5 py-2.5 text-xs font-black tracking-wider text-slate-950 uppercase shadow-lg active:scale-95"
                    >
                      Host 2P Co-op & Generate QR
                    </button>
                  </div>
                )}
              </div>

              {/* RIGHT: Join Room + Status */}
              <div className="flex flex-col justify-between rounded-xl border border-sky-400/30 bg-slate-950/60 p-3.5">
                <div>
                  <div className="mb-2 flex items-center gap-1.5 text-xs font-extrabold text-sky-300 uppercase">
                    <Wifi className="h-4 w-4" /> Join Partner (P2)
                  </div>
                  <p className="mb-2.5 text-xs text-slate-300">
                    Scan Player 1&apos;s QR code with your phone camera, or enter their Room Code below:
                  </p>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={joinInput}
                      onChange={(e) => setJoinInput(e.target.value.toUpperCase())}
                      placeholder="SUN-XXXX"
                      className="w-full rounded-lg border border-slate-600 bg-slate-900 px-3 py-2 font-mono text-sm font-bold tracking-widest text-white uppercase focus:border-sky-400 focus:outline-none"
                    />
                    <button
                      type="button"
                      data-testid="btn-join-code"
                      onClick={() => {
                        if (joinInput.trim()) onJoin(joinInput.trim());
                      }}
                      className="shrink-0 rounded-lg bg-sky-500 px-4 py-2 text-xs font-black text-slate-950 uppercase hover:bg-sky-400"
                    >
                      Join
                    </button>
                  </div>
                </div>

                {/* Live Sync Status Card */}
                <div className="mt-3 rounded-lg border border-slate-700 bg-slate-900/90 p-2.5">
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
                  <div className="mt-1.5 text-[10px] leading-relaxed text-slate-400">
                    <strong className="text-amber-200">Co-op Perks:</strong> Partner Revive (hold Use), Weapon Drop &amp; Trade, Warp to Partner, and Elemental Synergies (<em>Venom+Shock = Storm Detonation</em>, <em>Bleed+Solar = Crimson Flare</em>).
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

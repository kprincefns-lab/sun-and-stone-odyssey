"use client";

import React, { useState } from "react";
import { BookOpen, CheckCircle2, Lock, Shield, Sparkles, Sword, X } from "lucide-react";
import { ARTIFACTS, LORE_TABLETS } from "@/data/artifactsLore";
import { AFFIX_META, RARITY_COLORS, WEAPONS } from "@/data/weapons";

interface Props {
  open: boolean;
  onClose: () => void;
  collectedArtifacts: string[];
  equippedArtifacts: string[];
  discoveredLore: string[];
  initialTab?: "artifacts" | "lore" | "weapons";
  highlightId?: string | null;
  onToggleEquipArtifact: (artifactId: string) => void;
}

export function CodexModal({
  open,
  onClose,
  collectedArtifacts,
  equippedArtifacts,
  discoveredLore,
  initialTab = "artifacts",
  highlightId = null,
  onToggleEquipArtifact,
}: Props) {
  const [tab, setTab] = useState<"artifacts" | "lore" | "weapons">(initialTab);
  const [selectedArtifactId, setSelectedArtifactId] = useState<string>(
    highlightId && ARTIFACTS.some((a) => a.id === highlightId)
      ? highlightId
      : collectedArtifacts[0] ?? ARTIFACTS[0].id
  );
  const [selectedLoreId, setSelectedLoreId] = useState<string>(
    highlightId && LORE_TABLETS.some((l) => l.id === highlightId)
      ? highlightId
      : discoveredLore[0] ?? LORE_TABLETS[0].id
  );

  if (!open) return null;

  const selArt = ARTIFACTS.find((a) => a.id === selectedArtifactId) ?? ARTIFACTS[0];
  const selArtUnlocked = collectedArtifacts.includes(selArt.id);
  const selArtEquipped = equippedArtifacts.includes(selArt.id);

  const selLore = LORE_TABLETS.find((l) => l.id === selectedLoreId) ?? LORE_TABLETS[0];
  const selLoreUnlocked = discoveredLore.includes(selLore.id);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/85 p-3 backdrop-blur-md">
      <div
        data-testid="codex-modal"
        className="flex h-[90dvh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl border border-amber-400/45 bg-slate-900/95 text-slate-100 shadow-2xl"
      >
        {/* Top Bar */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-700 bg-slate-950/80 px-4 py-2.5">
          <div className="flex items-center gap-2">
            <BookOpen className="h-5 w-5 text-amber-400" />
            <h2 className="text-sm font-black tracking-wide text-amber-200 uppercase">
              Codex of Real Artifacts &amp; Ancient Lore
            </h2>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setTab("artifacts")}
              className={`rounded-lg px-2.5 py-1 text-[11px] font-extrabold uppercase ${
                tab === "artifacts"
                  ? "bg-amber-400 text-slate-950"
                  : "bg-slate-800 text-slate-300 hover:bg-slate-700"
              }`}
            >
              Artifacts ({collectedArtifacts.length}/{ARTIFACTS.length})
            </button>
            <button
              type="button"
              onClick={() => setTab("lore")}
              className={`rounded-lg px-2.5 py-1 text-[11px] font-extrabold uppercase ${
                tab === "lore"
                  ? "bg-teal-400 text-slate-950"
                  : "bg-slate-800 text-slate-300 hover:bg-slate-700"
              }`}
            >
              Lore ({discoveredLore.length}/{LORE_TABLETS.length})
            </button>
            <button
              type="button"
              onClick={() => setTab("weapons")}
              className={`rounded-lg px-2.5 py-1 text-[11px] font-extrabold uppercase ${
                tab === "weapons"
                  ? "bg-rose-400 text-slate-950"
                  : "bg-slate-800 text-slate-300 hover:bg-slate-700"
              }`}
            >
              Arsenal ({Object.keys(WEAPONS).length})
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close Codex"
              className="ml-1 rounded-lg bg-slate-800 p-1.5 text-slate-300 hover:bg-slate-700"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Content */}
        <div className="min-h-0 flex-1 overflow-y-auto p-3.5">
          {tab === "artifacts" && (
            <div className="grid h-full grid-cols-1 gap-3 sm:grid-cols-12">
              {/* Left List + 3 Equipped Slots */}
              <div className="flex flex-col gap-2 sm:col-span-5">
                <div className="rounded-xl border border-amber-400/30 bg-slate-950/75 p-2">
                  <div className="mb-1.5 flex items-center justify-between text-[10px] font-extrabold text-amber-300 uppercase">
                    <span>Equipped Artifact Slots</span>
                    <span>{equippedArtifacts.length} / 3 Active</span>
                  </div>
                  <div className="grid grid-cols-3 gap-1.5">
                    {[0, 1, 2].map((slotIdx) => {
                      const aid = equippedArtifacts[slotIdx];
                      const art = ARTIFACTS.find((a) => a.id === aid);
                      return (
                        <div
                          key={slotIdx}
                          className="flex h-12 items-center justify-center rounded-lg border border-amber-400/30 bg-slate-900/90 p-1"
                        >
                          {art ? (
                            <img
                              src={art.icon}
                              alt={art.name}
                              className="h-9 w-9 object-contain"
                            />
                          ) : (
                            <span className="text-[9px] font-bold text-slate-500">EMPTY</span>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>

                <div className="grid grid-cols-3 gap-1.5">
                  {ARTIFACTS.map((a) => {
                    const unlocked = collectedArtifacts.includes(a.id);
                    const equipped = equippedArtifacts.includes(a.id);
                    const active = a.id === selArt.id;
                    return (
                      <button
                        key={a.id}
                        type="button"
                        onClick={() => setSelectedArtifactId(a.id)}
                        className={`relative flex flex-col items-center rounded-xl border p-1.5 text-center transition ${
                          active
                            ? "border-amber-300 bg-amber-500/20"
                            : unlocked
                            ? "border-slate-700 bg-slate-800/70 hover:border-amber-400/60"
                            : "border-slate-800 bg-slate-950/60 opacity-60"
                        }`}
                      >
                        <img
                          src={a.icon}
                          alt={a.name}
                          className={`h-10 w-10 object-contain ${unlocked ? "" : "brightness-0 opacity-40"}`}
                        />
                        <span className="mt-1 line-clamp-1 text-[9px] font-bold text-slate-200">
                          {unlocked ? a.name.split(" (")[0] : "Undiscovered"}
                        </span>
                        {equipped && (
                          <CheckCircle2 className="absolute right-1 top-1 h-3.5 w-3.5 text-emerald-400" />
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Right Detail Panel */}
              <div className="flex flex-col justify-between rounded-xl border border-slate-700 bg-slate-950/80 p-3.5 sm:col-span-7">
                <div className="space-y-3">
                  <div className="flex items-start gap-3">
                    <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-xl border border-amber-400/40 bg-slate-900 p-1.5">
                      <img
                        src={selArt.icon}
                        alt={selArt.name}
                        className={`h-13 w-13 object-contain ${selArtUnlocked ? "" : "brightness-0 opacity-40"}`}
                      />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="text-[10px] font-extrabold text-amber-400 uppercase">
                        {selArt.civilization} • {selArt.era}
                      </div>
                      <h3 className="text-base font-black text-white">
                        {selArtUnlocked ? selArt.name : "Hidden Artifact"}
                      </h3>
                      <div className="mt-1 inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-2.5 py-0.5 text-[11px] font-bold text-emerald-300">
                        <Sparkles className="h-3 w-3" /> {selArt.perkLabel}
                      </div>
                    </div>
                  </div>

                  {selArtUnlocked ? (
                    <>
                      <div className="rounded-xl border border-amber-400/30 bg-amber-950/20 p-2.5">
                        <div className="mb-1 text-[10px] font-black tracking-wider text-amber-300 uppercase">
                          Real Historical Fact
                        </div>
                        <p className="text-xs leading-relaxed text-slate-200">{selArt.realFact}</p>
                      </div>

                      <div className="rounded-xl border border-violet-400/30 bg-violet-950/20 p-2.5">
                        <div className="mb-1 text-[10px] font-black tracking-wider text-violet-300 uppercase">
                          Mythological Lore
                        </div>
                        <p className="text-xs italic leading-relaxed text-violet-100">
                          &ldquo;{selArt.mythLore}&rdquo;
                        </p>
                      </div>
                    </>
                  ) : (
                    <div className="flex flex-col items-center justify-center rounded-xl border border-slate-800 bg-slate-900/60 py-8 text-center">
                      <Lock className="mb-2 h-6 w-6 text-slate-500" />
                      <p className="text-xs font-bold text-slate-400">
                        Explore hidden chambers &amp; breakable walls in {selArt.civilization} to recover this artifact.
                      </p>
                    </div>
                  )}
                </div>

                {selArtUnlocked && (
                  <button
                    type="button"
                    onClick={() => onToggleEquipArtifact(selArt.id)}
                    className={`mt-3 w-full rounded-xl py-2 text-xs font-black tracking-wider uppercase transition ${
                      selArtEquipped
                        ? "border border-rose-400/60 bg-rose-950/60 text-rose-200"
                        : "bg-gradient-to-r from-amber-400 to-orange-500 text-slate-950"
                    }`}
                  >
                    {selArtEquipped ? "Unequip from Artifact Slot" : "Equip in Active Artifact Slot"}
                  </button>
                )}
              </div>
            </div>
          )}

          {tab === "lore" && (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-12">
              <div className="max-h-72 space-y-1.5 overflow-y-auto pr-1 sm:col-span-5">
                {LORE_TABLETS.map((lt, idx) => {
                  const unlocked = discoveredLore.includes(lt.id);
                  return (
                    <button
                      key={lt.id}
                      type="button"
                      onClick={() => setSelectedLoreId(lt.id)}
                      className={`flex w-full items-center justify-between rounded-lg border px-2.5 py-2 text-left text-xs ${
                        lt.id === selLore.id
                          ? "border-teal-300 bg-teal-500/20 text-white"
                          : unlocked
                          ? "border-slate-700 bg-slate-800/70 text-slate-200"
                          : "border-slate-800 bg-slate-950/60 text-slate-500"
                      }`}
                    >
                      <span className="truncate font-bold">
                        {idx + 1}. {unlocked ? lt.title : "Uncharted Stone Stele"}
                      </span>
                      {!unlocked && <Lock className="h-3.5 w-3.5 shrink-0" />}
                    </button>
                  );
                })}
              </div>

              <div className="space-y-3 rounded-xl border border-slate-700 bg-slate-950/80 p-3.5 sm:col-span-7">
                <div className="text-[10px] font-extrabold text-teal-400 uppercase">
                  {selLore.civilization}
                </div>
                <h3 className="text-base font-black text-white">
                  {selLoreUnlocked ? selLore.title : "Carved Stone Inscription (Locked)"}
                </h3>
                {selLoreUnlocked ? (
                  <>
                    <div className="rounded-xl border border-amber-400/30 bg-amber-950/20 p-2.5">
                      <div className="mb-1 text-[10px] font-black tracking-wider text-amber-300 uppercase">
                        Real Historical Fact
                      </div>
                      <p className="text-xs leading-relaxed text-slate-200">{selLore.realFact}</p>
                    </div>
                    <div className="rounded-xl border border-teal-400/30 bg-teal-950/20 p-2.5">
                      <div className="mb-1 text-[10px] font-black tracking-wider text-teal-300 uppercase">
                        Mythological Lore
                      </div>
                      <p className="text-xs italic leading-relaxed text-teal-100">
                        &ldquo;{selLore.mythLore}&rdquo;
                      </p>
                    </div>
                  </>
                ) : (
                  <p className="text-xs text-slate-400">
                    Inspect glowing turquoise stone tablets across the 6 civilizations to transcribe their inscriptions.
                  </p>
                )}
              </div>
            </div>
          )}

          {tab === "weapons" && (
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              {Object.values(WEAPONS).map((w) => {
                const affix = AFFIX_META[w.affix];
                return (
                  <div
                    key={w.id}
                    className="rounded-xl border border-slate-700 bg-slate-950/80 p-3"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5">
                        {w.slot === "primary" ? (
                          <Sword className="h-4 w-4 text-amber-400" />
                        ) : (
                          <Shield className="h-4 w-4 text-sky-400" />
                        )}
                        <span className="text-xs font-black text-white">{w.name}</span>
                      </div>
                      <span
                        className="rounded px-1.5 py-0.5 text-[9px] font-black uppercase"
                        style={{
                          backgroundColor: `${RARITY_COLORS[w.rarity]}22`,
                          color: RARITY_COLORS[w.rarity],
                        }}
                      >
                        {w.rarity}
                      </span>
                    </div>
                    <div className="mt-1 flex items-center gap-2 text-[10px] font-bold text-slate-400">
                      <span>{w.origin}</span>
                      <span>•</span>
                      <span>DMG {w.damage}</span>
                      <span>•</span>
                      <span style={{ color: affix.color }}>{affix.label}</span>
                    </div>
                    <p className="mt-1.5 text-[11px] text-slate-300">{w.description}</p>
                    <p className="mt-1 text-[10px] italic text-amber-200/75">{w.historicalNote}</p>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

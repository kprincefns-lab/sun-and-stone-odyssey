"use client";

import React from "react";
import { Compass, MapPin, Skull, Sparkles, X } from "lucide-react";
import { BIOMES, ROOM_LIST, type BiomeId } from "@/data/worldMap";

interface Props {
  open: boolean;
  onClose: () => void;
  currentRoomId: string;
  discoveredRooms: string[];
  collectedArtifacts: string[];
  defeatedBosses: string[];
  onFastTravel: (roomId: string) => void;
}

export function WorldMapOverlay({
  open,
  onClose,
  currentRoomId,
  discoveredRooms,
  collectedArtifacts,
  defeatedBosses,
  onFastTravel,
}: Props) {
  if (!open) return null;

  const gridCols = 8;
  const gridRows = 3;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/85 p-3 backdrop-blur-md">
      <div
        data-testid="world-map-modal"
        className="flex max-h-[92dvh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border border-amber-400/40 bg-slate-900/95 text-slate-100 shadow-2xl"
      >
        <div className="flex items-center justify-between border-b border-slate-700 bg-slate-950/80 px-4 py-2.5">
          <div className="flex items-center gap-2">
            <Compass className="h-5 w-5 text-amber-400" />
            <div>
              <h2 className="text-sm font-black tracking-wide text-amber-200 uppercase">
                Interconnected Atlas of Sun &amp; Stone
              </h2>
              <p className="text-[10px] text-slate-400">
                {discoveredRooms.length} / {ROOM_LIST.length} Chambers Discovered • Tap any discovered room to Warp via Solar Ley-Lines
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close World Map"
            className="rounded-lg bg-slate-800 p-1.5 text-slate-300 hover:bg-slate-700"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="overflow-y-auto p-4">
          {/* Legend */}
          <div className="mb-3 flex flex-wrap gap-2 text-[10px] font-bold">
            {(Object.keys(BIOMES) as BiomeId[]).map((bid) => (
              <span
                key={bid}
                className="flex items-center gap-1.5 rounded-full border border-slate-700 bg-slate-950/80 px-2.5 py-0.5 text-slate-200"
              >
                <span
                  className="h-2 w-2 rounded-full"
                  style={{ backgroundColor: BIOMES[bid].mapColor }}
                />
                {BIOMES[bid].name.split(" of ")[1] ?? BIOMES[bid].name}
              </span>
            ))}
          </div>

          {/* 8x3 Metroidvania Room Graph */}
          <div
            className="grid gap-2 rounded-xl border border-slate-800 bg-slate-950/90 p-3"
            style={{ gridTemplateColumns: `repeat(${gridCols}, minmax(0, 1fr))` }}
          >
            {Array.from({ length: gridRows * gridCols }).map((_, idx) => {
              const gx = idx % gridCols;
              const gy = Math.floor(idx / gridCols);
              const room = ROOM_LIST.find((r) => r.gx === gx && r.gy === gy);
              if (!room) {
                return <div key={idx} className="h-16 rounded-lg bg-slate-900/20" />;
              }

              const discovered = discoveredRooms.includes(room.id);
              const isCurrent = room.id === currentRoomId;
              const biome = BIOMES[room.biome];
              const hasBoss = room.enemies.some((e) => e.isBoss && !defeatedBosses.includes(e.id));
              const uncollectedArt = room.artifacts.some(
                (a) => !collectedArtifacts.includes(a.artifactId)
              );

              return (
                <button
                  key={room.id}
                  type="button"
                  disabled={!discovered}
                  onClick={() => {
                    onFastTravel(room.id);
                    onClose();
                  }}
                  className={`relative flex h-16 flex-col justify-between rounded-lg border p-1.5 text-left transition ${
                    isCurrent
                      ? "border-white bg-amber-500/25 shadow-[0_0_14px_rgba(251,191,36,0.5)]"
                      : discovered
                      ? "border-slate-600 bg-slate-800/80 hover:border-amber-300"
                      : "cursor-not-allowed border-slate-800/70 bg-slate-900/60 opacity-45"
                  }`}
                  style={
                    discovered
                      ? { borderLeftWidth: 4, borderLeftColor: biome.mapColor }
                      : undefined
                  }
                >
                  <div className="flex items-start justify-between gap-1">
                    <span className="line-clamp-2 text-[9px] font-extrabold leading-tight text-slate-100">
                      {discovered ? room.name : "???"}
                    </span>
                    {isCurrent && <MapPin className="h-3 w-3 shrink-0 text-amber-300" />}
                  </div>

                  <div className="flex items-center justify-between text-[9px]">
                    <span className="font-mono text-slate-400">
                      {room.exits.map((e) => e.dir[0].toUpperCase()).join("")}
                    </span>
                    <div className="flex items-center gap-1">
                      {discovered && uncollectedArt && (
                        <Sparkles className="h-3 w-3 text-amber-300" />
                      )}
                      {discovered && hasBoss && <Skull className="h-3 w-3 text-rose-400" />}
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}

"use client";

import type { BiomeId } from "@/data/worldMap";

export type SfxId =
  | "footstep_stone"
  | "jump"
  | "land_stone"
  | "wall_slide"
  | "dash"
  | "grapple"
  | "slash_macuahuitl"
  | "slash_dagger"
  | "slash_spear"
  | "slash_heavy"
  | "ranged_bow"
  | "hit_crunch"
  | "parry"
  | "pogo_ping"
  | "slam"
  | "telegraph_gold"
  | "telegraph_red"
  | "synergy"
  | "pot_break"
  | "heal"
  | "boss_shatter"
  // Backward-compatible aliases
  | "slash"
  | "hit"
  | "ranged"
  | "artifact";

export type MusicIntensity = "explore" | "combat" | "boss";

export interface AudioSettings {
  muted: boolean;
  musicVol: number; // 0..1
  ambienceVol: number; // 0..1
  sfxVol: number; // 0..1
}

const SETTINGS_KEY = "sun_stone_audio_settings_v2";

const DEFAULT_SETTINGS: AudioSettings = {
  muted: false,
  musicVol: 0.65,
  ambienceVol: 0.52,
  sfxVol: 0.82,
};

export const SFX_URLS: Record<Exclude<SfxId, "slash" | "hit" | "ranged" | "artifact">, string> = {
  footstep_stone: "/audio/sfx/footstep_stone.mp3",
  jump: "/audio/sfx/jump.mp3",
  land_stone: "/audio/sfx/land_stone.mp3",
  wall_slide: "/audio/sfx/wall_slide.mp3",
  dash: "/audio/sfx/dash.mp3",
  grapple: "/audio/sfx/grapple.mp3",
  slash_macuahuitl: "/audio/sfx/slash_macuahuitl.mp3",
  slash_dagger: "/audio/sfx/slash_dagger.mp3",
  slash_spear: "/audio/sfx/slash_spear.mp3",
  slash_heavy: "/audio/sfx/slash_heavy.mp3",
  ranged_bow: "/audio/sfx/ranged_bow.mp3",
  hit_crunch: "/audio/sfx/hit_crunch.mp3",
  parry: "/audio/sfx/parry.mp3",
  pogo_ping: "/audio/sfx/pogo_ping.mp3",
  slam: "/audio/sfx/slam.mp3",
  telegraph_gold: "/audio/sfx/telegraph_gold.mp3",
  telegraph_red: "/audio/sfx/telegraph_red.mp3",
  synergy: "/audio/sfx/synergy.mp3",
  pot_break: "/audio/sfx/pot_break.mp3",
  heal: "/audio/sfx/heal.mp3",
  boss_shatter: "/audio/sfx/boss_shatter.mp3",
};

export const MUSIC_URLS = {
  meso_explore: "/audio/music/bgm_meso_explore.mp3",
  meso_combat: "/audio/music/bgm_meso_combat.mp3",
  africa_explore: "/audio/music/bgm_africa_explore.mp3",
  africa_combat: "/audio/music/bgm_africa_combat.mp3",
  benin_explore: "/audio/music/bgm_benin_explore.mp3",
  benin_combat: "/audio/music/bgm_benin_combat.mp3",
  boss_eclipse: "/audio/music/bgm_boss_eclipse.mp3",
  stinger_artifact: "/audio/music/stinger_artifact.mp3",
} as const;

export const AMBIENCE_URLS: Record<BiomeId, string> = {
  tenochtitlan: "/audio/ambience/amb_tenochtitlan.mp3",
  tikal: "/audio/ambience/amb_tikal.mp3",
  zimbabwe: "/audio/ambience/amb_zimbabwe.mp3",
  meroe: "/audio/ambience/amb_meroe.mp3",
  benin: "/audio/ambience/amb_benin.mp3",
  lalibela: "/audio/ambience/amb_lalibela.mp3",
};

interface ActiveLoop {
  url: string;
  source: AudioBufferSourceNode;
  gain: GainNode;
}

function musicUrlFor(biome: BiomeId, intensity: MusicIntensity): string {
  if (intensity === "boss") return MUSIC_URLS.boss_eclipse;
  const isCombat = intensity === "combat";
  if (biome === "tenochtitlan" || biome === "tikal") {
    return isCombat ? MUSIC_URLS.meso_combat : MUSIC_URLS.meso_explore;
  }
  if (biome === "zimbabwe" || biome === "meroe") {
    return isCombat ? MUSIC_URLS.africa_combat : MUSIC_URLS.africa_explore;
  }
  return isCombat ? MUSIC_URLS.benin_combat : MUSIC_URLS.benin_explore;
}

export class SoundManager {
  private ctx: AudioContext | null = null;
  private compressor: DynamicsCompressorNode | null = null;
  private masterGain: GainNode | null = null;
  private musicBus: GainNode | null = null;
  private ambienceBus: GainNode | null = null;
  private sfxBus: GainNode | null = null;

  private buffers = new Map<string, AudioBuffer>();
  private loading = new Map<string, Promise<AudioBuffer | null>>();

  private activeMusic: ActiveLoop | null = null;
  private activeAmbience: ActiveLoop | null = null;
  private desiredMusicUrl: string | null = null;
  private desiredAmbienceUrl: string | null = null;

  private activeVoices = new Map<string, number>();
  private lastPlayedMs = new Map<string, number>();

  private settings: AudioSettings = { ...DEFAULT_SETTINGS };
  private settingsListeners = new Set<(s: AudioSettings) => void>();
  private unlocked = false;
  private visibilityBound = false;

  constructor() {
    if (typeof window !== "undefined") {
      try {
        const raw = window.localStorage.getItem(SETTINGS_KEY);
        if (raw) {
          const parsed = JSON.parse(raw) as Partial<AudioSettings>;
          this.settings = {
            muted: !!parsed.muted,
            musicVol: typeof parsed.musicVol === "number" ? Math.max(0, Math.min(1, parsed.musicVol)) : DEFAULT_SETTINGS.musicVol,
            ambienceVol:
              typeof parsed.ambienceVol === "number" ? Math.max(0, Math.min(1, parsed.ambienceVol)) : DEFAULT_SETTINGS.ambienceVol,
            sfxVol: typeof parsed.sfxVol === "number" ? Math.max(0, Math.min(1, parsed.sfxVol)) : DEFAULT_SETTINGS.sfxVol,
          };
        }
      } catch {
        // ignore storage errors
      }
    }
  }

  private ensureContext(): AudioContext | null {
    if (typeof window === "undefined") return null;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;
      const ctx = new AudioCtx();
      const comp = ctx.createDynamicsCompressor();
      comp.threshold.value = -14;
      comp.knee.value = 18;
      comp.ratio.value = 6;
      comp.attack.value = 0.004;
      comp.release.value = 0.18;

      const master = ctx.createGain();
      const music = ctx.createGain();
      const amb = ctx.createGain();
      const sfx = ctx.createGain();

      music.connect(comp);
      amb.connect(comp);
      sfx.connect(comp);
      comp.connect(master);
      master.connect(ctx.destination);

      this.ctx = ctx;
      this.compressor = comp;
      this.masterGain = master;
      this.musicBus = music;
      this.ambienceBus = amb;
      this.sfxBus = sfx;
      this.applyBusVolumes();
      this.bindVisibility();
    }
    return this.ctx;
  }

  private bindVisibility() {
    if (this.visibilityBound || typeof document === "undefined") return;
    this.visibilityBound = true;
    document.addEventListener("visibilitychange", () => {
      if (!this.ctx) return;
      if (document.hidden) {
        this.ctx.suspend().catch(() => {});
      } else if (this.unlocked && !this.settings.muted) {
        this.ctx.resume().catch(() => {});
      }
    });
  }

  private applyBusVolumes() {
    if (!this.ctx || !this.masterGain || !this.musicBus || !this.ambienceBus || !this.sfxBus) return;
    const now = this.ctx.currentTime;
    this.masterGain.gain.setTargetAtTime(this.settings.muted ? 0 : 1, now, 0.02);
    this.musicBus.gain.setTargetAtTime(this.settings.musicVol * 0.44, now, 0.04);
    this.ambienceBus.gain.setTargetAtTime(this.settings.ambienceVol * 0.36, now, 0.04);
    this.sfxBus.gain.setTargetAtTime(this.settings.sfxVol * 0.85, now, 0.02);
  }

  public unlock() {
    if (typeof window === "undefined") return;
    const ctx = this.ensureContext();
    if (!ctx) return;
    this.unlocked = true;
    if (ctx.state === "suspended") {
      ctx.resume().catch(() => {});
    }

    // Preload core combat & movement SFX eagerly so first swing has zero latency
    const eager: Array<keyof typeof SFX_URLS> = [
      "footstep_stone",
      "jump",
      "land_stone",
      "dash",
      "grapple",
      "slash_macuahuitl",
      "slash_spear",
      "slash_dagger",
      "slash_heavy",
      "ranged_bow",
      "hit_crunch",
      "parry",
      "pogo_ping",
      "telegraph_gold",
      "telegraph_red",
      "pot_break",
    ];
    for (const k of eager) {
      void this.loadBuffer(SFX_URLS[k]);
    }
    void this.loadBuffer(MUSIC_URLS.stinger_artifact);

    if (this.desiredMusicUrl && !this.activeMusic) {
      void this.crossfadeLoop("music", this.desiredMusicUrl, 0.6);
    }
    if (this.desiredAmbienceUrl && !this.activeAmbience) {
      void this.crossfadeLoop("ambience", this.desiredAmbienceUrl, 0.8);
    }
  }

  public getSettings(): AudioSettings {
    return { ...this.settings };
  }

  public onSettingsChange(fn: (s: AudioSettings) => void): () => void {
    this.settingsListeners.add(fn);
    return () => this.settingsListeners.delete(fn);
  }

  public updateSettings(patch: Partial<AudioSettings>) {
    this.settings = { ...this.settings, ...patch };
    this.applyBusVolumes();
    if (this.ctx && !this.settings.muted && this.unlocked && this.ctx.state === "suspended") {
      this.ctx.resume().catch(() => {});
    }
    try {
      window.localStorage.setItem(SETTINGS_KEY, JSON.stringify(this.settings));
    } catch {}
    for (const fn of this.settingsListeners) fn(this.getSettings());
  }

  public setMuted(m: boolean) {
    this.updateSettings({ muted: m });
  }

  public isMuted(): boolean {
    return this.settings.muted;
  }

  public async loadBuffer(url: string): Promise<AudioBuffer | null> {
    const cached = this.buffers.get(url);
    if (cached) return cached;
    const inflight = this.loading.get(url);
    if (inflight) return inflight;

    const ctx = this.ensureContext();
    if (!ctx) return null;

    const p = fetch(url)
      .then((res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`);
        return res.arrayBuffer();
      })
      .then((ab) => ctx.decodeAudioData(ab))
      .then((buf) => {
        this.buffers.set(url, buf);
        this.loading.delete(url);
        return buf;
      })
      .catch(() => {
        this.loading.delete(url);
        return null;
      });
    this.loading.set(url, p);
    return p;
  }

  /**
   * Smoothly crossfades (800ms) dynamic Exploration <-> Combat <-> Boss music stems
   * and biome ambient soundscapes.
   */
  public setBiomeAudio(biome: BiomeId, intensity: MusicIntensity) {
    if (typeof window === "undefined") return;
    const musicUrl = musicUrlFor(biome, intensity);
    const ambUrl = AMBIENCE_URLS[biome];

    if (musicUrl !== this.desiredMusicUrl) {
      this.desiredMusicUrl = musicUrl;
      if (this.unlocked) {
        void this.crossfadeLoop("music", musicUrl, 0.8);
      }
    }
    if (ambUrl !== this.desiredAmbienceUrl) {
      this.desiredAmbienceUrl = ambUrl;
      if (this.unlocked) {
        void this.crossfadeLoop("ambience", ambUrl, 0.9);
      }
    }
  }

  /** Backward-compatible helper used by room loaders & audio unlock */
  public playBgm(track: "mesoamerica" | "africa_sun" | "sanctum_boss") {
    if (track === "sanctum_boss") {
      this.setBiomeAudio("tenochtitlan", "boss");
    } else if (track === "africa_sun") {
      this.setBiomeAudio("zimbabwe", "explore");
    } else {
      this.setBiomeAudio("tenochtitlan", "explore");
    }
  }

  private async crossfadeLoop(kind: "music" | "ambience", url: string, fadeSec: number) {
    const ctx = this.ensureContext();
    const bus = kind === "music" ? this.musicBus : this.ambienceBus;
    if (!ctx || !bus) return;

    const current = kind === "music" ? this.activeMusic : this.activeAmbience;
    if (current?.url === url) return;

    const buf = await this.loadBuffer(url);
    if (!buf) return;

    // Abort if desired URL already changed while decoding
    if (kind === "music" && this.desiredMusicUrl !== url) return;
    if (kind === "ambience" && this.desiredAmbienceUrl !== url) return;

    const prev = kind === "music" ? this.activeMusic : this.activeAmbience;
    const now = ctx.currentTime;

    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.loop = true;

    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(1.0, now + fadeSec);

    src.connect(g);
    g.connect(bus);
    src.start(now);

    const nextLoop: ActiveLoop = { url, source: src, gain: g };
    if (kind === "music") this.activeMusic = nextLoop;
    else this.activeAmbience = nextLoop;

    if (prev) {
      try {
        prev.gain.gain.cancelScheduledValues(now);
        prev.gain.gain.setValueAtTime(Math.max(0.0001, prev.gain.gain.value), now);
        prev.gain.gain.linearRampToValueAtTime(0.0001, now + fadeSec);
        prev.source.stop(now + fadeSec + 0.06);
      } catch {}
    }
  }

  public playStingerArtifact() {
    if (this.settings.muted || !this.unlocked) return;
    const ctx = this.ensureContext();
    if (!ctx || !this.sfxBus) return;
    void this.loadBuffer(MUSIC_URLS.stinger_artifact).then((buf) => {
      if (!buf || !this.ctx || !this.sfxBus) return;
      const now = this.ctx.currentTime;
      // Gentle music duck during artifact fanfare
      if (this.musicBus) {
        const base = this.settings.musicVol * 0.44;
        this.musicBus.gain.cancelScheduledValues(now);
        this.musicBus.gain.setValueAtTime(base, now);
        this.musicBus.gain.linearRampToValueAtTime(base * 0.38, now + 0.18);
        this.musicBus.gain.linearRampToValueAtTime(base, now + 2.2);
      }
      const src = this.ctx.createBufferSource();
      src.buffer = buf;
      const g = this.ctx.createGain();
      g.gain.value = 0.85;
      src.connect(g);
      g.connect(this.sfxBus);
      src.start(now);
    });
  }

  /**
   * Plays a tactile SFX with polyphony cap (max 3 per SFX), 40ms cooldown,
   * and ±7% organic pitch & gain variation.
   */
  public playSfx(id: SfxId, volume = 0.65) {
    if (this.settings.muted || !this.unlocked || typeof window === "undefined") return;
    if (id === "artifact") {
      this.playStingerArtifact();
      return;
    }

    const mapped: keyof typeof SFX_URLS =
      id === "slash"
        ? "slash_macuahuitl"
        : id === "hit"
          ? "hit_crunch"
          : id === "ranged"
            ? "ranged_bow"
            : id;

    const nowMs = performance.now();
    const last = this.lastPlayedMs.get(mapped) ?? 0;
    if (nowMs - last < 40) return; // 40ms anti-machine-gun cooldown
    const voices = this.activeVoices.get(mapped) ?? 0;
    if (voices >= 3) return; // Max 3 concurrent voices per SFX

    this.lastPlayedMs.set(mapped, nowMs);

    const ctx = this.ensureContext();
    if (!ctx || !this.sfxBus) return;

    const url = SFX_URLS[mapped];
    const cached = this.buffers.get(url);
    if (!cached) {
      void this.loadBuffer(url);
      return;
    }

    const src = ctx.createBufferSource();
    src.buffer = cached;
    // ±7% organic pitch & gain variation
    src.playbackRate.value = 1.0 + (Math.random() * 0.14 - 0.07);
    const g = ctx.createGain();
    g.gain.value = Math.max(0.02, Math.min(1.2, volume * (1.0 + (Math.random() * 0.14 - 0.07))));

    src.connect(g);
    g.connect(this.sfxBus);

    this.activeVoices.set(mapped, voices + 1);
    src.onended = () => {
      const cur = this.activeVoices.get(mapped) ?? 1;
      this.activeVoices.set(mapped, Math.max(0, cur - 1));
    };

    try {
      src.start(ctx.currentTime);
    } catch {
      this.activeVoices.set(mapped, Math.max(0, (this.activeVoices.get(mapped) ?? 1) - 1));
    }
  }

  public getAllAssetUrls(): string[] {
    return [
      ...Object.values(MUSIC_URLS),
      ...Object.values(AMBIENCE_URLS),
      ...Object.values(SFX_URLS),
    ];
  }
}

export const soundManager = new SoundManager();

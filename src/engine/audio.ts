export type SfxName =
  | "slash"
  | "hit"
  | "parry"
  | "ranged"
  | "dash"
  | "grapple"
  | "jump"
  | "slam"
  | "artifact"
  | "synergy";

export type BgmTrack = "mesoamerica" | "africa_sun" | "sanctum_boss";

class SoundEngine {
  private muted = false;
  private unlocked = false;
  private currentTrack: BgmTrack | null = null;
  private bgmAudio: HTMLAudioElement | null = null;
  private sfxPool: Partial<Record<SfxName, HTMLAudioElement[]>> = {};

  public unlock() {
    if (this.unlocked || typeof window === "undefined") return;
    this.unlocked = true;
    const names: SfxName[] = [
      "slash",
      "hit",
      "parry",
      "ranged",
      "dash",
      "grapple",
      "jump",
      "slam",
      "artifact",
      "synergy",
    ];
    for (const n of names) {
      const a1 = new Audio(`/audio/sfx_${n}.wav`);
      const a2 = new Audio(`/audio/sfx_${n}.wav`);
      a1.preload = "auto";
      a2.preload = "auto";
      this.sfxPool[n] = [a1, a2];
    }
    if (this.currentTrack && !this.muted) {
      this.playBgm(this.currentTrack);
    }
  }

  public setMuted(m: boolean) {
    this.muted = m;
    if (this.bgmAudio) {
      if (m) this.bgmAudio.pause();
      else this.bgmAudio.play().catch(() => {});
    }
  }

  public isMuted() {
    return this.muted;
  }

  public playBgm(track: BgmTrack) {
    if (typeof window === "undefined") return;
    if (this.currentTrack === track && this.bgmAudio && !this.bgmAudio.paused) {
      return;
    }
    this.currentTrack = track;
    if (this.bgmAudio) {
      this.bgmAudio.pause();
      this.bgmAudio = null;
    }
    if (!this.unlocked || this.muted) return;
    const audio = new Audio(`/audio/bgm_${track}.wav`);
    audio.loop = true;
    audio.volume = 0.28;
    audio.play().catch(() => {});
    this.bgmAudio = audio;
  }

  public playSfx(name: SfxName, volume = 0.55) {
    if (this.muted || !this.unlocked || typeof window === "undefined") return;
    const pool = this.sfxPool[name];
    if (!pool || pool.length === 0) return;
    const audio = pool.find((a) => a.paused || a.ended) ?? pool[0];
    try {
      audio.currentTime = 0;
      audio.volume = volume;
      audio.play().catch(() => {});
    } catch {
      // ignore autoplay errors
    }
  }
}

export const soundEngine = new SoundEngine();

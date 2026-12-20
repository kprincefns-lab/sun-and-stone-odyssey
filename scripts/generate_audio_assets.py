#!/usr/bin/env python3
"""
Procedural synthesizer for Sun & Stone: Odyssey.
Generates seamless looping Aztec + Ancient African biome BGM (clay flutes,
teponaztli slit-drums, djembe/dunun percussion, balafon resonance) and crisp
Dead Cells / Silksong combat SFX as lightweight 22050Hz 16-bit WAVs in public/audio/.
"""
import math
import os
import wave
import numpy as np

SR = 22050
OUT_DIR = "/home/antigravity/sun-and-stone-odyssey/public/audio"


def save_wav(filename: str, samples: np.ndarray):
    os.makedirs(OUT_DIR, exist_ok=True)
    peak = np.max(np.abs(samples))
    if peak > 0.96:
        samples = samples * (0.94 / peak)
    pcm = np.clip(samples * 32767.0, -32768, 32767).astype(np.int16)
    path = os.path.join(OUT_DIR, filename)
    with wave.open(path, "wb") as wf:
        wf.setnchannels(1)
        wf.setsampwidth(2)
        wf.setframerate(SR)
        wf.writeframes(pcm.tobytes())
    print(f"Generated {filename} ({len(samples)/SR:.2f}s)")


def clay_flute(freq: float, dur: float, amp: float = 0.25) -> np.ndarray:
    t = np.linspace(0, dur, int(SR * dur), endpoint=False)
    vib = 1.0 + 0.008 * np.sin(2 * np.pi * 5.2 * t)
    phase = 2 * np.pi * np.cumsum(freq * vib) / SR
    tone = 0.72 * np.sin(phase) + 0.20 * np.sin(2 * phase) + 0.08 * np.sin(3 * phase)
    # Breathy noise envelope
    rng = np.random.default_rng(int(freq * 10))
    breath = rng.normal(0, 0.035, len(t))
    env = np.minimum(t / 0.06, 1.0) * np.minimum((dur - t) / 0.09, 1.0)
    return (tone + breath) * env * amp


def balafon_hit(freq: float, dur: float = 0.45, amp: float = 0.28) -> np.ndarray:
    t = np.linspace(0, dur, int(SR * dur), endpoint=False)
    sig = (
        0.75 * np.sin(2 * np.pi * freq * t) * np.exp(-t * 7.5)
        + 0.25 * np.sin(2 * np.pi * freq * 3.92 * t) * np.exp(-t * 22.0)
        + 0.12 * np.sin(2 * np.pi * freq * 2.0 * t) * np.exp(-t * 11.0)
    )
    attack = np.minimum(t / 0.004, 1.0)
    return sig * attack * amp


def djembe_drum(kind: str = "bass", amp: float = 0.45) -> np.ndarray:
    dur = 0.26 if kind == "bass" else 0.14
    t = np.linspace(0, dur, int(SR * dur), endpoint=False)
    rng = np.random.default_rng(42 if kind == "bass" else 99)
    if kind == "bass":
        f = 72.0 + 68.0 * np.exp(-t * 28.0)
        sig = np.sin(2 * np.pi * np.cumsum(f) / SR) * np.exp(-t * 12.0)
    elif kind == "tone":
        f = 165.0 + 90.0 * np.exp(-t * 42.0)
        sig = np.sin(2 * np.pi * np.cumsum(f) / SR) * np.exp(-t * 18.0)
    else:  # slap / teponaztli wood click
        f = 340.0 + 180.0 * np.exp(-t * 60.0)
        sig = (0.65 * np.sin(2 * np.pi * np.cumsum(f) / SR) + 0.35 * rng.normal(0, 1, len(t))) * np.exp(-t * 32.0)
    return sig * amp


def teponaztli(freq: float = 290.0, amp: float = 0.32) -> np.ndarray:
    dur = 0.18
    t = np.linspace(0, dur, int(SR * dur), endpoint=False)
    sig = (0.8 * np.sin(2 * np.pi * freq * t) + 0.25 * np.sin(2 * np.pi * freq * 2.41 * t)) * np.exp(-t * 19.0)
    return sig * amp


def mix_at(buf: np.ndarray, clip: np.ndarray, start_idx: int):
    end_idx = min(len(buf), start_idx + len(clip))
    if start_idx < len(buf) and end_idx > start_idx:
        buf[start_idx:end_idx] += clip[: end_idx - start_idx]


def generate_biome_loop(name: str, bpm: float, scale_hz: list[float], flute_pattern: list[int], balafon_pattern: list[int], dark: bool = False):
    beat = 60.0 / bpm
    bars = 4
    total_dur = bars * 4 * beat
    n_samples = int(SR * total_dur)
    buf = np.zeros(n_samples, dtype=np.float32)

    # Warm drone pad
    t = np.linspace(0, total_dur, n_samples, endpoint=False)
    root = scale_hz[0] * 0.5
    drone = (0.08 * np.sin(2 * np.pi * root * t) + 0.04 * np.sin(2 * np.pi * root * 1.5 * t))
    drone *= 0.85 + 0.15 * np.sin(2 * np.pi * t / (total_dur * 0.5))
    buf += drone

    # 16th-note West African djembe + Aztec teponaztli groove
    sixteenth = beat / 4.0
    total_steps = bars * 16
    for step in range(total_steps):
        idx = int(step * sixteenth * SR)
        m = step % 16
        if m in (0, 6, 10):
            mix_at(buf, djembe_drum("bass", 0.34 if dark else 0.30), idx)
        if m in (3, 8, 14):
            mix_at(buf, djembe_drum("tone", 0.22), idx)
        if m in (4, 12) or (dark and m == 15):
            mix_at(buf, djembe_drum("slap", 0.18), idx)
        if m in (2, 7, 11):
            mix_at(buf, teponaztli(scale_hz[0] * (1.0 if m != 11 else 1.25), 0.16), idx)

        # Balafon ostinato on 8th notes
        if step % 2 == 0:
            note_i = balafon_pattern[(step // 2) % len(balafon_pattern)]
            if note_i >= 0:
                mix_at(buf, balafon_hit(scale_hz[note_i % len(scale_hz)], 0.38, 0.17), idx)

    # Aztec clay flute melody on quarter/half notes
    for i, note_i in enumerate(flute_pattern):
        if note_i >= 0:
            idx = int(i * beat * SR)
            mix_at(buf, clay_flute(scale_hz[note_i % len(scale_hz)] * 2.0, beat * 0.92, 0.19), idx)

    # Smooth loop boundary crossfade (last 30ms)
    fade = int(0.03 * SR)
    ramp = np.linspace(0, 1, fade)
    buf[:fade] = buf[:fade] * ramp + buf[-fade:] * (1 - ramp)
    buf = buf[:-fade]
    save_wav(f"bgm_{name}.wav", buf)


def generate_sfx():
    rng = np.random.default_rng(2026)

    # 1. Blade slash
    t = np.linspace(0, 0.16, int(SR * 0.16), endpoint=False)
    noise = rng.normal(0, 1, len(t))
    sweep = np.sin(2 * np.pi * np.cumsum(900 - 650 * (t / 0.16)) / SR)
    save_wav("sfx_slash.wav", (0.45 * noise + 0.55 * sweep) * np.exp(-t * 22.0) * 0.7)

    # 2. Heavy hit / crunch
    t = np.linspace(0, 0.22, int(SR * 0.22), endpoint=False)
    f = 160 * np.exp(-t * 14.0) + 45
    save_wav("sfx_hit.wav", (0.75 * np.sin(2 * np.pi * np.cumsum(f) / SR) + 0.35 * rng.normal(0, 1, len(t)) * np.exp(-t * 30)) * np.exp(-t * 10.0) * 0.85)

    # 3. Metallic Parry Ring
    t = np.linspace(0, 0.42, int(SR * 0.42), endpoint=False)
    ring = (
        0.5 * np.sin(2 * np.pi * 1180 * t) * np.exp(-t * 7.5)
        + 0.35 * np.sin(2 * np.pi * 1790 * t) * np.exp(-t * 9.0)
        + 0.25 * np.sin(2 * np.pi * 2640 * t) * np.exp(-t * 13.0)
    )
    save_wav("sfx_parry.wav", ring * 0.9)

    # 4. Bow / Atlatl twang
    t = np.linspace(0, 0.18, int(SR * 0.18), endpoint=False)
    f = 320 + 220 * np.exp(-t * 25.0)
    save_wav("sfx_ranged.wav", np.sin(2 * np.pi * np.cumsum(f) / SR) * np.exp(-t * 16.0) * 0.7)

    # 5. Jaguar Wind-Dash whoosh
    t = np.linspace(0, 0.22, int(SR * 0.22), endpoint=False)
    whoosh = rng.normal(0, 1, len(t)) * np.sin(np.pi * t / 0.22) + 0.3 * np.sin(2 * np.pi * (420 + 280 * t) * t)
    save_wav("sfx_dash.wav", whoosh * np.exp(-t * 6.0) * 0.65)

    # 6. Obsidian Silk-Grapple zip
    t = np.linspace(0, 0.24, int(SR * 0.24), endpoint=False)
    f = 420 + 980 * (t / 0.24)
    save_wav("sfx_grapple.wav", (0.65 * np.sin(2 * np.pi * np.cumsum(f) / SR) + 0.2 * rng.normal(0, 1, len(t))) * np.exp(-t * 8.0) * 0.7)

    # 7. Jump / Pogo bounce
    t = np.linspace(0, 0.13, int(SR * 0.13), endpoint=False)
    f = 240 + 360 * (t / 0.13)
    save_wav("sfx_jump.wav", np.sin(2 * np.pi * np.cumsum(f) / SR) * np.exp(-t * 18.0) * 0.55)

    # 8. Sun-Slam impact
    t = np.linspace(0, 0.38, int(SR * 0.38), endpoint=False)
    f = 120 * np.exp(-t * 9.0) + 32
    save_wav("sfx_slam.wav", (0.8 * np.sin(2 * np.pi * np.cumsum(f) / SR) + 0.4 * rng.normal(0, 1, len(t)) * np.exp(-t * 16)) * np.exp(-t * 6.5) * 0.9)

    # 9. Artifact / Lore discovery chime
    notes = [523.25, 659.25, 783.99, 1046.5]
    buf = np.zeros(int(SR * 0.85), dtype=np.float32)
    for i, hz in enumerate(notes):
        mix_at(buf, balafon_hit(hz, 0.55, 0.34), int(i * 0.09 * SR))
    save_wav("sfx_artifact.wav", buf)

    # 10. Elemental Synergy detonation
    t = np.linspace(0, 0.45, int(SR * 0.45), endpoint=False)
    chord = (
        0.4 * np.sin(2 * np.pi * 220 * t)
        + 0.35 * np.sin(2 * np.pi * 440 * t)
        + 0.25 * np.sin(2 * np.pi * 660 * t)
        + 0.3 * rng.normal(0, 1, len(t)) * np.exp(-t * 12)
    ) * np.exp(-t * 5.0)
    save_wav("sfx_synergy.wav", chord * 0.85)


def main():
    # D Minor Pentatonic (Aztec/Mayan Mesoamerican)
    generate_biome_loop("mesoamerica", 112, [293.66, 349.23, 392.00, 440.00, 523.25],
                        [0, -1, 2, 3, 4, -1, 3, 2, 0, -1, 1, 2, 3, -1, 2, 0],
                        [0, 2, 3, 2, 1, 3, 4, 3, 0, 2, 1, 2, 3, 2, 1, 0], dark=False)

    # F Major/Dorian Pentatonic (Great Zimbabwe / Benin Savanna & Bronze Groove)
    generate_biome_loop("africa_sun", 118, [261.63, 293.66, 349.23, 392.00, 440.00],
                        [0, 2, -1, 3, 4, 3, -1, 2, 0, 1, 2, -1, 3, 2, 1, 0],
                        [0, 3, 2, 4, 1, 3, 2, 0, 0, 2, 3, 4, 2, 1, 3, 2], dark=False)

    # C Phrygian / Starlit Boss & Tombs (Meroë / Lalibela / Boss)
    generate_biome_loop("sanctum_boss", 126, [261.63, 277.18, 329.63, 392.00, 415.30],
                        [0, -1, 1, 3, 4, -1, 3, 1, 0, 3, 2, -1, 1, 0, 3, 4],
                        [0, 1, 3, 1, 0, 4, 3, 1, 0, 2, 3, 4, 3, 1, 2, 0], dark=True)

    generate_sfx()


if __name__ == "__main__":
    main()

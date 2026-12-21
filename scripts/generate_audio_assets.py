#!/usr/bin/env python3
"""
Mastered Aztec & African Audio Asset Pipeline for Sun & Stone: Odyssey.
Synthesizes rich, seamless looping music stems (Exploration + Combat/Boss),
biome ambient soundscapes, and tactile Silksong/Dead Cells combat & movement SFX,
normalizes them (-14 LUFS music, -22 LUFS ambience, -6 dBFS SFX), and encodes
lean fast-loading .mp3 files via ffmpeg into public/audio/{music,ambience,sfx}/.
"""
import os
import subprocess
import tempfile
import wave
import numpy as np

SR = 44100
BASE_DIR = "/home/antigravity/sun-and-stone-odyssey/public/audio"
MUSIC_DIR = os.path.join(BASE_DIR, "music")
AMB_DIR = os.path.join(BASE_DIR, "ambience")
SFX_DIR = os.path.join(BASE_DIR, "sfx")

rng = np.random.default_rng(20261221)


def save_mp3(samples: np.ndarray, out_path: str, bitrate: str = "96k", target_peak_db: float = -1.5, lufs: float | None = None):
    """Writes float32 audio to a temp WAV, masters/normalizes, and encodes clean .mp3 via ffmpeg."""
    os.makedirs(os.path.dirname(out_path), exist_ok=True)
    x = np.asarray(samples, dtype=np.float64)
    if x.ndim == 1:
        # Convert mono to subtle stereo width
        x = np.stack([x, x], axis=1)

    # Remove DC offset
    x = x - np.mean(x, axis=0, keepdims=True)
    peak = np.max(np.abs(x)) + 1e-9

    if lufs is not None:
        # Estimate RMS loudness and map to target LUFS with soft peak limiter
        rms = np.sqrt(np.mean(x ** 2)) + 1e-9
        target_rms = 10.0 ** (lufs / 20.0)
        x = x * (target_rms / rms)
        # Soft musical tanh limiter to keep dynamics punchy with zero harsh digital clip
        x = np.tanh(x * 1.15) / 1.15
        new_peak = np.max(np.abs(x)) + 1e-9
        max_lin = 10.0 ** (target_peak_db / 20.0)
        if new_peak > max_lin:
            x = x * (max_lin / new_peak)
    else:
        target_lin = 10.0 ** (target_peak_db / 20.0)
        x = x * (target_lin / peak)

    pcm = np.clip(x * 32767.0, -32767, 32767).astype(np.int16)
    with tempfile.NamedTemporaryFile(suffix=".wav", delete=False) as tf:
        wav_path = tf.name

    try:
        with wave.open(wav_path, "wb") as wf:
            wf.setnchannels(2)
            wf.setsampwidth(2)
            wf.setframerate(SR)
            wf.writeframes(pcm.tobytes())

        cmd = [
            "ffmpeg", "-y", "-loglevel", "error",
            "-i", wav_path,
            "-codec:a", "libmp3lame",
            "-b:a", bitrate,
            "-ar", "44100",
            out_path,
        ]
        subprocess.run(cmd, check=True)
    finally:
        if os.path.exists(wav_path):
            os.remove(wav_path)


def add_stereo(buf: np.ndarray, start_s: float, sig: np.ndarray, gain: float = 1.0, pan: float = 0.0):
    """Mixes a mono signal into stereo buffer with wrap-around for 100% seamless loops."""
    n_total = buf.shape[0]
    i0 = int(round(start_s * SR)) % n_total
    lg = gain * np.cos((pan + 1.0) * np.pi * 0.25)
    rg = gain * np.sin((pan + 1.0) * np.pi * 0.25)
    L = len(sig)
    idx = (i0 + np.arange(L)) % n_total
    buf[idx, 0] += sig * lg
    buf[idx, 1] += sig * rg


def simple_reverb(buf: np.ndarray, mix: float = 0.22, seamless: bool = True) -> np.ndarray:
    """Lightweight multi-tap stereo Schroeder-style early reflection reverb."""
    out = buf.copy()
    taps = [(0.043, 0.36, 0), (0.071, 0.28, 1), (0.113, 0.22, 0), (0.167, 0.17, 1), (0.231, 0.12, 0)]
    n = buf.shape[0]
    for delay_s, g, ch in taps:
        d = int(delay_s * SR)
        if seamless:
            shifted = np.roll(buf[:, 1 - ch], d)
        else:
            shifted = np.zeros(n)
            if d < n:
                shifted[d:] = buf[:n - d, 1 - ch]
        out[:, ch] += shifted * g * mix
    return out


def lowpass(x: np.ndarray, cutoff_hz: float) -> np.ndarray:
    """Fast FFT brickwall-smooth lowpass filter."""
    X = np.fft.rfft(x)
    freqs = np.fft.rfftfreq(len(x), 1.0 / SR)
    H = 1.0 / (1.0 + (freqs / max(20.0, cutoff_hz)) ** 4)
    return np.fft.irfft(X * H, n=len(x))


def bandpass(x: np.ndarray, lo_hz: float, hi_hz: float) -> np.ndarray:
    X = np.fft.rfft(x)
    freqs = np.fft.rfftfreq(len(x), 1.0 / SR)
    H = (1.0 / (1.0 + (lo_hz / np.maximum(freqs, 1.0)) ** 4)) * (1.0 / (1.0 + (freqs / hi_hz) ** 4))
    return np.fft.irfft(X * H, n=len(x))


# =============================================================================
# CULTURAL INSTRUMENT SYNTHESIZERS
# =============================================================================

def synth_clay_flute(freq: float, dur: float) -> np.ndarray:
    """Breathy Aztec clay ocarina / flute with warm vibrato and air-chiff attack."""
    n = int(dur * SR)
    t = np.arange(n) / SR
    vib = 1.0 + 0.011 * np.sin(2 * np.pi * 5.2 * t) * np.clip(t / 0.18, 0, 1)
    phase = 2 * np.pi * np.cumsum(freq * vib) / SR
    tone = 0.72 * np.sin(phase) + 0.20 * np.sin(2 * phase) + 0.06 * np.sin(3 * phase)
    breath = bandpass(rng.normal(0, 1, n), freq * 0.9, freq * 2.8) * 0.22
    env = np.clip(t / 0.06, 0, 1) * np.clip((dur - t) / 0.09, 0, 1)
    chiff = np.exp(-t * 32.0) * bandpass(rng.normal(0, 1, n), 1200, 3600) * 0.28
    return (tone + breath) * env + chiff


def synth_teponaztli(freq: float, dur: float = 0.28) -> np.ndarray:
    """Hollow Aztec hardwood slit-drum (two warm wood-resonator partials)."""
    n = int(dur * SR)
    t = np.arange(n) / SR
    pitch_drop = freq * (1.0 + 0.07 * np.exp(-t * 45.0))
    ph = 2 * np.pi * np.cumsum(pitch_drop) / SR
    body = np.sin(ph) * np.exp(-t * 14.0) + 0.42 * np.sin(ph * 2.15) * np.exp(-t * 24.0)
    click = np.exp(-t * 140.0) * bandpass(rng.normal(0, 1, n), 800, 2800) * 0.35
    return body + click


def synth_huehuetl_djembe(base_hz: float, dur: float = 0.36, slap: bool = False) -> np.ndarray:
    """Resonant hide war-drum (Huehuetl / Djembe / Dunun) with pitch-envelope membrane punch."""
    n = int(dur * SR)
    t = np.arange(n) / SR
    f = base_hz * (1.0 + (1.4 if slap else 0.9) * np.exp(-t * (55.0 if slap else 28.0)))
    ph = 2 * np.pi * np.cumsum(f) / SR
    body = np.sin(ph) * np.exp(-t * (16.0 if slap else 8.5))
    over = 0.32 * np.sin(ph * 1.59) * np.exp(-t * 22.0)
    skin = bandpass(rng.normal(0, 1, n), 900 if slap else 300, 4200 if slap else 1600) * np.exp(-t * 58.0) * (0.55 if slap else 0.22)
    return body + over + skin


def synth_shaker(dur: float = 0.09) -> np.ndarray:
    n = int(dur * SR)
    t = np.arange(n) / SR
    noise = bandpass(rng.normal(0, 1, n), 3800, 9500)
    env = np.sin(np.pi * np.clip(t / dur, 0, 1)) ** 1.4
    return noise * env * 0.4


def synth_mbira(freq: float, dur: float = 0.95) -> np.ndarray:
    """Zimbabwean Mbira / Kalimba plucked steel tine with luminous bell-like partials & subtle buzz."""
    n = int(dur * SR)
    t = np.arange(n) / SR
    s = (
        0.72 * np.sin(2 * np.pi * freq * t) * np.exp(-t * 3.8)
        + 0.32 * np.sin(2 * np.pi * freq * 2.92 * t) * np.exp(-t * 9.5)
        + 0.14 * np.sin(2 * np.pi * freq * 5.4 * t) * np.exp(-t * 18.0)
    )
    pluck = np.exp(-t * 160.0) * rng.normal(0, 0.25, n)
    # Subtle gourd-shell buzz
    buzz = bandpass(rng.normal(0, 1, n), 2400, 5200) * np.exp(-t * 10.0) * 0.045
    return s + pluck + buzz


def synth_balafon(freq: float, dur: float = 0.55) -> np.ndarray:
    """West/Southern African rosewood gourd xylophone bar."""
    n = int(dur * SR)
    t = np.arange(n) / SR
    s = (
        0.8 * np.sin(2 * np.pi * freq * t) * np.exp(-t * 6.5)
        + 0.28 * np.sin(2 * np.pi * freq * 3.98 * t) * np.exp(-t * 19.0)
    )
    mallet = lowpass(rng.normal(0, 1, n), 2200) * np.exp(-t * 110.0) * 0.35
    return s + mallet


def synth_talking_drum(f_start: float, f_end: float, dur: float = 0.42) -> np.ndarray:
    """Yoruba / Benin pitch-bending hourglass talking drum."""
    n = int(dur * SR)
    t = np.arange(n) / SR
    glide = f_start + (f_end - f_start) * (1.0 - np.exp(-t * 7.5))
    ph = 2 * np.pi * np.cumsum(glide) / SR
    body = np.sin(ph) * np.exp(-t * 6.0) + 0.28 * np.sin(ph * 2.02) * np.exp(-t * 13.0)
    strike = bandpass(rng.normal(0, 1, n), 500, 2600) * np.exp(-t * 70.0) * 0.3
    return body + strike


def synth_conch_horn(freq: float, dur: float = 1.4) -> np.ndarray:
    """Aztec Atecocolli conch shell / ceremonial West African brass horn blast."""
    n = int(dur * SR)
    t = np.arange(n) / SR
    bend = freq * (1.0 - 0.06 * np.exp(-t * 12.0) + 0.008 * np.sin(2 * np.pi * 4.5 * t))
    ph = 2 * np.pi * np.cumsum(bend) / SR
    raw = (
        0.55 * np.sin(ph)
        + 0.38 * np.sin(2 * ph)
        + 0.28 * np.sin(3 * ph)
        + 0.16 * np.sin(4 * ph)
        + 0.09 * np.sin(5 * ph)
    )
    raw = lowpass(raw, freq * 5.2)
    env = np.clip(t / 0.14, 0, 1) * np.clip((dur - t) / 0.24, 0, 1)
    return raw * env


def synth_drone(freq: float, dur: float) -> np.ndarray:
    """Seamless warm low fifth harmonic drone pad."""
    n = int(dur * SR)
    t = np.arange(n) / SR
    # Integer cycle counts ensure 100% click-free loop wrap!
    f1 = round(freq * dur) / dur
    f2 = round(freq * 1.5 * dur) / dur
    mod = 0.85 + 0.15 * np.sin(2 * np.pi * (2.0 / dur) * t)
    return (0.65 * np.sin(2 * np.pi * f1 * t) + 0.35 * np.sin(2 * np.pi * f2 * t)) * mod


# =============================================================================
# 1. DYNAMIC LAYERED BIOME MUSIC STEMS (EXPLORATION & COMBAT + BOSS)
# =============================================================================

def generate_music():
    print("Generating Dynamic Layered Biome Music Stems (MP3)...")

    # --- A. TENOCHTITLAN & TIKAL (112 BPM, 8 bars = 17.143s) ---
    bpm = 112.0
    beat = 60.0 / bpm
    dur = beat * 32.0
    n = int(round(dur * SR))

    # D minor pentatonic: D4=293.66, F4=349.23, G4=392.00, A4=440.00, C5=523.25, D5=587.33
    melody_exp = [
        (0, 587.33, 1.8), (2, 523.25, 1.0), (3, 440.0, 1.5), (5, 392.0, 1.2), (6.5, 349.23, 1.4),
        (8, 293.66, 2.2), (11, 349.23, 0.9), (12, 440.0, 1.8), (14.5, 392.0, 1.3),
        (16, 587.33, 1.6), (18, 698.46, 1.1), (19.5, 587.33, 1.4), (21.5, 523.25, 1.2), (23, 440.0, 1.8),
        (25.5, 392.0, 1.2), (27, 349.23, 1.5), (29, 293.66, 2.5),
    ]
    exp_buf = np.zeros((n, 2))
    drone = synth_drone(73.42, dur) * 0.16
    exp_buf[:, 0] += drone
    exp_buf[:, 1] += drone
    for b, hz, l in melody_exp:
        add_stereo(exp_buf, b * beat, synth_clay_flute(hz, l * beat), 0.34, pan=-0.18)
    for step in range(32):
        t_s = step * beat
        if step % 4 == 0:
            add_stereo(exp_buf, t_s, synth_teponaztli(220.0), 0.28, pan=0.22)
        elif step % 4 == 2:
            add_stereo(exp_buf, t_s, synth_teponaztli(293.66), 0.24, pan=-0.22)
        if step % 2 == 1:
            add_stereo(exp_buf, t_s, synth_shaker(), 0.16, pan=0.35)
    exp_buf = simple_reverb(exp_buf, 0.28, seamless=True)
    save_mp3(exp_buf, os.path.join(MUSIC_DIR, "bgm_meso_explore.mp3"), bitrate="96k", lufs=-14.5)

    # Mesoamerica COMBAT stem: driving Huehuetl war drums + syncopated Teponaztli + intense flute
    cmb_buf = np.zeros((n, 2))
    cmb_buf[:, 0] += synth_drone(73.42, dur) * 0.20
    cmb_buf[:, 1] += synth_drone(73.42, dur) * 0.20
    for step in range(64):  # 8th-note grid
        t_s = step * (beat * 0.5)
        pat = step % 8
        if pat in (0, 3, 6):
            add_stereo(cmb_buf, t_s, synth_huehuetl_djembe(82.0, slap=False), 0.55, pan=0.0)
        if pat in (2, 5, 7):
            add_stereo(cmb_buf, t_s, synth_huehuetl_djembe(165.0, slap=True), 0.38, pan=-0.25 if pat == 2 else 0.25)
        if pat in (0, 2, 4, 6):
            add_stereo(cmb_buf, t_s, synth_teponaztli(293.66 if pat % 4 == 0 else 220.0), 0.32, pan=0.3)
        add_stereo(cmb_buf, t_s, synth_shaker(0.065), 0.18 if pat % 2 == 0 else 0.11, pan=-0.35)
    for b, hz, l in melody_exp:
        add_stereo(cmb_buf, b * beat, synth_clay_flute(hz, l * beat * 0.85), 0.38, pan=-0.12)
    for bar in (0, 16):
        add_stereo(cmb_buf, bar * beat, synth_conch_horn(146.83, 1.3), 0.24, pan=0.2)
    cmb_buf = simple_reverb(cmb_buf, 0.22, seamless=True)
    save_mp3(cmb_buf, os.path.join(MUSIC_DIR, "bgm_meso_combat.mp3"), bitrate="96k", lufs=-13.5)

    # --- B. GREAT ZIMBABWE & MEROE (116 BPM, 8 bars = 16.55s) ---
    bpm2 = 116.0
    beat2 = 60.0 / bpm2
    dur2 = beat2 * 32.0
    n2 = int(round(dur2 * SR))
    # E Dorian / Zimbabwean Mbira hexatonic: E4=329.63, F#4=369.99, G4=392, A4=440, B4=493.88, D5=587.33, E5=659.25
    mbira_cycle = [329.63, 493.88, 392.0, 587.33, 440.0, 659.25, 493.88, 369.99]
    balafon_bass = [164.81, 196.0, 220.0, 146.83]

    af_exp = np.zeros((n2, 2))
    d2 = synth_drone(82.41, dur2) * 0.15
    af_exp[:, 0] += d2
    af_exp[:, 1] += d2
    for step in range(64):
        t_s = step * (beat2 * 0.5)
        hz = mbira_cycle[step % len(mbira_cycle)] * (1.0 if (step // 16) % 2 == 0 else 1.12246 if step % 8 == 3 else 1.0)
        add_stereo(af_exp, t_s, synth_mbira(hz, 0.85), 0.26 if step % 2 == 0 else 0.18, pan=-0.28 if step % 2 == 0 else 0.28)
        if step % 4 == 0:
            bhz = balafon_bass[(step // 8) % len(balafon_bass)]
            add_stereo(af_exp, t_s, synth_balafon(bhz, 0.55), 0.30, pan=0.14)
        if step % 8 == 0:
            add_stereo(af_exp, t_s, synth_huehuetl_djembe(78.0, slap=False), 0.26, pan=0.0)
    af_exp = simple_reverb(af_exp, 0.26, seamless=True)
    save_mp3(af_exp, os.path.join(MUSIC_DIR, "bgm_africa_explore.mp3"), bitrate="96k", lufs=-14.5)

    # Africa COMBAT stem: driving Djembe + Dunun + urgent interlocking Balafon & Mbira
    af_cmb = af_exp.copy() * 0.78
    for step in range(64):
        t_s = step * (beat2 * 0.5)
        p = step % 8
        if p in (0, 3, 4):
            add_stereo(af_cmb, t_s, synth_huehuetl_djembe(74.0, slap=False), 0.58, pan=0.0)
        if p in (1, 2, 5, 6, 7):
            add_stereo(af_cmb, t_s, synth_huehuetl_djembe(185.0, slap=(p in (2, 6))), 0.40, pan=-0.3 if p % 2 else 0.3)
        if p in (0, 2, 3, 5, 6):
            add_stereo(af_cmb, t_s, synth_balafon(mbira_cycle[(step + 2) % len(mbira_cycle)], 0.38), 0.26, pan=0.22)
        add_stereo(af_cmb, t_s, synth_shaker(0.06), 0.16, pan=-0.3)
    af_cmb = simple_reverb(af_cmb, 0.20, seamless=True)
    save_mp3(af_cmb, os.path.join(MUSIC_DIR, "bgm_africa_combat.mp3"), bitrate="96k", lufs=-13.5)

    # --- C. BENIN & LALIBELA (110 BPM, 8 bars = 17.45s) ---
    bpm3 = 110.0
    beat3 = 60.0 / bpm3
    dur3 = beat3 * 32.0
    n3 = int(round(dur3 * SR))

    bn_exp = np.zeros((n3, 2))
    d3 = synth_drone(65.41, dur3) * 0.18
    bn_exp[:, 0] += d3
    bn_exp[:, 1] += d3
    # Ceremonial talking drum call-and-response + warm bronze horns
    td_phrases = [
        (0, 115, 165), (1.5, 160, 120), (3, 130, 195), (6, 150, 110),
        (8, 120, 180), (10, 175, 135), (12, 140, 210), (14, 185, 125),
        (16, 115, 170), (17.5, 165, 125), (19, 135, 200), (22, 160, 115),
        (24, 125, 185), (26, 180, 130), (28, 145, 195), (30, 165, 115),
    ]
    for b, f0, f1 in td_phrases:
        add_stereo(bn_exp, b * beat3, synth_talking_drum(f0, f1, 0.46), 0.42, pan=-0.18)
    for b, hz in [(0, 130.81), (8, 155.56), (16, 174.61), (24, 196.0)]:
        add_stereo(bn_exp, b * beat3, synth_conch_horn(hz, 2.2), 0.20, pan=0.25)
    for step in range(32):
        if step % 2 == 0:
            add_stereo(bn_exp, step * beat3, synth_balafon(261.63 if step % 4 == 0 else 311.13, 0.42), 0.19, pan=0.3)
    bn_exp = simple_reverb(bn_exp, 0.30, seamless=True)
    save_mp3(bn_exp, os.path.join(MUSIC_DIR, "bgm_benin_explore.mp3"), bitrate="96k", lufs=-14.5)

    # Benin COMBAT stem: Polyrhythmic West African war drums + fierce talking drum + brass swells
    bn_cmb = bn_exp.copy() * 0.75
    for step in range(64):
        t_s = step * (beat3 * 0.5)
        p = step % 12  # 12/8 West African bell-cycle polyrhythm feel!
        if p in (0, 4, 6, 10):
            add_stereo(bn_cmb, t_s, synth_huehuetl_djembe(68.0, slap=False), 0.58, pan=0.0)
        if p in (2, 5, 7, 9, 11):
            add_stereo(bn_cmb, t_s, synth_huehuetl_djembe(175.0, slap=True), 0.42, pan=-0.28 if p % 2 else 0.28)
        if p in (0, 2, 4, 7, 9):
            # Iron agogo bell timeline
            add_stereo(bn_cmb, t_s, synth_mbira(783.99 if p in (0, 7) else 587.33, 0.16), 0.18, pan=0.35)
    for b, hz in [(0, 196.0), (8, 233.08), (16, 261.63), (24, 196.0)]:
        add_stereo(bn_cmb, b * beat3, synth_conch_horn(hz, 1.4), 0.28, pan=-0.2)
    bn_cmb = simple_reverb(bn_cmb, 0.22, seamless=True)
    save_mp3(bn_cmb, os.path.join(MUSIC_DIR, "bgm_benin_combat.mp3"), bitrate="96k", lufs=-13.5)

    # --- D. BOSS THEME: ECLIPSE SOVEREIGN (136 BPM, 8 bars = 14.12s) ---
    bpmB = 136.0
    beatB = 60.0 / bpmB
    durB = beatB * 32.0
    nB = int(round(durB * SR))
    boss_buf = np.zeros((nB, 2))
    db = synth_drone(65.41, durB) * 0.24
    boss_buf[:, 0] += db
    boss_buf[:, 1] += db

    # Relentless double-time African & Aztec war drums
    for step in range(64):
        t_s = step * (beatB * 0.5)
        p = step % 8
        if p in (0, 2, 3, 5, 6):
            add_stereo(boss_buf, t_s, synth_huehuetl_djembe(70.0 if p in (0, 3) else 102.0, slap=False), 0.62, pan=0.0)
        if p in (1, 4, 7):
            add_stereo(boss_buf, t_s, synth_huehuetl_djembe(195.0, slap=True), 0.45, pan=-0.3 if p == 1 else 0.3)
        if p % 2 == 0:
            add_stereo(boss_buf, t_s, synth_teponaztli(261.63 if p % 4 == 0 else 196.0, 0.18), 0.32, pan=0.25)
        add_stereo(boss_buf, t_s, synth_shaker(0.055), 0.17, pan=-0.35)

    # Fused Conch-shell Atecocolli brass blasts + dramatic soaring flute hook
    for b, hz in [(0, 130.81), (4, 155.56), (8, 174.61), (12, 196.0), (16, 130.81), (20, 196.0), (24, 185.0), (28, 146.83)]:
        add_stereo(boss_buf, b * beatB, synth_conch_horn(hz, 1.35), 0.36, pan=-0.18)
    boss_hook = [
        (0, 523.25, 1.0), (1.5, 622.25, 1.0), (3, 783.99, 1.8), (5.5, 698.46, 1.0), (7, 622.25, 1.0),
        (8, 523.25, 1.5), (10, 466.16, 1.0), (11.5, 523.25, 1.5), (14, 392.0, 1.8),
        (16, 523.25, 1.0), (17.5, 622.25, 1.0), (19, 783.99, 1.4), (21, 932.33, 1.5), (23, 783.99, 1.6),
        (25.5, 698.46, 1.2), (27, 622.25, 1.2), (28.5, 587.33, 1.5), (30.5, 523.25, 1.4),
    ]
    for b, hz, l in boss_hook:
        add_stereo(boss_buf, b * beatB, synth_clay_flute(hz, l * beatB), 0.34, pan=0.18)
        add_stereo(boss_buf, b * beatB, synth_mbira(hz, 0.45), 0.18, pan=-0.22)
    boss_buf = simple_reverb(boss_buf, 0.24, seamless=True)
    save_mp3(boss_buf, os.path.join(MUSIC_DIR, "bgm_boss_eclipse.mp3"), bitrate="96k", lufs=-13.0)

    # --- E. ARTIFACT / LORE DISCOVERY STINGER (3.2s) ---
    durS = 3.2
    nS = int(durS * SR)
    st_buf = np.zeros((nS, 2))
    # Shimmering pentatonic chime cascade + resonant stone chord
    chord_notes = [(0.0, 293.66), (0.08, 440.0), (0.16, 587.33), (0.26, 739.99), (0.36, 880.0), (0.48, 1174.66)]
    for t0, hz in chord_notes:
        add_stereo(st_buf, t0, synth_mbira(hz, 2.3), 0.34, pan=(t0 - 0.24) * 1.4)
    add_stereo(st_buf, 0.02, synth_conch_horn(146.83, 2.2), 0.20, pan=0.0)
    st_buf = simple_reverb(st_buf, 0.35, seamless=False)
    save_mp3(st_buf, os.path.join(MUSIC_DIR, "stinger_artifact.mp3"), bitrate="112k", target_peak_db=-3.0)


# =============================================================================
# 2. BIOME AMBIENT SOUNDSCAPES (SEAMLESS 7s LOOPS)
# =============================================================================

def make_seamless_noise_bed(dur: float, lo_hz: float, hi_hz: float, lfo_hz: float = 0.28) -> np.ndarray:
    """Builds a 100% seamless cross-faded filtered stereo wind/rain bed."""
    n = int(dur * SR)
    raw_l = bandpass(rng.normal(0, 1, n), lo_hz, hi_hz)
    raw_r = bandpass(rng.normal(0, 1, n), lo_hz, hi_hz)
    t = np.arange(n) / SR
    lfo_c = round(lfo_hz * dur) / dur
    mod_l = 0.78 + 0.22 * np.sin(2 * np.pi * lfo_c * t)
    mod_r = 0.78 + 0.22 * np.sin(2 * np.pi * lfo_c * t + 1.3)
    return np.stack([raw_l * mod_l, raw_r * mod_r], axis=1)


def generate_ambience():
    print("Generating Seamless Biome Ambient Soundscapes (MP3)...")
    dur = 7.0
    n = int(dur * SR)

    # 1. Tenochtitlan: Warm sunlit plaza wind + subtle crackling temple fire braziers
    amb_ten = make_seamless_noise_bed(dur, 140, 720, 0.28) * 0.55
    for k in range(36):
        t0 = rng.uniform(0.1, dur - 0.1)
        crackle = bandpass(rng.normal(0, 1, int(0.025 * SR)), 1800, 6500) * np.exp(-np.arange(int(0.025 * SR)) / (0.006 * SR))
        add_stereo(amb_ten, t0, crackle, rng.uniform(0.15, 0.42), pan=rng.uniform(-0.7, 0.7))
    save_mp3(amb_ten, os.path.join(AMB_DIR, "amb_tenochtitlan.mp3"), bitrate="64k", lufs=-22.0)

    # 2. Tikal: Echoing subterranean cenote water drips + humid cavern air
    amb_tik = make_seamless_noise_bed(dur, 90, 420, 0.22) * 0.45
    for k in range(11):
        t0 = rng.uniform(0.2, dur - 0.4)
        dn = int(0.14 * SR)
        dt = np.arange(dn) / SR
        f0 = rng.uniform(750, 1450)
        f = f0 * (1.0 + 0.85 * (dt / 0.14))
        drip = np.sin(2 * np.pi * np.cumsum(f) / SR) * np.exp(-dt * 28.0)
        add_stereo(amb_tik, t0, drip, rng.uniform(0.32, 0.65), pan=rng.uniform(-0.8, 0.8))
    amb_tik = simple_reverb(amb_tik, 0.45, seamless=True)
    save_mp3(amb_tik, os.path.join(AMB_DIR, "amb_tikal.mp3"), bitrate="64k", lufs=-22.0)

    # 3. Great Zimbabwe: Open dusk savanna wind sweeping over granite ridges
    amb_zim = make_seamless_noise_bed(dur, 180, 980, 0.35) * 0.65
    save_mp3(amb_zim, os.path.join(AMB_DIR, "amb_zimbabwe.mp3"), bitrate="64k", lufs=-22.0)

    # 4. Meroe: Desert night wind + eerie low pyramid resonance
    amb_mer = make_seamless_noise_bed(dur, 120, 640, 0.25) * 0.55
    hum = synth_drone(110.0, dur) * 0.08
    amb_mer[:, 0] += hum
    amb_mer[:, 1] += hum
    save_mp3(amb_mer, os.path.join(AMB_DIR, "amb_meroe.mp3"), bitrate="64k", lufs=-22.0)

    # 5. Benin: Tropical monsoon rain bed + distant rolling thunder
    amb_ben = make_seamless_noise_bed(dur, 600, 5200, 0.3) * 0.55
    tn = int(2.4 * SR)
    tt = np.arange(tn) / SR
    thunder = lowpass(rng.normal(0, 1, tn), 115) * np.sin(np.pi * tt / 2.4) ** 1.6 * 1.4
    add_stereo(amb_ben, 2.1, thunder, 0.85, pan=0.25)
    save_mp3(amb_ben, os.path.join(AMB_DIR, "amb_benin.mp3"), bitrate="64k", lufs=-21.0)

    # 6. Lalibela: Deep monolithic rock-hewn chamber wind resonance
    amb_lal = make_seamless_noise_bed(dur, 100, 480, 0.2) * 0.5
    hum2 = synth_drone(98.0, dur) * 0.11
    amb_lal[:, 0] += hum2
    amb_lal[:, 1] += hum2
    amb_lal = simple_reverb(amb_lal, 0.4, seamless=True)
    save_mp3(amb_lal, os.path.join(AMB_DIR, "amb_lalibela.mp3"), bitrate="64k", lufs=-22.0)


# =============================================================================
# 3. TACTILE SILKSONG / DEAD CELLS SFX (-6 dBFS PEAK)
# =============================================================================

def generate_sfx():
    print("Generating Tactile Silksong/Dead Cells Combat & Movement SFX (MP3)...")

    def write_sfx(name: str, sig: np.ndarray):
        save_mp3(sig, os.path.join(SFX_DIR, f"{name}.mp3"), bitrate="112k", target_peak_db=-6.0)

    # 1. Footstep on carved stone
    n = int(0.085 * SR)
    t = np.arange(n) / SR
    tap = bandpass(rng.normal(0, 1, n), 700, 3200) * np.exp(-t * 68.0) + np.sin(2 * np.pi * 135 * t) * np.exp(-t * 52.0) * 0.45
    write_sfx("footstep_stone", tap)

    # 2. Jump whoosh
    n = int(0.16 * SR)
    t = np.arange(n) / SR
    f = 220 + 480 * (t / 0.16)
    whoosh = bandpass(rng.normal(0, 1, n), 450, 2600) * np.sin(np.pi * t / 0.16) * 0.65 + np.sin(2 * np.pi * np.cumsum(f) / SR) * np.exp(-t * 16) * 0.35
    write_sfx("jump", whoosh)

    # 3. Heavy LAND stone thud
    n = int(0.18 * SR)
    t = np.arange(n) / SR
    f = 125 * np.exp(-t * 18.0) + 42
    thud = np.sin(2 * np.pi * np.cumsum(f) / SR) * np.exp(-t * 22.0) + bandpass(rng.normal(0, 1, n), 220, 1400) * np.exp(-t * 36.0) * 0.55
    write_sfx("land_stone", thud)

    # 4. Wall-slide stone scrape
    n = int(0.22 * SR)
    t = np.arange(n) / SR
    scrape = bandpass(rng.normal(0, 1, n), 950, 3800) * np.sin(np.pi * t / 0.22) * 0.85
    write_sfx("wall_slide", scrape)

    # 5. Jaguar Wind-Dash (billowing cloth snap + obsidian wind whoosh)
    n = int(0.24 * SR)
    t = np.arange(n) / SR
    snap = bandpass(rng.normal(0, 1, n), 1400, 5800) * np.exp(-t * 44.0) * 0.9
    wind = bandpass(rng.normal(0, 1, n), 350, 2200) * np.exp(-t * 11.0) * 0.75
    f = 540 * np.exp(-t * 9.0) + 120
    sub = np.sin(2 * np.pi * np.cumsum(f) / SR) * np.exp(-t * 14.0) * 0.4
    write_sfx("dash", snap + wind + sub)

    # 6. Obsidian Silk-Grapple (taut silk zip + stone hook latch)
    n = int(0.26 * SR)
    t = np.arange(n) / SR
    f = 420 + 1350 * (t / 0.26)
    zip_s = np.sin(2 * np.pi * np.cumsum(f) / SR) * np.exp(-t * 10.0) * 0.45 + bandpass(rng.normal(0, 1, n), 1600, 6200) * np.exp(-t * 14.0) * 0.55
    latch = np.sin(2 * np.pi * 1650 * t) * np.exp(-((t - 0.04) ** 2) / 0.0004) * 0.75
    write_sfx("grapple", zip_s + latch)

    # 7. Macuahuitl obsidian-wood cleave
    n = int(0.20 * SR)
    t = np.arange(n) / SR
    swish = bandpass(rng.normal(0, 1, n), 520, 3400) * np.exp(-t * 18.0) * 0.85
    edge = np.sin(2 * np.pi * (950 - 650 * t / 0.2) * t) * np.exp(-t * 26.0) * 0.45
    write_sfx("slash_macuahuitl", swish + edge)

    # 8. Jade Twin-Daggers rapid Silksong swish
    n = int(0.13 * SR)
    t = np.arange(n) / SR
    s = bandpass(rng.normal(0, 1, n), 2200, 7800) * np.exp(-t * 28.0) * 0.8 + np.sin(2 * np.pi * 2400 * t) * np.exp(-t * 42.0) * 0.3
    write_sfx("slash_dagger", s)

    # 9. Zulu Iklwa spear sharp thrust
    n = int(0.15 * SR)
    t = np.arange(n) / SR
    s = bandpass(rng.normal(0, 1, n), 1100, 5200) * np.exp(-t * 24.0) * 0.85 + np.sin(2 * np.pi * (1450 - 800 * t / 0.15) * t) * np.exp(-t * 30.0) * 0.35
    write_sfx("slash_spear", s)

    # 10. Shango Axe / Benin Halberd heavy whoosh-cleave
    n = int(0.28 * SR)
    t = np.arange(n) / SR
    f = 320 * np.exp(-t * 8.0) + 65
    s = bandpass(rng.normal(0, 1, n), 240, 1800) * np.exp(-t * 11.0) * 0.8 + np.sin(2 * np.pi * np.cumsum(f) / SR) * np.exp(-t * 12.0) * 0.65
    write_sfx("slash_heavy", s)

    # 11. Nubian Bow / Mayan Atlatl tight twang + dart zip
    n = int(0.19 * SR)
    t = np.arange(n) / SR
    twang = (np.sin(2 * np.pi * 310 * t) + 0.5 * np.sin(2 * np.pi * 625 * t)) * np.exp(-t * 26.0) * 0.7
    dart = bandpass(rng.normal(0, 1, n), 1800, 6800) * np.exp(-t * 22.0) * 0.65
    write_sfx("ranged_bow", twang + dart)

    # 12. Dead Cells punchy enemy hit-crunch
    n = int(0.17 * SR)
    t = np.arange(n) / SR
    punch = np.sin(2 * np.pi * (190 * np.exp(-t * 28.0) + 52) * t) * np.exp(-t * 20.0) * 0.9
    crunch = bandpass(rng.normal(0, 1, n), 650, 4200) * np.exp(-t * 36.0) * 0.85
    write_sfx("hit_crunch", np.tanh((punch + crunch) * 1.4))

    # 13. Crisp metallic PARRY ring + harmonic shimmer!
    n = int(0.52 * SR)
    t = np.arange(n) / SR
    ring = (
        0.65 * np.sin(2 * np.pi * 1180 * t) * np.exp(-t * 5.2)
        + 0.48 * np.sin(2 * np.pi * 2385 * t) * np.exp(-t * 7.4)
        + 0.35 * np.sin(2 * np.pi * 3620 * t) * np.exp(-t * 10.5)
        + 0.25 * np.sin(2 * np.pi * 4940 * t) * np.exp(-t * 14.0)
    )
    clang = bandpass(rng.normal(0, 1, n), 2400, 8200) * np.exp(-t * 65.0) * 0.85
    write_sfx("parry", ring + clang)

    # 14. Bright springy Silksong AERIAL_POGO ping!
    n = int(0.24 * SR)
    t = np.arange(n) / SR
    f = 920 + 680 * (1.0 - np.exp(-t * 24.0))
    ping = np.sin(2 * np.pi * np.cumsum(f) / SR) * np.exp(-t * 14.0) * 0.75 + 0.38 * np.sin(2 * np.pi * 2650 * t) * np.exp(-t * 20.0)
    write_sfx("pogo_ping", ping)

    # 15. Apedemak Sun-Slam seismic impact
    n = int(0.45 * SR)
    t = np.arange(n) / SR
    f = 155 * np.exp(-t * 10.0) + 38
    boom = np.sin(2 * np.pi * np.cumsum(f) / SR) * np.exp(-t * 6.5) * 0.95
    debris = bandpass(rng.normal(0, 1, n), 240, 2600) * np.exp(-t * 11.0) * 0.75
    write_sfx("slam", np.tanh((boom + debris) * 1.3))

    # 16. Gold Boss Telegraph Chime (parryable alert glint!)
    n = int(0.28 * SR)
    t = np.arange(n) / SR
    chime = (
        0.65 * np.sin(2 * np.pi * 1567.98 * t) * np.exp(-t * 11.0)
        + 0.45 * np.sin(2 * np.pi * 2349.32 * t) * np.exp(-t * 14.0)
    )
    write_sfx("telegraph_gold", chime)

    # 17. Red Boss Telegraph Horn (unparryable danger alert!)
    n = int(0.32 * SR)
    t = np.arange(n) / SR
    horn = synth_conch_horn(196.0, 0.32) + 0.45 * np.sin(2 * np.pi * 277.18 * t) * np.exp(-t * 7.5)
    write_sfx("telegraph_red", horn)

    # 18. Elemental Co-op Synergy Detonation
    n = int(0.55 * SR)
    t = np.arange(n) / SR
    burst = synth_mbira(880.0, 0.55) * 0.6 + synth_mbira(1318.5, 0.55) * 0.5
    crack = bandpass(rng.normal(0, 1, n), 1200, 7200) * np.exp(-t * 9.0) * 0.7
    sub = np.sin(2 * np.pi * (140 * np.exp(-t * 8.0) + 48) * t) * np.exp(-t * 7.0) * 0.85
    write_sfx("synergy", burst + crack + sub)

    # 19. Destructible Clay Pot Ceramic Shatter
    n = int(0.28 * SR)
    t = np.arange(n) / SR
    shatter = np.zeros(n)
    for k in range(8):
        off = int(k * 0.016 * SR)
        seg = n - off
        if seg <= 0:
            break
        tt = np.arange(seg) / SR
        hz = rng.uniform(1100, 3400)
        shatter[off:] += (np.sin(2 * np.pi * hz * tt) * 0.4 + bandpass(rng.normal(0, 1, seg), 1400, 6200) * 0.5) * np.exp(-tt * 38.0)
    write_sfx("pot_break", shatter)

    # 20. Healing Gourd warm chime
    n = int(0.45 * SR)
    t = np.arange(n) / SR
    heal = synth_mbira(523.25, 0.45) * 0.6 + np.roll(synth_mbira(659.25, 0.45), int(0.08 * SR)) * 0.5
    write_sfx("heal", heal)

    # 21. Boss Death Shatter (slow-mo boom + crystal/stone cascade)
    n = int(0.95 * SR)
    t = np.arange(n) / SR
    boom = np.sin(2 * np.pi * (120 * np.exp(-t * 4.5) + 32) * t) * np.exp(-t * 3.2) * 0.95
    crumble = bandpass(rng.normal(0, 1, n), 320, 4800) * np.exp(-t * 4.2) * 0.75
    shimmer = synth_mbira(783.99, 0.95) * 0.45 + synth_mbira(1174.66, 0.95) * 0.35
    write_sfx("boss_shatter", np.tanh((boom + crumble + shimmer) * 1.25))


def main():
    os.makedirs(MUSIC_DIR, exist_ok=True)
    os.makedirs(AMB_DIR, exist_ok=True)
    os.makedirs(SFX_DIR, exist_ok=True)

    generate_music()
    generate_ambience()
    generate_sfx()

    # Report total footprint
    total_bytes = 0
    file_count = 0
    for root, _, files in os.walk(BASE_DIR):
        for fn in sorted(files):
            if fn.endswith(".mp3"):
                p = os.path.join(root, fn)
                sz = os.path.getsize(p)
                total_bytes += sz
                file_count += 1
    print(f"DONE! Generated {file_count} mastered .mp3 assets — Total size: {total_bytes / (1024 * 1024):.2f} MB")


if __name__ == "__main__":
    main()

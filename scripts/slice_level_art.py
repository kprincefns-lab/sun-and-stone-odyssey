#!/usr/bin/env python3
"""
Slices and defringes the 3 Nano Banana Silksong-style painterly level-art sheets into:
  - public/assets/level/surface_<biome>.jpg  (seamless 256x256 world-space interior stone fills)
  - public/assets/level/platform_<biome>.png (transparent ornate biome architectural ledges)
  - public/assets/level/spike_*.png          (obsidian, basalt, bronze spike clusters)
  - public/assets/level/prop_*.png / fg_*.png (braziers, lanterns, clay pots, vines, pillars, ferns)
Also renders qa/level_art_sheet.png on a dark navy canvas for visual halo verification.
"""
import os
import shutil
import numpy as np
from PIL import Image, ImageDraw
from scipy.ndimage import binary_dilation, binary_erosion

ART_DIR = "/home/antigravity/.gemini/jetski/brain/v1/default/jetski_remote_agents_3p_devbox/2e8bde6d-d7e4-43d4-b941-835339ca928d"
OUT_DIR = "/home/antigravity/sun-and-stone-odyssey/public/assets/level"
RAW_DIR = "/home/antigravity/sun-and-stone-odyssey/assets/raw_level"
QA_DIR = "/home/antigravity/sun-and-stone-odyssey/qa"

SURFACES_SRC = os.path.join(ART_DIR, "silksong_surfaces_sheet_1797814354216.jpg")
PLATFORMS_SRC = os.path.join(ART_DIR, "silksong_trims_platforms_sheet_1797814355570.jpg")
PROPS_SRC = os.path.join(ART_DIR, "silksong_spikes_props_sheet_1797814359027.jpg")


def remove_magenta_bg(img: Image.Image) -> Image.Image:
    """Cleanly strips #FF00FF chroma background and defringes pink/magenta halos."""
    arr = np.array(img.convert("RGBA"), dtype=np.float32)
    r, g, b = arr[:, :, 0], arr[:, :, 1], arr[:, :, 2]

    # Distance from pure magenta + magenta dominance score
    dist_mag = np.sqrt((r - 255.0) ** 2 + g ** 2 + (b - 255.0) ** 2)
    mag_excess = np.minimum(r, b) - g

    # Hard background mask (high magenta dominance or close to #FF00FF)
    bg_hard = (dist_mag < 92.0) | ((mag_excess > 62.0) & (r > 135.0) & (b > 135.0) & (g < 125.0))
    # Soft feather fringe around chroma boundary
    bg_soft = (dist_mag < 142.0) | ((mag_excess > 28.0) & (r > 110.0) & (b > 110.0) & (g < 145.0))

    alpha = np.full(r.shape, 255.0, dtype=np.float32)
    alpha[bg_hard] = 0.0

    # Smooth alpha falloff on edge transition pixels
    edge_zone = bg_soft & ~bg_hard
    if np.any(edge_zone):
        t = np.clip((mag_excess[edge_zone] - 24.0) / 48.0, 0.0, 1.0)
        alpha[edge_zone] = (1.0 - t) * 255.0

    # Defringe remaining edge pixels (remove residual magenta tint from border RGB)
    near_transparent = binary_dilation(alpha < 210.0, iterations=2) & (alpha > 0.0)
    if np.any(near_transparent):
        nr = arr[:, :, 0][near_transparent]
        ng = arr[:, :, 1][near_transparent]
        nb = arr[:, :, 2][near_transparent]
        excess = np.maximum(0.0, np.minimum(nr, nb) - ng)
        # Neutralize magenta spill while keeping warm reds/oranges/golds intact
        arr[:, :, 0][near_transparent] = np.clip(nr - excess * 0.65, 0, 255)
        arr[:, :, 2][near_transparent] = np.clip(nb - excess * 0.85, 0, 255)

    # Tiny 1px cleanup of isolated speckles
    solid = alpha > 40.0
    cleaned = binary_dilation(binary_erosion(solid, iterations=1), iterations=1)
    alpha[~cleaned] = 0.0

    arr[:, :, 3] = np.clip(alpha, 0, 255)
    return Image.fromarray(arr.astype(np.uint8), "RGBA")


def trim_transparent(img: Image.Image, pad: int = 2) -> Image.Image:
    bbox = img.getbbox()
    if not bbox:
        return img
    x0 = max(0, bbox[0] - pad)
    y0 = max(0, bbox[1] - pad)
    x1 = min(img.width, bbox[2] + pad)
    y1 = min(img.height, bbox[3] + pad)
    return img.crop((x0, y0, x1, y1))


def make_seamless_tile(img: Image.Image, size: int = 256) -> Image.Image:
    """Turns a cropped stone patch into a genuinely seamless world-space tile via cross-fade offset."""
    base = img.convert("RGB").resize((size, size), Image.Resampling.LANCZOS)
    arr = np.array(base, dtype=np.float32)
    half = size // 2
    shifted = np.roll(np.roll(arr, half, axis=0), half, axis=1)

    # Smooth diamond/cosine weight: 1 in center of base, 0 at edges (so shifted covers edges seamlessly)
    y = np.linspace(0, 1, size, dtype=np.float32)
    x = np.linspace(0, 1, size, dtype=np.float32)
    wy = 0.5 - 0.5 * np.cos(2.0 * np.pi * y)
    wx = 0.5 - 0.5 * np.cos(2.0 * np.pi * x)
    w = (wy[:, None] * wx[None, :]) ** 0.75
    w3 = w[:, :, None]

    # Slightly darken interior stone (~0.84) so foreground heroes, glowing braziers & top trim edges pop!
    blended = (arr * w3 + shifted * (1.0 - w3)) * 0.84
    return Image.fromarray(np.clip(blended, 0, 255).astype(np.uint8), "RGB")


def main():
    os.makedirs(OUT_DIR, exist_ok=True)
    os.makedirs(RAW_DIR, exist_ok=True)
    os.makedirs(QA_DIR, exist_ok=True)

    # Archive raw sheets in repo
    shutil.copy2(SURFACES_SRC, os.path.join(RAW_DIR, "silksong_surfaces_sheet.jpg"))
    shutil.copy2(PLATFORMS_SRC, os.path.join(RAW_DIR, "silksong_trims_platforms_sheet.jpg"))
    shutil.copy2(PROPS_SRC, os.path.join(RAW_DIR, "silksong_spikes_props_sheet.jpg"))

    # 1. Slice 3x2 Seamless Interior Stone Surfaces
    surf_img = Image.open(SURFACES_SRC)
    sw, sh = surf_img.size
    cw, ch = sw // 3, sh // 2
    biome_grid = [
        ("tenochtitlan", 0, 0),
        ("tikal", 1, 0),
        ("zimbabwe", 2, 0),
        ("meroe", 0, 1),
        ("benin", 1, 1),
        ("lalibela", 2, 1),
    ]
    surfaces_preview = []
    for name, cx, cy in biome_grid:
        # Inset 14px from divider lines to ensure zero black seam borders
        crop = surf_img.crop((cx * cw + 14, cy * ch + 14, (cx + 1) * cw - 14, (cy + 1) * ch - 14))
        tile = make_seamless_tile(crop, 256)
        out_path = os.path.join(OUT_DIR, f"surface_{name}.jpg")
        tile.save(out_path, quality=88, optimize=True)
        surfaces_preview.append((name, tile))
        print(f"Saved seamless surface: {out_path}")

    # 2. Slice 2x3 Ornate Biome Platforms
    plat_img = Image.open(PLATFORMS_SRC)
    pw, ph = plat_img.size
    pcw, pch = pw // 2, ph // 3
    plat_grid = [
        ("tenochtitlan", 0, 0),
        ("tikal", 0, 1),
        ("zimbabwe", 0, 2),
        ("meroe", 1, 0),
        ("benin", 1, 1),
        ("lalibela", 1, 2),
    ]
    plats_preview = []
    for name, cx, cy in plat_grid:
        crop = plat_img.crop((cx * pcw + 8, cy * pch + 8, (cx + 1) * pcw - 8, (cy + 1) * pch - 8))
        rgba = trim_transparent(remove_magenta_bg(crop), pad=2)
        # Scale crisply to ~320px wide (perfect for 2-to-5 tile wide architectural ledges)
        target_w = 320
        target_h = max(32, int(round(rgba.height * (target_w / rgba.width))))
        rgba = rgba.resize((target_w, target_h), Image.Resampling.LANCZOS)
        out_path = os.path.join(OUT_DIR, f"platform_{name}.png")
        rgba.save(out_path, optimize=True)
        plats_preview.append((name, rgba))
        print(f"Saved platform: {out_path} ({rgba.size})")

    # 3. Slice 3x3 Spikes & Interactive Props
    prop_img = Image.open(PROPS_SRC)
    rw, rh = prop_img.size
    rcw, rch = rw // 3, rh // 3
    prop_grid = [
        ("spike_obsidian", 0, 0, 96),
        ("spike_basalt", 1, 0, 96),
        ("spike_bronze", 2, 0, 96),
        ("prop_brazier", 0, 1, 108),
        ("prop_lantern", 1, 1, 108),
        ("prop_clay_pot", 2, 1, 86),
        ("fg_vines", 0, 2, 220),
        ("fg_pillar", 1, 2, 220),
        ("prop_fern", 2, 2, 110),
    ]
    props_preview = []
    for name, cx, cy, max_dim in prop_grid:
        crop = prop_img.crop((cx * rcw + 4, cy * rch + 4, (cx + 1) * rcw - 4, (cy + 1) * rch - 4))
        rgba = trim_transparent(remove_magenta_bg(crop), pad=2)
        scale = min(max_dim / rgba.width, max_dim / rgba.height)
        nw = max(16, int(round(rgba.width * scale)))
        nh = max(16, int(round(rgba.height * scale)))
        rgba = rgba.resize((nw, nh), Image.Resampling.LANCZOS)
        out_path = os.path.join(OUT_DIR, f"{name}.png")
        rgba.save(out_path, optimize=True)
        props_preview.append((name, rgba))
        print(f"Saved prop: {out_path} ({rgba.size})")

    # 4. Build Verification Contact Sheet (qa/level_art_sheet.png)
    sheet = Image.new("RGB", (1120, 760), (14, 18, 32))
    draw = ImageDraw.Draw(sheet)
    draw.text((16, 12), "SILKSONG LEVEL ART VERIFICATION — SEAMLESS SURFACES, PLATFORMS, SPIKES & PROPS", fill=(253, 224, 71))

    # Row 1: 6 Seamless surfaces
    for i, (name, tile) in enumerate(surfaces_preview):
        x = 16 + i * 180
        sheet.paste(tile.resize((164, 140)), (x, 42))
        draw.text((x + 4, 186), f"surface_{name}", fill=(226, 232, 240))

    # Row 2: 6 Platforms
    for i, (name, pimg) in enumerate(plats_preview):
        col = i % 3
        row = i // 3
        x = 16 + col * 365
        y = 220 + row * 120
        draw.rectangle([x, y, x + 345, y + 106], fill=(22, 29, 48), outline=(71, 85, 105))
        scale = min(320 / pimg.width, 84 / pimg.height)
        disp = pimg.resize((int(pimg.width * scale), int(pimg.height * scale)), Image.Resampling.LANCZOS)
        sheet.paste(disp, (x + (345 - disp.width) // 2, y + 8), disp)
        draw.text((x + 8, y + 88), f"platform_{name}", fill=(253, 224, 71))

    # Row 3: 9 Props & Spikes
    for i, (name, pr) in enumerate(props_preview):
        x = 16 + i * 121
        y = 480
        draw.rectangle([x, y, x + 114, y + 240], fill=(22, 29, 48), outline=(71, 85, 105))
        scale = min(100 / pr.width, 195 / pr.height)
        disp = pr.resize((int(pr.width * scale), int(pr.height * scale)), Image.Resampling.LANCZOS)
        sheet.paste(disp, (x + (114 - disp.width) // 2, y + (210 - disp.height) // 2), disp)
        draw.text((x + 4, y + 218), name[:15], fill=(148, 163, 184))

    qa_path = os.path.join(QA_DIR, "level_art_sheet.png")
    sheet.save(qa_path)
    print(f"Saved verification contact sheet: {qa_path}")


if __name__ == "__main__":
    main()

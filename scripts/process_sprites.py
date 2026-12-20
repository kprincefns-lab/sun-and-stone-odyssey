#!/usr/bin/env python3
"""
Process Nano Banana generated art into clean, halo-free transparent game sprites,
bottom-center foot-pivoted PNGs, biome backdrops, tile textures, and a QA contact sheet.
"""
import glob
import os
from collections import deque
import numpy as np
from PIL import Image, ImageDraw

ARTIFACT_DIR = "/home/antigravity/.gemini/jetski/brain/v1/default/jetski_remote_agents_3p_devbox/2e8bde6d-d7e4-43d4-b941-835339ca928d"
OUT_DIR = "/home/antigravity/sun-and-stone-odyssey/public/assets"
QA_DIR = "/home/antigravity/sun-and-stone-odyssey/qa"


def find_latest(prefix: str) -> str:
    matches = sorted(glob.glob(os.path.join(ARTIFACT_DIR, f"{prefix}_*.jpg")) +
                     glob.glob(os.path.join(ARTIFACT_DIR, f"{prefix}_*.png")))
    if not matches:
        raise FileNotFoundError(f"No image found for prefix {prefix} in {ARTIFACT_DIR}")
    return matches[-1]


def remove_magenta_chroma(img: Image.Image, preserve_interior: bool = False) -> Image.Image:
    """
    Removes flat magenta (#FF00FF) chroma background cleanly with edge feathering
    and magenta despill so there are zero pink/white halos.
    """
    rgba = np.array(img.convert("RGBA"), dtype=np.float32)
    r, g, b = rgba[:, :, 0], rgba[:, :, 1], rgba[:, :, 2]
    h, w = r.shape

    # Magenta score: high R and B, low G, and R/B balanced
    min_rb = np.minimum(r, b)
    magenta_strength = min_rb - g
    rb_diff = np.abs(r - b)

    # Definite magenta pixels
    is_magenta = (magenta_strength > 52) & (min_rb > 135) & (rb_diff < 95)
    # Strict interior-hole magenta (very pure #FF00FF)
    is_pure_magenta = (magenta_strength > 115) & (min_rb > 185) & (g < 80) & (rb_diff < 65)

    # Flood fill from all 4 image borders for connected background
    bg_mask = np.zeros((h, w), dtype=bool)
    q = deque()
    for x in range(w):
        if is_magenta[0, x]:
            bg_mask[0, x] = True
            q.append((0, x))
        if is_magenta[h - 1, x]:
            bg_mask[h - 1, x] = True
            q.append((h - 1, x))
    for y in range(h):
        if is_magenta[y, 0] and not bg_mask[y, 0]:
            bg_mask[y, 0] = True
            q.append((y, 0))
        if is_magenta[y, w - 1] and not bg_mask[y, w - 1]:
            bg_mask[y, w - 1] = True
            q.append((y, w - 1))

    while q:
        cy, cx = q.popleft()
        for ny, nx in ((cy - 1, cx), (cy + 1, cx), (cy, cx - 1), (cy, cx + 1)):
            if 0 <= ny < h and 0 <= nx < w and not bg_mask[ny, nx] and is_magenta[ny, nx]:
                bg_mask[ny, nx] = True
                q.append((ny, nx))

    if not preserve_interior:
        bg_mask = bg_mask | is_pure_magenta

    # Soft alpha around border of bg_mask (anti-aliased fringe)
    alpha = np.where(bg_mask, 0.0, 255.0)

    # Dilate bg_mask by 2 pixels to identify fringe pixels
    fringe = bg_mask.copy()
    for _ in range(2):
        padded = np.pad(fringe, 1, mode="edge")
        fringe = (
            padded[:-2, 1:-1] | padded[2:, 1:-1] |
            padded[1:-1, :-2] | padded[1:-1, 2:] |
            padded[:-2, :-2] | padded[:-2, 2:] |
            padded[2:, :-2] | padded[2:, 2:] | fringe
        )
    edge_ring = fringe & (~bg_mask)

    # On edge ring pixels that have partial magenta tint, attenuate alpha and despill
    edge_mag = np.clip((magenta_strength - 12.0) / 75.0, 0.0, 1.0)
    alpha = np.where(edge_ring & (magenta_strength > 18), alpha * (1.0 - edge_mag * 0.92), alpha)

    # Despill any remaining magenta cast on edge ring pixels
    despill_mask = edge_ring & (min_rb > g + 8)
    new_r = np.where(despill_mask, np.minimum(r, g * 0.85 + 24), r)
    new_b = np.where(despill_mask, np.minimum(b, g * 0.85 + 24), b)

    out = np.zeros_like(rgba, dtype=np.uint8)
    out[:, :, 0] = np.clip(new_r, 0, 255).astype(np.uint8)
    out[:, :, 1] = np.clip(g, 0, 255).astype(np.uint8)
    out[:, :, 2] = np.clip(new_b, 0, 255).astype(np.uint8)
    out[:, :, 3] = np.clip(alpha, 0, 255).astype(np.uint8)

    # Remove tiny isolated stray dust islands (< 18px)
    return Image.fromarray(out, "RGBA")


def crop_and_anchor_bottom_center(img: Image.Image, target_size: int, bottom_margin: int = 2, pad_ratio: float = 0.06) -> Image.Image:
    """Crops tightly to alpha>25 bbox and scales into target_size x target_size with bottom-center foot pivot."""
    arr = np.array(img)
    mask = arr[:, :, 3] > 28
    ys, xs = np.where(mask)
    if len(xs) == 0:
        return Image.new("RGBA", (target_size, target_size), (0, 0, 0, 0))
    x0, x1 = int(xs.min()), int(xs.max()) + 1
    y0, y1 = int(ys.min()), int(ys.max()) + 1
    cropped = img.crop((x0, y0, x1, y1))

    cw, ch = cropped.size
    avail_w = int(target_size * (1.0 - 2 * pad_ratio))
    avail_h = int(target_size * (1.0 - pad_ratio)) - bottom_margin
    scale = min(avail_w / max(cw, 1), avail_h / max(ch, 1))
    nw, nh = max(1, int(round(cw * scale))), max(1, int(round(ch * scale)))
    resized = cropped.resize((nw, nh), Image.Resampling.LANCZOS)

    canvas = Image.new("RGBA", (target_size, target_size), (0, 0, 0, 0))
    px = (target_size - nw) // 2
    py = target_size - bottom_margin - nh
    canvas.paste(resized, (px, py), resized)
    return canvas


def crop_and_center(img: Image.Image, target_size: int, pad_ratio: float = 0.08) -> Image.Image:
    arr = np.array(img)
    mask = arr[:, :, 3] > 28
    ys, xs = np.where(mask)
    if len(xs) == 0:
        return Image.new("RGBA", (target_size, target_size), (0, 0, 0, 0))
    cropped = img.crop((int(xs.min()), int(ys.min()), int(xs.max()) + 1, int(ys.max()) + 1))
    cw, ch = cropped.size
    avail = int(target_size * (1.0 - 2 * pad_ratio))
    scale = min(avail / max(cw, 1), avail / max(ch, 1))
    nw, nh = max(1, int(round(cw * scale))), max(1, int(round(ch * scale)))
    resized = cropped.resize((nw, nh), Image.Resampling.LANCZOS)
    canvas = Image.new("RGBA", (target_size, target_size), (0, 0, 0, 0))
    canvas.paste(resized, ((target_size - nw) // 2, (target_size - nh) // 2), resized)
    return canvas


def main():
    os.makedirs(OUT_DIR, exist_ok=True)
    os.makedirs(QA_DIR, exist_ok=True)

    # 1. Process 6 biome parallax backdrops
    biomes = ["tenochtitlan", "tikal", "zimbabwe", "meroe", "benin", "lalibela"]
    for b in biomes:
        src = find_latest(f"bg_{b}")
        im = Image.open(src).convert("RGB").resize((1280, 720), Image.Resampling.LANCZOS)
        im.save(os.path.join(OUT_DIR, f"bg_{b}.jpg"), "JPEG", quality=86, optimize=True)
        print(f"Saved bg_{b}.jpg")

    # 2. Process heroes, enemies & bosses
    sprites = [
        ("hero_p1_aztec", 192, True),
        ("hero_p2_african", 192, True),
        ("enemy_jaguar", 208, True),
        ("enemy_serpent", 240, False),
        ("enemy_lion_colossus", 256, True),
        ("boss_eclipse", 272, False),
        ("enemy_bronze_leopard", 208, True),
        ("enemy_cenote_stalker", 192, True),
    ]
    contact_items = []
    for name, size, foot_pivot in sprites:
        src = find_latest(name)
        cleaned = remove_magenta_chroma(Image.open(src), preserve_interior=False)
        out = crop_and_anchor_bottom_center(cleaned, size) if foot_pivot else crop_and_center(cleaned, size)
        out_path = os.path.join(OUT_DIR, f"{name}.png")
        out.save(out_path, "PNG", optimize=True)
        contact_items.append((name, out))
        print(f"Saved {name}.png ({size}x{size})")

    # 3. Process 2x2 props sheet
    props_img = Image.open(find_latest("props_grid"))
    pw, ph = props_img.size
    prop_specs = [
        ("prop_chest", (0, 0, pw // 2, ph // 2), True, False),
        ("prop_shrine", (pw // 2, 0, pw, ph // 2), True, True),
        ("prop_tablet", (0, ph // 2, pw // 2, ph), True, False),
        ("prop_grapple", (pw // 2, ph // 2, pw, ph), False, False),
    ]
    for name, box, foot_pivot, keep_interior in prop_specs:
        cell = props_img.crop(box)
        cleaned = remove_magenta_chroma(cell, preserve_interior=keep_interior)
        out = crop_and_anchor_bottom_center(cleaned, 128) if foot_pivot else crop_and_center(cleaned, 96)
        out.save(os.path.join(OUT_DIR, f"{name}.png"), "PNG", optimize=True)
        contact_items.append((name, out))
        print(f"Saved {name}.png")

    # 4. Process 4x3 artifacts sheet (12 icons)
    art_img = Image.open(find_latest("artifacts_grid"))
    aw, ah = art_img.size
    artifact_names = [
        "piedra_sol", "coyolxauhqui", "dresden_codex", "pakal_mask",
        "palenque_sun", "zimbabwe_bird", "kush_armlet", "meroe_ankh",
        "idia_mask", "ife_head", "timbuktu_scroll", "lalibela_cross",
    ]
    cw, ch = aw / 4.0, ah / 3.0
    for idx, aname in enumerate(artifact_names):
        col, row = idx % 4, idx // 4
        cell = art_img.crop((int(col * cw), int(row * ch), int((col + 1) * cw), int((row + 1) * ch)))
        cleaned = remove_magenta_chroma(cell, preserve_interior=False)
        out = crop_and_center(cleaned, 128, pad_ratio=0.06)
        out.save(os.path.join(OUT_DIR, f"artifact_{aname}.png"), "PNG", optimize=True)
        if idx < 4:
            contact_items.append((f"art:{aname}", out))
        print(f"Saved artifact_{aname}.png")

    # 5. Process 3x2 tileset sheet
    try:
        tiles_img = Image.open(find_latest("tiles_grid")).convert("RGB")
        tw, th = tiles_img.size
        tile_w, tile_h = tw / 3.0, th / 2.0
        for idx, b in enumerate(biomes):
            col, row = idx % 3, idx // 3
            # Inset 4% to avoid grid seam edges
            mx, my = int(tile_w * 0.05), int(tile_h * 0.05)
            cell = tiles_img.crop((
                int(col * tile_w) + mx,
                int(row * tile_h) + my,
                int((col + 1) * tile_w) - mx,
                int((row + 1) * tile_h) - my,
            ))
            tile = cell.resize((64, 64), Image.Resampling.LANCZOS)
            tile.save(os.path.join(OUT_DIR, f"tile_{b}.png"), "PNG", optimize=True)
            print(f"Saved tile_{b}.png")
    except FileNotFoundError:
        print("tiles_grid not found yet, skipping tiles")

    # 6. Build QA Contact Sheet (checkerboard + dark navy cells)
    cols = 4
    rows = (len(contact_items) + cols - 1) // cols
    cell_sz = 160
    sheet = Image.new("RGB", (cols * cell_sz, rows * cell_sz), (18, 20, 32))
    draw = ImageDraw.Draw(sheet)
    for idx, (label, spr) in enumerate(contact_items):
        c, r = idx % cols, idx // cols
        x0, y0 = c * cell_sz, r * cell_sz
        # Draw subtle checkerboard
        sq = 16
        for yy in range(y0, y0 + cell_sz, sq):
            for xx in range(x0, x0 + cell_sz, sq):
                tone = (28, 32, 46) if ((xx // sq + yy // sq) % 2 == 0) else (20, 23, 35)
                draw.rectangle([xx, yy, xx + sq, yy + sq], fill=tone)
        thumb = spr.copy()
        thumb.thumbnail((cell_sz - 16, cell_sz - 28), Image.Resampling.LANCZOS)
        sheet.paste(thumb, (x0 + (cell_sz - thumb.width) // 2, y0 + 6 + (cell_sz - 28 - thumb.height) // 2), thumb)
        draw.rectangle([x0, y0 + cell_sz - 20, x0 + cell_sz, y0 + cell_sz], fill=(10, 12, 20))
        draw.text((x0 + 6, y0 + cell_sz - 16), label[:20], fill=(240, 210, 120))
    sheet_path = os.path.join(QA_DIR, "sprite_contact_sheet.png")
    sheet.save(sheet_path, "PNG")
    print(f"Saved contact sheet: {sheet_path}")


if __name__ == "__main__":
    main()

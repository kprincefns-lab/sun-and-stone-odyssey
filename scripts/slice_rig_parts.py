#!/usr/bin/env python3
"""
Slices Nano Banana 2D Cutout Rig Sprite Sheets (P1 Aztec, P2 African) and 12 Weapon Sprites
from solid #FF00FF magenta chroma into clean defringed transparent PNGs, writes
public/assets/rigs/rig_manifest.json with calibrated joint pivots and draw order,
and renders qa/rig_rest_pose_check.png with red joint-pivot dots for visual inspection.
"""
import glob
import json
import math
import os
import shutil
from collections import deque
import numpy as np
from PIL import Image, ImageDraw

ARTIFACT_DIR = "/home/antigravity/.gemini/jetski/brain/v1/default/jetski_remote_agents_3p_devbox/2e8bde6d-d7e4-43d4-b941-835339ca928d"
REPO_ROOT = "/home/antigravity/sun-and-stone-odyssey"
RAW_RIGS_DIR = os.path.join(REPO_ROOT, "assets/raw_rigs")
RIGS_OUT_DIR = os.path.join(REPO_ROOT, "public/assets/rigs")
WEAPONS_OUT_DIR = os.path.join(REPO_ROOT, "public/assets/weapons")
QA_DIR = os.path.join(REPO_ROOT, "qa")


def find_latest(prefix: str) -> str:
    matches = sorted(
        glob.glob(os.path.join(ARTIFACT_DIR, f"{prefix}_*.jpg"))
        + glob.glob(os.path.join(ARTIFACT_DIR, f"{prefix}_*.png"))
    )
    if not matches:
        raise FileNotFoundError(f"No generated image for prefix {prefix}")
    return matches[-1]


def remove_magenta_chroma(img: Image.Image) -> Image.Image:
    """Clean flood-fill + pure-interior magenta removal with edge despill (zero pink/white halos)."""
    rgba = np.array(img.convert("RGBA"), dtype=np.float32)
    r, g, b = rgba[:, :, 0], rgba[:, :, 1], rgba[:, :, 2]
    h, w = r.shape

    min_rb = np.minimum(r, b)
    magenta_strength = min_rb - g
    rb_diff = np.abs(r - b)

    is_magenta = (magenta_strength > 48) & (min_rb > 130) & (rb_diff < 100)
    is_pure_magenta = (magenta_strength > 110) & (min_rb > 180) & (g < 85) & (rb_diff < 70)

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

    bg_mask = bg_mask | is_pure_magenta
    alpha = np.where(bg_mask, 0.0, 255.0)

    # 2px anti-aliased fringe ring
    fringe = bg_mask.copy()
    for _ in range(2):
        p = np.pad(fringe, 1, mode="edge")
        fringe = (
            p[:-2, 1:-1] | p[2:, 1:-1] | p[1:-1, :-2] | p[1:-1, 2:]
            | p[:-2, :-2] | p[:-2, 2:] | p[2:, :-2] | p[2:, 2:] | fringe
        )
    edge_ring = fringe & (~bg_mask)

    edge_mag = np.clip((magenta_strength - 10.0) / 72.0, 0.0, 1.0)
    alpha = np.where(edge_ring & (magenta_strength > 16), alpha * (1.0 - edge_mag * 0.94), alpha)

    despill = edge_ring & (min_rb > g + 6)
    new_r = np.where(despill, np.minimum(r, g * 0.86 + 22), r)
    new_b = np.where(despill, np.minimum(b, g * 0.86 + 22), b)

    out = np.zeros_like(rgba, dtype=np.uint8)
    out[:, :, 0] = np.clip(new_r, 0, 255).astype(np.uint8)
    out[:, :, 1] = np.clip(g, 0, 255).astype(np.uint8)
    out[:, :, 2] = np.clip(new_b, 0, 255).astype(np.uint8)
    out[:, :, 3] = np.clip(alpha, 0, 255).astype(np.uint8)
    return Image.fromarray(out, "RGBA")


def trim_alpha(img: Image.Image, pad: int = 2) -> Image.Image:
    arr = np.array(img)
    ys, xs = np.where(arr[:, :, 3] > 28)
    if len(xs) == 0:
        return img
    x0 = max(0, int(xs.min()) - pad)
    y0 = max(0, int(ys.min()) - pad)
    x1 = min(img.width, int(xs.max()) + 1 + pad)
    y1 = min(img.height, int(ys.max()) + 1 + pad)
    return img.crop((x0, y0, x1, y1))


def tint_back_limb(img: Image.Image) -> Image.Image:
    """Applies subtle cool-dark depth shading so back limbs separate cleanly from front limbs."""
    arr = np.array(img, dtype=np.float32)
    arr[:, :, 0] *= 0.64
    arr[:, :, 1] *= 0.60
    arr[:, :, 2] *= 0.70
    return Image.fromarray(np.clip(arr, 0, 255).astype(np.uint8), "RGBA")


def scale_to_max(img: Image.Image, max_dim: int) -> Image.Image:
    w, h = img.size
    s = min(max_dim / max(w, 1), max_dim / max(h, 1), 1.0)
    nw, nh = max(1, int(round(w * s))), max(1, int(round(h * s)))
    return img.resize((nw, nh), Image.Resampling.LANCZOS)


def slice_grid(sheet_img: Image.Image, cols: int, rows: int, names: list[str], max_dim: int = 160) -> dict[str, Image.Image]:
    sw, sh = sheet_img.size
    cw, ch = sw / cols, sh / rows
    parts = {}
    for idx, name in enumerate(names):
        c, r = idx % cols, idx // cols
        cell = sheet_img.crop((int(c * cw), int(r * ch), int((c + 1) * cw), int((r + 1) * ch)))
        cleaned = remove_magenta_chroma(cell)
        trimmed = trim_alpha(cleaned, pad=2)
        parts[name] = scale_to_max(trimmed, max_dim)
    return parts


def process_hero_rig(
    rig_id: str,
    raw_src: str,
    raw_dest_name: str,
    cell_names: list[str],
    derive_back_parts: list[tuple[str, str]],
    part_specs: dict,
    skeleton_geom: dict,
):
    os.makedirs(RAW_RIGS_DIR, exist_ok=True)
    out_dir = os.path.join(RIGS_OUT_DIR, rig_id)
    os.makedirs(out_dir, exist_ok=True)

    # Save raw PNG in assets/raw_rigs/
    raw_img = Image.open(raw_src).convert("RGB")
    raw_img.save(os.path.join(RAW_RIGS_DIR, raw_dest_name), "PNG")

    parts = slice_grid(raw_img, 3, 3, cell_names, max_dim=172)
    for dst_name, src_name in derive_back_parts:
        parts[dst_name] = tint_back_limb(parts[src_name])

    manifest_parts = {}
    for name, pim in parts.items():
        fname = f"{name}.png"
        pim.save(os.path.join(out_dir, fname), "PNG", optimize=True)
        spec = part_specs[name]
        manifest_parts[name] = {
            "src": f"/assets/rigs/{rig_id}/{fname}",
            "naturalW": pim.width,
            "naturalH": pim.height,
            "drawH": spec["drawH"],
            "drawW": round(spec["drawH"] * (pim.width / max(pim.height, 1)), 2),
            "pivotX": spec["pivotX"],
            "pivotY": spec["pivotY"],
        }
    return {
        "id": rig_id,
        "drawOrder": [
            "cape_ribbon",
            "upper_arm_back",
            "forearm_back",
            "offhand_shield",
            "thigh_back",
            "shin_back",
            "torso",
            "cape_collar",
            "head",
            "thigh_front",
            "shin_front",
            "upper_arm_front",
            "forearm_front",
            "weapon",
        ],
        "geometry": skeleton_geom,
        "parts": manifest_parts,
    }, parts


def process_weapons(raw_src: str) -> tuple[dict, dict[str, Image.Image]]:
    os.makedirs(WEAPONS_OUT_DIR, exist_ok=True)
    raw_img = Image.open(raw_src).convert("RGB")
    raw_img.save(os.path.join(RAW_RIGS_DIR, "weapons_sheet.png"), "PNG")

    weapon_order = [
        "macuahuitl", "jade_daggers", "zulu_iklwa", "shango_oshe",
        "benin_halberd", "kush_shotel", "lalibela_glaive", "mayan_atlatl",
        "mambele_kpinga", "nubian_bow", "obsidian_sling", "zimbabwe_chakram",
    ]
    # Calibrated grip anchors (normalized 0..1 on trimmed image) & in-world render lengths
    weapon_meta = {
        "macuahuitl":       {"gripX": 0.16, "gripY": 0.42, "length": 44, "style": "cleave"},
        "jade_daggers":     {"gripX": 0.22, "gripY": 0.50, "length": 30, "style": "flurry"},
        "zulu_iklwa":       {"gripX": 0.24, "gripY": 0.50, "length": 46, "style": "thrust"},
        "shango_oshe":      {"gripX": 0.20, "gripY": 0.50, "length": 48, "style": "heavy"},
        "benin_halberd":    {"gripX": 0.24, "gripY": 0.54, "length": 54, "style": "cleave"},
        "kush_shotel":      {"gripX": 0.18, "gripY": 0.56, "length": 42, "style": "cleave"},
        "lalibela_glaive":  {"gripX": 0.22, "gripY": 0.50, "length": 52, "style": "cleave"},
        "mayan_atlatl":     {"gripX": 0.25, "gripY": 0.62, "length": 36, "style": "ranged"},
        "mambele_kpinga":   {"gripX": 0.20, "gripY": 0.56, "length": 36, "style": "ranged"},
        "nubian_bow":       {"gripX": 0.66, "gripY": 0.50, "length": 36, "style": "bow", "isVertical": True},
        "obsidian_sling":   {"gripX": 0.22, "gripY": 0.35, "length": 32, "style": "ranged"},
        "zimbabwe_chakram": {"gripX": 0.50, "gripY": 0.50, "length": 28, "style": "ranged"},
    }

    sliced = slice_grid(raw_img, 4, 3, weapon_order, max_dim=180)
    manifest_weapons = {}
    for wid, wim in sliced.items():
        fname = f"{wid}.png"
        wim.save(os.path.join(WEAPONS_OUT_DIR, fname), "PNG", optimize=True)
        m = weapon_meta[wid]
        is_vert = m.get("isVertical", False)
        if is_vert:
            draw_h = m["length"]
            draw_w = round(draw_h * (wim.width / max(wim.height, 1)), 2)
        else:
            draw_w = m["length"]
            draw_h = round(draw_w * (wim.height / max(wim.width, 1)), 2)
        manifest_weapons[wid] = {
            "src": f"/assets/weapons/{fname}",
            "naturalW": wim.width,
            "naturalH": wim.height,
            "drawW": draw_w,
            "drawH": draw_h,
            "gripX": m["gripX"],
            "gripY": m["gripY"],
            "style": m["style"],
        }
    return manifest_weapons, sliced


def paste_rotated_part(
    canvas: Image.Image,
    part_img: Image.Image,
    draw_w: float,
    draw_h: float,
    pivot_nx: float,
    pivot_ny: float,
    world_x: float,
    world_y: float,
    angle_rad: float,
    scale: float,
):
    """Exact PIL reproduction of Canvas2D translate(world_x, world_y) -> rotate(angle) -> drawImage(-px, -py, w, h)."""
    pw = max(2, int(round(draw_w * scale)))
    ph = max(2, int(round(draw_h * scale)))
    resized = part_img.resize((pw, ph), Image.Resampling.LANCZOS)

    px = pivot_nx * pw
    py = pivot_ny * ph

    # Create padded square centered on pivot so rotation doesn't clip
    diag = int(math.ceil(math.hypot(pw, ph) * 2)) + 8
    tmp = Image.new("RGBA", (diag, diag), (0, 0, 0, 0))
    cx, cy = diag // 2, diag // 2
    tmp.paste(resized, (int(round(cx - px)), int(round(cy - py))), resized)
    # PIL rotate is CCW positive; Canvas2D is CW positive -> negate degrees
    rotated = tmp.rotate(-math.degrees(angle_rad), resample=Image.Resampling.BICUBIC, center=(cx, cy))
    canvas.alpha_composite(rotated, (int(round(world_x - cx)), int(round(world_y - cy))))


def render_rest_pose_verification(manifest: dict, p1_imgs: dict, p2_imgs: dict, weapon_imgs: dict):
    """Renders qa/rig_rest_pose_check.png showing P1 and P2 assembled in rest pose with red joint pivot dots."""
    W, H = 960, 520
    canvas = Image.new("RGBA", (W, H), (18, 22, 34, 255))
    draw = ImageDraw.Draw(canvas)

    # Subtle grid
    for gx in range(0, W, 32):
        draw.line([(gx, 0), (gx, H)], fill=(26, 32, 48, 255), width=1)
    for gy in range(0, H, 32):
        draw.line([(0, gy), (W, gy)], fill=(26, 32, 48, 255), width=1)

    ground_y = 430
    draw.line([(0, ground_y), (W, ground_y)], fill=(251, 191, 36, 255), width=3)

    scale = 4.6  # Render large & crystal clear for visual inspection

    configs = [
        ("p1", "PLAYER 1 — AZTEC / MAYAN RIG (MACUAHUITL)", 250, p1_imgs, "macuahuitl"),
        ("p2", "PLAYER 2 — AFRICAN ROYAL RIG (ZULU IKLWA + SHIELD)", 700, p2_imgs, "zulu_iklwa"),
    ]

    for rig_id, title, root_x, imgs, wid in configs:
        rig = manifest["rigs"][rig_id]
        g = rig["geometry"]
        parts = rig["parts"]

        # Neutral athletic combat-ready rest pose angles (radians, CW positive)
        a_torso = 0.04
        a_head = -0.02
        a_thigh_b = 0.16
        a_shin_b = 0.08
        a_thigh_f = -0.18
        a_shin_f = 0.14
        a_uarm_b = 0.22
        a_farm_b = -0.35
        a_uarm_f = -0.18
        a_farm_f = -0.62
        a_weapon = -0.25

        def fk_pt(ox, oy, dx, dy, ang):
            ca, sa = math.cos(ang), math.sin(ang)
            return (ox + (dx * ca - dy * sa) * scale, oy + (dx * sa + dy * ca) * scale)

        pelvis_x = root_x
        pelvis_y = ground_y - g["pelvisHeight"] * scale

        torso_x, torso_y = pelvis_x, pelvis_y
        neck_x, neck_y = fk_pt(torso_x, torso_y, g["neckOffset"][0], g["neckOffset"][1], a_torso)
        cape_x, cape_y = fk_pt(torso_x, torso_y, g["capeAnchor"][0], g["capeAnchor"][1], a_torso)
        sh_f_x, sh_f_y = fk_pt(torso_x, torso_y, g["shoulderFront"][0], g["shoulderFront"][1], a_torso)
        sh_b_x, sh_b_y = fk_pt(torso_x, torso_y, g["shoulderBack"][0], g["shoulderBack"][1], a_torso)

        hip_f_x, hip_f_y = fk_pt(pelvis_x, pelvis_y, g["hipFront"][0], g["hipFront"][1], 0)
        hip_b_x, hip_b_y = fk_pt(pelvis_x, pelvis_y, g["hipBack"][0], g["hipBack"][1], 0)

        knee_f_x, knee_f_y = fk_pt(hip_f_x, hip_f_y, 0, g["thighLen"], a_thigh_f)
        knee_b_x, knee_b_y = fk_pt(hip_b_x, hip_b_y, 0, g["thighLen"], a_thigh_b)

        elb_f_x, elb_f_y = fk_pt(sh_f_x, sh_f_y, 0, g["upperArmLen"], a_torso + a_uarm_f)
        hand_f_x, hand_f_y = fk_pt(elb_f_x, elb_f_y, 0, g["forearmLen"], a_torso + a_uarm_f + a_farm_f)

        elb_b_x, elb_b_y = fk_pt(sh_b_x, sh_b_y, 0, g["upperArmLen"], a_torso + a_uarm_b)
        hand_b_x, hand_b_y = fk_pt(elb_b_x, elb_b_y, 0, g["forearmLen"], a_torso + a_uarm_b + a_farm_b)

        # Draw subtle preview cape polygon behind
        cape_col = (20, 184, 166, 220) if rig_id == "p1" else (185, 28, 28, 220)
        cape_poly = [
            (cape_x, cape_y),
            (cape_x - 36, cape_y + 38),
            (cape_x - 76, cape_y + 110),
            (cape_x - 40, cape_y + 135),
            (cape_x + 4, cape_y + 58),
        ]
        draw.polygon(cape_poly, fill=cape_col, outline=(10, 12, 20, 255))

        def draw_part(key, wx, wy, ang):
            if key not in parts or key not in imgs:
                return
            p = parts[key]
            paste_rotated_part(
                canvas, imgs[key], p["drawW"], p["drawH"], p["pivotX"], p["pivotY"], wx, wy, ang, scale
            )

        # Strict hierarchical draw order
        draw_part("upper_arm_back", sh_b_x, sh_b_y, a_torso + a_uarm_b)
        draw_part("forearm_back", elb_b_x, elb_b_y, a_torso + a_uarm_b + a_farm_b)
        if "offhand_shield" in parts:
            draw_part("offhand_shield", hand_b_x, hand_b_y, a_torso + a_uarm_b + a_farm_b + 0.15)
        draw_part("thigh_back", hip_b_x, hip_b_y, a_thigh_b)
        draw_part("shin_back", knee_b_x, knee_b_y, a_thigh_b + a_shin_b)
        draw_part("torso", torso_x, torso_y, a_torso)
        draw_part("cape_collar", neck_x, neck_y + 2 * scale, a_torso)
        draw_part("head", neck_x, neck_y, a_torso + a_head)
        draw_part("thigh_front", hip_f_x, hip_f_y, a_thigh_f)
        draw_part("shin_front", knee_f_x, knee_f_y, a_thigh_f + a_shin_f)
        draw_part("upper_arm_front", sh_f_x, sh_f_y, a_torso + a_uarm_f)
        draw_part("forearm_front", elb_f_x, elb_f_y, a_torso + a_uarm_f + a_farm_f)

        # Weapon snapped at hand_front socket (gripX, gripY)
        wm = manifest["weapons"][wid]
        paste_rotated_part(
            canvas,
            weapon_imgs[wid],
            wm["drawW"],
            wm["drawH"],
            wm["gripX"],
            wm["gripY"],
            hand_f_x,
            hand_f_y,
            a_torso + a_uarm_f + a_farm_f + a_weapon,
            scale,
        )

        # Draw RED joint pivot verification dots!
        draw = ImageDraw.Draw(canvas)
        joints = [
            ("root", root_x, ground_y),
            ("pelvis", pelvis_x, pelvis_y),
            ("neck", neck_x, neck_y),
            ("cape", cape_x, cape_y),
            ("shF", sh_f_x, sh_f_y),
            ("elbF", elb_f_x, elb_f_y),
            ("handF/wpn", hand_f_x, hand_f_y),
            ("shB", sh_b_x, sh_b_y),
            ("elbB", elb_b_x, elb_b_y),
            ("hipF", hip_f_x, hip_f_y),
            ("kneeF", knee_f_x, knee_f_y),
            ("hipB", hip_b_x, hip_b_y),
            ("kneeB", knee_b_x, knee_b_y),
        ]
        for _, jx, jy in joints:
            r = 5
            draw.ellipse([jx - r, jy - r, jx + r, jy + r], fill=(255, 40, 40, 255), outline=(255, 255, 255, 255), width=1)

        draw.text((root_x - 165, 26), title, fill=(253, 224, 71, 255))
        draw.text((root_x - 120, ground_y + 18), "Red dots = exact FK joint & weapon socket pivots", fill=(203, 213, 225, 255))

    os.makedirs(QA_DIR, exist_ok=True)
    out_path = os.path.join(QA_DIR, "rig_rest_pose_check.png")
    canvas.convert("RGB").save(out_path, "PNG")
    print(f"Saved rest pose verification: {out_path}")


def main():
    os.makedirs(RIGS_OUT_DIR, exist_ok=True)

    # Calibrated world-space proportions (~68px total hero height matching TILE_SIZE=40)
    p1_specs = {
        "head":            {"drawH": 25.0, "pivotX": 0.66, "pivotY": 0.86},
        "torso":           {"drawH": 26.0, "pivotX": 0.50, "pivotY": 0.88},
        "cape_collar":     {"drawH": 15.5, "pivotX": 0.56, "pivotY": 0.28},
        "upper_arm_front": {"drawH": 17.5, "pivotX": 0.50, "pivotY": 0.22},
        "forearm_front":   {"drawH": 16.5, "pivotX": 0.44, "pivotY": 0.14},
        "upper_arm_back":  {"drawH": 17.5, "pivotX": 0.50, "pivotY": 0.20},
        "forearm_back":    {"drawH": 16.5, "pivotX": 0.44, "pivotY": 0.14},
        "thigh_front":     {"drawH": 19.0, "pivotX": 0.46, "pivotY": 0.16},
        "shin_front":      {"drawH": 20.5, "pivotX": 0.44, "pivotY": 0.13},
        "thigh_back":      {"drawH": 19.0, "pivotX": 0.46, "pivotY": 0.16},
        "shin_back":       {"drawH": 20.5, "pivotX": 0.44, "pivotY": 0.13},
    }
    p1_geom = {
        "pelvisHeight": 31.0,
        "neckOffset": [1.0, -21.5],
        "capeAnchor": [-4.5, -18.5],
        "shoulderFront": [-2.5, -17.0],
        "shoulderBack": [4.5, -17.0],
        "hipFront": [-1.5, -1.0],
        "hipBack": [2.5, -1.0],
        "upperArmLen": 11.5,
        "forearmLen": 12.0,
        "thighLen": 13.5,
        "shinLen": 17.0,
    }

    p2_specs = {
        "head":            {"drawH": 24.0, "pivotX": 0.54, "pivotY": 0.86},
        "torso":           {"drawH": 26.0, "pivotX": 0.50, "pivotY": 0.88},
        "cape_collar":     {"drawH": 16.5, "pivotX": 0.56, "pivotY": 0.24},
        "upper_arm_front": {"drawH": 17.5, "pivotX": 0.50, "pivotY": 0.24},
        "forearm_front":   {"drawH": 16.5, "pivotX": 0.44, "pivotY": 0.14},
        "upper_arm_back":  {"drawH": 17.5, "pivotX": 0.50, "pivotY": 0.22},
        "forearm_back":    {"drawH": 16.5, "pivotX": 0.44, "pivotY": 0.14},
        "thigh_front":     {"drawH": 19.0, "pivotX": 0.48, "pivotY": 0.16},
        "shin_front":      {"drawH": 20.5, "pivotX": 0.42, "pivotY": 0.13},
        "thigh_back":      {"drawH": 19.0, "pivotX": 0.48, "pivotY": 0.16},
        "shin_back":       {"drawH": 20.5, "pivotX": 0.42, "pivotY": 0.13},
        "offhand_shield":  {"drawH": 23.0, "pivotX": 0.45, "pivotY": 0.50},
    }
    p2_geom = {
        "pelvisHeight": 31.0,
        "neckOffset": [1.0, -21.5],
        "capeAnchor": [-4.5, -18.5],
        "shoulderFront": [-2.5, -17.0],
        "shoulderBack": [4.5, -17.0],
        "hipFront": [-1.5, -1.0],
        "hipBack": [2.5, -1.0],
        "upperArmLen": 11.5,
        "forearmLen": 12.0,
        "thighLen": 13.5,
        "shinLen": 17.0,
    }

    p1_manifest, p1_imgs = process_hero_rig(
        "p1",
        find_latest("p1_aztec_parts"),
        "p1_aztec_parts.png",
        [
            "head", "torso", "cape_collar",
            "upper_arm_front", "forearm_front", "thigh_front",
            "shin_front", "upper_arm_back", "forearm_back",
        ],
        [("thigh_back", "thigh_front"), ("shin_back", "shin_front")],
        p1_specs,
        p1_geom,
    )

    p2_manifest, p2_imgs = process_hero_rig(
        "p2",
        find_latest("p2_african_parts"),
        "p2_african_parts.png",
        [
            "head", "torso", "cape_collar",
            "upper_arm_front", "forearm_front", "thigh_front",
            "shin_front", "upper_arm_back", "offhand_shield",
        ],
        [
            ("forearm_back", "forearm_front"),
            ("thigh_back", "thigh_front"),
            ("shin_back", "shin_front"),
        ],
        p2_specs,
        p2_geom,
    )

    weapons_manifest, weapon_imgs = process_weapons(find_latest("weapons_sheet"))

    manifest = {
        "version": 1,
        "rigs": {
            "p1": p1_manifest,
            "p2": p2_manifest,
        },
        "weapons": weapons_manifest,
    }

    manifest_path = os.path.join(RIGS_OUT_DIR, "rig_manifest.json")
    with open(manifest_path, "w") as f:
        json.dump(manifest, f, indent=2)
    src_manifest_path = os.path.join(REPO_ROOT, "src/data/rigManifest.json")
    with open(src_manifest_path, "w") as f:
        json.dump(manifest, f, indent=2)
    print(f"Saved rig manifest: {manifest_path} & {src_manifest_path}")

    render_rest_pose_verification(manifest, p1_imgs, p2_imgs, weapon_imgs)


if __name__ == "__main__":
    main()

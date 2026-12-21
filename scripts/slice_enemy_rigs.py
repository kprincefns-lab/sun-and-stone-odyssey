#!/usr/bin/env python3
"""
Slices all 6 Biome Bosses and 6 Signature Biome Monsters from Nano Banana 3x3 magenta
cutout sheets into public/assets/rigs/bosses/ and public/assets/rigs/enemies/,
appends their calibrated archetype geometry, joint pivots, and draw orders into
public/assets/rigs/rig_manifest.json & src/data/rigManifest.json, and renders
qa/enemy_rig_rest_check.png showing all 6 bosses assembled with red joint pivot dots.
"""
import json
import math
import os
from PIL import Image, ImageDraw

from slice_rig_parts import (
    QA_DIR,
    RAW_RIGS_DIR,
    REPO_ROOT,
    RIGS_OUT_DIR,
    find_latest,
    paste_rotated_part,
    slice_grid,
    tint_back_limb,
)


def make_humanoid_specs(scale: float, has_shield: bool, head_px: float = 0.56, weapon_len: float = 64.0):
    specs = {
        "head":            {"drawH": round(26.0 * scale, 2), "pivotX": head_px, "pivotY": 0.85},
        "torso":           {"drawH": round(29.0 * scale, 2), "pivotX": 0.50, "pivotY": 0.86},
        "upper_arm_front": {"drawH": round(19.5 * scale, 2), "pivotX": 0.50, "pivotY": 0.22},
        "forearm_front":   {"drawH": round(18.5 * scale, 2), "pivotX": 0.45, "pivotY": 0.14},
        "upper_arm_back":  {"drawH": round(19.5 * scale, 2), "pivotX": 0.50, "pivotY": 0.22},
        "forearm_back":    {"drawH": round(18.5 * scale, 2), "pivotX": 0.45, "pivotY": 0.14},
        "thigh_front":     {"drawH": round(21.0 * scale, 2), "pivotX": 0.48, "pivotY": 0.16},
        "shin_front":      {"drawH": round(22.5 * scale, 2), "pivotX": 0.42, "pivotY": 0.13},
        "thigh_back":      {"drawH": round(21.0 * scale, 2), "pivotX": 0.48, "pivotY": 0.16},
        "shin_back":       {"drawH": round(22.5 * scale, 2), "pivotX": 0.42, "pivotY": 0.13},
        "weapon":          {"drawW": round(weapon_len * scale, 2), "pivotX": 0.20, "pivotY": 0.50, "isWeapon": True},
    }
    if has_shield:
        specs["offhand_shield"] = {"drawH": round(28.0 * scale, 2), "pivotX": 0.48, "pivotY": 0.50}
    else:
        specs["collar"] = {"drawH": round(17.5 * scale, 2), "pivotX": 0.52, "pivotY": 0.30}

    geom = {
        "pelvisHeight": round(34.0 * scale, 2),
        "neckOffset": [round(1.0 * scale, 2), round(-24.0 * scale, 2)],
        "capeAnchor": [round(-5.5 * scale, 2), round(-21.0 * scale, 2)],
        "shoulderFront": [round(-3.5 * scale, 2), round(-19.5 * scale, 2)],
        "shoulderBack": [round(5.5 * scale, 2), round(-19.5 * scale, 2)],
        "hipFront": [round(-2.0 * scale, 2), round(-1.0 * scale, 2)],
        "hipBack": [round(3.0 * scale, 2), round(-1.0 * scale, 2)],
        "upperArmLen": round(13.0 * scale, 2),
        "forearmLen": round(13.5 * scale, 2),
        "thighLen": round(15.0 * scale, 2),
        "shinLen": round(18.5 * scale, 2),
    }
    return specs, geom


def process_enemy_sheet(
    category: str,  # "bosses" or "enemies"
    rig_id: str,
    archetype: str,  # "humanoid" | "quadruped" | "winged" | "serpentine"
    prefix: str,
    cell_names: list[str],
    derive_back: list[tuple[str, str]],
    flip_parts: list[str],
    part_specs: dict,
    geom: dict,
    max_dim: int = 192,
):
    raw_dir = os.path.join(RAW_RIGS_DIR, category)
    out_dir = os.path.join(RIGS_OUT_DIR, category, rig_id)
    os.makedirs(raw_dir, exist_ok=True)
    os.makedirs(out_dir, exist_ok=True)

    raw_src = find_latest(prefix)
    raw_img = Image.open(raw_src).convert("RGB")
    raw_img.save(os.path.join(raw_dir, f"{rig_id}_parts.png"), "PNG")

    parts = slice_grid(raw_img, 3, 3, cell_names, max_dim=max_dim)
    for fp in flip_parts:
        if fp in parts:
            parts[fp] = parts[fp].transpose(Image.Transpose.FLIP_LEFT_RIGHT)
    for dst, src in derive_back:
        parts[dst] = tint_back_limb(parts[src])

    manifest_parts = {}
    for pname, pim in parts.items():
        fname = f"{pname}.png"
        pim.save(os.path.join(out_dir, fname), "PNG", optimize=True)
        sp = part_specs[pname]
        if "drawW" in sp and "drawH" not in sp:
            dw = sp["drawW"]
            dh = round(dw * (pim.height / max(pim.width, 1)), 2)
        else:
            dh = sp["drawH"]
            dw = round(dh * (pim.width / max(pim.height, 1)), 2)
        manifest_parts[pname] = {
            "src": f"/assets/rigs/{category}/{rig_id}/{fname}",
            "naturalW": pim.width,
            "naturalH": pim.height,
            "drawW": dw,
            "drawH": dh,
            "pivotX": sp["pivotX"],
            "pivotY": sp["pivotY"],
        }

    return {
        "id": rig_id,
        "category": category,
        "archetype": archetype,
        "geometry": geom,
        "parts": manifest_parts,
    }, parts


def fk_pt(ox, oy, dx, dy, ang, scale):
    ca, sa = math.cos(ang), math.sin(ang)
    return (ox + (dx * ca - dy * sa) * scale, oy + (dx * sa + dy * ca) * scale)


def render_boss_rest_check(enemy_rigs: dict, boss_imgs: dict):
    """Renders qa/enemy_rig_rest_check.png showing all 6 Biome Bosses assembled with red pivot markers."""
    W, H = 1440, 820
    canvas = Image.new("RGBA", (W, H), (14, 18, 30, 255))
    draw = ImageDraw.Draw(canvas)

    for gx in range(0, W, 36):
        draw.line([(gx, 0), (gx, H)], fill=(22, 28, 44, 255), width=1)
    for gy in range(0, H, 36):
        draw.line([(0, gy), (W, gy)], fill=(22, 28, 44, 255), width=1)

    draw.text((24, 16), "SUN & STONE — 6 BIOME BOSSES CUTOUT SKELETAL REST-POSE & JOINT PIVOT VERIFICATION", fill=(253, 224, 71, 255))

    order = [
        ("tezcatlipoca", "1. TEZCATLIPOCA (AZTEC HUMANOID)", 0, 0),
        ("camazotz", "2. CAMAZOTZ (MAYA WINGED PREDATOR)", 1, 0),
        ("stone_sentinel", "3. STONE-WALL SENTINEL (ZIMBABWE)", 2, 0),
        ("apedemak", "4. APEDEMAK WAR GOD (MEROE KUSH)", 0, 1),
        ("oba_colossus", "5. OBA'S IRON COLOSSUS (BENIN)", 1, 1),
        ("eclipse_sovereign", "6. ECLIPSE SOVEREIGN (CELESTIAL FINAL)", 2, 1),
    ]

    cell_w, cell_h = 480, 385
    scale = 2.45

    for bid, label, col, row in order:
        x0 = col * cell_w
        y0 = 44 + row * cell_h
        draw.rectangle([x0 + 6, y0 + 6, x0 + cell_w - 6, y0 + cell_h - 6], outline=(251, 191, 36, 90), width=1)
        ground_y = y0 + cell_h - 46
        draw.line([(x0 + 24, ground_y), (x0 + cell_w - 24, ground_y)], fill=(251, 191, 36, 220), width=2)
        draw.text((x0 + 18, y0 + 16), label, fill=(253, 224, 71, 255))

        rig = enemy_rigs[bid]
        g = rig["geometry"]
        parts = rig["parts"]
        imgs = boss_imgs[bid]
        root_x = x0 + cell_w * 0.48
        joints = []

        def dp(k, wx, wy, ang):
            if k not in parts or k not in imgs:
                return
            p = parts[k]
            paste_rotated_part(canvas, imgs[k], p["drawW"], p["drawH"], p["pivotX"], p["pivotY"], wx, wy, ang, scale)

        arch = rig["archetype"]
        if arch == "humanoid":
            a_torso = 0.05
            a_head = -0.02
            a_thigh_f, a_shin_f = -0.22, 0.24
            a_thigh_b, a_shin_b = 0.20, 0.14
            a_uarm_f, a_farm_f = -0.24, -0.64
            a_uarm_b, a_farm_b = 0.24, -0.45
            a_wpn = -0.22

            pel_x = root_x
            pel_y = ground_y - g["pelvisHeight"] * scale
            neck_x, neck_y = fk_pt(pel_x, pel_y, g["neckOffset"][0], g["neckOffset"][1], a_torso, scale)
            sh_f_x, sh_f_y = fk_pt(pel_x, pel_y, g["shoulderFront"][0], g["shoulderFront"][1], a_torso, scale)
            sh_b_x, sh_b_y = fk_pt(pel_x, pel_y, g["shoulderBack"][0], g["shoulderBack"][1], a_torso, scale)
            hip_f_x, hip_f_y = fk_pt(pel_x, pel_y, g["hipFront"][0], g["hipFront"][1], 0, scale)
            hip_b_x, hip_b_y = fk_pt(pel_x, pel_y, g["hipBack"][0], g["hipBack"][1], 0, scale)

            knee_f_x, knee_f_y = fk_pt(hip_f_x, hip_f_y, 0, g["thighLen"], a_thigh_f, scale)
            knee_b_x, knee_b_y = fk_pt(hip_b_x, hip_b_y, 0, g["thighLen"], a_thigh_b, scale)
            elb_f_x, elb_f_y = fk_pt(sh_f_x, sh_f_y, 0, g["upperArmLen"], a_torso + a_uarm_f, scale)
            hand_f_x, hand_f_y = fk_pt(elb_f_x, elb_f_y, 0, g["forearmLen"], a_torso + a_uarm_f + a_farm_f, scale)
            elb_b_x, elb_b_y = fk_pt(sh_b_x, sh_b_y, 0, g["upperArmLen"], a_torso + a_uarm_b, scale)
            hand_b_x, hand_b_y = fk_pt(elb_b_x, elb_b_y, 0, g["forearmLen"], a_torso + a_uarm_b + a_farm_b, scale)

            dp("upper_arm_back", sh_b_x, sh_b_y, a_torso + a_uarm_b)
            dp("forearm_back", elb_b_x, elb_b_y, a_torso + a_uarm_b + a_farm_b)
            if "offhand_shield" in parts:
                dp("offhand_shield", hand_b_x, hand_b_y, a_torso + a_uarm_b + a_farm_b + 0.12)
            dp("thigh_back", hip_b_x, hip_b_y, a_thigh_b)
            dp("shin_back", knee_b_x, knee_b_y, a_thigh_b + a_shin_b)
            dp("torso", pel_x, pel_y, a_torso)
            if "collar" in parts:
                dp("collar", neck_x, neck_y + 2 * scale, a_torso)
            dp("head", neck_x, neck_y, a_torso + a_head)
            dp("thigh_front", hip_f_x, hip_f_y, a_thigh_f)
            dp("shin_front", knee_f_x, knee_f_y, a_thigh_f + a_shin_f)
            dp("upper_arm_front", sh_f_x, sh_f_y, a_torso + a_uarm_f)
            dp("forearm_front", elb_f_x, elb_f_y, a_torso + a_uarm_f + a_farm_f)
            dp("weapon", hand_f_x, hand_f_y, a_torso + a_uarm_f + a_farm_f + a_wpn)

            joints = [
                (root_x, ground_y), (pel_x, pel_y), (neck_x, neck_y),
                (sh_f_x, sh_f_y), (elb_f_x, elb_f_y), (hand_f_x, hand_f_y),
                (hip_f_x, hip_f_y), (knee_f_x, knee_f_y),
            ]
        elif arch == "winged":
            cx = root_x
            cy = ground_y - g["hoverHeight"] * scale
            a_torso = 0.18
            neck_x, neck_y = fk_pt(cx, cy, g["neckOffset"][0], g["neckOffset"][1], a_torso, scale)
            jaw_x, jaw_y = fk_pt(neck_x, neck_y, g["jawOffset"][0], g["jawOffset"][1], a_torso, scale)
            sh_f_x, sh_f_y = fk_pt(cx, cy, g["wingFront"][0], g["wingFront"][1], a_torso, scale)
            sh_b_x, sh_b_y = fk_pt(cx, cy, g["wingBack"][0], g["wingBack"][1], a_torso, scale)
            tal_x, tal_y = fk_pt(cx, cy, g["talonOffset"][0], g["talonOffset"][1], a_torso, scale)
            tail_x, tail_y = fk_pt(cx, cy, g["tailOffset"][0], g["tailOffset"][1], a_torso, scale)

            a_wbi, a_wbo = -2.35, -0.35
            a_wfi, a_wfo = -0.55, 0.30
            w_b_wrist_x, w_b_wrist_y = fk_pt(sh_b_x, sh_b_y, g["wingInnerLen"], 0, a_wbi, scale)
            w_f_wrist_x, w_f_wrist_y = fk_pt(sh_f_x, sh_f_y, g["wingInnerLen"], 0, a_wfi, scale)

            dp("wing_b_inner", sh_b_x, sh_b_y, a_wbi)
            dp("wing_b_outer", w_b_wrist_x, w_b_wrist_y, a_wbi + a_wbo)
            dp("tail", tail_x, tail_y, 2.75)
            dp("talon_b", tal_x + 5 * scale, tal_y, 0.25)
            dp("torso", cx, cy, a_torso)
            dp("jaw", jaw_x, jaw_y, 0.28)
            dp("head", neck_x, neck_y, -0.05)
            dp("talon_f", tal_x - 3 * scale, tal_y, -0.15)
            dp("wing_f_inner", sh_f_x, sh_f_y, a_wfi)
            dp("wing_f_outer", w_f_wrist_x, w_f_wrist_y, a_wfi + a_wfo)

            joints = [
                (cx, cy), (neck_x, neck_y), (jaw_x, jaw_y),
                (sh_f_x, sh_f_y), (w_f_wrist_x, w_f_wrist_y), (tal_x, tal_y),
            ]
        elif arch == "serpentine":
            # Eclipse Sovereign floating celestial rig
            cx = root_x
            cy = ground_y - g["hoverHeight"] * scale
            a_torso = 0.04
            neck_x, neck_y = fk_pt(cx, cy, g["neckOffset"][0], g["neckOffset"][1], a_torso, scale)
            sh_f_x, sh_f_y = fk_pt(cx, cy, g["shoulderFront"][0], g["shoulderFront"][1], a_torso, scale)
            sh_b_x, sh_b_y = fk_pt(cx, cy, g["shoulderBack"][0], g["shoulderBack"][1], a_torso, scale)
            sp_x, sp_y = fk_pt(cx, cy, g["spineOffset"][0], g["spineOffset"][1], a_torso, scale)

            a_uf, a_ff = -0.35, -0.65
            a_ub, a_fb = 0.35, -0.75
            elb_f_x, elb_f_y = fk_pt(sh_f_x, sh_f_y, 0, g["upperArmLen"], a_uf, scale)
            hand_f_x, hand_f_y = fk_pt(elb_f_x, elb_f_y, 0, g["forearmLen"], a_uf + a_ff, scale)
            elb_b_x, elb_b_y = fk_pt(sh_b_x, sh_b_y, 0, g["upperArmLen"], a_ub, scale)
            hand_b_x, hand_b_y = fk_pt(elb_b_x, elb_b_y, 0, g["forearmLen"], a_ub + a_fb, scale)

            dp("halo", cx - 4 * scale, cy - 22 * scale, 0)
            dp("mantle", cx - 10 * scale, cy - 16 * scale, 0.35)
            dp("upper_arm_back", sh_b_x, sh_b_y, a_ub)
            dp("forearm_back", elb_b_x, elb_b_y, a_ub + a_fb)
            dp("weapon_astral", hand_b_x, hand_b_y, a_ub + a_fb - 0.15)
            dp("spine_chain", sp_x, sp_y, 0.08)
            dp("torso", cx, cy, a_torso)
            dp("head", neck_x, neck_y, -0.02)
            dp("upper_arm_front", sh_f_x, sh_f_y, a_uf)
            dp("forearm_front", elb_f_x, elb_f_y, a_uf + a_ff)
            dp("weapon_solar", hand_f_x, hand_f_y, a_uf + a_ff - 0.18)

            joints = [
                (cx, cy), (neck_x, neck_y), (sp_x, sp_y),
                (sh_f_x, sh_f_y), (elb_f_x, elb_f_y), (hand_f_x, hand_f_y),
                (sh_b_x, sh_b_y), (hand_b_x, hand_b_y),
            ]

        draw = ImageDraw.Draw(canvas)
        for jx, jy in joints:
            draw.ellipse([jx - 4, jy - 4, jx + 4, jy + 4], fill=(255, 40, 40, 255), outline=(255, 255, 255, 255), width=1)

    out_path = os.path.join(QA_DIR, "enemy_rig_rest_check.png")
    canvas.convert("RGB").save(out_path, "PNG")
    print(f"Saved boss rest pose check: {out_path}")


def main():
    enemy_rigs = {}
    boss_imgs = {}

    # =========================================================================
    # 6 BIOME BOSSES
    # =========================================================================
    # 1. Tezcatlipoca's Obsidian Avatar (Aztec Humanoid Boss)
    sp, gm = make_humanoid_specs(1.36, has_shield=True, head_px=0.62, weapon_len=66.0)
    rig, imgs = process_enemy_sheet(
        "bosses", "tezcatlipoca", "humanoid", "boss_tezcatlipoca_parts",
        ["head", "torso", "offhand_shield", "upper_arm_front", "forearm_front", "thigh_front", "shin_front", "upper_arm_back", "weapon"],
        [("forearm_back", "forearm_front"), ("thigh_back", "thigh_front"), ("shin_back", "shin_front")],
        [], sp, gm, max_dim=196,
    )
    enemy_rigs["tezcatlipoca"] = rig
    boss_imgs["tezcatlipoca"] = imgs

    # 2. Camazotz, Lord of Xibalba (Maya Winged Predator Boss)
    cam_sp = {
        "head":         {"drawH": 34.0, "pivotX": 0.42, "pivotY": 0.78},
        "jaw":          {"drawH": 15.0, "pivotX": 0.22, "pivotY": 0.25},
        "torso":        {"drawH": 44.0, "pivotX": 0.50, "pivotY": 0.55},
        "wing_f_inner": {"drawW": 44.0, "pivotX": 0.12, "pivotY": 0.36},
        "wing_f_outer": {"drawW": 62.0, "pivotX": 0.10, "pivotY": 0.52},
        "wing_b_inner": {"drawW": 44.0, "pivotX": 0.12, "pivotY": 0.36},
        "wing_b_outer": {"drawW": 62.0, "pivotX": 0.10, "pivotY": 0.52},
        "talon_f":      {"drawH": 34.0, "pivotX": 0.46, "pivotY": 0.16},
        "talon_b":      {"drawH": 34.0, "pivotX": 0.46, "pivotY": 0.16},
        "tail":         {"drawW": 38.0, "pivotX": 0.12, "pivotY": 0.50},
    }
    cam_gm = {
        "hoverHeight": 58.0,
        "neckOffset": [8.0, -16.0],
        "jawOffset": [4.0, -2.0],
        "wingFront": [-6.0, -12.0],
        "wingBack": [6.0, -14.0],
        "wingInnerLen": 34.0,
        "talonOffset": [-4.0, 16.0],
        "tailOffset": [-12.0, 14.0],
    }
    rig, imgs = process_enemy_sheet(
        "bosses", "camazotz", "winged", "boss_camazotz_parts",
        ["head", "jaw", "torso", "wing_f_inner", "wing_f_outer", "wing_b_inner", "wing_b_outer", "talon_f", "tail"],
        [("talon_b", "talon_f")],
        ["wing_b_inner", "wing_b_outer"],  # flip back wings so shoulder/wrist balls sit on LEFT matching front wings
        cam_sp, cam_gm, max_dim=204,
    )
    enemy_rigs["camazotz"] = rig
    boss_imgs["camazotz"] = imgs

    # 3. The Stone-Wall Sentinel (Great Zimbabwe Colossal Humanoid Boss)
    sp, gm = make_humanoid_specs(1.42, has_shield=False, head_px=0.52, weapon_len=66.0)
    rig, imgs = process_enemy_sheet(
        "bosses", "stone_sentinel", "humanoid", "boss_stone_sentinel_parts",
        ["head", "torso", "collar", "upper_arm_front", "forearm_front", "thigh_front", "shin_front", "upper_arm_back", "weapon"],
        [("forearm_back", "forearm_front"), ("thigh_back", "thigh_front"), ("shin_back", "shin_front")],
        [], sp, gm, max_dim=196,
    )
    enemy_rigs["stone_sentinel"] = rig
    boss_imgs["stone_sentinel"] = imgs

    # 4. Apedemak, Lion-Headed War God (Meroë Kush Humanoid Boss)
    sp, gm = make_humanoid_specs(1.42, has_shield=False, head_px=0.58, weapon_len=74.0)
    rig, imgs = process_enemy_sheet(
        "bosses", "apedemak", "humanoid", "boss_apedemak_parts",
        ["head", "torso", "collar", "upper_arm_front", "forearm_front", "thigh_front", "shin_front", "upper_arm_back", "weapon"],
        [("forearm_back", "forearm_front"), ("thigh_back", "thigh_front"), ("shin_back", "shin_front")],
        [], sp, gm, max_dim=196,
    )
    enemy_rigs["apedemak"] = rig
    boss_imgs["apedemak"] = imgs

    # 5. The Oba's Iron Colossus (Benin Humanoid Boss)
    sp, gm = make_humanoid_specs(1.40, has_shield=True, head_px=0.54, weapon_len=76.0)
    sp["offhand_shield"] = {"drawH": 46.0, "pivotX": 0.45, "pivotY": 0.48}
    rig, imgs = process_enemy_sheet(
        "bosses", "oba_colossus", "humanoid", "boss_oba_colossus_parts",
        ["head", "torso", "offhand_shield", "upper_arm_front", "forearm_front", "thigh_front", "shin_front", "upper_arm_back", "weapon"],
        [("forearm_back", "forearm_front"), ("thigh_back", "thigh_front"), ("shin_back", "shin_front")],
        [], sp, gm, max_dim=196,
    )
    enemy_rigs["oba_colossus"] = rig
    boss_imgs["oba_colossus"] = imgs

    # 6. Eclipse Sovereign (Final Celestial Serpentine/Floating Boss)
    ecl_sp = {
        "head":            {"drawH": 34.0, "pivotX": 0.56, "pivotY": 0.84},
        "torso":           {"drawH": 38.0, "pivotX": 0.50, "pivotY": 0.85},
        "halo":            {"drawH": 68.0, "pivotX": 0.50, "pivotY": 0.50},
        "upper_arm_front": {"drawH": 28.0, "pivotX": 0.50, "pivotY": 0.18},
        "forearm_front":   {"drawH": 26.0, "pivotX": 0.48, "pivotY": 0.14},
        "upper_arm_back":  {"drawH": 28.0, "pivotX": 0.50, "pivotY": 0.18},
        "forearm_back":    {"drawH": 26.0, "pivotX": 0.48, "pivotY": 0.14},
        "spine_chain":     {"drawH": 48.0, "pivotX": 0.42, "pivotY": 0.08},
        "weapon_solar":    {"drawW": 78.0, "pivotX": 0.18, "pivotY": 0.50},
        "weapon_astral":   {"drawW": 74.0, "pivotX": 0.18, "pivotY": 0.50},
        "mantle":          {"drawW": 56.0, "pivotX": 0.18, "pivotY": 0.25},
    }
    ecl_gm = {
        "hoverHeight": 58.0,
        "neckOffset": [2.0, -32.0],
        "capeAnchor": [-8.0, -28.0],
        "shoulderFront": [-6.0, -26.0],
        "shoulderBack": [9.0, -26.0],
        "spineOffset": [0.0, 2.0],
        "upperArmLen": 20.0,
        "forearmLen": 18.0,
    }
    rig, imgs = process_enemy_sheet(
        "bosses", "eclipse_sovereign", "serpentine", "boss_eclipse_parts",
        ["head", "torso", "halo", "upper_arm_front", "forearm_front", "spine_chain", "weapon_solar", "weapon_astral", "mantle"],
        [("upper_arm_back", "upper_arm_front"), ("forearm_back", "forearm_front")],
        [], ecl_sp, ecl_gm, max_dim=204,
    )
    enemy_rigs["eclipse_sovereign"] = rig
    boss_imgs["eclipse_sovereign"] = imgs

    # =========================================================================
    # 6 SIGNATURE BIOME MONSTERS (All 4 Archetypes!)
    # =========================================================================
    # 1. Shadow Jaguar (Quadruped Archetype B)
    jag_sp = {
        "head":          {"drawH": 22.0, "pivotX": 0.36, "pivotY": 0.62},
        "jaw":           {"drawH": 10.0, "pivotX": 0.18, "pivotY": 0.28},
        "torso":         {"drawW": 46.0, "pivotX": 0.50, "pivotY": 0.50},
        "front_upper":   {"drawH": 18.0, "pivotX": 0.50, "pivotY": 0.20},
        "front_lower":   {"drawH": 19.0, "pivotX": 0.42, "pivotY": 0.16},
        "hind_upper":    {"drawH": 19.0, "pivotX": 0.46, "pivotY": 0.22},
        "hind_lower":    {"drawH": 20.0, "pivotX": 0.44, "pivotY": 0.16},
        "front_upper_b": {"drawH": 18.0, "pivotX": 0.50, "pivotY": 0.20},
        "front_lower_b": {"drawH": 19.0, "pivotX": 0.42, "pivotY": 0.16},
        "hind_upper_b":  {"drawH": 19.0, "pivotX": 0.46, "pivotY": 0.22},
        "hind_lower_b":  {"drawH": 20.0, "pivotX": 0.44, "pivotY": 0.16},
        "tail_base":     {"drawW": 22.0, "pivotX": 0.12, "pivotY": 0.45},
        "tail_tip":      {"drawW": 22.0, "pivotX": 0.12, "pivotY": 0.55},
    }
    jag_gm = {
        "spineHeight": 29.0,
        "neckOffset": [18.0, -5.0],
        "jawOffset": [2.0, 4.0],
        "frontHip": [13.0, 2.0],
        "hindHip": [-15.0, 2.0],
        "tailOffset": [-20.0, -2.0],
        "upperLen": 13.0,
        "lowerLen": 15.0,
        "tailSegLen": 16.0,
    }
    rig, _ = process_enemy_sheet(
        "enemies", "shadow_jaguar", "quadruped", "enemy_shadow_jaguar_parts",
        ["head", "jaw", "torso", "front_upper", "front_lower", "hind_upper", "hind_lower", "tail_base", "tail_tip"],
        [("front_upper_b", "front_upper"), ("front_lower_b", "front_lower"), ("hind_upper_b", "hind_upper"), ("hind_lower_b", "hind_lower")],
        [], jag_sp, jag_gm, max_dim=168,
    )
    enemy_rigs["shadow_jaguar"] = rig

    # 2. Death-Bat (Winged Predator Archetype C)
    bat_sp = {
        "head":         {"drawH": 20.0, "pivotX": 0.44, "pivotY": 0.72},
        "jaw":          {"drawH": 10.0, "pivotX": 0.20, "pivotY": 0.25},
        "torso":        {"drawH": 24.0, "pivotX": 0.50, "pivotY": 0.50},
        "wing_f_inner": {"drawW": 28.0, "pivotX": 0.12, "pivotY": 0.35},
        "wing_f_outer": {"drawW": 38.0, "pivotX": 0.10, "pivotY": 0.50},
        "wing_b_inner": {"drawW": 28.0, "pivotX": 0.12, "pivotY": 0.35},
        "wing_b_outer": {"drawW": 38.0, "pivotX": 0.10, "pivotY": 0.50},
        "talon_f":      {"drawH": 18.0, "pivotX": 0.45, "pivotY": 0.18},
        "talon_b":      {"drawH": 18.0, "pivotX": 0.45, "pivotY": 0.18},
        "tail":         {"drawW": 20.0, "pivotX": 0.12, "pivotY": 0.50},
    }
    bat_gm = {
        "hoverHeight": 36.0,
        "neckOffset": [6.0, -9.0],
        "jawOffset": [3.0, 0.0],
        "wingFront": [-3.0, -6.0],
        "wingBack": [4.0, -7.0],
        "wingInnerLen": 20.0,
        "talonOffset": [-2.0, 9.0],
        "tailOffset": [-8.0, 8.0],
    }
    rig, _ = process_enemy_sheet(
        "enemies", "death_bat", "winged", "enemy_death_bat_parts",
        ["head", "jaw", "torso", "wing_f_inner", "wing_f_outer", "wing_b_inner", "wing_b_outer", "talon_f", "tail"],
        [("talon_b", "talon_f")],
        [], bat_sp, bat_gm, max_dim=168,
    )
    enemy_rigs["death_bat"] = rig

    # 3. Tokoloshe Ambusher (Quadruped/Crouched Prowler Archetype B)
    tok_sp = {
        "head":          {"drawH": 22.0, "pivotX": 0.42, "pivotY": 0.72},
        "jaw":           {"drawH": 9.0, "pivotX": 0.18, "pivotY": 0.25},
        "torso":         {"drawW": 30.0, "pivotX": 0.50, "pivotY": 0.55},
        "front_upper":   {"drawH": 16.0, "pivotX": 0.55, "pivotY": 0.18},
        "front_lower":   {"drawH": 17.0, "pivotX": 0.35, "pivotY": 0.14},
        "hind_upper":    {"drawH": 17.0, "pivotX": 0.42, "pivotY": 0.18},
        "hind_lower":    {"drawH": 18.0, "pivotX": 0.50, "pivotY": 0.16},
        "front_upper_b": {"drawH": 16.0, "pivotX": 0.55, "pivotY": 0.18},
        "front_lower_b": {"drawH": 17.0, "pivotX": 0.35, "pivotY": 0.14},
        "hind_upper_b":  {"drawH": 17.0, "pivotX": 0.42, "pivotY": 0.18},
        "hind_lower_b":  {"drawH": 18.0, "pivotX": 0.50, "pivotY": 0.16},
        "tail_base":     {"drawW": 24.0, "pivotX": 0.12, "pivotY": 0.45},
        "weapon":        {"drawW": 24.0, "pivotX": 0.20, "pivotY": 0.48},
    }
    tok_gm = {
        "spineHeight": 26.0,
        "neckOffset": [11.0, -9.0],
        "jawOffset": [2.0, 2.0],
        "frontHip": [8.0, -2.0],
        "hindHip": [-8.0, 4.0],
        "tailOffset": [-13.0, 2.0],
        "upperLen": 12.0,
        "lowerLen": 13.0,
        "tailSegLen": 16.0,
    }
    rig, _ = process_enemy_sheet(
        "enemies", "tokoloshe", "quadruped", "enemy_tokoloshe_parts",
        ["head", "jaw", "torso", "front_upper", "front_lower", "hind_upper", "hind_lower", "tail_base", "weapon"],
        [("front_upper_b", "front_upper"), ("front_lower_b", "front_lower"), ("hind_upper_b", "hind_upper"), ("hind_lower_b", "hind_lower")],
        [], tok_sp, tok_gm, max_dim=168,
    )
    enemy_rigs["tokoloshe"] = rig

    # 4. Sand Wraith (Humanoid Archetype A)
    sp, gm = make_humanoid_specs(1.02, has_shield=False, head_px=0.52, weapon_len=46.0)
    rig, _ = process_enemy_sheet(
        "enemies", "sand_wraith", "humanoid", "enemy_sand_wraith_parts",
        ["head", "torso", "collar", "upper_arm_front", "forearm_front", "thigh_front", "shin_front", "upper_arm_back", "weapon"],
        [("forearm_back", "forearm_front"), ("thigh_back", "thigh_front"), ("shin_back", "shin_front")],
        [], sp, gm, max_dim=172,
    )
    enemy_rigs["sand_wraith"] = rig

    # 5. Cast-Bronze Guard (Humanoid Archetype A)
    sp, gm = make_humanoid_specs(1.08, has_shield=True, head_px=0.54, weapon_len=54.0)
    rig, _ = process_enemy_sheet(
        "enemies", "bronze_guard", "humanoid", "enemy_bronze_guard_parts",
        ["head", "torso", "offhand_shield", "upper_arm_front", "forearm_front", "thigh_front", "shin_front", "upper_arm_back", "weapon"],
        [("forearm_back", "forearm_front"), ("thigh_back", "thigh_front"), ("shin_back", "shin_front")],
        [], sp, gm, max_dim=172,
    )
    enemy_rigs["bronze_guard"] = rig

    # 6. Inkanyamba Storm-Serpent (Serpentine Multi-Segment Archetype D)
    ink_sp = {
        "head":      {"drawH": 24.0, "pivotX": 0.28, "pivotY": 0.65},
        "jaw":       {"drawH": 12.0, "pivotX": 0.16, "pivotY": 0.25},
        "seg_neck":  {"drawW": 24.0, "pivotX": 0.50, "pivotY": 0.50},
        "seg_body":  {"drawW": 26.0, "pivotX": 0.50, "pivotY": 0.50},
        "seg_mid":   {"drawW": 24.0, "pivotX": 0.50, "pivotY": 0.50},
        "seg_lower": {"drawW": 20.0, "pivotX": 0.50, "pivotY": 0.50},
        "tail_tip":  {"drawW": 28.0, "pivotX": 0.12, "pivotY": 0.50},
        "fin_crest": {"drawW": 22.0, "pivotX": 0.20, "pivotY": 0.50},
        "storm_orb": {"drawW": 22.0, "pivotX": 0.50, "pivotY": 0.50},
    }
    ink_gm = {
        "hoverHeight": 42.0,
        "segmentCount": 7,
        "segmentSpacing": 14.0,
        "jawOffset": [4.0, 4.0],
    }
    rig, _ = process_enemy_sheet(
        "enemies", "inkanyamba", "serpentine", "enemy_inkanyamba_parts",
        ["head", "jaw", "seg_neck", "seg_body", "seg_mid", "seg_lower", "tail_tip", "fin_crest", "storm_orb"],
        [], [], ink_sp, ink_gm, max_dim=168,
    )
    enemy_rigs["inkanyamba"] = rig

    # Merge cleanly into public/assets/rigs/rig_manifest.json and src/data/rigManifest.json
    pub_manifest = os.path.join(RIGS_OUT_DIR, "rig_manifest.json")
    src_manifest = os.path.join(REPO_ROOT, "src/data/rigManifest.json")
    with open(pub_manifest, "r") as f:
        manifest = json.load(f)
    manifest["enemyRigs"] = enemy_rigs
    with open(pub_manifest, "w") as f:
        json.dump(manifest, f, indent=2)
    with open(src_manifest, "w") as f:
        json.dump(manifest, f, indent=2)
    print(f"Merged {len(enemy_rigs)} enemy/boss rigs into rig_manifest.json & src/data/rigManifest.json")

    render_boss_rest_check(enemy_rigs, boss_imgs)


if __name__ == "__main__":
    main()

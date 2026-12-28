#!/usr/bin/env python3
"""Blender alternative: regenerate the static prop GLBs at high-poly
density with PBR materials, using trimesh (pure Python) instead of bpy.

    pip install trimesh pillow shapely pygltflib
    python3 tools/gen_models_trimesh.py

Shapes/sizes mirror tools/gen_models.py (Blender Z-up coordinates;
trimesh exports glTF Y-up). Articulated rigs (character/guard/dog) are
NOT regenerated here — their joint hierarchies must stay exactly as-is
for the procedural animation; they keep the Blender GLBs.

Regenerated: tree, lamp, fence, barrier, lowbar, coin, key,
power_magnet, power_sneakers, power_x2. Materials are PBR
(metallic/roughness factors per surface class).
"""
import math
import os

import numpy as np
import trimesh
from shapely.geometry import Polygon
from trimesh.visual.material import PBRMaterial

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
ASSETS = os.path.join(ROOT, "assets")

# ---------------------------------------------------------------- materials

def C(hexstr):
    """sRGB hex -> linear-light floats (matches gen_models.py)."""
    hexstr = hexstr.lstrip("#")
    srgb = [int(hexstr[i:i + 2], 16) / 255.0 for i in (0, 2, 4)]
    return tuple(c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4 for c in srgb)


def pbr(name, hexcol, metallic=0.0, roughness=0.85, emissive=None):
    em = list(C(emissive)) if emissive else None
    return PBRMaterial(
        name=name,
        baseColorFactor=[*C(hexcol), 1.0],
        metallicFactor=metallic,
        roughnessFactor=roughness,
        emissiveFactor=em,
    )


# PBR palette: metals shiny, cloth/wood/leaf rough, lamps emissive
P = {
    "steel":     pbr("steel", "#8f969c", metallic=0.9, roughness=0.35),
    "gold":      pbr("gold", "#f5b301", metallic=0.95, roughness=0.28),
    "goldDark":  pbr("goldDark", "#c78d02", metallic=0.95, roughness=0.38),
    "keyGold":   pbr("keyGold", "#f5b301", metallic=0.95, roughness=0.25),
    "white":     pbr("white", "#f5f5f5", metallic=0.0, roughness=0.55),
    "red":       pbr("red", "#d93a2b", metallic=0.1, roughness=0.45),
    "capRed":    pbr("capRed", "#d93a2b", metallic=0.0, roughness=0.7),
    "wood":      pbr("wood", "#8a5a33", metallic=0.0, roughness=0.9),
    "leaf1":     pbr("leaf1", "#4fae4d", metallic=0.0, roughness=0.9),
    "leaf2":     pbr("leaf2", "#7ccf5e", metallic=0.0, roughness=0.9),
    "dark":      pbr("dark", "#2b2b33", metallic=0.2, roughness=0.7),
    "lampWarm":  pbr("lampWarm", "#ffd980", metallic=0.0, roughness=0.4, emissive="#ffbe5a"),
    "magnetRed": pbr("magnetRed", "#d93a2b", metallic=0.55, roughness=0.4),
    "jetBlue":   pbr("jetBlue", "#3a6fe8", metallic=0.1, roughness=0.5),
}

# ---------------------------------------------------------------- primitives
# All helpers author in Blender-style Z-up space and bake the transform
# into the geometry (trimesh converts to glTF Y-up on export).

def xf(loc=(0, 0, 0), rot=(0, 0, 0), scale=None):
    M = trimesh.transformations.euler_matrix(rot[0], rot[1], rot[2])
    if scale is not None:
        M = M @ np.diag([scale[0], scale[1], scale[2], 1.0])
    M[:3, 3] = loc
    return M


def box(size, loc, material, rot=(0, 0, 0)):
    m = trimesh.creation.box(extents=size)
    m.apply_transform(xf(loc, rot))
    m.visual = trimesh.visual.TextureVisuals(uv=None, material=material)
    return m


def sphere(r, loc, material, scale=(1, 1, 1), subdiv=3):
    m = trimesh.creation.icosphere(subdivisions=subdiv, radius=r)
    m.apply_transform(xf(loc, scale=scale))
    m.visual = trimesh.visual.TextureVisuals(uv=None, material=material)
    return m


def _cyl_uv(m, height):
    # cylindrical wrapper UVs from local (pre-transform) coordinates
    v = m.vertices
    u = np.arctan2(v[:, 1], v[:, 0]) / (2 * np.pi) + 0.5
    vv = (v[:, 2] + height / 2) / height
    return np.column_stack([u, vv])


def cyl(r, depth, loc, material, rot=(0, 0, 0), sections=48):
    m = trimesh.creation.cylinder(radius=r, height=depth, sections=sections)
    uv = _cyl_uv(m, depth)
    m.apply_transform(xf(loc, rot))
    m.visual = trimesh.visual.TextureVisuals(uv=uv, material=material)
    return m


def torus(R, r, loc, material, rot=(0, 0, 0), major=56, minor=20):
    m = trimesh.creation.torus(major_radius=R, minor_radius=r,
                                major_segments=major, minor_segments=minor)
    m.apply_transform(xf(loc, rot))
    m.visual = trimesh.visual.TextureVisuals(uv=None, material=material)
    return m


def branch(p0, p1, r, material, sections=14):
    """Cylinder spanning two points (authored Z-up space) — tree limbs."""
    p0 = np.array(p0, float); p1 = np.array(p1, float)
    d = p1 - p0
    m = trimesh.creation.cylinder(radius=r, height=float(np.linalg.norm(d)), sections=sections)
    uv = _cyl_uv(m, float(np.linalg.norm(d)))
    m.apply_transform(trimesh.geometry.align_vectors([0, 0, 1], d / np.linalg.norm(d)))
    m.apply_transform(xf(loc=tuple((p0 + p1) / 2)))
    m.visual = trimesh.visual.TextureVisuals(uv=uv, material=material)
    return m


def foliage(r, loc, material, seed=0):
    """Noise-displaced icosphere — one organic canopy cluster."""
    m = trimesh.creation.icosphere(subdivisions=2, radius=r)
    v = m.vertices
    n = v / np.linalg.norm(v, axis=1, keepdims=True)
    s = seed * 1.37
    d = (1 + 0.20 * np.sin(4.0 * n[:, 0] + s)
           + 0.16 * np.sin(5.0 * n[:, 1] + s * 2.1)
           + 0.13 * np.sin(6.0 * n[:, 2] - s * 1.3)
           + 0.10 * np.sin(9.0 * (n[:, 0] + n[:, 1]) + s))
    m.vertices = v * d[:, None]
    u = (0.5 + np.arctan2(n[:, 2], n[:, 0]) / (2 * np.pi) + seed * 0.17) % 1.0
    vv = np.arccos(np.clip(n[:, 1], -1, 1)) / np.pi
    m.apply_transform(xf(loc))
    m.visual = trimesh.visual.TextureVisuals(uv=np.column_stack([u, vv]), material=material)
    return m


def star_xz(r_out, r_in, depth, loc, material):
    """5-point star prism in the XZ plane, thickness along Y (as Blender)."""
    pts = []
    for k in range(10):
        ang = math.pi / 2 + k * math.pi / 5
        rad = r_out if k % 2 == 0 else r_in
        pts.append((rad * math.cos(ang), rad * math.sin(ang)))
    m = trimesh.creation.extrude_polygon(Polygon(pts), height=depth)
    m.apply_transform(xf(rot=(math.pi / 2, 0, 0)))  # polygon-Y -> world Z, extrusion -> -Y
    m.apply_transform(xf(loc=(loc[0], loc[1] + depth / 2, loc[2])))
    m.visual = trimesh.visual.TextureVisuals(uv=None, material=material)
    return m


def export(name, parts):
    # Authored Z-up (like Blender) -> glTF Y-up: (x, y, z) -> (x, z, -y)
    to_yup = trimesh.transformations.rotation_matrix(-math.pi / 2, [1, 0, 0])
    scene = trimesh.Scene()
    for i, part in enumerate(parts):
        part.apply_transform(to_yup)
        scene.add_geometry(part, node_name=f"part{i}")
    out = os.path.join(ASSETS, f"{name}.glb")
    scene.export(out)
    mesh = trimesh.load(out)
    tris = sum(len(g.faces) for g in mesh.geometry.values()) if hasattr(mesh, "geometry") else len(mesh.faces)
    print(f"{name:16s} tris={tris:6d} bounds={np.round(mesh.bounds, 2).tolist()}")

# ---------------------------------------------------------------- builders

def build_tree():
    # Organic street tree: root flare, a trunk leaning gently as it
    # tapers through 4 stacked sections, thick limbs, and an
    # ASYMMETRIC 8-cluster displaced canopy (no two sides alike).
    # ~3.7 m tall, ~2.8 m canopy — twice the 1.7 m human.
    parts = [
        cyl(0.20, 0.28, (0, 0, 0.14), P["wood"], sections=20),
        cyl(0.145, 0.75, (0.02, 0, 0.62), P["wood"], sections=20),
        cyl(0.105, 0.85, (0.07, 0.02, 1.35), P["wood"], sections=18),
        cyl(0.07, 0.75, (0.13, 0.03, 2.05), P["wood"], sections=16),
    ]
    base = (0.13, 0.03, 1.95)
    tips = [(0.12, 0.02, 2.95), (0.72, 0.18, 2.62), (-0.62, -0.12, 2.55),
            (0.18, 0.52, 2.45), (-0.38, -0.45, 2.35), (0.42, -0.42, 2.85),
            (-0.55, 0.38, 2.90), (0.05, -0.15, 2.20)]
    for tip in tips:
        parts.append(branch(base, tip, 0.055, P["wood"]))
    radii = [0.58, 0.52, 0.50, 0.46, 0.44, 0.42, 0.40, 0.38]
    for i, (tip, r) in enumerate(zip(tips, radii)):
        parts.append(foliage(r, tip, P["leaf1"] if i % 2 == 0 else P["leaf2"], i + 1))
    return parts


def build_lamp():
    # Foot disc + collar, pole to 3.3 m, arm reaching +y (→ road side
    # after scatter rotation), steel head with emissive bulb beneath.
    return [
        cyl(0.17, 0.07, (0, 0, 0.035), P["steel"], sections=32),
        cyl(0.11, 0.30, (0, 0, 0.20), P["steel"], sections=32),
        cyl(0.05, 2.95, (0, 0, 1.82), P["steel"], sections=24),
        box((0.06, 0.55, 0.06), (0, 0.24, 3.24), P["steel"]),
        box((0.17, 0.36, 0.13), (0, 0.46, 3.20), P["steel"]),
        sphere(0.070, (0, 0.46, 3.28), P["steel"], subdiv=2),
        sphere(0.085, (0, 0.46, 3.10), P["lampWarm"], subdiv=2),
    ]


def build_fence():
    parts = []
    for sx in (-1, 0, 1):
        parts.append(box((0.08, 0.08, 1.05), (2.0 * sx, 0, 0.525), P["wood"]))
    for z in (0.45, 0.8):
        parts.append(box((4.0, 0.05, 0.14), (0, 0, z), P["wood"]))
    return parts


def build_barrier():
    parts = []
    for sx in (1, -1):
        parts.append(box((0.09, 0.09, 0.95), (0.85 * sx, 0, 0.47), P["steel"]))
    parts.append(box((1.9, 0.10, 0.72), (0, 0, 0.62), P["white"]))
    for i in range(5):
        x = -0.76 + i * 0.38
        parts.append(box((0.19, 0.12, 0.72), (x, 0, 0.62),
                         P["red"] if i % 2 == 0 else P["white"]))
    return parts


def build_lowbar():
    parts = []
    for sx in (1, -1):
        parts.append(box((0.10, 0.10, 1.40), (0.92 * sx, 0, 0.70), P["steel"]))
    parts.append(box((1.94, 0.12, 0.18), (0, 0, 1.20), P["white"]))
    for i in range(5):
        x = -0.78 + i * 0.39
        parts.append(box((0.195, 0.14, 0.18), (x, 0, 1.20),
                         P["red"] if i % 2 == 0 else P["white"]))
    parts.append(box((0.5, 0.06, 0.3), (0, 0, 1.45), P["capRed"]))
    return parts


def build_gear():
    # Gear/cog pickup (replaces the coin): toothed profile with a centre
    # hole, extruded, plus hub, axle and dark recess dots. Face normal
    # along authored Y so in glTF it spins around Y like a coin did.
    teeth = 10
    r_tip, r_root, r_hole, depth = 0.28, 0.22, 0.09, 0.09
    pts = []
    for i in range(teeth):
        a0 = i * 2 * math.pi / teeth
        for frac, r in [(0.0, r_root), (0.36, r_root), (0.48, r_tip),
                        (0.62, r_tip), (0.74, r_root)]:
            a = a0 + frac * 2 * math.pi / teeth
            pts.append((r * math.cos(a), r * math.sin(a)))
    hole = [(r_hole * math.cos(a), r_hole * math.sin(a))
            for a in [j * 2 * math.pi / 28 for j in range(28)]][::-1]
    disc = trimesh.creation.extrude_polygon(Polygon(pts, holes=[hole]), height=depth)
    disc.apply_transform(xf(rot=(math.pi / 2, 0, 0)))
    disc.apply_transform(xf(loc=(0, depth / 2, 0)))
    disc.visual = trimesh.visual.TextureVisuals(uv=None, material=P["gold"])
    parts = [disc]
    parts.append(cyl(0.115, 0.16, (0, 0, 0), P["goldDark"], rot=(math.pi / 2, 0, 0), sections=28))
    parts.append(cyl(0.045, 0.24, (0, 0, 0), P["steel"], rot=(math.pi / 2, 0, 0), sections=20))
    for k in range(5):
        a = k * 2 * math.pi / 5 + 0.31
        parts.append(cyl(0.030, 0.11, (0.16 * math.cos(a), 0, 0.16 * math.sin(a)),
                         P["dark"], rot=(math.pi / 2, 0, 0), sections=14))
    return parts


def build_key():
    return [
        torus(0.090, 0.032, (0, 0.14, 0), P["keyGold"], major=40, minor=16),
        cyl(0.028, 0.24, (0, -0.04, 0), P["keyGold"], sections=28),
        cyl(0.045, 0.05, (0, 0.05, 0), P["keyGold"], sections=20),
        box((0.09, 0.045, 0.04), (0.045, -0.145, 0), P["keyGold"]),
        box((0.07, 0.045, 0.04), (0.035, -0.085, 0), P["keyGold"]),
    ]


def build_magnet():
    # Horseshoe: a single extruded U-band polygon (outer arc, legs,
    # inner arc) capped with bright steel pole tips.
    R, r, leg, depth = 0.31, 0.17, 0.30, 0.18
    pts = [(-R, -leg), (-R, 0.0)]
    for k in range(1, 13):
        a = math.pi * (1 - k / 12)
        pts.append((R * math.cos(a), R * math.sin(a)))
    pts += [(R, -leg), (r, -leg), (r, 0.0)]
    for k in range(1, 13):
        a = math.pi * k / 12
        pts.append((r * math.cos(a), r * math.sin(a)))
    pts.append((-r, -leg))
    band = trimesh.creation.extrude_polygon(Polygon(pts), height=depth)
    band.apply_transform(xf(rot=(math.pi / 2, 0, 0)))
    band.apply_transform(xf(loc=(0, depth / 2, 0)))
    band.visual = trimesh.visual.TextureVisuals(uv=None, material=P["magnetRed"])
    return [
        band,
        box((0.16, 0.20, 0.13), (0.24, 0, -0.255), P["steel"]),
        box((0.16, 0.20, 0.13), (-0.24, 0, -0.255), P["steel"]),
    ]


def build_sneakers():
    return [
        box((0.15, 0.36, 0.07), (0, 0, -0.10), P["white"]),
        box((0.14, 0.24, 0.13), (0, -0.05, 0.0), P["jetBlue"]),
        box((0.14, 0.08, 0.13), (0, -0.135, 0.0), P["jetBlue"]),
        sphere(0.075, (0, 0.125, -0.055), P["white"], scale=(1, 1, 0.75), subdiv=2),
        box((0.02, 0.14, 0.09), (0.09, -0.04, 0.09), P["gold"], rot=(0, 0, -0.4)),
        box((0.02, 0.14, 0.09), (-0.09, -0.04, 0.09), P["gold"], rot=(0, 0, 0.4)),
    ]


def build_x2():
    return [
        star_xz(0.30, 0.135, 0.06, (0, 0, 0), P["goldDark"]),
        star_xz(0.24, 0.11, 0.10, (0, 0, 0), P["gold"]),
    ]


if __name__ == "__main__":
    for name, fn in [
        ("tree", build_tree), ("lamp", build_lamp), ("fence", build_fence),
        ("barrier", build_barrier), ("lowbar", build_lowbar), ("gear", build_gear),
        ("key", build_key), ("power_magnet", build_magnet),
        ("power_sneakers", build_sneakers), ("power_x2", build_x2),
    ]:
        export(name, fn())
    print("done ->", ASSETS)

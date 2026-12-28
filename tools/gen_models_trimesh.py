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


def cyl(r, depth, loc, material, rot=(0, 0, 0), sections=48):
    m = trimesh.creation.cylinder(radius=r, height=depth, sections=sections)
    m.apply_transform(xf(loc, rot))
    m.visual = trimesh.visual.TextureVisuals(uv=None, material=material)
    return m


def torus(R, r, loc, material, rot=(0, 0, 0), major=56, minor=20):
    m = trimesh.creation.torus(major_radius=R, minor_radius=r,
                                major_segments=major, minor_segments=minor)
    m.apply_transform(xf(loc, rot))
    m.visual = trimesh.visual.TextureVisuals(uv=None, material=material)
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
    return [
        cyl(0.10, 0.6, (0, 0, 0.3), P["wood"], sections=24),
        sphere(0.5, (0, 0, 0.95), P["leaf1"], scale=(1, 1, 1.1)),
        sphere(0.32, (0.22, 0.1, 1.3), P["leaf2"]),
        sphere(0.36, (-0.24, -0.08, 1.22), P["leaf2"]),
        sphere(0.28, (0.05, 0.18, 1.52), P["leaf1"]),
    ]


def build_lamp():
    return [
        cyl(0.05, 2.8, (0, 0, 1.4), P["steel"], sections=32),
        cyl(0.11, 0.28, (0, 0, 0.14), P["steel"], sections=32),
        cyl(0.17, 0.06, (0, 0, 0.03), P["steel"], sections=32),
        box((0.06, 0.5, 0.06), (0, 0.22, 2.78), P["steel"]),
        box((0.14, 0.30, 0.10), (0, 0.42, 2.74), P["lampWarm"]),
        sphere(0.075, (0, 0.42, 2.66), P["lampWarm"], subdiv=2),
    ]


def build_fence():
    parts = []
    for sx in (-1, 0, 1):
        parts.append(box((0.08, 0.08, 1.0), (2.0 * sx, 0, 0.5), P["wood"]))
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


def build_coin():
    return [
        cyl(0.30, 0.06, (0, 0, 0), P["gold"], rot=(math.pi / 2, 0, 0), sections=64),
        torus(0.30, 0.035, (0, 0, 0), P["goldDark"], rot=(math.pi / 2, 0, 0), major=64, minor=20),
        star_xz(0.19, 0.085, 0.09, (0, 0, 0), P["goldDark"]),
    ]


def build_key():
    return [
        torus(0.10, 0.035, (0, 0.16, 0), P["keyGold"]),
        cyl(0.03, 0.26, (0, -0.05, 0), P["keyGold"], sections=32),
        box((0.10, 0.05, 0.04), (0.05, -0.16, 0), P["keyGold"]),
        box((0.08, 0.05, 0.04), (0.04, -0.10, 0), P["keyGold"]),
    ]


def build_magnet():
    return [
        torus(0.26, 0.10, (0, 0, 0.10), P["magnetRed"], major=48, minor=20),
        box((0.20, 0.20, 0.22), (0.26, 0, -0.16), P["magnetRed"]),
        box((0.20, 0.20, 0.22), (-0.26, 0, -0.16), P["magnetRed"]),
        box((0.20, 0.20, 0.10), (0.26, 0, -0.30), P["white"]),
        box((0.20, 0.20, 0.10), (-0.26, 0, -0.30), P["white"]),
    ]


def build_sneakers():
    return [
        box((0.16, 0.40, 0.08), (0, 0, -0.10), P["white"]),
        box((0.15, 0.26, 0.14), (0, -0.06, 0.0), P["jetBlue"]),
        sphere(0.08, (0, 0.14, -0.06), P["white"], scale=(1, 1, 0.8), subdiv=2),
        box((0.02, 0.16, 0.10), (0.10, -0.05, 0.10), P["gold"], rot=(0, 0, -0.4)),
        box((0.02, 0.16, 0.10), (-0.10, -0.05, 0.10), P["gold"], rot=(0, 0, 0.4)),
    ]


def build_x2():
    return [
        star_xz(0.30, 0.135, 0.06, (0, 0, 0), P["goldDark"]),
        star_xz(0.24, 0.11, 0.10, (0, 0, 0), P["gold"]),
    ]


if __name__ == "__main__":
    for name, fn in [
        ("tree", build_tree), ("lamp", build_lamp), ("fence", build_fence),
        ("barrier", build_barrier), ("lowbar", build_lowbar), ("coin", build_coin),
        ("key", build_key), ("power_magnet", build_magnet),
        ("power_sneakers", build_sneakers), ("power_x2", build_x2),
    ]:
        export(name, fn())
    print("done ->", ASSETS)

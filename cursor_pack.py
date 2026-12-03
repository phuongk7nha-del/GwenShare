"""Module 1: Multi-skin Gwen Cursor Pack generator (.cur/.ani) and Windows Registry switcher."""

from __future__ import annotations

from collections import deque
import ctypes
import io
import json
import math
import os
from pathlib import Path
import shutil
import struct
import sys
import winreg

try:
    from PIL import Image, ImageDraw, ImageFilter
except ImportError:
    Image = ImageDraw = ImageFilter = None  # pre-bundled cursors in frozen exe don't need Pillow

FROZEN = getattr(sys, "frozen", False)
ROOT = Path(getattr(sys, "_MEIPASS", Path(__file__).resolve().parent))
REF_DIR = ROOT / "assets" / "reference"
CONCEPT_IMG = REF_DIR / "gwen_concept.jpg"
SOUL_FIGHTER_IMG = REF_DIR / "soul_fighter_ref.jpg"
CRYSTAL_ROSE_GLB = ROOT / "Chibi_Crystal_Rose_Gwen" / "chibi_crystal_rose_gwen.glb"
CAFE_CUTIES_GLB = ROOT / "Prestige_Chibi_Cafe_Cuties_Gwen" / "prestige_chibi_cafe_cuties_gwen.glb"
CURSOR_DIR = ROOT / "assets" / "cursors"
APP_ICON = ROOT / "assets" / "gwen_app.ico"

# Frozen exe must persist cursors, config & backup outside temporary _MEIPASS
DATA_DIR = Path(os.environ.get("LOCALAPPDATA") or Path.home()) / "GwenCursor"
ACTIVE_CURSOR_DIR = DATA_DIR / "cursors" if FROZEN else CURSOR_DIR
BACKUP_FILE = (DATA_DIR if FROZEN else CURSOR_DIR) / "registry_backup.json"
CONFIG_FILE = (DATA_DIR if FROZEN else CURSOR_DIR) / "config.json"

SIZE = 48
CYAN = (56, 189, 248)  # #38BDF8

SKINS: tuple[tuple[str, str], ...] = (
    ("base", "Gwen Mặc Định (Base)"),
    ("soul_fighter", "Soul Fighter Gwen"),
    ("cafe_cuties", "Cafe Cuties Gwen (Prestige)"),
    ("crystal_rose", "Crystal Rose Gwen"),
)
VALID_SKINS = {k for k, _ in SKINS}

# (primary, light, outline, accent)
SKIN_PALETTES: dict[str, tuple[tuple[int, int, int], ...]] = {
    "base": ((56, 189, 248), (165, 243, 252), (30, 58, 138), (236, 72, 153)),
    "soul_fighter": ((192, 38, 211), (34, 211, 238), (46, 16, 101), (244, 63, 94)),
    "cafe_cuties": ((217, 155, 76), (255, 248, 225), (92, 52, 22), (86, 204, 242)),
    "crystal_rose": ((244, 114, 182), (186, 230, 253), (112, 26, 65), (234, 179, 8)),
}

REG_PATH = r"Control Panel\Cursors"
CURSOR_MAP = {
    "Arrow": "normal.cur",
    "Hand": "link.ani",
    "IBeam": "text.cur",
    "Wait": "busy.ani",
    "AppStarting": "working.ani",
    "Crosshair": "precision.cur",
    "No": "unavailable.cur",
}


def _skin_dir(base_dir: Path, skin: str) -> Path:
    return base_dir if skin == "base" else base_dir / skin


def load_selected_skin() -> str:
    try:
        data = json.loads(CONFIG_FILE.read_text(encoding="utf-8"))
        skin = data.get("skin", "base")
        if skin in VALID_SKINS:
            return skin
    except (OSError, ValueError):
        pass
    return "base"


def save_selected_skin(skin: str) -> None:
    if skin not in VALID_SKINS:
        skin = "base"
    CONFIG_FILE.parent.mkdir(parents=True, exist_ok=True)
    CONFIG_FILE.write_text(json.dumps({"skin": skin}, indent=2), encoding="utf-8")


def _flood_remove_bg(img: Image.Image, is_bg, clear_inner=None, feather_from_white: bool = False) -> Image.Image:
    rgba = img.convert("RGBA")
    w, h = rgba.size
    px = rgba.load()

    visited = bytearray(w * h)
    q: deque[tuple[int, int]] = deque()
    for x in range(w):
        for y in (0, h - 1):
            if is_bg(*px[x, y][:3]):
                visited[y * w + x] = 1
                q.append((x, y))
    for y in range(h):
        for x in (0, w - 1):
            idx = y * w + x
            if not visited[idx] and is_bg(*px[x, y][:3]):
                visited[idx] = 1
                q.append((x, y))

    while q:
        x, y = q.popleft()
        px[x, y] = (0, 0, 0, 0)
        for nx, ny in ((x - 1, y), (x + 1, y), (x, y - 1), (x, y + 1)):
            if 0 <= nx < w and 0 <= ny < h:
                idx = ny * w + nx
                if not visited[idx] and is_bg(*px[nx, ny][:3]):
                    visited[idx] = 1
                    q.append((nx, ny))

    if clear_inner:
        for y in range(h):
            for x in range(w):
                r, g, b, a = px[x, y]
                if a and clear_inner(r, g, b):
                    px[x, y] = (0, 0, 0, 0)

    if feather_from_white:
        for y in range(1, h - 1):
            for x in range(1, w - 1):
                r, g, b, a = px[x, y]
                if a == 0:
                    continue
                if any(px[nx, ny][3] == 0 for nx, ny in ((x - 1, y), (x + 1, y), (x, y - 1), (x, y + 1))):
                    dist = (255 - r) + (255 - g) + (255 - b)
                    if dist < 140:
                        px[x, y] = (r, g, b, max(20, min(255, int(dist * 2.1))))
    return rgba


def remove_white_bg(img: Image.Image, thresh: int = 230, sat_max: int = 35) -> Image.Image:
    return _flood_remove_bg(
        img,
        is_bg=lambda r, g, b: min(r, g, b) >= thresh and (max(r, g, b) - min(r, g, b)) <= sat_max,
        clear_inner=lambda r, g, b: min(r, g, b) >= 244 and (max(r, g, b) - min(r, g, b)) <= 12,
        feather_from_white=True,
    )


def remove_dark_navy_bg(img: Image.Image) -> Image.Image:
    """Remove dark navy studio backdrop from Soul Fighter reference while preserving neon glow."""
    return _flood_remove_bg(
        img,
        is_bg=lambda r, g, b: r < 62 and g < 66 and b < 102 and (b - r) < 62,
        clear_inner=lambda r, g, b: r < 46 and g < 50 and b < 82,
    )


def keep_largest_component(img: Image.Image) -> Image.Image:
    w, h = img.size
    px = img.load()
    seen = bytearray(w * h)
    best: list[tuple[int, int]] = []
    for y in range(h):
        for x in range(w):
            if px[x, y][3] > 20 and not seen[y * w + x]:
                comp, q = [], deque([(x, y)])
                seen[y * w + x] = 1
                while q:
                    cx, cy = q.popleft()
                    comp.append((cx, cy))
                    for nx, ny in ((cx - 1, cy), (cx + 1, cy), (cx, cy - 1), (cx, cy + 1)):
                        if 0 <= nx < w and 0 <= ny < h and not seen[ny * w + nx] and px[nx, ny][3] > 20:
                            seen[ny * w + nx] = 1
                            q.append((nx, ny))
                if len(comp) > len(best):
                    best = comp
    out = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    opx = out.load()
    for x, y in best:
        opx[x, y] = px[x, y]
    return out


def fit_square(img: Image.Image, size: int = SIZE, pad: int = 2) -> Image.Image:
    bbox = img.getbbox()
    if bbox:
        img = img.crop(bbox)
    max_dim = size - pad * 2
    scale = min(max_dim / img.width, max_dim / img.height)
    nw, nh = max(1, int(round(img.width * scale))), max(1, int(round(img.height * scale)))
    resized = img.resize((nw, nh), Image.Resampling.LANCZOS)
    canvas = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    canvas.paste(resized, ((size - nw) // 2, (size - nh) // 2), resized)
    return canvas


def find_tip_hotspot(img: Image.Image) -> tuple[int, int]:
    """Find top-left-most opaque pixel (minimizing x + y) for pointer tip hotspot."""
    px = img.load()
    best = (SIZE + SIZE, 2, 2)
    for y in range(img.height):
        for x in range(img.width):
            if px[x, y][3] > 90:
                score = x + y
                if score < best[0]:
                    best = (score, x, y)
    return best[1], best[2]


def to_cur_bytes(img: Image.Image, hx: int, hy: int) -> bytes:
    buf = io.BytesIO()
    img.save(buf, format="PNG")
    png = buf.getvalue()
    w = 0 if img.width >= 256 else img.width
    h = 0 if img.height >= 256 else img.height
    header = struct.pack("<HHH", 0, 2, 1)
    entry = struct.pack("<BBBBHHII", w, h, 0, 0, hx, hy, len(png), 22)
    return header + entry + png


def to_ani_bytes(frames: list[Image.Image], hx: int, hy: int, jiffies: int = 5) -> bytes:
    anih = struct.pack("<9I", 36, len(frames), len(frames), 0, 0, 0, 0, jiffies, 1)
    anih_chunk = b"anih" + struct.pack("<I", len(anih)) + anih

    icon_chunks = bytearray()
    for f in frames:
        cur = to_cur_bytes(f, hx, hy)
        icon_chunks += b"icon" + struct.pack("<I", len(cur)) + cur
        if len(cur) % 2:
            icon_chunks += b"\x00"

    list_payload = b"fram" + bytes(icon_chunks)
    list_chunk = b"LIST" + struct.pack("<I", len(list_payload)) + list_payload

    body = b"ACON" + anih_chunk + list_chunk
    return b"RIFF" + struct.pack("<I", len(body)) + body


def make_mist_ring_frame(size: int, angle_deg: float, palette: tuple) -> Image.Image:
    primary, light, outline, accent = palette
    s = size * 2
    img = Image.new("RGBA", (s, s), (0, 0, 0, 0))
    draw = ImageDraw.Draw(img)
    pad = int(s * 0.14)
    box = [pad, pad, s - pad, s - pad]
    w_outer = max(4, s // 11)

    draw.arc(box, angle_deg, angle_deg + 220, fill=(*outline, 165), width=w_outer + 3)
    draw.arc(box, angle_deg + 10, angle_deg + 190, fill=(*primary, 240), width=w_outer)
    draw.arc(box, angle_deg + 140, angle_deg + 205, fill=(*light, 255), width=max(2, w_outer - 2))
    draw.arc(box, angle_deg + 235, angle_deg + 295, fill=(*accent, 220), width=max(3, w_outer - 3))

    rad = math.radians(angle_deg + 195)
    r = (s - pad * 2) / 2
    cx, cy = s / 2 + r * math.cos(rad), s / 2 + r * math.sin(rad)
    d = max(4, s // 14)
    draw.polygon([(cx, cy - d), (cx + d, cy), (cx, cy + d), (cx - d, cy)], fill=(*light, 255))
    return img.resize((size, size), Image.Resampling.LANCZOS)


def make_precision(palette: tuple) -> Image.Image:
    primary, _, outline, accent = palette
    s = SIZE * 2
    img = Image.new("RGBA", (s, s), (0, 0, 0, 0))
    draw = ImageDraw.Draw(img)
    c, gap, arm = s // 2, 12, 34
    for w, col in ((6, (*outline, 220)), (3, (*primary, 255))):
        draw.line([(c - arm, c), (c - gap, c)], fill=col, width=w)
        draw.line([(c + gap, c), (c + arm, c)], fill=col, width=w)
        draw.line([(c, c - arm), (c, c - gap)], fill=col, width=w)
        draw.line([(c, c + gap), (c, c + arm)], fill=col, width=w)
    d = 7
    draw.polygon([(c, c - d), (c + d, c), (c, c + d), (c - d, c)], fill=(*accent, 255), outline=(*outline, 220))
    return img.resize((SIZE, SIZE), Image.Resampling.LANCZOS)


def make_unavailable(palette: tuple) -> Image.Image:
    primary, _, outline, accent = palette
    s = SIZE * 2
    img = Image.new("RGBA", (s, s), (0, 0, 0, 0))
    draw = ImageDraw.Draw(img)
    pad = 16
    box = [pad, pad, s - pad, s - pad]
    draw.ellipse(box, outline=(*outline, 195), width=13)
    draw.ellipse(box, outline=(*accent, 245), width=8)
    draw.line([(pad + 10, pad + 10), (s - pad - 10, s - pad - 10)], fill=(*primary, 245), width=8)
    return img.resize((SIZE, SIZE), Image.Resampling.LANCZOS)


# --- GLB orthographic UV-textured scissor renderer + styled needle ---

def _add_contrast_outline(img: Image.Image, color: tuple[int, int, int], alpha: int = 185) -> Image.Image:
    """Add a crisp 1px dark contrast halo behind a 48x48 cursor so pale blades read on white & dark."""
    dilated = img.getchannel("A").filter(ImageFilter.MaxFilter(3))
    halo = Image.new("RGBA", img.size, (*color, 0))
    halo.putalpha(dilated.point(lambda v: (v * alpha) // 255))
    return Image.alpha_composite(halo, img)


def _read_accessor(g: dict, b: bytes, acc_idx: int) -> tuple[list[tuple[float, ...]], int]:
    acc = g["accessors"][acc_idx]
    bv = g["bufferViews"][acc["bufferView"]]
    off = bv.get("byteOffset", 0) + acc.get("byteOffset", 0)
    comps = {"SCALAR": 1, "VEC2": 2, "VEC3": 3, "VEC4": 4}[acc["type"]]
    fmt_char = {5120: "b", 5121: "B", 5122: "h", 5123: "H", 5125: "I", 5126: "f"}[acc["componentType"]]
    item_sz = struct.calcsize(f"<{comps}{fmt_char}")
    stride = bv.get("byteStride") or item_sz
    out = [struct.unpack_from(f"<{comps}{fmt_char}", b, off + i * stride) for i in range(acc["count"])]
    return out, comps


def _render_glb_scissors(glb_path: Path, prim_indices: tuple[int, ...], open_deg: float = 0.0) -> Image.Image:
    """Render selected GLB scissor primitives into a supersampled 220x340 RGBA image."""
    with open(glb_path, "rb") as f:
        f.read(12)
        clen, _ = struct.unpack("<I4s", f.read(8))
        g = json.loads(f.read(clen))
        blen, _ = struct.unpack("<I4s", f.read(8))
        b = f.read(blen)

    nodes = g["nodes"]
    mats = g["materials"]
    joint_nodes = g["skins"][0]["joints"] if g.get("skins") else []
    joint_names = [nodes[ni].get("name", "") for ni in joint_nodes]

    # Load only textures referenced by selected primitives
    tex_cache: dict[int, tuple[object, int, int]] = {}
    for pi in prim_indices:
        mi = g["meshes"][0]["primitives"][pi].get("material")
        if mi is None:
            continue
        tex_idx = mats[mi].get("pbrMetallicRoughness", {}).get("baseColorTexture", {}).get("index")
        if tex_idx is not None and tex_idx not in tex_cache:
            img_meta = g["images"][g["textures"][tex_idx]["source"]]
            bv = g["bufferViews"][img_meta["bufferView"]]
            raw = b[bv.get("byteOffset", 0):bv.get("byteOffset", 0) + bv["byteLength"]]
            im = Image.open(io.BytesIO(raw)).convert("RGBA")
            tex_cache[tex_idx] = (im.load(), im.width, im.height)

    # Extract triangles: (z_avg, tex_idx, (x0,y0,u0,v0), (x1,y1,u1,v1), (x2,y2,u2,v2))
    tris = []
    all_xy = []
    mesh_prims = g["meshes"][0]["primitives"]
    for pi in prim_indices:
        p = mesh_prims[pi]
        mi = p.get("material")
        tex_idx = mats[mi].get("pbrMetallicRoughness", {}).get("baseColorTexture", {}).get("index") if mi is not None else None
        if tex_idx not in tex_cache:
            continue
        pos, _ = _read_accessor(g, b, p["attributes"]["POSITION"])
        uvs, _ = _read_accessor(g, b, p["attributes"]["TEXCOORD_0"])
        jts, _ = _read_accessor(g, b, p["attributes"]["JOINTS_0"])
        idxs_raw, _ = _read_accessor(g, b, p["indices"])
        idxs = [x[0] for x in idxs_raw]

        verts = []
        for vi in range(len(pos)):
            x, y, z = pos[vi]
            u, v = uvs[vi]
            jname = joint_names[jts[vi][0]] if jts[vi][0] < len(joint_names) else ""
            side = 1 if "Scissors_F" in jname else (-1 if "Scissors_B" in jname else 0)
            verts.append((x, y, z, u, v, side))

        for k in range(0, len(idxs), 3):
            v0, v1, v2 = verts[idxs[k]], verts[idxs[k + 1]], verts[idxs[k + 2]]
            tris.append((tex_idx, v0, v1, v2))
            all_xy.extend(((v0[0], v0[1]), (v1[0], v1[1]), (v2[0], v2[1])))

    min_x = min(x for x, _ in all_xy)
    max_x = max(x for x, _ in all_xy)
    min_y = min(y for _, y in all_xy)
    max_y = max(y for _, y in all_xy)
    pivot_x = (min_x + max_x) * 0.5
    pivot_y = min_y + (max_y - min_y) * 0.45

    if open_deg != 0.0:
        rad_pos = math.radians(open_deg)
        rad_neg = math.radians(-open_deg)
        rot_tris = []
        new_xy = []
        for tex_idx, v0, v1, v2 in tris:
            rv = []
            for x, y, z, u, v, side in (v0, v1, v2):
                if side != 0:
                    ang = rad_pos if side > 0 else rad_neg
                    ca, sa = math.cos(ang), math.sin(ang)
                    dx, dy = x - pivot_x, y - pivot_y
                    x = pivot_x + dx * ca - dy * sa
                    y = pivot_y + dx * sa + dy * ca
                rv.append((x, y, z, u, v, side))
                new_xy.append((x, y))
            rot_tris.append((tex_idx, rv[0], rv[1], rv[2]))
        tris = rot_tris
        min_x = min(x for x, _ in new_xy)
        max_x = max(x for x, _ in new_xy)
        min_y = min(y for _, y in new_xy)
        max_y = max(y for _, y in new_xy)

    w, h, pad = 220, 340, 12
    scale = min((w - pad * 2) / max(1e-5, max_x - min_x), (h - pad * 2) / max(1e-5, max_y - min_y))
    ox = (w - (max_x - min_x) * scale) * 0.5
    oy = (h - (max_y - min_y) * scale) * 0.5

    def proj(x: float, y: float) -> tuple[float, float]:
        return ox + (x - min_x) * scale, oy + (max_y - y) * scale

    # Back-to-front painter's sort by average Z
    sorted_tris = sorted(tris, key=lambda t: (t[1][2] + t[2][2] + t[3][2]) / 3.0)
    out = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    opx = out.load()

    for tex_idx, v0, v1, v2 in sorted_tris:
        x0, y0 = proj(v0[0], v0[1])
        x1, y1 = proj(v1[0], v1[1])
        x2, y2 = proj(v2[0], v2[1])
        area = (x1 - x0) * (y2 - y0) - (x2 - x0) * (y1 - y0)
        if abs(area) < 0.05:
            continue
        inv_area = 1.0 / area
        tpx, tw, th = tex_cache[tex_idx]
        u0, wv0 = v0[3], v0[4]
        u1, wv1 = v1[3], v1[4]
        u2, wv2 = v2[3], v2[4]

        bx0 = max(0, int(math.floor(min(x0, x1, x2))))
        bx1 = min(w - 1, int(math.ceil(max(x0, x1, x2))))
        by0 = max(0, int(math.floor(min(y0, y1, y2))))
        by1 = min(h - 1, int(math.ceil(max(y0, y1, y2))))

        for py in range(by0, by1 + 1):
            cy = py + 0.5
            for px in range(bx0, bx1 + 1):
                cx = px + 0.5
                w0 = ((x1 - cx) * (y2 - cy) - (x2 - cx) * (y1 - cy)) * inv_area
                w1 = ((x2 - cx) * (y0 - cy) - (x0 - cx) * (y2 - cy)) * inv_area
                w2 = 1.0 - w0 - w1
                if w0 < -0.005 or w1 < -0.005 or w2 < -0.005:
                    continue
                u = (w0 * u0 + w1 * u1 + w2 * u2) % 1.0
                v = (w0 * wv0 + w1 * wv1 + w2 * wv2) % 1.0
                sr, sg, sb, sa = tpx[int(u * (tw - 1)), int(v * (th - 1))]
                if sa < 12:
                    continue
                if sa >= 248:
                    opx[px, py] = (sr, sg, sb, sa)
                else:
                    dr, dg, db, da = opx[px, py]
                    a = sa / 255.0
                    inv = 1.0 - a
                    opx[px, py] = (
                        int(sr * a + dr * inv),
                        int(sg * a + dg * inv),
                        int(sb * a + db * inv),
                        min(255, int(sa + da * inv)),
                    )
    return out


def _draw_styled_needle(
    shaft: tuple[int, int, int],
    head: tuple[int, int, int],
    edge: tuple[int, int, int],
    accent: tuple[int, int, int],
) -> Image.Image:
    w, h = 96, 220
    img = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    draw = ImageDraw.Draw(img)
    cx = w // 2
    # Tapered needle shaft
    shaft_pts = [(cx - 7, 74), (cx + 7, 74), (cx, 206)]
    draw.polygon(shaft_pts, fill=(*shaft, 255))
    draw.line(shaft_pts + [shaft_pts[0]], fill=(*edge, 255), width=5)
    # Diamond eye head
    head_pts = [(cx, 16), (cx + 24, 52), (cx, 88), (cx - 24, 52)]
    draw.polygon(head_pts, fill=(*head, 255))
    draw.line(head_pts + [head_pts[0]], fill=(*edge, 255), width=5)
    # Hollow/glowing eye center
    eye = [(cx, 36), (cx + 9, 52), (cx, 68), (cx - 9, 52)]
    draw.polygon(eye, fill=(*accent, 255))
    return img


def _build_skin_sources(skin: str) -> tuple[Image.Image, Image.Image, Image.Image]:
    """Return (closed_scissors, open_scissors, needle) RGBA images for a skin."""
    if skin == "base":
        src = Image.open(CONCEPT_IMG).convert("RGB")
        closed = remove_white_bg(src.crop((1258, 28, 1558, 554)))
        open_raw = src.crop((1566, 50, 1898, 558)).copy()
        ImageDraw.Draw(open_raw).rectangle([(198, 225), (332, 420)], fill=(255, 255, 255))
        opened = remove_white_bg(open_raw)
        needle = keep_largest_component(remove_white_bg(src.crop((1775, 294, 1818, 435)), thresh=205, sat_max=45))
        return closed, opened, needle

    if skin == "soul_fighter":
        src = Image.open(SOUL_FIGHTER_IMG).convert("RGB")
        # Right-side isolated jagged closed scissors (masking out needle at bottom-right)
        raw_sc = src.crop((710, 38, 998, 526)).copy()
        ImageDraw.Draw(raw_sc).rectangle([(236, 304), (288, 488)], fill=(18, 24, 52))
        closed = keep_largest_component(remove_dark_navy_bg(raw_sc))
        # Build open scissors by slightly splaying a mirrored blade copy around pivot
        bw, bh = closed.size
        canvas = Image.new("RGBA", (bw + 80, bh + 40), (0, 0, 0, 0))
        a = closed.rotate(-10, expand=False, center=(bw // 2, int(bh * 0.52)), resample=Image.Resampling.BICUBIC)
        b = closed.rotate(10, expand=False, center=(bw // 2, int(bh * 0.52)), resample=Image.Resampling.BICUBIC)
        canvas.alpha_composite(a, (40, 20))
        canvas.alpha_composite(b, (40, 20))
        opened = canvas
        needle = keep_largest_component(remove_dark_navy_bg(src.crop((952, 348, 1012, 516))))
        return closed, opened, needle

    if skin == "cafe_cuties":
        # Prestige Cafe Cuties GLB scissor parts: Prim[15] ScissorsBlade (bronze-gold handle/collar) + Prim[16] Scissors (ice blade)
        closed = _render_glb_scissors(CAFE_CUTIES_GLB, (15, 16), open_deg=0.0)
        opened = _render_glb_scissors(CAFE_CUTIES_GLB, (15, 16), open_deg=11.0)
        needle = _draw_styled_needle(
            shaft=(186, 230, 253), head=(217, 155, 76), edge=(92, 52, 22), accent=(255, 248, 225),
        )
        return closed, opened, needle

    if skin == "crystal_rose":
        # Crystal Rose GLB scissor parts: Prim[16] ScissorsBlade + Prim[17] ScissorsGrip01 + Prim[18] Rose + Prim[24] ScissorsGrip + Prim[25] Scissors
        prims = (16, 17, 18, 24, 25)
        closed = _render_glb_scissors(CRYSTAL_ROSE_GLB, prims, open_deg=0.0)
        opened = _render_glb_scissors(CRYSTAL_ROSE_GLB, prims, open_deg=11.0)
        needle = _draw_styled_needle(
            shaft=(186, 230, 253), head=(244, 114, 182), edge=(112, 26, 65), accent=(234, 179, 8),
        )
        return closed, opened, needle

    raise ValueError(f"Unknown skin: {skin}")


def generate_cursors(skin: str = "base") -> Path:
    if skin not in VALID_SKINS:
        raise ValueError(f"Unknown skin: {skin}")
    out_dir = _skin_dir(CURSOR_DIR, skin)
    out_dir.mkdir(parents=True, exist_ok=True)
    palette = SKIN_PALETTES[skin]
    primary = palette[0]

    closed_crop, open_crop, needle_crop = _build_skin_sources(skin)
    needs_outline = skin in ("cafe_cuties", "crystal_rose")

    # 1. Normal: closed scissors pointing top-left
    normal_img = fit_square(closed_crop.rotate(-135, expand=True, resample=Image.Resampling.BICUBIC), SIZE, pad=1)
    if needs_outline:
        normal_img = _add_contrast_outline(normal_img, palette[2])
    hx_n, hy_n = find_tip_hotspot(normal_img)
    (out_dir / "normal.cur").write_bytes(to_cur_bytes(normal_img, hx_n, hy_n))

    # 2. Link: open scissors with pulsing theme glow (.ani)
    link_base = fit_square(open_crop.rotate(-135, expand=True, resample=Image.Resampling.BICUBIC), SIZE, pad=1)
    if needs_outline:
        link_base = _add_contrast_outline(link_base, palette[2])
    hx_l, hy_l = find_tip_hotspot(link_base)
    alpha_mask = link_base.getchannel("A")
    glow_layer = Image.new("RGBA", (SIZE, SIZE), (*primary, 0))
    glow_layer.putalpha(alpha_mask.filter(ImageFilter.GaussianBlur(2.2)))

    link_frames = []
    for i in range(8):
        strength = 0.25 + 0.75 * (0.5 + 0.5 * math.sin(2 * math.pi * i / 8))
        g = glow_layer.copy()
        g.putalpha(g.getchannel("A").point(lambda v: min(255, int(v * strength * 1.4))))
        link_frames.append(Image.alpha_composite(g, link_base))
    (out_dir / "link.ani").write_bytes(to_ani_bytes(link_frames, hx_l, hy_l, jiffies=6))

    # 3. Text: upright sewing needle
    text_img = fit_square(needle_crop, SIZE, pad=3)
    (out_dir / "text.cur").write_bytes(to_cur_bytes(text_img, SIZE // 2, SIZE // 2))

    # 4. Busy: rotating theme ring (.ani)
    busy_frames = [make_mist_ring_frame(SIZE, i * 30, palette) for i in range(12)]
    (out_dir / "busy.ani").write_bytes(to_ani_bytes(busy_frames, SIZE // 2, SIZE // 2, jiffies=4))

    # 5. Working: small scissors + rotating theme ring (.ani)
    small_sc = fit_square(closed_crop.rotate(-135, expand=True, resample=Image.Resampling.BICUBIC), 32, pad=1)
    if needs_outline:
        small_sc = _add_contrast_outline(small_sc, palette[2], alpha=165)
    hx_w, hy_w = find_tip_hotspot(small_sc)
    work_frames = []
    for i in range(12):
        canvas = Image.new("RGBA", (SIZE, SIZE), (0, 0, 0, 0))
        canvas.paste(small_sc, (0, 0), small_sc)
        ring = make_mist_ring_frame(24, i * 30, palette)
        canvas.paste(ring, (SIZE - 24, SIZE - 24), ring)
        work_frames.append(canvas)
    (out_dir / "working.ani").write_bytes(to_ani_bytes(work_frames, hx_w, hy_w, jiffies=4))

    # 6. Precision & Unavailable
    (out_dir / "precision.cur").write_bytes(to_cur_bytes(make_precision(palette), SIZE // 2, SIZE // 2))
    (out_dir / "unavailable.cur").write_bytes(to_cur_bytes(make_unavailable(palette), SIZE // 2, SIZE // 2))
    return out_dir


def generate_all_skins() -> None:
    for skin_id, _ in SKINS:
        generate_cursors(skin_id)


def generate_app_icon(out_path: Path = APP_ICON) -> Path:
    """Create a crisp circular Chibi Gwen .ico (16..256px) from the concept art."""
    src = Image.open(CONCEPT_IMG).convert("RGBA")
    face = src.crop((120, 42, 570, 492)).resize((256, 256), Image.Resampling.LANCZOS)
    mask = Image.new("L", (256, 256), 0)
    ImageDraw.Draw(mask).ellipse((6, 6, 250, 250), fill=255)
    badge = Image.new("RGBA", (256, 256), (0, 0, 0, 0))
    badge.paste(face, (0, 0), mask)
    ImageDraw.Draw(badge).ellipse((6, 6, 250, 250), outline=(*CYAN, 255), width=8)
    out_path.parent.mkdir(parents=True, exist_ok=True)
    badge.save(out_path, format="ICO", sizes=[(16, 16), (32, 32), (48, 48), (64, 64), (128, 128), (256, 256)])
    return out_path


def _refresh_system_cursors() -> None:
    ctypes.windll.user32.SystemParametersInfoW(0x0057, 0, None, 0)  # SPI_SETCURSORS


def apply_cursors(skin: str | None = None) -> str:
    skin = skin if skin in VALID_SKINS else load_selected_skin()
    src_dir = _skin_dir(CURSOR_DIR, skin)
    if not all((src_dir / fname).exists() for fname in CURSOR_MAP.values()):
        generate_cursors(skin)

    dst_dir = _skin_dir(ACTIVE_CURSOR_DIR, skin)
    if FROZEN:
        dst_dir.mkdir(parents=True, exist_ok=True)
        for fname in CURSOR_MAP.values():
            shutil.copy2(src_dir / fname, dst_dir / fname)

    with winreg.OpenKey(winreg.HKEY_CURRENT_USER, REG_PATH, 0, winreg.KEY_READ | winreg.KEY_WRITE) as key:
        # Never overwrite an existing backup; never back up a Gwen cursor path as Windows default
        if not BACKUP_FILE.exists():
            gwen_roots = {str(_skin_dir(d, s).resolve()).lower() for d in (CURSOR_DIR, ACTIVE_CURSOR_DIR) for s, _ in SKINS}
            backup = {}
            for reg_name in CURSOR_MAP:
                try:
                    val, _ = winreg.QueryValueEx(key, reg_name)
                except FileNotFoundError:
                    val = ""
                if val and str(Path(val).resolve().parent).lower() in gwen_roots:
                    val = ""
                backup[reg_name] = val
            BACKUP_FILE.parent.mkdir(parents=True, exist_ok=True)
            BACKUP_FILE.write_text(json.dumps(backup, indent=2), encoding="utf-8")

        for reg_name, fname in CURSOR_MAP.items():
            winreg.SetValueEx(key, reg_name, 0, winreg.REG_EXPAND_SZ, str(dst_dir / fname))

    save_selected_skin(skin)
    _refresh_system_cursors()
    return skin


def restore_cursors() -> bool:
    if not BACKUP_FILE.exists():
        return False
    backup = json.loads(BACKUP_FILE.read_text(encoding="utf-8"))
    with winreg.OpenKey(winreg.HKEY_CURRENT_USER, REG_PATH, 0, winreg.KEY_WRITE) as key:
        for reg_name, val in backup.items():
            winreg.SetValueEx(key, reg_name, 0, winreg.REG_EXPAND_SZ, val)
    _refresh_system_cursors()
    return True


def detect_active_skin() -> str | None:
    try:
        with winreg.OpenKey(winreg.HKEY_CURRENT_USER, REG_PATH, 0, winreg.KEY_READ) as key:
            val, _ = winreg.QueryValueEx(key, "Arrow")
            if not val:
                return None
            cur = Path(val).resolve()
            for skin_id, _ in SKINS:
                if cur == (_skin_dir(ACTIVE_CURSOR_DIR, skin_id) / "normal.cur").resolve():
                    return skin_id
    except OSError:
        pass
    return None


def is_gwen_cursor_active() -> bool:
    return detect_active_skin() is not None


if __name__ == "__main__":
    cmd = sys.argv[1] if len(sys.argv) > 1 else "generate"
    arg = sys.argv[2] if len(sys.argv) > 2 else None
    if cmd == "generate":
        if arg in VALID_SKINS:
            out = generate_cursors(arg)
            print(f"Generated {arg} cursors in {out}")
        else:
            generate_all_skins()
            print(f"Generated all {len(SKINS)} skins ({len(SKINS) * len(CURSOR_MAP)} cursors).")
    elif cmd == "apply":
        applied = apply_cursors(arg)
        print(f"Applied Gwen Cursor Pack ({applied}).")
    elif cmd == "restore":
        ok = restore_cursors()
        print("Restored original cursors." if ok else "No backup found.")
    else:
        print("Usage: python cursor_pack.py [generate [skin]|apply [skin]|restore]")

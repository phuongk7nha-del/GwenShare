"""Module 1: Gwen Cursor Pack generator (.cur/.ani) and Windows Registry switcher."""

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
CONCEPT_IMG = ROOT / "assets" / "reference" / "gwen_concept.jpg"
CURSOR_DIR = ROOT / "assets" / "cursors"
APP_ICON = ROOT / "assets" / "gwen_app.ico"
# Frozen exe must persist cursors & backup outside temporary _MEIPASS so Windows keeps them after exit
DATA_DIR = Path(os.environ.get("LOCALAPPDATA") or Path.home()) / "GwenCursor"
ACTIVE_CURSOR_DIR = DATA_DIR / "cursors" if FROZEN else CURSOR_DIR
BACKUP_FILE = (DATA_DIR if FROZEN else CURSOR_DIR) / "registry_backup.json"

SIZE = 48
CYAN = (56, 189, 248)      # #38BDF8
LIGHT_CYAN = (165, 243, 252)
DEEP_BLUE = (30, 58, 138)
PINK = (236, 72, 153)      # #EC4899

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


def remove_white_bg(img: Image.Image, thresh: int = 230, sat_max: int = 35) -> Image.Image:
    """Flood-fill white background from borders and feather 1px edge for smooth alpha."""
    rgba = img.convert("RGBA")
    w, h = rgba.size
    px = rgba.load()

    def is_bg(r: int, g: int, b: int) -> bool:
        return min(r, g, b) >= thresh and (max(r, g, b) - min(r, g, b)) <= sat_max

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
        px[x, y] = (255, 255, 255, 0)
        for nx, ny in ((x - 1, y), (x + 1, y), (x, y - 1), (x, y + 1)):
            if 0 <= nx < w and 0 <= ny < h:
                idx = ny * w + nx
                if not visited[idx] and is_bg(*px[nx, ny][:3]):
                    visited[idx] = 1
                    q.append((nx, ny))

    # Clear enclosed pure-white holes (e.g. inside scissor handle loops)
    for y in range(h):
        for x in range(w):
            r, g, b, a = px[x, y]
            if a and min(r, g, b) >= 244 and (max(r, g, b) - min(r, g, b)) <= 12:
                px[x, y] = (255, 255, 255, 0)

    # Anti-alias 1px fringe bordering transparent background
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


def keep_largest_component(img: Image.Image) -> Image.Image:
    """Keep only the largest opaque connected component (removes stray swirl/corner artifacts)."""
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


def make_mist_ring_frame(size: int, angle_deg: float) -> Image.Image:
    # Draw at 2x and downsample for crisp anti-aliased arcs
    s = size * 2
    img = Image.new("RGBA", (s, s), (0, 0, 0, 0))
    draw = ImageDraw.Draw(img)
    pad = int(s * 0.14)
    box = [pad, pad, s - pad, s - pad]
    w_outer = max(4, s // 11)

    # Outer deep-blue halo + bright cyan sweeping arcs
    draw.arc(box, angle_deg, angle_deg + 220, fill=(*DEEP_BLUE, 150), width=w_outer + 3)
    draw.arc(box, angle_deg + 10, angle_deg + 190, fill=(*CYAN, 235), width=w_outer)
    draw.arc(box, angle_deg + 140, angle_deg + 205, fill=(*LIGHT_CYAN, 255), width=max(2, w_outer - 2))

    # Opposite subtle pink-magenta accent arc
    draw.arc(box, angle_deg + 235, angle_deg + 295, fill=(*PINK, 210), width=max(3, w_outer - 3))

    # Small glowing diamond at leading tip
    rad = math.radians(angle_deg + 195)
    r = (s - pad * 2) / 2
    cx, cy = s / 2 + r * math.cos(rad), s / 2 + r * math.sin(rad)
    d = max(4, s // 14)
    draw.polygon([(cx, cy - d), (cx + d, cy), (cx, cy + d), (cx - d, cy)], fill=(*LIGHT_CYAN, 255))
    return img.resize((size, size), Image.Resampling.LANCZOS)


def make_precision() -> Image.Image:
    s = SIZE * 2
    img = Image.new("RGBA", (s, s), (0, 0, 0, 0))
    draw = ImageDraw.Draw(img)
    c = s // 2
    gap, arm = 12, 34
    # Dark outline then cyan core for visibility on light & dark backgrounds
    for w, col in ((6, (*DEEP_BLUE, 210)), (3, (*CYAN, 255))):
        draw.line([(c - arm, c), (c - gap, c)], fill=col, width=w)
        draw.line([(c + gap, c), (c + arm, c)], fill=col, width=w)
        draw.line([(c, c - arm), (c, c - gap)], fill=col, width=w)
        draw.line([(c, c + gap), (c, c + arm)], fill=col, width=w)
    d = 7
    draw.polygon([(c, c - d), (c + d, c), (c, c + d), (c - d, c)], fill=(*PINK, 255), outline=(*DEEP_BLUE, 220))
    return img.resize((SIZE, SIZE), Image.Resampling.LANCZOS)


def make_unavailable() -> Image.Image:
    s = SIZE * 2
    img = Image.new("RGBA", (s, s), (0, 0, 0, 0))
    draw = ImageDraw.Draw(img)
    pad = 16
    box = [pad, pad, s - pad, s - pad]
    draw.ellipse(box, outline=(*CYAN, 170), width=12)
    draw.ellipse(box, outline=(*PINK, 245), width=8)
    draw.line([(pad + 10, pad + 10), (s - pad - 10, s - pad - 10)], fill=(*PINK, 245), width=8)
    return img.resize((SIZE, SIZE), Image.Resampling.LANCZOS)


def generate_cursors() -> Path:
    CURSOR_DIR.mkdir(parents=True, exist_ok=True)
    src = Image.open(CONCEPT_IMG).convert("RGB")

    # 1. Normal: closed scissors (right-middle isolated prop), rotated so tip points top-left
    closed_crop = remove_white_bg(src.crop((1258, 28, 1558, 554)))
    normal_img = fit_square(closed_crop.rotate(-135, expand=True, resample=Image.Resampling.BICUBIC), SIZE, pad=1)
    hx_n, hy_n = find_tip_hotspot(normal_img)
    (CURSOR_DIR / "normal.cur").write_bytes(to_cur_bytes(normal_img, hx_n, hy_n))

    # 2. Link: open scissors (far-right prop, masking out needle on right), pulsing cyan outline (.ani)
    open_raw = src.crop((1566, 50, 1898, 558)).copy()
    ImageDraw.Draw(open_raw).rectangle([(198, 225), (332, 420)], fill=(255, 255, 255))
    open_crop = remove_white_bg(open_raw)
    link_base = fit_square(open_crop.rotate(-135, expand=True, resample=Image.Resampling.BICUBIC), SIZE, pad=1)
    hx_l, hy_l = find_tip_hotspot(link_base)

    alpha_mask = link_base.getchannel("A")
    glow_layer = Image.new("RGBA", (SIZE, SIZE), (*CYAN, 0))
    glow_layer.putalpha(alpha_mask.filter(ImageFilter.GaussianBlur(2.2)))

    link_frames = []
    for i in range(8):
        strength = 0.25 + 0.75 * (0.5 + 0.5 * math.sin(2 * math.pi * i / 8))
        g = glow_layer.copy()
        g.putalpha(g.getchannel("A").point(lambda v: min(255, int(v * strength * 1.4))))
        frame = Image.alpha_composite(g, link_base)
        link_frames.append(frame)
    (CURSOR_DIR / "link.ani").write_bytes(to_ani_bytes(link_frames, hx_l, hy_l, jiffies=6))

    # 3. Text: upright sewing needle from concept art (tight crop + largest component to drop swirl)
    needle_crop = keep_largest_component(remove_white_bg(src.crop((1775, 294, 1818, 435)), thresh=205, sat_max=45))
    text_img = fit_square(needle_crop, SIZE, pad=3)
    (CURSOR_DIR / "text.cur").write_bytes(to_cur_bytes(text_img, SIZE // 2, SIZE // 2))

    # 4. Busy: rotating Hallowed Mist ring (.ani)
    busy_frames = [make_mist_ring_frame(SIZE, i * 30) for i in range(12)]
    (CURSOR_DIR / "busy.ani").write_bytes(to_ani_bytes(busy_frames, SIZE // 2, SIZE // 2, jiffies=4))

    # 5. Working: small normal scissors + rotating mist ring at bottom-right (.ani)
    small_sc = fit_square(closed_crop.rotate(-135, expand=True, resample=Image.Resampling.BICUBIC), 32, pad=1)
    hx_w, hy_w = find_tip_hotspot(small_sc)
    work_frames = []
    for i in range(12):
        canvas = Image.new("RGBA", (SIZE, SIZE), (0, 0, 0, 0))
        canvas.paste(small_sc, (0, 0), small_sc)
        ring = make_mist_ring_frame(24, i * 30)
        canvas.paste(ring, (SIZE - 24, SIZE - 24), ring)
        work_frames.append(canvas)
    (CURSOR_DIR / "working.ani").write_bytes(to_ani_bytes(work_frames, hx_w, hy_w, jiffies=4))

    # 6. Precision & Unavailable
    (CURSOR_DIR / "precision.cur").write_bytes(to_cur_bytes(make_precision(), SIZE // 2, SIZE // 2))
    (CURSOR_DIR / "unavailable.cur").write_bytes(to_cur_bytes(make_unavailable(), SIZE // 2, SIZE // 2))
    return CURSOR_DIR


def generate_app_icon(out_path: Path = APP_ICON) -> Path:
    """Create a crisp circular Chibi Gwen .ico (16..256px) from the concept art."""
    src = Image.open(CONCEPT_IMG).convert("RGBA")
    # Crop Chibi Gwen portrait on the left of gwen_concept.jpg (1920x622)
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


def apply_cursors() -> None:
    if not all((CURSOR_DIR / fname).exists() for fname in CURSOR_MAP.values()):
        generate_cursors()

    if FROZEN:
        ACTIVE_CURSOR_DIR.mkdir(parents=True, exist_ok=True)
        for fname in CURSOR_MAP.values():
            shutil.copy2(CURSOR_DIR / fname, ACTIVE_CURSOR_DIR / fname)

    with winreg.OpenKey(winreg.HKEY_CURRENT_USER, REG_PATH, 0, winreg.KEY_READ | winreg.KEY_WRITE) as key:
        if not BACKUP_FILE.exists():
            backup = {}
            for reg_name in CURSOR_MAP:
                try:
                    val, _ = winreg.QueryValueEx(key, reg_name)
                except FileNotFoundError:
                    val = ""
                backup[reg_name] = val
            BACKUP_FILE.parent.mkdir(parents=True, exist_ok=True)
            BACKUP_FILE.write_text(json.dumps(backup, indent=2), encoding="utf-8")

        for reg_name, fname in CURSOR_MAP.items():
            winreg.SetValueEx(key, reg_name, 0, winreg.REG_EXPAND_SZ, str(ACTIVE_CURSOR_DIR / fname))

    _refresh_system_cursors()


def restore_cursors() -> bool:
    if not BACKUP_FILE.exists():
        return False
    backup = json.loads(BACKUP_FILE.read_text(encoding="utf-8"))
    with winreg.OpenKey(winreg.HKEY_CURRENT_USER, REG_PATH, 0, winreg.KEY_WRITE) as key:
        for reg_name, val in backup.items():
            winreg.SetValueEx(key, reg_name, 0, winreg.REG_EXPAND_SZ, val)
    _refresh_system_cursors()
    return True


def is_gwen_cursor_active() -> bool:
    try:
        with winreg.OpenKey(winreg.HKEY_CURRENT_USER, REG_PATH, 0, winreg.KEY_READ) as key:
            val, _ = winreg.QueryValueEx(key, "Arrow")
            return bool(val) and Path(val).resolve() == (ACTIVE_CURSOR_DIR / "normal.cur").resolve()
    except OSError:
        return False


if __name__ == "__main__":
    import sys
    cmd = sys.argv[1] if len(sys.argv) > 1 else "generate"
    if cmd == "generate":
        out = generate_cursors()
        print(f"Generated {len(CURSOR_MAP)} cursors in {out}")
    elif cmd == "apply":
        apply_cursors()
        print("Applied Gwen Cursor Pack.")
    elif cmd == "restore":
        ok = restore_cursors()
        print("Restored original cursors." if ok else "No backup found.")
    else:
        print("Usage: python cursor_pack.py [generate|apply|restore]")

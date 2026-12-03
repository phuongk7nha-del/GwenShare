"""Module 2: Lightweight PyQt6 click-through cursor FX overlay (4 skins) & subtle scissor audio."""

from collections import deque
import ctypes
from ctypes import wintypes
import math
from pathlib import Path
import random
import struct
import sys
import time
import wave
import winsound

from PyQt6.QtCore import QPointF, Qt, QTimer
from PyQt6.QtGui import QColor, QCursor, QGuiApplication, QPainter, QPen, QPolygonF
from PyQt6.QtWidgets import QWidget

ROOT = Path(getattr(sys, "_MEIPASS", Path(__file__).resolve().parent))
SNIP_WAV = ROOT / "assets" / "audio" / "snip.wav"

WH_MOUSE_LL = 14
WM_MOUSEMOVE = 0x0200
WM_LBUTTONDOWN = 0x0201
WM_RBUTTONDOWN = 0x0204

GWL_EXSTYLE = -20
WS_EX_LAYERED = 0x00080000
WS_EX_TRANSPARENT = 0x00000020
WS_EX_TOOLWINDOW = 0x00000080
WS_EX_NOACTIVATE = 0x08000000
MONITOR_DEFAULTTONEAREST = 2

IGNORED_FULLSCREEN_CLASSES = {"Progman", "WorkerW", "Shell_TrayWnd", "Shell_SecondaryTrayWnd"}

# Lightweight per-skin visual themes (RGB tuples only; zero runtime asset loading)
SKIN_FX: dict[str, dict] = {
    "base": {
        "trail_backing": (15, 42, 86),
        "trail_outer": (56, 189, 248),
        "trail_core": (224, 242, 254),
        "spark_a": (56, 189, 248),
        "spark_b": (224, 242, 254),
        "slash_outer": (14, 165, 233),
        "slash_core": (240, 249, 255),
        "ripple_a": (56, 189, 248),
        "ripple_b": (186, 230, 253),
        "style": "diamond",
    },
    "soul_fighter": {
        "trail_backing": (46, 16, 101),    # Deep violet contrast backing
        "trail_outer": (217, 70, 239),     # Vivid neon magenta
        "trail_core": (34, 211, 238),      # Electric cyan core
        "spark_a": (244, 63, 94),          # Crimson-pink fighting energy
        "spark_b": (34, 211, 238),         # Electric teal-cyan
        "slash_outer": (217, 70, 239),
        "slash_core": (165, 243, 252),
        "ripple_a": (217, 70, 239),
        "ripple_b": (34, 211, 238),
        "style": "shard",
    },
    "cafe_cuties": {
        "trail_backing": (92, 52, 22),     # Warm espresso-bronze backing for white pages
        "trail_outer": (217, 155, 76),     # Gilded bronze-gold
        "trail_core": (255, 250, 235),     # Cream shimmer
        "spark_a": (245, 199, 107),        # Warm gold star
        "spark_b": (103, 232, 249),        # Ice-blue blade glint
        "slash_outer": (217, 155, 76),
        "slash_core": (186, 230, 253),
        "ripple_a": (217, 155, 76),
        "ripple_b": (103, 232, 249),
        "style": "star4",
    },
    "crystal_rose": {
        "trail_backing": (112, 26, 65),    # Deep rose-plum backing for white pages
        "trail_outer": (244, 114, 182),    # Luminous rose pink
        "trail_core": (186, 230, 253),     # Ice crystal blue shimmer
        "spark_a": (244, 114, 182),        # Rose petals
        "spark_b": (250, 204, 21),         # Champagne gold prism
        "slash_outer": (236, 72, 153),
        "slash_core": (255, 251, 235),
        "ripple_a": (244, 114, 182),
        "ripple_b": (250, 204, 21),
        "style": "petal",
    },
}

user32 = ctypes.windll.user32
LRESULT = ctypes.c_ssize_t


class MSLLHOOKSTRUCT(ctypes.Structure):
    _fields_ = [
        ("pt", wintypes.POINT),
        ("mouseData", wintypes.DWORD),
        ("flags", wintypes.DWORD),
        ("time", wintypes.DWORD),
        ("dwExtraInfo", ctypes.c_size_t),
    ]


class MONITORINFO(ctypes.Structure):
    _fields_ = [
        ("cbSize", wintypes.DWORD),
        ("rcMonitor", wintypes.RECT),
        ("rcWork", wintypes.RECT),
        ("dwFlags", wintypes.DWORD),
    ]


HOOKPROC = ctypes.WINFUNCTYPE(LRESULT, ctypes.c_int, wintypes.WPARAM, wintypes.LPARAM)

user32.SetWindowsHookExW.argtypes = [ctypes.c_int, HOOKPROC, wintypes.HINSTANCE, wintypes.DWORD]
user32.SetWindowsHookExW.restype = wintypes.HHOOK
user32.CallNextHookEx.argtypes = [wintypes.HHOOK, ctypes.c_int, wintypes.WPARAM, wintypes.LPARAM]
user32.CallNextHookEx.restype = LRESULT
user32.UnhookWindowsHookEx.argtypes = [wintypes.HHOOK]
user32.UnhookWindowsHookEx.restype = wintypes.BOOL
user32.GetWindowLongPtrW.argtypes = [wintypes.HWND, ctypes.c_int]
user32.GetWindowLongPtrW.restype = ctypes.c_ssize_t
user32.SetWindowLongPtrW.argtypes = [wintypes.HWND, ctypes.c_int, ctypes.c_ssize_t]
user32.SetWindowLongPtrW.restype = ctypes.c_ssize_t


def ensure_snip_wav(path: Path = SNIP_WAV, volume: float = 0.22) -> Path:
    """Synthesize a soft, short metallic scissor 'xoet' .wav (~85ms) if missing."""
    if path.exists():
        return path
    path.parent.mkdir(parents=True, exist_ok=True)
    sr = 44100
    n = int(sr * 0.085)
    rng = random.Random(42)
    prev_noise = 0.0
    samples = bytearray()

    for i in range(n):
        t = i / sr
        env = min(1.0, t / 0.004) * math.exp(-t * 48.0)
        raw = rng.uniform(-1.0, 1.0)
        hp = raw - 0.85 * prev_noise
        prev_noise = raw
        shimmer = (
            0.35 * math.sin(2.0 * math.pi * (3200.0 + 900.0 * t) * t)
            + 0.20 * math.sin(2.0 * math.pi * 5100.0 * t)
        ) * math.exp(-t * 65.0)
        val = (0.55 * hp + shimmer) * env * volume
        s16 = max(-32767, min(32767, int(val * 32767)))
        samples += struct.pack("<h", s16)

    with wave.open(str(path), "wb") as wf:
        wf.setnchannels(1)
        wf.setsampwidth(2)
        wf.setframerate(sr)
        wf.writeframes(samples)
    return path


def play_snip_sound() -> None:
    if SNIP_WAV.exists():
        winsound.PlaySound(
            str(SNIP_WAV),
            winsound.SND_FILENAME | winsound.SND_ASYNC | winsound.SND_NODEFAULT,
        )


def is_fullscreen_active(own_hwnd: int = 0) -> bool:
    hwnd = user32.GetForegroundWindow()
    if not hwnd or hwnd == own_hwnd:
        return False

    cls = ctypes.create_unicode_buffer(64)
    user32.GetClassNameW(hwnd, cls, 64)
    if cls.value in IGNORED_FULLSCREEN_CLASSES:
        return False

    rect = wintypes.RECT()
    if not user32.GetWindowRect(hwnd, ctypes.byref(rect)):
        return False
    mon = user32.MonitorFromWindow(hwnd, MONITOR_DEFAULTTONEAREST)
    if not mon:
        return False
    mi = MONITORINFO()
    mi.cbSize = ctypes.sizeof(MONITORINFO)
    if not user32.GetMonitorInfoW(mon, ctypes.byref(mi)):
        return False
    mr = mi.rcMonitor
    return (
        rect.left <= mr.left
        and rect.top <= mr.top
        and rect.right >= mr.right
        and rect.bottom >= mr.bottom
    )


def _star4_polygon(cx: float, cy: float, r: float) -> QPolygonF:
    inner = r * 0.34
    return QPolygonF([
        QPointF(cx, cy - r), QPointF(cx + inner, cy - inner),
        QPointF(cx + r, cy), QPointF(cx + inner, cy + inner),
        QPointF(cx, cy + r), QPointF(cx - inner, cy + inner),
        QPointF(cx - r, cy), QPointF(cx - inner, cy - inner),
    ])


def _octagon_polygon(cx: float, cy: float, r: float) -> QPolygonF:
    pts = []
    for i in range(8):
        ang = math.pi * (i / 4.0 + 0.125)
        pts.append(QPointF(cx + r * math.cos(ang), cy + r * math.sin(ang)))
    return QPolygonF(pts)


class CursorFxOverlay(QWidget):
    """Transparent click-through overlay supporting 4 Gwen skin themes at ~0% idle CPU."""

    TRAIL_LIFE = 0.40
    SPARK_LIFE = 0.42
    SLASH_LIFE = 0.19
    RIPPLE_LIFE = 0.28

    def __init__(self, skin: str = "base") -> None:
        super().__init__()
        ensure_snip_wav()
        self.skin = skin if skin in SKIN_FX else "base"
        self.fx_enabled = True
        self.muted = False
        self._fullscreen_paused = False
        self._last_fs_check = 0.0
        self._last_pos: tuple[float, float] | None = None

        self._trail: deque[tuple[float, float, float]] = deque(maxlen=40)
        self._sparks: list[list[float]] = []   # [x, y, vx, vy, birth, size, variant, rot]
        self._slashes: list[tuple[float, float, float, float]] = []  # (x, y, birth, angle)
        self._ripples: list[tuple[float, float, float]] = []         # (x, y, birth)
        self._rng = random.Random()

        self.setWindowFlags(
            Qt.WindowType.FramelessWindowHint
            | Qt.WindowType.WindowStaysOnTopHint
            | Qt.WindowType.Tool
            | Qt.WindowType.WindowTransparentForInput
            | Qt.WindowType.WindowDoesNotAcceptFocus
        )
        self.setAttribute(Qt.WidgetAttribute.WA_TranslucentBackground, True)
        self.setAttribute(Qt.WidgetAttribute.WA_TransparentForMouseEvents, True)
        self.setAttribute(Qt.WidgetAttribute.WA_ShowWithoutActivating, True)

        self._sync_geometry()
        self.show()
        self._apply_win32_exstyle()

        self._timer = QTimer(self)
        self._timer.setInterval(20)  # 50 FPS cap keeps 8GB laptops cool while staying fluid
        self._timer.timeout.connect(self._on_tick)

        self._hook_proc = HOOKPROC(self._mouse_hook)
        self._hook = user32.SetWindowsHookExW(WH_MOUSE_LL, self._hook_proc, None, 0)

    def _sync_geometry(self) -> None:
        screen = QGuiApplication.primaryScreen()
        if screen:
            self.setGeometry(screen.virtualGeometry())

    def _apply_win32_exstyle(self) -> None:
        hwnd = int(self.winId())
        ex = user32.GetWindowLongPtrW(hwnd, GWL_EXSTYLE)
        user32.SetWindowLongPtrW(
            hwnd,
            GWL_EXSTYLE,
            ex | WS_EX_LAYERED | WS_EX_TRANSPARENT | WS_EX_TOOLWINDOW | WS_EX_NOACTIVATE,
        )

    def set_skin(self, skin: str) -> None:
        self.skin = skin if skin in SKIN_FX else "base"
        self._clear_effects()

    def set_fx_enabled(self, enabled: bool) -> None:
        self.fx_enabled = enabled
        if not enabled:
            self._clear_effects()

    def set_muted(self, muted: bool) -> None:
        self.muted = muted

    def _clear_effects(self) -> None:
        self._trail.clear()
        self._sparks.clear()
        self._slashes.clear()
        self._ripples.clear()
        self._last_pos = None
        if self._timer.isActive():
            self._timer.stop()
        self.update()

    def _check_fullscreen(self, now: float) -> bool:
        if now - self._last_fs_check >= 0.5:
            self._last_fs_check = now
            paused = is_fullscreen_active(int(self.winId()))
            if paused and not self._fullscreen_paused:
                self._clear_effects()
            self._fullscreen_paused = paused
        return self._fullscreen_paused

    def _cursor_local(self) -> tuple[float, float]:
        p = QCursor.pos()
        tl = self.geometry().topLeft()
        return float(p.x() - tl.x()), float(p.y() - tl.y())

    def _mouse_hook(self, nCode: int, wParam: int, lParam: int) -> int:
        if nCode >= 0 and self.fx_enabled and wParam in (WM_MOUSEMOVE, WM_LBUTTONDOWN, WM_RBUTTONDOWN):
            now = time.perf_counter()
            if not self._check_fullscreen(now):
                x, y = self._cursor_local()
                if wParam == WM_MOUSEMOVE:
                    if self._last_pos is not None:
                        dx, dy = x - self._last_pos[0], y - self._last_pos[1]
                        dist = math.hypot(dx, dy)
                        if dist >= 6.0:
                            self._trail.append((x, y, now))
                            if dist >= 14.0 and len(self._sparks) < 26 and self._rng.random() < 0.65:
                                is_petal = self.skin == "crystal_rose"
                                for _ in range(2 if dist >= 34.0 else 1):
                                    self._sparks.append([
                                        x + self._rng.uniform(-6, 6),
                                        y + self._rng.uniform(-6, 6),
                                        self._rng.uniform(-22, 22),
                                        self._rng.uniform(4, 28) if is_petal else self._rng.uniform(-22, 22),
                                        now,
                                        self._rng.uniform(3.2, 5.4),
                                        1.0 if self._rng.random() < 0.42 else 0.0,
                                        self._rng.uniform(0.0, 6.28),
                                    ])
                            self._wake_timer()
                    self._last_pos = (x, y)
                elif wParam == WM_LBUTTONDOWN:
                    angle = self._rng.uniform(-0.65, -0.35)
                    self._slashes.append((x, y, now, angle))
                    if not self.muted:
                        play_snip_sound()
                    self._wake_timer()
                elif wParam == WM_RBUTTONDOWN:
                    self._ripples.append((x, y, now))
                    self._wake_timer()
        return user32.CallNextHookEx(self._hook, nCode, wParam, lParam)

    def _wake_timer(self) -> None:
        if not self._timer.isActive():
            self._timer.start()

    def _on_tick(self) -> None:
        now = time.perf_counter()
        while self._trail and now - self._trail[0][2] > self.TRAIL_LIFE:
            self._trail.popleft()
        self._sparks = [s for s in self._sparks if now - s[4] <= self.SPARK_LIFE]
        self._slashes = [s for s in self._slashes if now - s[2] <= self.SLASH_LIFE]
        self._ripples = [r for r in self._ripples if now - r[2] <= self.RIPPLE_LIFE]

        if not (self._trail or self._sparks or self._slashes or self._ripples):
            self._timer.stop()
        self.update()

    def paintEvent(self, _event) -> None:
        if not self.fx_enabled or self._fullscreen_paused:
            return
        if not (self._trail or self._sparks or self._slashes or self._ripples):
            return

        now = time.perf_counter()
        theme = SKIN_FX.get(self.skin, SKIN_FX["base"])
        style = theme["style"]
        tr_back = theme["trail_backing"]
        tr_out = theme["trail_outer"]
        tr_core = theme["trail_core"]
        sp_a = theme["spark_a"]
        sp_b = theme["spark_b"]
        sl_out = theme["slash_outer"]
        sl_core = theme["slash_core"]
        rp_a = theme["ripple_a"]
        rp_b = theme["ripple_b"]

        p = QPainter(self)
        p.setRenderHint(QPainter.RenderHint.Antialiasing, True)

        # 1. Theme-colored mist / energy trail (with subtle dark backing for bright-page legibility)
        pts = list(self._trail)
        outer_w = 6.2 if style == "shard" else 6.8
        for i in range(1, len(pts)):
            x0, y0, _ = pts[i - 1]
            x1, y1, t1 = pts[i]
            if math.hypot(x1 - x0, y1 - y0) > 160:
                continue
            life = max(0.0, 1.0 - (now - t1) / self.TRAIL_LIFE)
            fade = life ** 1.4
            back = QPen(QColor(*tr_back, int(75 * fade)), max(2.2, (outer_w + 2.2) * life))
            back.setCapStyle(Qt.PenCapStyle.RoundCap)
            p.setPen(back)
            p.drawLine(QPointF(x0, y0), QPointF(x1, y1))

            outer = QPen(QColor(*tr_out, int(155 * fade)), max(1.8, outer_w * life))
            outer.setCapStyle(Qt.PenCapStyle.RoundCap)
            p.setPen(outer)
            p.drawLine(QPointF(x0, y0), QPointF(x1, y1))

            core = QPen(QColor(*tr_core, int(235 * fade)), max(1.1, 3.0 * life))
            core.setCapStyle(Qt.PenCapStyle.RoundCap)
            p.setPen(core)
            p.drawLine(QPointF(x0, y0), QPointF(x1, y1))

        # 2. Skin-specific particles (diamonds / sharp shards / 4-pt gold stars / drifting rose petals)
        p.setPen(Qt.PenStyle.NoPen)
        for x, y, vx, vy, birth, sz, variant, rot in self._sparks:
            dt = now - birth
            life = max(0.0, 1.0 - dt / self.SPARK_LIFE)
            cx, cy = x + vx * dt, y + vy * dt
            r = sz * (0.45 + 0.55 * life)

            if style == "shard":
                col = sp_b if variant > 0.5 else sp_a
                ang = rot + dt * 4.0
                ca, sa = math.cos(ang), math.sin(ang)
                p.setBrush(QColor(*col, int(230 * life)))
                p.drawPolygon(QPolygonF([
                    QPointF(cx + r * 1.45 * ca, cy + r * 1.45 * sa),
                    QPointF(cx - r * 0.45 * sa, cy + r * 0.45 * ca),
                    QPointF(cx - r * 1.45 * ca, cy - r * 1.45 * sa),
                    QPointF(cx + r * 0.45 * sa, cy - r * 0.45 * ca),
                ]))
            elif style == "star4":
                col = sp_b if variant > 0.5 else sp_a
                p.setBrush(QColor(*col, int(225 * life)))
                p.drawPolygon(_star4_polygon(cx, cy, r * 1.25))
                p.setBrush(QColor(255, 255, 255, int(220 * life)))
                p.drawEllipse(QPointF(cx, cy), r * 0.28, r * 0.28)
            elif style == "petal":
                if variant > 0.65:
                    # Champagne gold crystal glint
                    p.setBrush(QColor(*sp_b, int(235 * life)))
                    p.drawPolygon(_star4_polygon(cx, cy, r * 1.15))
                else:
                    # Soft rotated rose petal drifting gently
                    p.save()
                    p.translate(cx + math.sin(dt * 8.0 + rot) * 3.0, cy)
                    p.rotate(math.degrees(rot) + dt * 95.0)
                    p.setBrush(QColor(*sp_a, int(215 * life)))
                    p.drawEllipse(QPointF(0.0, 0.0), r * 1.15, r * 0.62)
                    p.setBrush(QColor(255, 240, 245, int(175 * life)))
                    p.drawEllipse(QPointF(-r * 0.25, -r * 0.1), r * 0.45, r * 0.25)
                    p.restore()
            else:
                p.setBrush(QColor(*sp_a, int(220 * life)))
                p.drawPolygon(QPolygonF([
                    QPointF(cx, cy - r), QPointF(cx + r * 0.75, cy),
                    QPointF(cx, cy + r), QPointF(cx - r * 0.75, cy),
                ]))
                ri = r * 0.45
                p.setBrush(QColor(*sp_b, int(230 * life)))
                p.drawPolygon(QPolygonF([
                    QPointF(cx, cy - ri), QPointF(cx + ri * 0.75, cy),
                    QPointF(cx, cy + ri), QPointF(cx - ri * 0.75, cy),
                ]))

        # 3. Left-click theme slash
        for x, y, birth, angle in self._slashes:
            prog = min(1.0, (now - birth) / self.SLASH_LIFE)
            alpha = 1.0 - prog * prog
            half = 20.0 + 13.0 * prog
            angles = (angle, angle + 1.45) if style == "shard" else (angle,)
            for idx, ang in enumerate(angles):
                h = half if idx == 0 else half * 0.78
                dx, dy = math.cos(ang) * h, math.sin(ang) * h
                p0, p1 = QPointF(x - dx, y - dy), QPointF(x + dx, y + dy)
                for width, col in (
                    (7.8 * alpha, QColor(*tr_back, int(80 * alpha))),
                    (5.8 * alpha, QColor(*sl_out, int(165 * alpha))),
                    (2.2 * alpha, QColor(*sl_core, int(248 * alpha))),
                ):
                    pen = QPen(col, max(0.6, width))
                    pen.setCapStyle(Qt.PenCapStyle.RoundCap)
                    p.setPen(pen)
                    p.drawLine(p0, p1)
            if style in ("star4", "petal"):
                p.setPen(Qt.PenStyle.NoPen)
                glint_col = (253, 224, 71) if style == "star4" else (255, 245, 247)
                p.setBrush(QColor(*glint_col, int(235 * alpha)))
                p.drawPolygon(_star4_polygon(x, y, 8.5 * (1.0 - prog * 0.35)))

        # 4. Right-click theme ripple / shockwave
        p.setBrush(Qt.BrushStyle.NoBrush)
        for x, y, birth in self._ripples:
            prog = min(1.0, (now - birth) / self.RIPPLE_LIFE)
            alpha = (1.0 - prog) ** 1.35
            radius = 6.0 + 25.0 * prog
            pen = QPen(QColor(*rp_a, int(205 * alpha)), max(0.9, 2.6 * (1.0 - prog * 0.45)))
            p.setPen(pen)
            if style == "shard":
                p.drawPolygon(_octagon_polygon(x, y, radius))
            else:
                p.drawEllipse(QPointF(x, y), radius, radius)
            if rp_b is not None:
                pen2 = QPen(QColor(*rp_b, int(175 * alpha)), max(0.7, 1.7 * (1.0 - prog * 0.4)))
                p.setPen(pen2)
                inner_r = radius * 0.66
                if style == "shard":
                    p.drawPolygon(_octagon_polygon(x, y, inner_r))
                else:
                    p.drawEllipse(QPointF(x, y), inner_r, inner_r)

        p.end()

    def cleanup(self) -> None:
        self._clear_effects()
        if self._hook:
            user32.UnhookWindowsHookEx(self._hook)
            self._hook = None
        self.close()

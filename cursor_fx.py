"""Module 2: Lightweight PyQt6 click-through cursor FX overlay & subtle scissor audio."""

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
        # High-pass filtered noise for crisp blade slide + soft metallic shimmer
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


class CursorFxOverlay(QWidget):
    """Transparent click-through overlay that idles at 0% CPU when mouse is still."""

    TRAIL_LIFE = 0.42
    SPARK_LIFE = 0.40
    SLASH_LIFE = 0.18
    RIPPLE_LIFE = 0.26

    def __init__(self) -> None:
        super().__init__()
        ensure_snip_wav()
        self.fx_enabled = True
        self.muted = False
        self._fullscreen_paused = False
        self._last_fs_check = 0.0
        self._last_pos: tuple[float, float] | None = None

        self._trail: deque[tuple[float, float, float]] = deque(maxlen=42)
        self._sparks: list[list[float]] = []   # [x, y, vx, vy, birth, size]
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
        self._timer.setInterval(16)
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
                            if dist >= 14.0 and len(self._sparks) < 28 and self._rng.random() < 0.65:
                                for _ in range(2 if dist >= 32.0 else 1):
                                    self._sparks.append([
                                        x + self._rng.uniform(-6, 6),
                                        y + self._rng.uniform(-6, 6),
                                        self._rng.uniform(-22, 22),
                                        self._rng.uniform(-22, 22),
                                        now,
                                        self._rng.uniform(3.0, 5.2),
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
        p = QPainter(self)
        p.setRenderHint(QPainter.RenderHint.Antialiasing, True)

        # 1. Hallowed Mist trail (soft cyan aura + brighter inner ribbon)
        pts = list(self._trail)
        for i in range(1, len(pts)):
            x0, y0, _ = pts[i - 1]
            x1, y1, t1 = pts[i]
            if math.hypot(x1 - x0, y1 - y0) > 160:
                continue
            life = max(0.0, 1.0 - (now - t1) / self.TRAIL_LIFE)
            fade = life ** 1.5
            # Outer mist glow
            outer = QPen(QColor(56, 189, 248, int(105 * fade)), max(1.6, 6.2 * life))
            outer.setCapStyle(Qt.PenCapStyle.RoundCap)
            p.setPen(outer)
            p.drawLine(QPointF(x0, y0), QPointF(x1, y1))
            # Inner bright core
            core = QPen(QColor(186, 230, 253, int(205 * fade)), max(0.9, 2.5 * life))
            core.setCapStyle(Qt.PenCapStyle.RoundCap)
            p.setPen(core)
            p.drawLine(QPointF(x0, y0), QPointF(x1, y1))

        # 2. Cyan diamond sparks
        p.setPen(Qt.PenStyle.NoPen)
        for x, y, vx, vy, birth, sz in self._sparks:
            dt = now - birth
            life = max(0.0, 1.0 - dt / self.SPARK_LIFE)
            cx, cy = x + vx * dt, y + vy * dt
            r = sz * (0.45 + 0.55 * life)
            p.setBrush(QColor(56, 189, 248, int(220 * life)))
            p.drawPolygon(QPolygonF([
                QPointF(cx, cy - r), QPointF(cx + r * 0.75, cy),
                QPointF(cx, cy + r), QPointF(cx - r * 0.75, cy),
            ]))
            ri = r * 0.45
            p.setBrush(QColor(224, 242, 254, int(230 * life)))
            p.drawPolygon(QPolygonF([
                QPointF(cx, cy - ri), QPointF(cx + ri * 0.75, cy),
                QPointF(cx, cy + ri), QPointF(cx - ri * 0.75, cy),
            ]))

        # 3. Left-click diagonal cyan scissor slash
        for x, y, birth, angle in self._slashes:
            prog = min(1.0, (now - birth) / self.SLASH_LIFE)
            alpha = 1.0 - prog * prog
            half = 16.0 + 10.0 * prog
            dx, dy = math.cos(angle) * half, math.sin(angle) * half
            p0, p1 = QPointF(x - dx, y - dy), QPointF(x + dx, y + dy)
            for width, col in (
                (5.0 * alpha, QColor(56, 189, 248, int(110 * alpha))),
                (1.8 * alpha, QColor(224, 242, 254, int(235 * alpha))),
            ):
                pen = QPen(col, max(0.5, width))
                pen.setCapStyle(Qt.PenCapStyle.RoundCap)
                p.setPen(pen)
                p.drawLine(p0, p1)

        # 4. Right-click subtle expanding cyan energy ripple
        p.setBrush(Qt.BrushStyle.NoBrush)
        for x, y, birth in self._ripples:
            prog = min(1.0, (now - birth) / self.RIPPLE_LIFE)
            alpha = (1.0 - prog) ** 1.4
            radius = 5.0 + 22.0 * prog
            pen = QPen(QColor(56, 189, 248, int(165 * alpha)), max(0.8, 2.2 * (1.0 - prog * 0.5)))
            p.setPen(pen)
            p.drawEllipse(QPointF(x, y), radius, radius)

        p.end()

    def cleanup(self) -> None:
        self._clear_effects()
        if self._hook:
            user32.UnhookWindowsHookEx(self._hook)
            self._hook = None
        self.close()

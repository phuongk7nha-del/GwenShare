"""Gwen Desktop Suite — Lightweight System Tray launcher (Cursor Pack + FX & Audio)."""

from pathlib import Path
import sys

from PyQt6.QtGui import QAction, QIcon, QPixmap
from PyQt6.QtWidgets import QApplication, QMenu, QSystemTrayIcon

import cursor_pack
from cursor_fx import CursorFxOverlay, ensure_snip_wav

ROOT = Path(getattr(sys, "_MEIPASS", Path(__file__).resolve().parent))
APP_ICON = ROOT / "assets" / "gwen_app.ico"


def _build_tray_icon() -> QIcon:
    if APP_ICON.exists():
        return QIcon(str(APP_ICON))
    cur_path = cursor_pack.CURSOR_DIR / "normal.cur"
    if not cur_path.exists():
        cursor_pack.generate_cursors()
    pm = QPixmap()
    pm.loadFromData(cur_path.read_bytes()[22:], "PNG")
    return QIcon(pm)


def main() -> int:
    app = QApplication(sys.argv)
    app.setQuitOnLastWindowClosed(False)
    app.setApplicationName("Gwen Cursor")

    ensure_snip_wav()
    overlay = CursorFxOverlay()

    tray = QSystemTrayIcon(_build_tray_icon(), app)
    tray.setToolTip("Gwen Cursor Suite")
    menu = QMenu()

    act_cursor = QAction("Gwen Cursor Pack", menu, checkable=True)
    act_cursor.setChecked(cursor_pack.is_gwen_cursor_active())
    act_cursor.toggled.connect(
        lambda on: cursor_pack.apply_cursors() if on else cursor_pack.restore_cursors()
    )
    menu.addAction(act_cursor)

    act_fx = QAction("Cursor FX Overlay", menu, checkable=True)
    act_fx.setChecked(True)
    act_fx.toggled.connect(overlay.set_fx_enabled)
    menu.addAction(act_fx)

    act_mute = QAction("Mute âm thanh", menu, checkable=True)
    act_mute.setChecked(False)
    act_mute.toggled.connect(overlay.set_muted)
    menu.addAction(act_mute)

    menu.addSeparator()

    act_restore = QAction("Khôi phục chuột mặc định", menu)

    def restore_default() -> None:
        cursor_pack.restore_cursors()
        act_cursor.blockSignals(True)
        act_cursor.setChecked(False)
        act_cursor.blockSignals(False)

    act_restore.triggered.connect(restore_default)
    menu.addAction(act_restore)

    act_quit = QAction("Thoát", menu)
    act_quit.triggered.connect(app.quit)
    menu.addAction(act_quit)

    def cleanup_all() -> None:
        overlay.cleanup()
        tray.hide()

    tray.setContextMenu(menu)
    tray.show()
    app.aboutToQuit.connect(cleanup_all)
    return app.exec()


if __name__ == "__main__":
    sys.exit(main())

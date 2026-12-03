@echo off
chcp 65001 >nul
set "GWEN_EXE=%~dp0GwenCursor.exe"
powershell -NoProfile -ExecutionPolicy Bypass -Command "$exe = $env:GWEN_EXE; if (-not (Test-Path -LiteralPath $exe)) { Write-Host 'Khong tim thay GwenCursor.exe cung thu muc!'; exit 1 }; $lnk = Join-Path ([Environment]::GetFolderPath('Desktop')) 'Gwen Cursor.lnk'; $s = (New-Object -ComObject WScript.Shell).CreateShortcut($lnk); $s.TargetPath = $exe; $s.WorkingDirectory = Split-Path -LiteralPath $exe; $s.IconLocation = $exe + ',0'; $s.Description = 'Gwen Cursor Pack & Hallowed Mist FX'; $s.Save(); Write-Host ('Da tao shortcut ngoai Desktop: ' + $lnk)"
pause

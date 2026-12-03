$ErrorActionPreference = "Stop"
$Root = $PSScriptRoot
$PythonW = Join-Path $Root ".venv\Scripts\pythonw.exe"
$Python  = Join-Path $Root ".venv\Scripts\python.exe"
$MainPy  = Join-Path $Root "main.py"
$Icon    = Join-Path $Root "assets\gwen_app.ico"

if (-not (Test-Path $PythonW)) {
    throw "Missing $PythonW. Run 'python -m venv .venv' and install requirements.txt first."
}
if (-not (Test-Path $Icon)) {
    & $Python -c "import cursor_pack; cursor_pack.generate_app_icon()"
}

$Desktop = [Environment]::GetFolderPath("Desktop")
$LinkPath = Join-Path $Desktop "Gwen Cursor.lnk"

$Shell = New-Object -ComObject WScript.Shell
$Shortcut = $Shell.CreateShortcut($LinkPath)
$Shortcut.TargetPath = $PythonW
$Shortcut.Arguments = "`"$MainPy`""
$Shortcut.WorkingDirectory = $Root
$Shortcut.IconLocation = "$Icon,0"
$Shortcut.Description = "Gwen Cursor Pack & Hallowed Mist FX"
$Shortcut.Save()

Write-Host "Created Desktop shortcut: $LinkPath"

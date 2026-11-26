#!/usr/bin/env pwsh
<#
.SYNOPSIS
    Full Confirmexa build script - produces a Windows NSIS installer.

.DESCRIPTION
    Phase 0: Clean        - wipes all dev user data for a guaranteed fresh build
    Phase 1: PyInstaller  - bundles the Python/Flask backend into dist/confirmexa-server/
    Phase 2: electron-builder - wraps everything into release/Confirmexa Setup x.x.x.exe

.USAGE
    .\build.ps1              # Full build (all 3 phases)
    .\build.ps1 -PyOnly      # Clean + PyInstaller only
    .\build.ps1 -ElectronOnly # electron-builder only (assumes PyInstaller already done)
    .\build.ps1 -SkipClean   # Skip Phase 0 (not recommended)

.NOTES
    Run from the project root: d:\Production\Balance_Confirmation_Tool\
    Your Python venv must be ACTIVE before running this script.
#>

param(
    [switch]$PyOnly,
    [switch]$ElectronOnly,
    [switch]$SkipClean
)

$ErrorActionPreference = "Stop"
$ROOT    = $PSScriptRoot
$NPM_CLI = "C:\Program Files\nodejs\node_modules\npm\bin\npm-cli.js"

function Write-Step($msg) {
    Write-Host ""
    Write-Host ("=" * 60) -ForegroundColor Cyan
    Write-Host "  $msg" -ForegroundColor Cyan
    Write-Host ("=" * 60) -ForegroundColor Cyan
}

function Assert-Command($cmd, $hint) {
    if (-not (Get-Command $cmd -ErrorAction SilentlyContinue)) {
        Write-Host "[ERROR] '$cmd' not found. $hint" -ForegroundColor Red
        exit 1
    }
}

# =============================================================================
# Preflight Checks
# =============================================================================
Write-Step "Preflight Checks"

if (Test-Path "$ROOT\.venv\Scripts\python.exe") {
    $PYTHON = "$ROOT\.venv\Scripts\python.exe"
    $PYINSTALLER = "$ROOT\.venv\Scripts\pyinstaller.exe"
    Write-Host "  Using local venv Python: $PYTHON" -ForegroundColor Gray
} else {
    $PYTHON = "python"
    $PYINSTALLER = "pyinstaller"
    Assert-Command "python"      "Activate your virtual environment first."
    Assert-Command "pyinstaller" "Run: pip install pyinstaller"
}

Assert-Command "node"        "Install Node.js from https://nodejs.org"

Write-Host "  Python:    $(& $PYTHON --version)" -ForegroundColor Green
Write-Host "  PyInst:    $(& $PYINSTALLER --version)" -ForegroundColor Green
Write-Host "  Node.js:   $(node --version)" -ForegroundColor Green

# =============================================================================
# Phase 0: Clean User Data
# =============================================================================
if (-not $ElectronOnly -and -not $SkipClean) {
    Write-Step "Phase 0 - Cleaning User Data (Fresh Build)"

    $DATA_DIR    = "$ROOT\backend\data"
    $APPDATA_DIR = "$env:APPDATA\Confirmexa"

    # These files must never be shipped inside the installer.
    # Removing them here ensures the packaged app always initialises fresh.
    $filesToClean = @(
        "$DATA_DIR\balance_confirmation.db",
        "$DATA_DIR\balance_confirmation.db-wal",
        "$DATA_DIR\balance_confirmation.db-shm",
        "$DATA_DIR\config.enc",       # encrypted SMTP/IMAP credentials
        "$DATA_DIR\.flask_secret",    # session signing key
        "$DATA_DIR\.key"              # Fernet encryption key
    )

    $cleaned = 0
    foreach ($f in $filesToClean) {
        if (Test-Path $f) {
            Remove-Item $f -Force
            Write-Host "  Removed: $(Split-Path $f -Leaf)" -ForegroundColor Yellow
            $cleaned++
        }
    }

    # Clear backup folder contents (keep the folder itself)
    $backupDir = "$DATA_DIR\backups"
    if (Test-Path $backupDir) {
        $count = (Get-ChildItem $backupDir -Recurse -File -ErrorAction SilentlyContinue).Count
        if ($count -gt 0) {
            Remove-Item "$backupDir\*" -Recurse -Force -ErrorAction SilentlyContinue
            Write-Host "  Cleared:  backups\ ($count files)" -ForegroundColor Yellow
            $cleaned++
        }
    }

    if ($cleaned -eq 0) {
        Write-Host "  Already clean - no user data found." -ForegroundColor Gray
    }

    # ------------------------------------------------------------------
    # Also clear %APPDATA%\Confirmexa on THIS machine.
    # When you test the installer on your dev PC, the app writes data to
    # %APPDATA%\Confirmexa\data\ - stale credentials there will cause a
    # "connection error" on a fresh install test. Clear it before testing.
    # ------------------------------------------------------------------
    if (Test-Path $APPDATA_DIR) {
        Write-Host ""
        Write-Host "  Existing install data found at:" -ForegroundColor Yellow
        Write-Host "  $APPDATA_DIR" -ForegroundColor Yellow
        Write-Host ""
        $confirm = Read-Host "  Clear it for a clean local test? [Y/N]"
        if ($confirm -match '^[Yy]') {
            Remove-Item "$APPDATA_DIR" -Recurse -Force -ErrorAction SilentlyContinue
            Write-Host "  Cleared:  %APPDATA%\Confirmexa\" -ForegroundColor Yellow
        } else {
            Write-Host "  Skipped APPDATA cleanup." -ForegroundColor Gray
        }
    }

    Write-Host ""
    Write-Host "  [OK] All user data cleared. Building from a fresh state." -ForegroundColor Green
}

# =============================================================================
# Phase 1: PyInstaller
# =============================================================================
if (-not $ElectronOnly) {
    Write-Step "Phase 1 - PyInstaller (Bundle Python Backend)"

    Set-Location $ROOT
    & $PYINSTALLER confirmexa.spec --clean --noconfirm

    $serverExe = "$ROOT\dist\confirmexa-server\confirmexa-server.exe"
    if (-not (Test-Path $serverExe)) {
        Write-Host "[ERROR] PyInstaller output not found! Check errors above." -ForegroundColor Red
        exit 1
    }

    $sizeMB = [math]::Round((Get-ChildItem "$ROOT\dist\confirmexa-server" -Recurse |
        Measure-Object -Property Length -Sum).Sum / 1MB, 1)
    $fileCount = (Get-ChildItem "$ROOT\dist\confirmexa-server" -Recurse -File).Count

    Write-Host ""
    Write-Host "  [OK] Python server bundled: $sizeMB MB, $fileCount files" -ForegroundColor Green
}

if ($PyOnly) {
    Write-Host ""
    Write-Host "  Done (PyInstaller only). Run '.\build.ps1 -ElectronOnly' next." -ForegroundColor Yellow
    exit 0
}

# =============================================================================
# Phase 2: Electron / NSIS Installer
# =============================================================================
Write-Step "Phase 2 - Electron Builder (Create NSIS Installer)"

Set-Location "$ROOT\electron"

Write-Host "  Installing npm dependencies..." -ForegroundColor Yellow
node $NPM_CLI install --prefer-offline 2>&1 | Out-Null

Write-Host "  Building installer..." -ForegroundColor Yellow
node $NPM_CLI run dist

Set-Location $ROOT

$installer = Get-ChildItem "$ROOT\release\*.exe" -ErrorAction SilentlyContinue |
    Where-Object { $_.Name -notlike "*.blockmap" } |
    Sort-Object LastWriteTime -Descending |
    Select-Object -First 1

if ($installer) {
    Write-Host ""
    Write-Host ("=" * 60) -ForegroundColor Green
    Write-Host "  BUILD COMPLETE!" -ForegroundColor Green
    Write-Host "  Installer : $($installer.FullName)" -ForegroundColor Green
    Write-Host "  Size      : $([math]::Round($installer.Length / 1MB, 1)) MB" -ForegroundColor Green
    Write-Host ("=" * 60) -ForegroundColor Green
} else {
    Write-Host "[ERROR] Installer not found in release\. Check errors above." -ForegroundColor Red
    exit 1
}

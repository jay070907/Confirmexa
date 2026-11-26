#!/usr/bin/env pwsh
<#
.SYNOPSIS
    Generates all required Microsoft Store / MSIX logo assets from logo.png.

.DESCRIPTION
    Reads frontend/assets/logo.png and produces correctly-sized PNGs inside
    electron/assets/ as required by the Windows App Package Manifest spec and
    electron-builder's APPX target.

    Required assets produced:
      Square44x44Logo.png           (44x44)   - Taskbar / notification icon
      Square44x44Logo.scale-200.png (88x88)   - Hi-DPI variant
      Square150x150Logo.png         (150x150) - Start Menu medium tile
      Square150x150Logo.scale-200.png(300x300)- Hi-DPI variant
      Square310x310Logo.png         (310x310) - Start Menu large tile
      Wide310x150Logo.png           (310x150) - Start Menu wide tile
      StoreLogo.png                 (50x50)   - Store thumbnail

.USAGE
    cd d:\Production\Balance_Confirmation_Tool\electron
    .\generate-store-assets.ps1
#>

$ErrorActionPreference = "Stop"

$ROOT        = Split-Path $PSScriptRoot -Parent
$SOURCE_PNG  = "$ROOT\frontend\assets\logo.png"
$ASSETS_DIR  = "$PSScriptRoot\assets"

# ─── Verify source ──────────────────────────────────────────────────────────
if (-not (Test-Path $SOURCE_PNG)) {
    Write-Host "[ERROR] Source logo not found at: $SOURCE_PNG" -ForegroundColor Red
    exit 1
}

# ─── Create output directory ─────────────────────────────────────────────────
if (-not (Test-Path $ASSETS_DIR)) {
    New-Item -ItemType Directory -Path $ASSETS_DIR | Out-Null
    Write-Host "  Created: electron\assets\" -ForegroundColor Gray
}

# ─── Load System.Drawing ─────────────────────────────────────────────────────
Add-Type -AssemblyName System.Drawing

function Resize-Image {
    param(
        [string]$SourcePath,
        [string]$DestPath,
        [int]$Width,
        [int]$Height
    )

    $src = [System.Drawing.Image]::FromFile($SourcePath)

    $bmp = New-Object System.Drawing.Bitmap($Width, $Height)
    $g   = [System.Drawing.Graphics]::FromImage($bmp)

    $g.InterpolationMode  = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
    $g.SmoothingMode      = [System.Drawing.Drawing2D.SmoothingMode]::HighQuality
    $g.PixelOffsetMode    = [System.Drawing.Drawing2D.PixelOffsetMode]::HighQuality
    $g.CompositingQuality = [System.Drawing.Drawing2D.CompositingQuality]::HighQuality

    # Fill transparent background (required for Store assets)
    $g.Clear([System.Drawing.Color]::Transparent)
    $g.DrawImage($src, 0, 0, $Width, $Height)

    $bmp.Save($DestPath, [System.Drawing.Imaging.ImageFormat]::Png)

    $g.Dispose()
    $bmp.Dispose()
    $src.Dispose()

    $sizeKB = [math]::Round((Get-Item $DestPath).Length / 1KB, 1)
    Write-Host ("  [OK] {0,-45} {1}x{2}  ({3} KB)" -f (Split-Path $DestPath -Leaf), $Width, $Height, $sizeKB) -ForegroundColor Green
}

# ─── Define all required assets ──────────────────────────────────────────────
Write-Host ""
Write-Host ("=" * 60) -ForegroundColor Cyan
Write-Host "  Generating Microsoft Store Assets from logo.png" -ForegroundColor Cyan
Write-Host ("=" * 60) -ForegroundColor Cyan
Write-Host ""

$assets = @(
    # Square logos (taskbar, notifications)
    @{ File = "Square44x44Logo.png";            W = 44;  H = 44  },
    @{ File = "Square44x44Logo.scale-200.png";  W = 88;  H = 88  },

    # Square logos (Start Menu tiles)
    @{ File = "Square150x150Logo.png";            W = 150; H = 150 },
    @{ File = "Square150x150Logo.scale-200.png";  W = 300; H = 300 },
    @{ File = "Square310x310Logo.png";            W = 310; H = 310 },

    # Wide tile (Start Menu)
    @{ File = "Wide310x150Logo.png";              W = 310; H = 150 },

    # Store listing thumbnail
    @{ File = "StoreLogo.png";                    W = 50;  H = 50  }
)

foreach ($a in $assets) {
    Resize-Image `
        -SourcePath $SOURCE_PNG `
        -DestPath   "$ASSETS_DIR\$($a.File)" `
        -Width      $a.W `
        -Height     $a.H
}

Write-Host ""
Write-Host ("=" * 60) -ForegroundColor Green
Write-Host "  ALL ASSETS GENERATED SUCCESSFULLY!" -ForegroundColor Green
Write-Host "  Output folder: electron\assets\" -ForegroundColor Green
Write-Host ("=" * 60) -ForegroundColor Green
Write-Host ""
Write-Host "  Next step: Run the APPX build" -ForegroundColor Yellow
Write-Host "  > cd electron" -ForegroundColor Yellow
Write-Host "  > npm run dist:appx" -ForegroundColor Yellow
Write-Host ""

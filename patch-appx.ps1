param()
$ErrorActionPreference = "Stop"
$ROOT        = $PSScriptRoot
$ASSETS_SRC  = "$ROOT\electron\assets"
$APPX_PATH   = "$ROOT\release\Confirmexa 1.0.0.appx"
$WORK_DIR    = "$ROOT\release\appx_patch_work"

$MAKEAPPX = Get-ChildItem "C:\Program Files (x86)\Windows Kits\10\bin\*\x64\makeappx.exe" |
    Sort-Object FullName -Descending | Select-Object -First 1 -ExpandProperty FullName

if (-not $MAKEAPPX) { Write-Host "[ERROR] makeappx.exe not found" -ForegroundColor Red; exit 1 }

Write-Host "== Step 1: Verifying inputs ==" -ForegroundColor Cyan
$required = @(
    "Square44x44Logo.png",
    "Square44x44Logo.scale-200.png",
    "Square150x150Logo.png",
    "Square150x150Logo.scale-200.png",
    "Square310x310Logo.png",
    "Wide310x150Logo.png",
    "StoreLogo.png"
)
foreach ($f in $required) {
    if (-not (Test-Path "$ASSETS_SRC\$f")) {
        Write-Host "[ERROR] Missing: $f in electron\assets\" -ForegroundColor Red; exit 1
    }
    $kb = [math]::Round((Get-Item "$ASSETS_SRC\$f").Length / 1KB, 1)
    Write-Host "  Found: $f ($kb KB)" -ForegroundColor Green
}

Write-Host ""
Write-Host "== Step 2: Extracting APPX ==" -ForegroundColor Cyan
if (Test-Path $WORK_DIR) { Remove-Item $WORK_DIR -Recurse -Force }
New-Item -ItemType Directory -Path $WORK_DIR | Out-Null
$zipCopy = "$ROOT\release\_temp.zip"
Copy-Item $APPX_PATH $zipCopy -Force
Expand-Archive $zipCopy -DestinationPath $WORK_DIR -Force
Remove-Item $zipCopy -Force
Write-Host "  Extracted OK" -ForegroundColor Green

Write-Host ""
Write-Host "== Step 3: Replacing assets ==" -ForegroundColor Cyan
$assetsDir = "$WORK_DIR\Assets"
if (-not (Test-Path $assetsDir)) { New-Item -ItemType Directory -Path $assetsDir | Out-Null }
foreach ($f in $required) {
    Copy-Item "$ASSETS_SRC\$f" "$assetsDir\$f" -Force
    $kb = [math]::Round((Get-Item "$assetsDir\$f").Length / 1KB, 1)
    Write-Host "  Replaced: $f ($kb KB)" -ForegroundColor Green
}

Write-Host ""
Write-Host "== Step 4: Patching AppxManifest.xml ==" -ForegroundColor Cyan
$manifestPath = "$WORK_DIR\AppxManifest.xml"
$manifest = Get-Content $manifestPath -Raw -Encoding UTF8

if ($manifest -notmatch "Square310x310Logo") {
    $manifest = $manifest -replace '(<uap:DefaultTile\s)', '<uap:DefaultTile Square310x310Logo="Assets\Square310x310Logo.png" '
    $manifest = $manifest -replace '(<uap:DefaultTile Wide310x150Logo)', '<uap:DefaultTile Square310x310Logo="Assets\Square310x310Logo.png" Wide310x150Logo'
    $manifest | Set-Content $manifestPath -Encoding UTF8 -NoNewline
    Write-Host "  Added Square310x310Logo reference" -ForegroundColor Green
} else {
    Write-Host "  Square310x310Logo already referenced" -ForegroundColor Gray
}

Write-Host ""
Write-Host "== Step 5: Repacking APPX ==" -ForegroundColor Cyan
$backup = "$ROOT\release\Confirmexa 1.0.0.original.appx"
if (-not (Test-Path $backup)) {
    Copy-Item $APPX_PATH $backup
    Write-Host "  Backup saved: Confirmexa 1.0.0.original.appx" -ForegroundColor Gray
}
Remove-Item $APPX_PATH -Force
& $MAKEAPPX pack /d $WORK_DIR /p $APPX_PATH /o /nv
if ($LASTEXITCODE -ne 0) {
    Write-Host "[ERROR] MakeAppx failed. Restoring backup." -ForegroundColor Red
    Copy-Item $backup $APPX_PATH; exit 1
}

Remove-Item $WORK_DIR -Recurse -Force
$sizeMB = [math]::Round((Get-Item $APPX_PATH).Length / 1MB, 1)

Write-Host ""
Write-Host "============================================================" -ForegroundColor Green
Write-Host "  APPX PATCHED SUCCESSFULLY! ($sizeMB MB)" -ForegroundColor Green
Write-Host "  Upload release\Confirmexa 1.0.0.appx to Partner Center" -ForegroundColor Green
Write-Host "============================================================" -ForegroundColor Green

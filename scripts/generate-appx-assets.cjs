const { execFileSync } = require('child_process');
const path = require('path');
const fs = require('fs');

const rootDir = path.resolve(__dirname, '..');
const squareLogo = path.join(rootDir, 'build', 'icon.png');
const wideLogo = path.join(rootDir, 'public', 'node-desk-logo.png');
const outDir = path.join(rootDir, 'build', 'appx');

if (!fs.existsSync(squareLogo)) {
  console.error(`Missing square master icon: ${squareLogo}`);
  process.exit(1);
}

const wideSource = fs.existsSync(wideLogo) ? wideLogo : squareLogo;
fs.mkdirSync(outDir, { recursive: true });

// Use PowerShell + System.Drawing (built into Windows, zero native npm deps)
const psScript = `
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Drawing

$squareImg = [System.Drawing.Image]::FromFile('${squareLogo.replace(/'/g, "''")}')
$wideImg   = [System.Drawing.Image]::FromFile('${wideSource.replace(/'/g, "''")}')
$outDir    = '${outDir.replace(/'/g, "''")}'

function Save-Tile {
  param(
    [System.Drawing.Image]$Img,
    [string]$FileName,
    [int]$Width,
    [int]$Height,
    [double]$PadRatio,
    [bool]$WhiteBg
  )
  $bmp = New-Object System.Drawing.Bitmap($Width, $Height)
  $g = [System.Drawing.Graphics]::FromImage($bmp)
  $g.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
  $g.SmoothingMode     = [System.Drawing.Drawing2D.SmoothingMode]::HighQuality
  $g.PixelOffsetMode   = [System.Drawing.Drawing2D.PixelOffsetMode]::HighQuality
  if ($WhiteBg) {
    $g.Clear([System.Drawing.Color]::White)
  } else {
    $g.Clear([System.Drawing.Color]::Transparent)
  }

  $availW = [double]$Width  * (1.0 - 2.0 * $PadRatio)
  $availH = [double]$Height * (1.0 - 2.0 * $PadRatio)
  $scale  = [Math]::Min($availW / $Img.Width, $availH / $Img.Height)
  $dw = [Math]::Max(1, [int][Math]::Round($Img.Width  * $scale))
  $dh = [Math]::Max(1, [int][Math]::Round($Img.Height * $scale))
  $dx = [int][Math]::Round(($Width  - $dw) / 2.0)
  $dy = [int][Math]::Round(($Height - $dh) / 2.0)

  $g.DrawImage($Img, (New-Object System.Drawing.Rectangle($dx, $dy, $dw, $dh)))
  $bmp.Save((Join-Path $outDir $FileName), [System.Drawing.Imaging.ImageFormat]::Png)
  $g.Dispose()
  $bmp.Dispose()
}

# Base required tiles (transparent background so Windows applies #FFFFFF tile plate cleanly)
Save-Tile $squareImg 'StoreLogo.png'         50  50  0.14 $false
Save-Tile $squareImg 'Square44x44Logo.png'   44  44  0.12 $false
Save-Tile $squareImg 'Square150x150Logo.png' 150 150 0.22 $false
Save-Tile $wideImg   'Wide310x150Logo.png'   310 150 0.14 $false
Save-Tile $squareImg 'SmallTile.png'         71  71  0.18 $false
Save-Tile $squareImg 'LargeTile.png'         310 310 0.24 $false
Save-Tile $wideImg   'SplashScreen.png'      620 300 0.18 $true

# Scale variants (100, 125, 150, 200, 400) for crisp HiDPI rendering
$scales = @(100, 125, 150, 200, 400)
foreach ($sc in $scales) {
  $f = $sc / 100.0
  Save-Tile $squareImg "StoreLogo.scale-$sc.png"         ([int][Math]::Round(50 * $f))  ([int][Math]::Round(50 * $f))  0.14 $false
  Save-Tile $squareImg "Square44x44Logo.scale-$sc.png"   ([int][Math]::Round(44 * $f))  ([int][Math]::Round(44 * $f))  0.12 $false
  Save-Tile $squareImg "Square150x150Logo.scale-$sc.png" ([int][Math]::Round(150 * $f)) ([int][Math]::Round(150 * $f)) 0.22 $false
  Save-Tile $wideImg   "Wide310x150Logo.scale-$sc.png"   ([int][Math]::Round(310 * $f)) ([int][Math]::Round(150 * $f)) 0.14 $false
}

# Target-size & unplated taskbar icons (visible cleanly on both light and dark Windows taskbars)
$targets = @(16, 24, 32, 48, 256)
foreach ($t in $targets) {
  Save-Tile $squareImg "Square44x44Logo.targetsize-$t.png"                   $t $t 0.10 $false
  Save-Tile $squareImg ("Square44x44Logo.targetsize-" + $t + "_altform-unplated.png") $t $t 0.08 $false
}

$squareImg.Dispose()
$wideImg.Dispose()

$count = (Get-ChildItem $outDir -Filter '*.png').Count
Write-Output "Generated $count Appx tile PNG assets in $outDir"
`;

execFileSync('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-Command', psScript], {
  stdio: 'inherit',
});

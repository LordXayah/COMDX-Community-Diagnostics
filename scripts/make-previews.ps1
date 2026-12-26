# Makes the small copies the website shows in cards. The client's pictures are only read.
# Run again after adding or replacing a picture:  powershell -File scripts/make-previews.ps1
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Drawing

$root = Split-Path $PSScriptRoot -Parent
$target = Join-Path $root 'frontend\assets\previews'

# Twice the size each picture is shown at, so it stays sharp on phones.
$folders = @{
  '2027 PACKAGE TESTS'                        = { param($w, $h) 640 / $w }
  '2027 JOB OPPORTUNITY'                      = { param($w, $h) 720 / $h }
  '2027 COMDX ANNOUNCEMENTS AND ADVISORIES'   = { param($w, $h) 768 / $h }
  'UPDATED STAFF DIRECTORY 2027'              = { param($w, $h) 168 / [Math]::Min($w, $h) }
}

$jpeg = [System.Drawing.Imaging.ImageCodecInfo]::GetImageEncoders() | Where-Object MimeType -eq 'image/jpeg'
$quality = New-Object System.Drawing.Imaging.EncoderParameters 1
$quality.Param[0] = New-Object System.Drawing.Imaging.EncoderParameter ([System.Drawing.Imaging.Encoder]::Quality), 75L

foreach ($folder in $folders.Keys) {
  $out = Join-Path $target $folder
  New-Item -ItemType Directory -Force $out | Out-Null
  foreach ($file in Get-ChildItem -LiteralPath (Join-Path $root $folder) -File | Where-Object Extension -match '^\.(jpe?g|png)$') {
    $image = [System.Drawing.Image]::FromFile($file.FullName)
    try {
      # Phone photos record their rotation separately; apply it so the copy is upright.
      if ($image.PropertyIdList -contains 274) {
        $turn = @{ 3 = 'Rotate180FlipNone'; 6 = 'Rotate90FlipNone'; 8 = 'Rotate270FlipNone' }[[int]$image.GetPropertyItem(274).Value[0]]
        if ($turn) { $image.RotateFlip($turn) }
      }
      $scale = [Math]::Min([double]1, [double](& $folders[$folder] $image.Width $image.Height))
      $width = [int][Math]::Round($image.Width * $scale)
      $height = [int][Math]::Round($image.Height * $scale)
      $copy = New-Object System.Drawing.Bitmap $width, $height
      $canvas = [System.Drawing.Graphics]::FromImage($copy)
      $canvas.Clear([System.Drawing.Color]::White)
      $canvas.InterpolationMode = 'HighQualityBicubic'
      $canvas.PixelOffsetMode = 'HighQuality'
      $canvas.DrawImage($image, 0, 0, $width, $height)
      $copy.Save((Join-Path $out ($file.Name + '.jpg')), $jpeg, $quality)
      $canvas.Dispose()
      $copy.Dispose()
    } finally {
      $image.Dispose()
    }
  }
}

Add-Type -AssemblyName System.Drawing

$sourcePath = Join-Path $PSScriptRoot "..\Assets\App Logo icon.png"
$assetsPath = Join-Path $PSScriptRoot "..\frontend\assets"
$sourcePath = [System.IO.Path]::GetFullPath($sourcePath)
$assetsPath = [System.IO.Path]::GetFullPath($assetsPath)

function Convert-BrandImage {
    param(
        [int]$Size,
        [string]$Name,
        [bool]$Transparent,
        [bool]$Monochrome,
        [double]$Scale = 0.82
    )

    $bitmap = New-Object System.Drawing.Bitmap(
        $Size,
        $Size,
        [System.Drawing.Imaging.PixelFormat]::Format32bppArgb
    )
    $graphics = [System.Drawing.Graphics]::FromImage($bitmap)
    $graphics.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::HighQuality
    $graphics.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
    $graphics.PixelOffsetMode = [System.Drawing.Drawing2D.PixelOffsetMode]::HighQuality
    $graphics.CompositingQuality = [System.Drawing.Drawing2D.CompositingQuality]::HighQuality

    if ($Transparent) {
        $graphics.Clear([System.Drawing.Color]::Transparent)
    } else {
        $graphics.Clear([System.Drawing.Color]::FromArgb(255, 248, 244, 234))
    }

    $width = [int]($Size * $Scale)
    $height = [int]($Size * $Scale)
    $x = [int](($Size - $width) / 2)
    $y = [int](($Size - $height) / 2)

    if ($Monochrome) {
        $mono = New-Object System.Drawing.Bitmap(
            $source.Width,
            $source.Height,
            [System.Drawing.Imaging.PixelFormat]::Format32bppArgb
        )
        for ($py = 0; $py -lt $source.Height; $py++) {
            for ($px = 0; $px -lt $source.Width; $px++) {
                $color = $source.GetPixel($px, $py)
                if ($color.A -gt 12) {
                    $mono.SetPixel($px, $py, [System.Drawing.Color]::FromArgb($color.A, 31, 77, 67))
                }
            }
        }
        $graphics.DrawImage($mono, $x, $y, $width, $height)
        $mono.Dispose()
    } else {
        $graphics.DrawImage($source, $x, $y, $width, $height)
    }

    $bitmap.Save((Join-Path $assetsPath $Name), [System.Drawing.Imaging.ImageFormat]::Png)
    $graphics.Dispose()
    $bitmap.Dispose()
}

$source = [System.Drawing.Image]::FromFile($sourcePath)

Convert-BrandImage -Size 1024 -Name "icon.png" -Transparent $false -Monochrome $false -Scale 1.0
Convert-BrandImage -Size 1024 -Name "android-icon-foreground.png" -Transparent $true -Monochrome $false -Scale 0.82
Convert-BrandImage -Size 1024 -Name "android-icon-background.png" -Transparent $false -Monochrome $false -Scale 0.82
Convert-BrandImage -Size 1024 -Name "android-icon-monochrome.png" -Transparent $true -Monochrome $true -Scale 0.82
Convert-BrandImage -Size 1024 -Name "splash.png" -Transparent $false -Monochrome $false -Scale 0.62

$favicon = New-Object System.Drawing.Bitmap(64, 64, [System.Drawing.Imaging.PixelFormat]::Format32bppArgb)
$faviconGraphics = [System.Drawing.Graphics]::FromImage($favicon)
$faviconGraphics.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::HighQuality
$faviconGraphics.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
$faviconGraphics.Clear([System.Drawing.Color]::White)
$faviconGraphics.DrawImage($source, 0, 0, 64, 64)
$favicon.Save((Join-Path $assetsPath "favicon.png"), [System.Drawing.Imaging.ImageFormat]::Png)
$faviconGraphics.Dispose()
$favicon.Dispose()

$source.Dispose()

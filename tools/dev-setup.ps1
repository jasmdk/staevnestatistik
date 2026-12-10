# Opretter WAMP-junctions til Staevnestatistik (idempotent, kraever ikke admin).
#
#   powershell -NoProfile -ExecutionPolicy Bypass -File tools\dev-setup.ps1
#   powershell -NoProfile -ExecutionPolicy Bypass -File tools\dev-setup.ps1 -WebRoot 'D:\wamp\www\aarhusswim'
#
# Laver junctions i $WebRoot, der peger ind i repoet:
#   staevnestatistik  ->  <repo>\staevnestatistik
#   ss-shared         ->  <repo>\ss-shared
#   staevneplan       ->  <repo>staevneplan  (kun hvis mappen findes; ellers angiv -StaevneplanPath)
# Eksisterende junctions, der peger et andet sted hen, rettes. Rigtige mapper/filer roeres aldrig.

param(
    [string]$WebRoot = 'C:\wamp64\www\aarhusswim',
    [string]$StaevneplanPath = ''
)

$ErrorActionPreference = 'Stop'

$repo = Split-Path -Parent $PSScriptRoot
if ($StaevneplanPath -eq '') {
    $StaevneplanPath = Join-Path $repo 'staevneplan'
}

function Get-NormPath([string]$p) {
    return [System.IO.Path]::GetFullPath($p).TrimEnd('\')
}

function Set-Junction([string]$Name, [string]$Target) {
    $link = Join-Path $WebRoot $Name
    $want = Get-NormPath $Target

    $item = Get-Item -LiteralPath $link -Force -ErrorAction SilentlyContinue
    if ($null -ne $item) {
        if ($item.LinkType -eq 'Junction') {
            $have = Get-NormPath (@($item.Target)[0])
            if ($have -eq $want) {
                Write-Host "OK      $link -> $want"
                return
            }
            # Kun selve junctionen fjernes (rmdir uden /s rører ikke målmappen).
            cmd /c rmdir "$link" | Out-Null
            if (Test-Path -LiteralPath $link) {
                throw "Kunne ikke fjerne junction $link"
            }
            Write-Host "REMOVE  $link (pegede paa $have)"
        } else {
            throw "$link findes og er ikke en junction. Flyt eller slet den manuelt, og koer scriptet igen."
        }
    }

    New-Item -ItemType Junction -Path $link -Target $want | Out-Null
    Write-Host "CREATE  $link -> $want"
}

if (-not (Test-Path -LiteralPath $WebRoot -PathType Container)) {
    New-Item -ItemType Directory -Path $WebRoot -Force | Out-Null
}

Set-Junction 'staevnestatistik' (Join-Path $repo 'staevnestatistik')
Set-Junction 'ss-shared' (Join-Path $repo 'ss-shared')

if (Test-Path -LiteralPath $StaevneplanPath -PathType Container) {
    Set-Junction 'staevneplan' $StaevneplanPath
} else {
    Write-Host "SKIP    staevneplan (mappen findes ikke: $StaevneplanPath)"
}

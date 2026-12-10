$ErrorActionPreference = 'Stop'

$source = Split-Path -Parent $MyInvocation.MyCommand.Path
$destination = Join-Path $env:APPDATA 'Adobe\CEP\extensions\com.mathis.surfrjumpmarkers'
$backupRoot = Join-Path $env:APPDATA 'Adobe\CEP\backups'
$registryPath = 'HKCU:\Software\Adobe\CSXS.12'

New-Item -ItemType Directory -Force -Path (Split-Path -Parent $destination) | Out-Null
if (Test-Path -LiteralPath $destination) {
    New-Item -ItemType Directory -Force -Path $backupRoot | Out-Null
    $backup = Join-Path $backupRoot "com.mathis.surfrjumpmarkers-$(Get-Date -Format 'yyyyMMdd-HHmmss')"
    Move-Item -LiteralPath $destination -Destination $backup
    Write-Host "Previous installation saved to: $backup"
}
Copy-Item -LiteralPath $source -Destination $destination -Recurse

New-Item -Path $registryPath -Force | Out-Null
New-ItemProperty -Path $registryPath -Name PlayerDebugMode -PropertyType String -Value '1' -Force | Out-Null

Write-Host ''
Write-Host 'Panel installed. Unsigned CEP extensions are enabled for this Windows account.'
Write-Host 'Restart Premiere Pro, then open Window > Extensions > Surfr Jump Markers.'
Write-Host 'The panel only adds clip markers; it does not modify source footage.'

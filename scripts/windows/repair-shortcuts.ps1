[CmdletBinding()]
param(
    [Parameter(Mandatory = $true)] [string]$InstallDir,
    [string]$UserDataDir = '',
    [ValidateSet('veyro','ocean','violet','aurora','sunset')] [string]$IconId = ''
)
$ErrorActionPreference = 'Stop'
$installRoot = [IO.Path]::GetFullPath($InstallDir).TrimEnd('\')
$appExe = Join-Path $installRoot 'Veyro.exe'
if (-not (Test-Path -LiteralPath $appExe -PathType Leaf)) { throw "Installed Veyro executable was not found: $appExe" }

# Resolve the user's selected icon from the persisted browser profile. The optional
# -IconId parameter is used when the user changes it while Veyro is running.
if (-not $IconId) {
    $stateCandidates = @()
    if ($UserDataDir) { $stateCandidates += (Join-Path $UserDataDir 'browser-state.json') }
    $stateCandidates += @(
        (Join-Path $env:APPDATA 'Veyro\browser-state.json'),
        (Join-Path $env:APPDATA 'beta-browser\browser-state.json'),
        (Join-Path $env:APPDATA 'Beta Browser\browser-state.json'),
        (Join-Path $env:APPDATA 'veyro-browser\browser-state.json')
    )
    foreach ($statePath in ($stateCandidates | Select-Object -Unique)) {
        if (Test-Path -LiteralPath $statePath -PathType Leaf) {
            try {
                $saved = Get-Content -LiteralPath $statePath -Raw | ConvertFrom-Json
                $candidate = [string]$saved.settings.appIcon
                if ($candidate -in @('veyro','ocean','violet','aurora','sunset')) { $IconId = $candidate; break }
            } catch { }
        }
    }
}
if ($IconId -notin @('veyro','ocean','violet','aurora','sunset')) { $IconId = 'veyro' }
$iconNames = @{ veyro='veyro.ico'; ocean='veyro-ocean.ico'; violet='veyro-violet.ico'; aurora='veyro-aurora.ico'; sunset='veyro-sunset.ico' }
$iconPath = Join-Path (Join-Path $installRoot 'resources\app-icons') $iconNames[$IconId]
if (-not (Test-Path -LiteralPath $iconPath -PathType Leaf)) { $iconPath = "$appExe,0" }
$wsh = New-Object -ComObject WScript.Shell
$updated = 0

function Test-LegacyVeyroShortcut([string]$ShortcutPath) {
    try {
        $candidate = $wsh.CreateShortcut($ShortcutPath)
        $target = [Environment]::ExpandEnvironmentVariables([string]$candidate.TargetPath)
        if (-not $target) { return $false }
        $targetFull = $null
        try { $targetFull = [IO.Path]::GetFullPath($target) } catch { }
        $targetName = if ($targetFull) { [IO.Path]::GetFileName($targetFull) } else { [IO.Path]::GetFileName($target) }
        return ($targetName -in @('Veyro.exe','BetaBrowser.exe','Beta Browser.exe') -or $target -match '(?i)\\BetaBrowser\\|\\Beta Browser\\')
    } catch { return $false }
}

function Update-VeyroShortcut([string]$ShortcutPath, [bool]$RequireMatch) {
    if (-not (Test-Path -LiteralPath $ShortcutPath -PathType Leaf)) { return }
    try {
        $link = $wsh.CreateShortcut($ShortcutPath)
        $target = [Environment]::ExpandEnvironmentVariables([string]$link.TargetPath)
        $targetFull = $null
        if ($target) { try { $targetFull = [IO.Path]::GetFullPath($target) } catch { } }
        $pointsIntoInstall = $false
        if ($targetFull) {
            $pointsIntoInstall = $targetFull.StartsWith($installRoot + '\', [StringComparison]::OrdinalIgnoreCase) -or $targetFull.Equals($appExe, [StringComparison]::OrdinalIgnoreCase)
        }
        $knownName = [IO.Path]::GetFileNameWithoutExtension($ShortcutPath) -eq 'Veyro'
        $legacyTarget = Test-LegacyVeyroShortcut $ShortcutPath
        if ($RequireMatch -and -not ($pointsIntoInstall -or $knownName -or $legacyTarget)) { return }
        $link.TargetPath = $appExe
        $link.Arguments = ''
        $link.WorkingDirectory = $installRoot
        $link.IconLocation = $iconPath
        $link.Description = 'Browse the web with Veyro'
        $link.Save()
        $script:updated++
    } catch { Write-Warning "Could not update shortcut '$ShortcutPath': $($_.Exception.Message)" }
}

# Reuse an existing Veyro shortcut. If only a legacy BetaBrowser shortcut exists,
# rename that same link in place so its desktop position and user placement survive.
$desktop = [Environment]::GetFolderPath('Desktop')
if (-not $desktop) { throw 'Windows did not provide a Desktop folder path.' }
if (-not (Test-Path -LiteralPath $desktop)) { New-Item -ItemType Directory -Path $desktop -Force | Out-Null }
$desktopLink = Join-Path $desktop 'Veyro.lnk'
$legacyDesktopLinks = @((Join-Path $desktop 'BetaBrowser.lnk'), (Join-Path $desktop 'Beta Browser.lnk'))
if (-not (Test-Path -LiteralPath $desktopLink)) {
    $legacy = $legacyDesktopLinks | Where-Object { (Test-Path -LiteralPath $_ -PathType Leaf) -and (Test-LegacyVeyroShortcut $_) } | Select-Object -First 1
    if ($legacy) { Move-Item -LiteralPath $legacy -Destination $desktopLink -Force }
}
if (Test-Path -LiteralPath $desktopLink) {
    Update-VeyroShortcut $desktopLink $false
} else {
    $desktopShortcut = $wsh.CreateShortcut($desktopLink)
    $desktopShortcut.TargetPath = $appExe
    $desktopShortcut.Arguments = ''
    $desktopShortcut.WorkingDirectory = $installRoot
    $desktopShortcut.IconLocation = $iconPath
    $desktopShortcut.Description = 'Browse the web with Veyro'
    $desktopShortcut.Save()
    $updated++
}
# Remove only duplicate legacy shortcuts that clearly point at this Veyro install.
foreach ($legacy in $legacyDesktopLinks) {
    if (Test-Path -LiteralPath $legacy -PathType Leaf) {
        $old = $wsh.CreateShortcut($legacy)
        $oldTarget = [Environment]::ExpandEnvironmentVariables([string]$old.TargetPath)
        if ($oldTarget -and ($oldTarget -like (Join-Path $installRoot '*') -or (Test-LegacyVeyroShortcut $legacy))) {
            Remove-Item -LiteralPath $legacy -Force
        }
    }
}

# Update/create the Veyro Start Menu entry without touching unrelated shortcuts.
$userPrograms = Join-Path $env:APPDATA 'Microsoft\Windows\Start Menu\Programs'
$programRoots = @($userPrograms, (Join-Path $env:ProgramData 'Microsoft\Windows\Start Menu\Programs')) | Where-Object { $_ -and (Test-Path -LiteralPath $_) }
$foundStartMenu = $false
foreach ($programRoot in $programRoots) {
    Get-ChildItem -LiteralPath $programRoot -Filter '*.lnk' -File -Recurse -ErrorAction SilentlyContinue | Where-Object { $_.BaseName -eq 'Veyro' -or ($_.BaseName -in @('BetaBrowser','Beta Browser') -and (Test-LegacyVeyroShortcut $_.FullName)) } | ForEach-Object {
        Update-VeyroShortcut $_.FullName $true
        if ($_.BaseName -ne 'Veyro') {
            $newPath = Join-Path $_.DirectoryName 'Veyro.lnk'
            if (-not (Test-Path -LiteralPath $newPath)) { Move-Item -LiteralPath $_.FullName -Destination $newPath -Force }
            else { Remove-Item -LiteralPath $_.FullName -Force }
        }
        $script:foundStartMenu = $true
    }
}
if (-not $foundStartMenu) {
    $veyroFolder = Join-Path $userPrograms 'Veyro'
    New-Item -ItemType Directory -Path $veyroFolder -Force | Out-Null
    $startLink = $wsh.CreateShortcut((Join-Path $veyroFolder 'Veyro.lnk'))
    $startLink.TargetPath = $appExe
    $startLink.WorkingDirectory = $installRoot
    $startLink.IconLocation = $iconPath
    $startLink.Description = 'Browse the web with Veyro'
    $startLink.Save()
    $updated++
}

# Preserve existing taskbar pins; update only links with a Veyro/legacy name or target.
$pinnedFolder = Join-Path $env:APPDATA 'Microsoft\Internet Explorer\Quick Launch\User Pinned\TaskBar'
if (Test-Path -LiteralPath $pinnedFolder) {
    Get-ChildItem -LiteralPath $pinnedFolder -Filter '*.lnk' -File -ErrorAction SilentlyContinue | ForEach-Object {
        Update-VeyroShortcut $_.FullName $true
    }
}
try {
    $ie4uinit = Join-Path $env:SystemRoot 'System32\ie4uinit.exe'
    if (Test-Path -LiteralPath $ie4uinit) { Start-Process -FilePath $ie4uinit -ArgumentList '-show' -WindowStyle Hidden -Wait }
} catch { Write-Warning "Windows icon refresh request failed: $($_.Exception.Message)" }
Write-Output "Veyro shortcut repair completed. Selected icon: $IconId. Ensured one desktop shortcut and updated $updated shortcut(s)."

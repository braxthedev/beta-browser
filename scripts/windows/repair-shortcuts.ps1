[CmdletBinding()]
param(
    [Parameter(Mandatory = $true)]
    [string]$InstallDir
)

$ErrorActionPreference = 'Stop'
$installRoot = [IO.Path]::GetFullPath($InstallDir).TrimEnd('\')
$appExe = Join-Path $installRoot 'Veyro.exe'
if (-not (Test-Path -LiteralPath $appExe -PathType Leaf)) {
    throw "Installed Veyro executable was not found: $appExe"
}
$iconPath = "$appExe,0"
$wsh = New-Object -ComObject WScript.Shell
$updated = 0

function Update-BetaBrowserShortcut([string]$ShortcutPath, [bool]$RequireMatch) {
    if (-not (Test-Path -LiteralPath $ShortcutPath -PathType Leaf)) { return }
    try {
        $link = $wsh.CreateShortcut($ShortcutPath)
        $target = [Environment]::ExpandEnvironmentVariables([string]$link.TargetPath)
        $targetFull = $null
        if ($target) {
            try { $targetFull = [IO.Path]::GetFullPath($target) } catch { }
        }
        $pointsIntoInstall = $false
        if ($targetFull) {
            $pointsIntoInstall = $targetFull.StartsWith($installRoot + '\', [StringComparison]::OrdinalIgnoreCase) -or
                $targetFull.Equals($appExe, [StringComparison]::OrdinalIgnoreCase)
        }
        $namedBetaBrowser = [IO.Path]::GetFileNameWithoutExtension($ShortcutPath) -match '^Veyro$'
        if ($RequireMatch -and -not ($pointsIntoInstall -or $namedBetaBrowser)) { return }

        $link.TargetPath = $appExe
        $link.Arguments = ''
        $link.WorkingDirectory = $installRoot
        $link.IconLocation = $iconPath
        $link.Description = 'Browse the web with Veyro'
        $link.Save()
        $script:updated++
    } catch {
        Write-Warning "Could not update shortcut '$ShortcutPath': $($_.Exception.Message)"
    }
}

# Recreate/update the normal entry points even when an older installer left stale links.
$desktop = [Environment]::GetFolderPath('Desktop')
$desktopLink = Join-Path $desktop 'Veyro.lnk'
if (-not (Test-Path -LiteralPath $desktop)) {
    New-Item -ItemType Directory -Path $desktop -Force | Out-Null
}
# Always ensure a Veyro desktop shortcut exists after installation or upgrade.
# This intentionally recreates it if the previous install had no desktop link.
if (Test-Path -LiteralPath $desktopLink) {
    Update-BetaBrowserShortcut $desktopLink $false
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

$programRoots = @(
    (Join-Path $env:APPDATA 'Microsoft\Windows\Start Menu\Programs'),
    (Join-Path $env:ProgramData 'Microsoft\Windows\Start Menu\Programs')
) | Where-Object { $_ -and (Test-Path -LiteralPath $_) }
$foundStartMenu = $false
foreach ($programRoot in $programRoots) {
    Get-ChildItem -LiteralPath $programRoot -Filter '*.lnk' -File -Recurse -ErrorAction SilentlyContinue | ForEach-Object {
        if ($_.BaseName -eq 'Veyro') {
            Update-BetaBrowserShortcut $_.FullName $false
            $script:foundStartMenu = $true
        }
    }
}
if (-not $foundStartMenu) {
    $userPrograms = Join-Path $env:APPDATA 'Microsoft\Windows\Start Menu\Programs'
    $betaFolder = Join-Path $userPrograms 'Veyro'
    New-Item -ItemType Directory -Path $betaFolder -Force | Out-Null
    $startLink = $wsh.CreateShortcut((Join-Path $betaFolder 'Veyro.lnk'))
    $startLink.TargetPath = $appExe
    $startLink.WorkingDirectory = $installRoot
    $startLink.IconLocation = $iconPath
    $startLink.Description = 'Browse the web with Veyro'
    $startLink.Save()
    $updated++
}

# Update an existing pinned taskbar link only when it is recognizably Veyro
# or already targets this installation. Other pinned apps are never touched.
$pinnedFolder = Join-Path $env:APPDATA 'Microsoft\Internet Explorer\Quick Launch\User Pinned\TaskBar'
if (Test-Path -LiteralPath $pinnedFolder) {
    Get-ChildItem -LiteralPath $pinnedFolder -Filter '*.lnk' -File -ErrorAction SilentlyContinue | ForEach-Object {
        Update-BetaBrowserShortcut $_.FullName $true
    }
}

# Ask Explorer to refresh shell icon associations without restarting Explorer.
try {
    $ie4uinit = Join-Path $env:SystemRoot 'System32\ie4uinit.exe'
    if (Test-Path -LiteralPath $ie4uinit) { Start-Process -FilePath $ie4uinit -ArgumentList '-show' -WindowStyle Hidden -Wait }
} catch { Write-Warning "Windows icon refresh request failed: $($_.Exception.Message)" }

Write-Output "Veyro shortcut repair completed. Ensured desktop shortcut and updated $updated shortcut(s)."

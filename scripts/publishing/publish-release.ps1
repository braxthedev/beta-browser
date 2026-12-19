$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
$Owner = 'braxthedev'
$Repo = 'beta-browser'
$FullRepo = 'braxthedev/beta-browser'
$Tag = $null
# Resolve the project root by walking upward from this helper's actual folder.
# The helper lives in scripts\publishing, so a fixed two-parent calculation
# stops at scripts and makes VEYROPUBLISH report that package.json is missing.
$Root = $PSScriptRoot
while ($Root -and -not (Test-Path -LiteralPath (Join-Path $Root 'package.json'))) {
    $Parent = Split-Path -Parent $Root
    if (-not $Parent -or $Parent -eq $Root) { $Root = $null; break }
    $Root = $Parent
}
if (-not $Root) { throw 'Could not locate Veyro project root. Keep VEYROPUBLISH.cmd and scripts\publishing\publish-release.ps1 inside the extracted Veyro folder.' }
$Root = (Resolve-Path -LiteralPath $Root).Path
$BrowserConfig = Get-Content -LiteralPath (Join-Path $Root 'browser-config.json') -Raw | ConvertFrom-Json
$Version = [string]$BrowserConfig.version
if ($Version -notmatch '^\d+\.\d+\.\d+([-.][0-9A-Za-z.-]+)?$') { throw 'browser-config.json must contain a valid semantic version.' }
$Tag = "v$Version"
$InstallerName = "VeyroInstaller.exe"
$Downloads = Join-Path $env:USERPROFILE 'Downloads'

function Write-Step([string]$Message) { Write-Host "`n==> $Message" -ForegroundColor Cyan }
function Refresh-ProcessPath {
    $machine = [Environment]::GetEnvironmentVariable('Path', 'Machine')
    $user = [Environment]::GetEnvironmentVariable('Path', 'User')
    $env:Path = "$machine;$user"
}
function Find-Executable([string]$Name, [string[]]$Fallbacks) {
    $found = Get-Command $Name -ErrorAction SilentlyContinue
    if ($found) { return $found.Source }
    foreach ($candidate in $Fallbacks) { if (Test-Path -LiteralPath $candidate) { return $candidate } }
    return $null
}
function Ensure-WingetPackage([string]$Id, [string]$Name) {
    if (-not (Get-Command winget.exe -ErrorAction SilentlyContinue)) {
        throw "Windows Package Manager (winget) is unavailable. Install/update 'App Installer' from Microsoft Store, then run this file again."
    }
    Write-Step "Installing $Name (one-time setup)"
    & winget.exe install --id $Id -e --silent --accept-package-agreements --accept-source-agreements
    if ($LASTEXITCODE -ne 0) { throw "Could not install $Name with winget (exit code $LASTEXITCODE)." }
    Refresh-ProcessPath
}

try {
    Write-Host "VEYRO $Version - ONE-CLICK PUBLISH + INSTALL" -ForegroundColor White
    Write-Host "Target GitHub repository: https://github.com/$FullRepo"
    Write-Host 'This uploads the source in this folder to the configured PUBLIC GitHub repository.' -ForegroundColor Yellow
    Write-Host 'Do not continue if this folder contains passwords, access tokens, private keys or unrelated personal files.' -ForegroundColor Yellow
    $answer = Read-Host 'Continue? (Y/N)'
    if ($answer -notmatch '^(Y|YES)$') { Write-Host 'Cancelled.'; exit 0 }

    Write-Host "Project root: $Root" -ForegroundColor Gray
    foreach ($required in @('package.json','browser-config.json','update-config.json','.github/workflows/release.yml','electron/main.js')) {
        if (-not (Test-Path -LiteralPath (Join-Path $Root $required))) { throw "This does not look like the complete Veyro project folder (missing $required). Extract the entire ZIP first." }
    }

    $gitFallbacks = @("$env:ProgramFiles\Git\cmd\git.exe", "${env:ProgramFiles(x86)}\Git\cmd\git.exe")
    $ghFallbacks = @("$env:ProgramFiles\GitHub CLI\gh.exe", "${env:ProgramFiles(x86)}\GitHub CLI\gh.exe")
    $git = Find-Executable 'git.exe' $gitFallbacks
    if (-not $git) { Ensure-WingetPackage 'Git.Git' 'Git for Windows'; $git = Find-Executable 'git.exe' $gitFallbacks }
    if (-not $git) { throw 'Git was installed but git.exe could not be found. Restart Windows and try again.' }
    $gh = Find-Executable 'gh.exe' $ghFallbacks
    if (-not $gh) { Ensure-WingetPackage 'GitHub.cli' 'GitHub CLI'; $gh = Find-Executable 'gh.exe' $ghFallbacks }
    if (-not $gh) { throw 'GitHub CLI was installed but gh.exe could not be found. Restart Windows and try again.' }

    Write-Step 'Checking GitHub sign-in'
    & $gh auth status --hostname github.com *> $null
    if ($LASTEXITCODE -ne 0) {
        Write-Host 'A GitHub sign-in window will open. Sign in as braxthedev and approve GitHub CLI.' -ForegroundColor Yellow
        & $gh auth login --hostname github.com --git-protocol https --web
        if ($LASTEXITCODE -ne 0) { throw 'GitHub sign-in did not complete.' }
    }
    $signedInAs = (& $gh api user --jq .login 2>$null)
    if ($LASTEXITCODE -ne 0 -or $signedInAs -ne $Owner) {
        throw "GitHub CLI is signed in as '$signedInAs', not '$Owner'. Run 'gh auth switch --hostname github.com --user $Owner' and start this helper again."
    }
    & $gh auth setup-git
    if ($LASTEXITCODE -ne 0) { throw 'GitHub CLI could not configure Git authentication.' }

    Write-Step 'Checking the GitHub repository'
    & $gh repo view $FullRepo --json nameWithOwner *> $null
    if ($LASTEXITCODE -ne 0) {
        Write-Host 'Repository was not found or is inaccessible. Creating a public repository...' -ForegroundColor Yellow
        & $gh repo create $FullRepo --public --description 'Veyro - Chromium-based Windows desktop browser'
        if ($LASTEXITCODE -ne 0) { throw "Could not create $FullRepo. Check the GitHub account shown by 'gh auth status'." }
    }

    Write-Step 'Preparing a normal, history-preserving publish'
    Write-Host 'No repository-wide reset will be performed. Existing branches, tags and unrelated releases are preserved.' -ForegroundColor Gray

    Write-Step 'Synchronizing package and updater versions from browser-config.json'
    $node = Find-Executable 'node.exe' @()
    if (-not $node) { throw 'Node.js is required to synchronize the configured version. Install Node.js 22.12 or newer and retry.' }
    & $node (Join-Path $Root 'scripts\sync-config-version.js')
    if ($LASTEXITCODE -ne 0) { throw 'Could not synchronize package.json from browser-config.json.' }

    # Fail before touching GitHub if the local source is already broken. This
    # avoids publishing a commit only to discover the same failure in Actions.
    Write-Step 'Running the complete local regression suite before publishing'
    $npm = Find-Executable 'npm.cmd' @()
    if (-not $npm) { $npm = Find-Executable 'npm.exe' @() }
    if (-not $npm) { throw 'npm was not found. Install Node.js 22.12 or newer, reopen this window, and retry.' }
    Push-Location $Root
    try {
        & $npm test
        if ($LASTEXITCODE -ne 0) { throw "Local npm test failed with exit code $LASTEXITCODE. GitHub was not changed. Fix the failing test before publishing." }
    } finally { Pop-Location }

    Write-Step 'Preparing the source repository'
    Push-Location $Root
    try {
        if (-not (Test-Path -LiteralPath (Join-Path $Root '.git'))) {
            & $git init -b main
            if ($LASTEXITCODE -ne 0) { throw 'git init failed.' }
        }
        $userName = (& $git config user.name 2>$null)
        if (-not $userName) { & $git config user.name 'BraxTheDev' }
        $userEmail = (& $git config user.email 2>$null)
        if (-not $userEmail) { & $git config user.email 'braxthedev@users.noreply.github.com' }
        # Do not call `git remote get-url origin` when origin may not exist:
        # PowerShell can turn Git's expected stderr into a terminating error.
        # Listing remotes is safe for both fresh and previously initialized repos.
        $remoteNames = @(& $git remote 2>$null)
        if ($LASTEXITCODE -ne 0) { throw 'Could not list configured Git remotes.' }
        if ($remoteNames -contains 'origin') {
            & $git remote set-url origin "https://github.com/$FullRepo.git"
        } else {
            & $git remote add origin "https://github.com/$FullRepo.git"
        }
        if ($LASTEXITCODE -ne 0) { throw 'Could not add or update the origin remote.' }
        $verifiedOrigin = (& $git remote get-url origin).Trim()
        if ($LASTEXITCODE -ne 0 -or $verifiedOrigin -ne "https://github.com/$FullRepo.git") { throw 'The origin remote did not verify after configuration.' }
        & $git add --all
        if ($LASTEXITCODE -ne 0) { throw 'git add failed.' }
        & $git diff --cached --quiet
        if ($LASTEXITCODE -eq 1) {
            & $git commit -m "Veyro $Version source update"
            if ($LASTEXITCODE -ne 0) { throw 'Git could not create the initial source commit.' }
        } elseif ($LASTEXITCODE -ne 0) { throw 'Git could not inspect staged changes.' }
        & $git branch -M main
        if ($LASTEXITCODE -ne 0) { throw 'Could not set the main branch.' }

        # Preserve any existing same-version release. Deleting a release here is
        # destructive and can leave an otherwise valid tag without its release.
        # A duplicate release entry is an ambiguous repository state, so stop safely.
        Write-Step "Checking existing release entries for $Tag"
        $releaseRaw = & $gh api "repos/$FullRepo/releases?per_page=100" 2>$null
        if ($LASTEXITCODE -ne 0 -or -not $releaseRaw) { throw 'Could not inspect GitHub releases before publishing.' }
        try { $releaseRows = @($releaseRaw | ConvertFrom-Json) } catch { throw 'Could not parse the GitHub release list before publishing.' }
        $sameTagReleases = @($releaseRows | Where-Object { [string]$_.tag_name -eq $Tag })
        if ($sameTagReleases.Count -gt 1) {
            throw "Found $($sameTagReleases.Count) release entries for $Tag. No release or tag was deleted. Open the Releases page and resolve the duplicates manually before retrying."
        }
        if ($sameTagReleases.Count -eq 1) {
            Write-Host "Existing release for $Tag will be preserved; the workflow will update its installer asset." -ForegroundColor Gray
        } else {
            Write-Host "No release entry exists for $Tag; the workflow will create it." -ForegroundColor Gray
        }

        # Normal publishing always preserves repository history and never deletes
        # remote tags or force-pushes branches.
        $remoteMain = (& $git ls-remote --heads origin refs/heads/main 2>$null)
        if ($LASTEXITCODE -ne 0) { throw 'Could not inspect the remote main branch.' }
        if ($remoteMain) {
            Write-Step 'Safely merging the existing GitHub main branch'
            & $git fetch origin main
            if ($LASTEXITCODE -ne 0) { throw 'Could not fetch origin/main. Check your connection and repository permissions.' }
            & $git merge-base HEAD origin/main *> $null
            $hasCommonHistory = ($LASTEXITCODE -eq 0)
            if ($hasCommonHistory) {
                & $git merge --no-edit origin/main
            } else {
                & $git merge --allow-unrelated-histories --strategy=ours --no-edit origin/main
            }
            if ($LASTEXITCODE -ne 0) {
                & $git merge --abort *> $null
                throw 'The local project and GitHub main branch have conflicting files. The merge was safely aborted and GitHub was not changed.'
            }
        }
        & $git push --set-upstream origin main
        if ($LASTEXITCODE -ne 0) { throw 'Could not push the merged main branch. No force-push was attempted; check branch protection and repository permissions.' }

        Write-Step "Publishing release tag $Tag"
        $remoteTag = (& $git ls-remote --tags origin "refs/tags/$Tag" 2>$null)
        if ($LASTEXITCODE -ne 0) { throw 'Could not inspect existing release tags.' }
        $headTree = (& $git rev-parse 'HEAD^{tree}' 2>$null)
        if ($LASTEXITCODE -ne 0 -or -not $headTree) { throw 'Could not verify the source tree before publishing the release tag.' }
        if ($remoteTag) {
            # Never move or delete an existing version tag. Build the current main
            # source and attach its installer to the single release for this tag.
            Write-Host "$Tag already exists; preserving the tag and building the current main source for its existing version release." -ForegroundColor Yellow
        } else {
            & $git tag -a $Tag -m "Veyro $Version"
            if ($LASTEXITCODE -ne 0) { throw "Could not create tag $Tag." }
            & $git push origin $Tag
            if ($LASTEXITCODE -ne 0) { throw "Could not push release tag $Tag." }
        }
    } finally { Pop-Location }

    Write-Step 'Starting a fresh, explicit Windows installer build'
    # The release workflow is workflow_dispatch-only. This avoids relying on a
    # tag-push event that cannot fire when the existing version tag is reused.
    $dispatchStartedAt = [DateTime]::UtcNow.AddSeconds(-5)
    & $gh workflow run release.yml --repo $FullRepo --ref main -f "release_tag=$Tag"
    if ($LASTEXITCODE -ne 0) {
        Start-Process "https://github.com/$FullRepo/actions/workflows/release.yml"
        throw "Could not dispatch the Windows release workflow for $Tag. The source and tag are preserved; inspect Actions before retrying."
    }

    Write-Step 'Waiting for the Windows installer build on GitHub Actions'
    $run = $null
    for ($i = 0; $i -lt 36 -and -not $run; $i++) {
        $runsEndpoint = "repos/$FullRepo/actions/runs?event=workflow_dispatch&per_page=100"
        $rawRuns = & $gh api $runsEndpoint 2>$null
        if ($LASTEXITCODE -eq 0 -and $rawRuns) {
            try {
                $runResponse = $rawRuns | ConvertFrom-Json
                $runs = @($runResponse.workflow_runs)
                $run = $runs | Where-Object {
                    $_.head_branch -eq 'main' -and $_.event -eq 'workflow_dispatch' -and $_.name -eq 'Veyro Windows Release' -and $_.path -match '(^|/)release\.yml$' -and ([DateTime]$_.created_at).ToUniversalTime() -ge $dispatchStartedAt
                } | Sort-Object created_at -Descending | Select-Object -First 1
            } catch { $run = $null }
        }
        if (-not $run) { Start-Sleep -Seconds 5 }
    }
    if (-not $run) {
        Start-Process "https://github.com/$FullRepo/actions"
        throw "GitHub Actions has not reported the manually dispatched build for $Tag. The tag is preserved; inspect Actions."
    }
    $runUrl = [string]$run.html_url
    Write-Host "Build: $runUrl" -ForegroundColor Gray
    $finished = $false
    for ($i = 0; $i -lt 180; $i++) {
        $statusEndpoint = "repos/$FullRepo/actions/runs/$($run.id)"
        $raw = & $gh api $statusEndpoint 2>$null
        if ($LASTEXITCODE -eq 0 -and $raw) {
            try {
                $status = $raw | ConvertFrom-Json
                if ($status.status -eq 'completed') {
                    $finished = $true
                    if ($status.conclusion -ne 'success') {
                        Start-Process ([string]$status.html_url)
                        throw "The Windows build finished with status '$($status.conclusion)'. Open the Actions run for its error log."
                    }
                    break
                }
            } catch {
                if ($_.Exception.Message -like 'The Windows build finished*') { throw }
            }
        }
        if (($i % 6) -eq 0) { Write-Host 'Build is running... checking again in 10 seconds.' -ForegroundColor Gray }
        Start-Sleep -Seconds 10
    }
    if (-not $finished) {
        Start-Process "https://github.com/$FullRepo/actions"
        throw 'The build is taking longer than the 30-minute wait window. It may still be running; check the Actions link.'
    }

    Write-Step 'Verifying the release directly by its exact tag'
    # The release workflow can finish successfully just before GitHub's paginated
    # releases collection reflects the new entry. Query the canonical tag endpoint
    # instead of relying on the collection, which caused false failures for v0.8.3.
    $releaseInfo = $null
    $releaseUrl = "https://github.com/$FullRepo/releases/tag/$Tag"
    for ($releaseAttempt = 0; $releaseAttempt -lt 36 -and -not $releaseInfo; $releaseAttempt++) {
        $tagReleaseRaw = & $gh api "repos/$FullRepo/releases/tags/$Tag" 2>$null
        if ($LASTEXITCODE -eq 0 -and $tagReleaseRaw) {
            try {
                $candidateRelease = $tagReleaseRaw | ConvertFrom-Json
                if ([string]$candidateRelease.tag_name -eq $Tag -and -not [bool]$candidateRelease.draft) {
                    $releaseInfo = $candidateRelease
                    break
                }
            } catch { $releaseInfo = $null }
        }
        if ($releaseAttempt -lt 35) {
            Write-Host 'The exact-tag release endpoint has not exposed the published release yet; checking again in 10 seconds...' -ForegroundColor Gray
            Start-Sleep -Seconds 10
        }
    }
    if (-not $releaseInfo) {
        Start-Process "https://github.com/$FullRepo/actions/runs/$($run.id)"
        Start-Process $releaseUrl
        throw "The workflow succeeded, but GitHub's exact-tag endpoint did not expose a published release for $Tag within 6 minutes. The source and tag are preserved; inspect Actions and Releases before retrying."
    }

    Write-Step 'Waiting for the installer asset and downloading it'
    [System.IO.Directory]::CreateDirectory($Downloads) | Out-Null

    # Remove only the previous Veyro installer artifact in Downloads. Never
    # sweep or delete unrelated installers or files from the user's device.
    $oldInstaller = Join-Path $Downloads $InstallerName
    if (Test-Path -LiteralPath $oldInstaller -PathType Leaf) { Remove-Item -LiteralPath $oldInstaller -Force }
    $oldBlockmap = Join-Path $Downloads ($InstallerName + '.blockmap')
    if (Test-Path -LiteralPath $oldBlockmap -PathType Leaf) { Remove-Item -LiteralPath $oldBlockmap -Force }

    # electron-builder can finish the Actions run just before the release asset
    # becomes visible through the Releases API. Accept only the exact EXE name;
    # never mistake a blockmap or architecture-suffixed file for the installer.
    $assetName = $null
    $assetNames = @()
    for ($assetAttempt = 0; $assetAttempt -lt 36 -and -not $assetName; $assetAttempt++) {
        $releaseRaw = & $gh api "repos/$FullRepo/releases/tags/$Tag" 2>$null
        if ($LASTEXITCODE -eq 0 -and $releaseRaw) {
            try {
                $releaseInfo = $releaseRaw | ConvertFrom-Json
                $assetNames = @($releaseInfo.assets | ForEach-Object { [string]$_.name } | Where-Object { $_ })
                if ($assetNames -contains $InstallerName) {
                    $assetName = $InstallerName
                }
            } catch { $assetNames = @() }
        }
        if (-not $assetName -and $assetAttempt -lt 35) {
            Write-Host 'Installer asset is not visible yet; checking again in 10 seconds...' -ForegroundColor Gray
            Start-Sleep -Seconds 10
        }
    }
    if (-not $assetName) {
        Start-Process "https://github.com/$FullRepo/releases/tag/$Tag"
        $seen = if ($assetNames.Count) { $assetNames -join ', ' } else { '(no release assets are visible)' }
        throw "The build succeeded, but the exact installer '$InstallerName' did not appear on release $Tag. Assets currently visible: $seen. Check the Actions build log and release assets page."
    }
    $requiredUpdateAssets = @($InstallerName, "$InstallerName.blockmap", 'latest.yml')
    $missingUpdateAssets = @($requiredUpdateAssets | Where-Object { $assetNames -notcontains $_ })
    if ($missingUpdateAssets.Count) {
        Start-Process "https://github.com/$FullRepo/releases/tag/$Tag"
        throw "The installer exists, but this release is not ready for in-app updates. Missing updater assets: $($missingUpdateAssets -join ', '). Do not distribute this release until the workflow uploads all three assets."
    }

    Write-Host "Downloading release asset: $assetName" -ForegroundColor Gray
    & $gh release download $Tag --repo $FullRepo --dir $Downloads --pattern $assetName --clobber
    if ($LASTEXITCODE -ne 0) {
        Start-Process "https://github.com/$FullRepo/releases/tag/$Tag"
        throw "GitHub listed '$assetName' on release $Tag, but the download failed. Check release permissions and the asset page."
    }
    $installer = Join-Path $Downloads $assetName
    if (-not (Test-Path -LiteralPath $installer)) { throw "GitHub download completed but $installer was not found." }
    $downloaded = Get-Item -LiteralPath $installer
    if ($downloaded.Name -ne $InstallerName -or $downloaded.Length -lt 10000000) {
        throw "Downloaded file failed installer verification: $($downloaded.Name), $($downloaded.Length) bytes."
    }

    Write-Host "`nSUCCESS! Installer downloaded:" -ForegroundColor Green
    Write-Host $installer -ForegroundColor White
    Write-Host 'The installer is unsigned; Windows may display an unverified-publisher warning.' -ForegroundColor Yellow
    $launch = Read-Host 'Start Veyro Setup now? (Y/N)'
    if ($launch -match '^(Y|YES)$') {
        $setup = Start-Process -FilePath $installer -Wait -PassThru
        if ($setup.ExitCode -eq 0) {
            # The installer has exited, so Windows has released the downloaded EXE.
            Remove-Item -LiteralPath $installer -Force -ErrorAction SilentlyContinue
            Remove-Item -LiteralPath ($installer + '.blockmap') -Force -ErrorAction SilentlyContinue
            Write-Host 'Temporary Veyro installer files cleaned from Downloads.' -ForegroundColor Gray
        } else { Write-Warning "Setup exited with code $($setup.ExitCode); leaving the installer available for retry." }
    } else { Start-Process explorer.exe -ArgumentList "/select,`"$installer`"" }
    Write-Host "`nRelease page: https://github.com/$FullRepo/releases/tag/$Tag" -ForegroundColor Gray
} catch {
    Write-Host "`nPUBLISH FAILED: $($_.Exception.Message)" -ForegroundColor Red
    Write-Host "Repository: https://github.com/$FullRepo" -ForegroundColor Gray
    Write-Host "Actions: https://github.com/$FullRepo/actions" -ForegroundColor Gray
    exit 1
}

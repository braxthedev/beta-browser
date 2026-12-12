$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
$Owner = 'braxthedev'
$Repo = 'beta-browser'
$FullRepo = 'braxthedev/beta-browser'
$Tag = $null
# Resolve the project root by walking upward from this helper's actual folder.
# The helper lives in scripts\publishing, so a fixed two-parent calculation
# stops at scripts and makes BETAPUBLISH report that package.json is missing.
$Root = $PSScriptRoot
while ($Root -and -not (Test-Path -LiteralPath (Join-Path $Root 'package.json'))) {
    $Parent = Split-Path -Parent $Root
    if (-not $Parent -or $Parent -eq $Root) { $Root = $null; break }
    $Root = $Parent
}
if (-not $Root) { throw 'Could not locate BetaBrowser project root. Keep BETAPUBLISH.cmd and scripts\publishing\publish-release.ps1 inside the extracted BetaBrowser folder.' }
$Root = (Resolve-Path -LiteralPath $Root).Path
$BrowserConfig = Get-Content -LiteralPath (Join-Path $Root 'browser-config.json') -Raw | ConvertFrom-Json
$Version = [string]$BrowserConfig.version
if ($Version -notmatch '^\d+\.\d+\.\d+([-.][0-9A-Za-z.-]+)?$') { throw 'browser-config.json must contain a valid semantic version.' }
$Tag = "v$Version"
$InstallerName = "BetaBrowser-Setup-$Version-x64.exe"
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
    Write-Host "BETA BROWSER $Version - ONE-CLICK PUBLISH + INSTALL" -ForegroundColor White
    Write-Host "Target GitHub repository: https://github.com/$FullRepo"
    Write-Host 'This uploads the source in this folder to the configured PUBLIC GitHub repository.' -ForegroundColor Yellow
    Write-Host 'Do not continue if this folder contains passwords, access tokens, private keys or unrelated personal files.' -ForegroundColor Yellow
    $answer = Read-Host 'Continue? (Y/N)'
    if ($answer -notmatch '^(Y|YES)$') { Write-Host 'Cancelled.'; exit 0 }

    Write-Host "Project root: $Root" -ForegroundColor Gray
    foreach ($required in @('package.json','browser-config.json','update-config.json','.github/workflows/release.yml','electron/main.js')) {
        if (-not (Test-Path -LiteralPath (Join-Path $Root $required))) { throw "This does not look like the complete BetaBrowser project folder (missing $required). Extract the entire ZIP first." }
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
        & $gh repo create $FullRepo --public --description 'Beta Browser - Chromium-based Windows desktop browser'
        if ($LASTEXITCODE -ne 0) { throw "Could not create $FullRepo. Check the GitHub account shown by 'gh auth status'." }
    }

    Write-Step 'Preparing a clean GitHub reset'
    Write-Host 'DESTRUCTIVE RESET: this will replace the remote main branch, delete ALL GitHub release entries and their downloadable assets, and delete ALL Git tags in this repository.' -ForegroundColor Red
    Write-Host 'It will NOT delete the GitHub repository, its settings, issues, or Actions secrets. Old commits may still exist in GitHub storage/history by SHA; this is not a guaranteed secure erasure.' -ForegroundColor Yellow
    Write-Host 'Only continue if braxthedev/beta-browser is yours and you really want to replace its published source/releases.' -ForegroundColor Yellow
    Write-Host 'For this one-time cleanup, type RESET. For normal future updates, just press Enter.' -ForegroundColor Cyan
    $resetAnswer = Read-Host 'Type RESET for one-time clean reset, or press Enter for a normal publish'
    $DoRepositoryReset = ($resetAnswer -ceq 'RESET')

    Write-Step 'Synchronizing version from browser-config.json'
    $node = Find-Executable 'node.exe' @()
    if (-not $node) { throw 'Node.js is required to synchronize the configured version. Install Node.js 22.12 or newer and retry.' }
    & $node (Join-Path $Root 'scripts\sync-config-version.js')
    if ($LASTEXITCODE -ne 0) { throw 'Could not synchronize package.json from browser-config.json.' }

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
            & $git commit -m "Beta Browser $Version source update"
            if ($LASTEXITCODE -ne 0) { throw 'Git could not create the initial source commit.' }
        } elseif ($LASTEXITCODE -ne 0) { throw 'Git could not inspect staged changes.' }
        & $git branch -M main
        if ($LASTEXITCODE -ne 0) { throw 'Could not set the main branch.' }

        if ($DoRepositoryReset) {
            # Explicitly replace the remote repository state after the user's typed RESET confirmation.
            Write-Step 'Removing existing GitHub releases and tags (confirmed one-time reset)'
            $releaseJson = & $gh release list --repo $FullRepo --json tagName --limit 1000 2>$null
            if ($LASTEXITCODE -ne 0) { throw 'Could not list GitHub releases. No reset has started; check GitHub CLI permissions.' }
            try { $existingReleases = @($releaseJson | ConvertFrom-Json) } catch { throw 'Could not parse the GitHub release list. No reset has started.' }
            foreach ($release in $existingReleases) {
                if ($release.tagName) {
                    Write-Host "Deleting GitHub release $($release.tagName)..." -ForegroundColor Yellow
                    & $gh release delete ([string]$release.tagName) --repo $FullRepo --yes
                    if ($LASTEXITCODE -ne 0) { throw "Could not delete release $($release.tagName). Stop and inspect the repository before retrying." }
                }
            }

            $remoteTagLines = @(& $git ls-remote --tags --refs origin 2>$null)
            if ($LASTEXITCODE -ne 0) { throw 'Could not list remote Git tags. Releases may already have been deleted; inspect GitHub before retrying.' }
            $remoteTagNames = @($remoteTagLines | ForEach-Object {
                $parts = $_ -split "`t", 2
                if ($parts.Count -eq 2 -and $parts[1].StartsWith('refs/tags/')) { $parts[1].Substring(10) }
            } | Where-Object { $_ })
            if ($remoteTagNames.Count -gt 0) {
                Write-Host ("Deleting remote tags: " + ($remoteTagNames -join ', ')) -ForegroundColor Yellow
                & $git push origin --delete $remoteTagNames
                if ($LASTEXITCODE -ne 0) { throw 'Could not delete all remote tags. Inspect GitHub tags before retrying.' }
            }
            $localTags = @(& $git tag --list)
            foreach ($localTagName in $localTags) { & $git tag -d $localTagName *> $null }

            Write-Step 'Replacing GitHub main with this exact source folder'
            $remoteMain = (& $git ls-remote --heads origin refs/heads/main 2>$null)
            if ($LASTEXITCODE -ne 0) { throw 'Could not inspect remote main before replacement.' }
            if ($remoteMain) {
                & $git fetch origin main
                if ($LASTEXITCODE -ne 0) { throw 'Could not fetch the current main head for a safe force-with-lease replacement.' }
                $remoteMainSha = (($remoteMain -split "\s+")[0]).Trim()
                if (-not $remoteMainSha) { throw 'Could not read the current remote main SHA.' }
                & $git push "--force-with-lease=refs/heads/main:$remoteMainSha" origin 'HEAD:refs/heads/main'
            } else {
                & $git push --set-upstream origin main
            }
            if ($LASTEXITCODE -ne 0) { throw 'Could not replace GitHub main. Branch protection or permissions may block force-with-lease; no blind force-push retry was attempted.' }
            & $git branch --set-upstream-to=origin/main main *> $null

            Write-Step "Publishing clean release tag $Tag"
            & $git tag -a $Tag -m "Beta Browser $Version"
            if ($LASTEXITCODE -ne 0) { throw "Could not create clean tag $Tag." }
            & $git push origin $Tag
            if ($LASTEXITCODE -ne 0) { throw "Could not push clean release tag $Tag." }
        } else {
            # Normal subsequent publishing: preserve history and never rewrite existing tags.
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
                $checkRef = "refs/publisher-check/$Tag"
                & $git fetch --no-tags origin "+refs/tags/$Tag`:$checkRef"
                if ($LASTEXITCODE -ne 0) { throw "Could not fetch existing remote tag $Tag for safe verification." }
                $remoteTagTree = (& $git rev-parse "$checkRef^{tree}" 2>$null)
                if ($LASTEXITCODE -ne 0 -or -not $remoteTagTree -or $remoteTagTree.Trim() -ne $headTree.Trim()) {
                    throw "Release tag $Tag already exists on GitHub but its source files differ. Use a new version, or type RESET on a deliberate one-time cleanup run."
                }
                Write-Host "$Tag already contains the exact same source files; reusing the existing release tag." -ForegroundColor Yellow
            } else {
                & $git tag -a $Tag -m "Beta Browser $Version"
                if ($LASTEXITCODE -ne 0) { throw "Could not create tag $Tag." }
                & $git push origin $Tag
                if ($LASTEXITCODE -ne 0) { throw "Could not push release tag $Tag." }
            }
        }
    } finally { Pop-Location }

    Write-Step 'Waiting for the Windows installer build on GitHub Actions'
    # Use the stable GitHub REST API via `gh api` rather than `gh run list/view`.
    # Some GitHub CLI versions parse the latter's flags inconsistently and fail
    # with Cobra's "accepts at most 1 arg(s), received 4" after the tag is pushed.
    $run = $null
    for ($i = 0; $i -lt 36 -and -not $run; $i++) {
        $runsEndpoint = "repos/$FullRepo/actions/runs?event=push&per_page=100"
        $rawRuns = & $gh api $runsEndpoint 2>$null
        if ($LASTEXITCODE -eq 0 -and $rawRuns) {
            try {
                $runResponse = $rawRuns | ConvertFrom-Json
                $runs = @($runResponse.workflow_runs)
                $run = $runs | Where-Object { $_.head_branch -eq $Tag -and $_.event -eq 'push' -and $_.name -eq 'Beta Browser Windows Release' } | Select-Object -First 1
                # Only accept the run started by this exact release tag and workflow.
            } catch { $run = $null }
        }
        if (-not $run) { Start-Sleep -Seconds 5 }
    }
    if (-not $run) {
        Start-Process "https://github.com/$FullRepo/actions"
        throw "GitHub Actions has not reported a run for $Tag yet. The tag is pushed; check the Actions page. Do not republish the same tag."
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

    Write-Step 'Downloading the finished installer'
    [System.IO.Directory]::CreateDirectory($Downloads) | Out-Null
    & $gh release download $Tag --repo $FullRepo --dir $Downloads --pattern $InstallerName --clobber
    if ($LASTEXITCODE -ne 0) {
        Start-Process "https://github.com/$FullRepo/releases/tag/$Tag"
        throw "Release completed, but the expected asset '$InstallerName' was not downloadable. Check the release assets page."
    }
    $installer = Join-Path $Downloads $InstallerName
    if (-not (Test-Path -LiteralPath $installer)) { throw "GitHub download completed but $installer was not found." }

    Write-Host "`nSUCCESS! Installer downloaded:" -ForegroundColor Green
    Write-Host $installer -ForegroundColor White
    Write-Host 'The installer is unsigned; Windows may display an unverified-publisher warning.' -ForegroundColor Yellow
    $launch = Read-Host 'Start Beta Browser Setup now? (Y/N)'
    if ($launch -match '^(Y|YES)$') { Start-Process -FilePath $installer }
    else { Start-Process explorer.exe -ArgumentList "/select,`"$installer`"" }
    Write-Host "`nRelease page: https://github.com/$FullRepo/releases/tag/$Tag" -ForegroundColor Gray
} catch {
    Write-Host "`nPUBLISH FAILED: $($_.Exception.Message)" -ForegroundColor Red
    Write-Host "Repository: https://github.com/$FullRepo" -ForegroundColor Gray
    Write-Host "Actions: https://github.com/$FullRepo/actions" -ForegroundColor Gray
    exit 1
}

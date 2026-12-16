param([switch]$Retry)
$ErrorActionPreference = 'Stop'
$projectRoot = (Resolve-Path (Join-Path $PSScriptRoot '..\..')).Path
$logRoot = Join-Path $env:LOCALAPPDATA 'Beta Browser\Logs'
[System.IO.Directory]::CreateDirectory($logRoot) | Out-Null
$stamp = Get-Date -Format 'yyyyMMdd-HHmmss-fff'
$logFile = Join-Path $logRoot "launcher-$stamp-$PID.log"
$script:loader = $null
$script:loaderMayClose = $false
$script:statusLabel = $null
$script:loaderTimer = $null
$script:loaderRestartButton = $null
$script:loaderCloseButton = $null
$script:loaderAction = ''
$script:activeSetupProcess = $null
$script:activeElectronProcess = $null
$script:mutex = $null
$script:mutexAcquired = $false
$script:failureChoice = 'close'
$script:failureForm = $null
$mutexName = 'Local\BetaBrowserLauncher081'

function Write-LauncherLog([string]$message) {
    $line = "[$(Get-Date -Format 'yyyy-MM-dd HH:mm:ss')] $message"
    try { [System.IO.File]::AppendAllText($logFile, $line + [Environment]::NewLine, [System.Text.Encoding]::UTF8) } catch { }
}

function Set-Status([string]$message) {
    if ($script:statusLabel -and -not $script:statusLabel.IsDisposed) {
        $script:statusLabel.Text = $message
        if ($script:loader -and -not $script:loader.IsDisposed) { $script:loader.Refresh() }
        [System.Windows.Forms.Application]::DoEvents()
        Invoke-LoaderAction
    }
}

function Close-Loader {
    $script:loaderMayClose = $true
    if ($script:loaderTimer) { try { $script:loaderTimer.Stop(); $script:loaderTimer.Dispose() } catch { }; $script:loaderTimer = $null }
    if ($script:loader -and -not $script:loader.IsDisposed) {
        try { $script:loader.Close(); $script:loader.Dispose() } catch { }
    }
    $script:loader = $null
}

function Release-LauncherLock {
    if ($script:mutexAcquired -and $script:mutex) {
        try { $script:mutex.ReleaseMutex() } catch { }
        $script:mutexAcquired = $false
    }
}

function Invoke-LoaderAction {
    if (-not $script:loaderAction) { return }
    $action = $script:loaderAction
    $script:loaderAction = ''
    Write-LauncherLog "Setup window action selected: $action. Stopping only the child process started by this launcher."
    foreach ($child in @($script:activeSetupProcess, $script:activeElectronProcess)) {
        if ($null -ne $child) {
            try {
                $child.Refresh()
                if (-not $child.HasExited) {
                    & taskkill.exe /PID $child.Id /T /F | Out-Null
                    if (-not $child.WaitForExit(5000)) { try { $child.Kill() } catch { } }
                }
            } catch { Write-LauncherLog "Could not stop setup child process: $($_.Exception.Message)" }
        }
    }
    $script:activeSetupProcess = $null
    $script:activeElectronProcess = $null
    Close-Loader
    Release-LauncherLock
    if ($action -eq 'restart') {
        $powershellPath = Join-Path $env:SystemRoot 'System32\WindowsPowerShell\v1.0\powershell.exe'
        $argLine = '-NoLogo -NoProfile -STA -ExecutionPolicy Bypass -File "{0}"' -f (Join-Path $PSScriptRoot 'run-browser.ps1')
        try { Start-Process -FilePath $powershellPath -ArgumentList $argLine -WindowStyle Hidden | Out-Null }
        catch { [System.Windows.Forms.MessageBox]::Show("Could not restart Beta Browser:`r`n$($_.Exception.Message)", 'Beta Browser', 'OK', 'Error') | Out-Null }
    }
    exit 0
}

function Show-StartupLoader {
    $form = New-Object System.Windows.Forms.Form
    $script:loader = $form
    $form.Text = 'Beta Browser is starting'
    $form.FormBorderStyle = [System.Windows.Forms.FormBorderStyle]::None
    $form.ControlBox = $false
    $form.MinimizeBox = $false
    $form.MaximizeBox = $false
    $form.ShowInTaskbar = $true
    $form.StartPosition = [System.Windows.Forms.FormStartPosition]::CenterScreen
    $form.ClientSize = New-Object System.Drawing.Size(420, 270)
    $form.BackColor = [System.Drawing.Color]::FromArgb(19, 23, 33)
    $form.TopMost = $true
    $form.add_FormClosing({ param($sender, $eventArgs); if (-not $script:loaderMayClose) { $eventArgs.Cancel = $true } })
    $iconFile = Join-Path $projectRoot 'app-icons\beta.ico'
    if (Test-Path -LiteralPath $iconFile) { try { $form.Icon = [System.Drawing.Icon]::ExtractAssociatedIcon($iconFile) } catch { } }

    $mark = New-Object System.Windows.Forms.PictureBox
    $mark.SizeMode = [System.Windows.Forms.PictureBoxSizeMode]::Zoom
    $mark.BackColor = [System.Drawing.Color]::Transparent
    $mark.Location = New-Object System.Drawing.Point(174, 18)
    $mark.Size = New-Object System.Drawing.Size(72, 72)
    if (Test-Path -LiteralPath $iconFile) {
        try {
            $brandIcon = [System.Drawing.Icon]::ExtractAssociatedIcon($iconFile)
            if ($brandIcon) { $mark.Image = $brandIcon.ToBitmap(); $brandIcon.Dispose() }
        } catch { Write-LauncherLog "Could not load packaged app icon for startup window: $($_.Exception.Message)" }
    }
    $form.Controls.Add($mark)

    $name = New-Object System.Windows.Forms.Label
    $name.Text = 'Beta Browser'
    $name.TextAlign = [System.Drawing.ContentAlignment]::MiddleCenter
    $name.Font = New-Object System.Drawing.Font('Segoe UI', 14, [System.Drawing.FontStyle]::Bold)
    $name.ForeColor = [System.Drawing.Color]::FromArgb(240, 243, 249)
    $name.Location = New-Object System.Drawing.Point(20, 96)
    $name.Size = New-Object System.Drawing.Size(380, 28)
    $form.Controls.Add($name)

    $script:statusLabel = New-Object System.Windows.Forms.Label
    $script:statusLabel.Text = 'Preparing your browser...'
    $script:statusLabel.TextAlign = [System.Drawing.ContentAlignment]::MiddleCenter
    $script:statusLabel.Font = New-Object System.Drawing.Font('Segoe UI', 9)
    $script:statusLabel.ForeColor = [System.Drawing.Color]::FromArgb(173, 184, 203)
    $script:statusLabel.Location = New-Object System.Drawing.Point(20, 130)
    $script:statusLabel.Size = New-Object System.Drawing.Size(380, 24)
    $form.Controls.Add($script:statusLabel)

    $progress = New-Object System.Windows.Forms.ProgressBar
    $progress.Style = [System.Windows.Forms.ProgressBarStyle]::Marquee
    $progress.MarqueeAnimationSpeed = 24
    $progress.Location = New-Object System.Drawing.Point(106, 166)
    $progress.Size = New-Object System.Drawing.Size(208, 5)
    $form.Controls.Add($progress)

    $hint = New-Object System.Windows.Forms.Label
    $hint.Text = 'Setup stays visible until ready. Controls unlock after 30 seconds.'
    $hint.TextAlign = [System.Drawing.ContentAlignment]::MiddleCenter
    $hint.Font = New-Object System.Drawing.Font('Segoe UI', 8)
    $hint.ForeColor = [System.Drawing.Color]::FromArgb(126, 139, 159)
    $hint.Location = New-Object System.Drawing.Point(12, 188)
    $hint.Size = New-Object System.Drawing.Size(396, 22)
    $form.Controls.Add($hint)

    $script:loaderRestartButton = New-Object System.Windows.Forms.Button
    $script:loaderRestartButton.Text = 'Restart'
    $script:loaderRestartButton.Font = New-Object System.Drawing.Font('Segoe UI', 9, [System.Drawing.FontStyle]::Bold)
    $script:loaderRestartButton.FlatStyle = [System.Windows.Forms.FlatStyle]::Flat
    $script:loaderRestartButton.FlatAppearance.BorderSize = 0
    $script:loaderRestartButton.BackColor = [System.Drawing.Color]::FromArgb(83, 105, 157)
    $script:loaderRestartButton.ForeColor = [System.Drawing.Color]::White
    $script:loaderRestartButton.Location = New-Object System.Drawing.Point(196, 224)
    $script:loaderRestartButton.Size = New-Object System.Drawing.Size(94, 34)
    $script:loaderRestartButton.Visible = $false
    $script:loaderRestartButton.add_Click({ $script:loaderAction = 'restart'; if ($script:statusLabel) { $script:statusLabel.Text = 'Restarting setup safely...' } })
    $form.Controls.Add($script:loaderRestartButton)

    $script:loaderCloseButton = New-Object System.Windows.Forms.Button
    $script:loaderCloseButton.Text = 'Close'
    $script:loaderCloseButton.Font = New-Object System.Drawing.Font('Segoe UI', 9)
    $script:loaderCloseButton.FlatStyle = [System.Windows.Forms.FlatStyle]::Flat
    $script:loaderCloseButton.FlatAppearance.BorderColor = [System.Drawing.Color]::FromArgb(70, 80, 99)
    $script:loaderCloseButton.BackColor = [System.Drawing.Color]::FromArgb(37, 45, 59)
    $script:loaderCloseButton.ForeColor = [System.Drawing.Color]::FromArgb(230, 235, 243)
    $script:loaderCloseButton.Location = New-Object System.Drawing.Point(300, 224)
    $script:loaderCloseButton.Size = New-Object System.Drawing.Size(94, 34)
    $script:loaderCloseButton.Visible = $false
    $script:loaderCloseButton.add_Click({ $script:loaderAction = 'close'; if ($script:statusLabel) { $script:statusLabel.Text = 'Stopping setup safely...' } })
    $form.Controls.Add($script:loaderCloseButton)

    $script:loaderTimer = New-Object System.Windows.Forms.Timer
    $script:loaderTimer.Interval = 30000
    $script:loaderTimer.add_Tick({
        if ($script:loader -and -not $script:loader.IsDisposed) {
            $script:loaderRestartButton.Visible = $true
            $script:loaderCloseButton.Visible = $true
            if ($script:statusLabel) { $script:statusLabel.Text = 'Setup is taking longer than expected. You can restart or close safely.' }
            $script:loader.Refresh()
            Write-LauncherLog 'Setup has exceeded 30 seconds; Restart and Close controls are now available.'
        }
        $script:loaderTimer.Stop()
    })

    $form.Show()
    $form.Refresh()
    $script:loaderTimer.Start()
    [System.Windows.Forms.Application]::DoEvents()
}

function Show-FailureDialog([string]$message, [string]$details = '') {
    Close-Loader
    $script:failureChoice = 'close'
    $dialog = New-Object System.Windows.Forms.Form
    $script:failureForm = $dialog
    $dialog.Text = 'Beta Browser - Setup needs attention'
    $dialog.FormBorderStyle = [System.Windows.Forms.FormBorderStyle]::FixedDialog
    $dialog.ClientSize = New-Object System.Drawing.Size(650, 430)
    $dialog.StartPosition = [System.Windows.Forms.FormStartPosition]::CenterScreen
    $dialog.MaximizeBox = $false
    $dialog.MinimizeBox = $false
    $dialog.ShowInTaskbar = $true
    $dialog.TopMost = $true
    $dialog.BackColor = [System.Drawing.Color]::FromArgb(19, 23, 33)
    $iconFile = Join-Path $projectRoot 'app-icons\beta.ico'
    if (Test-Path -LiteralPath $iconFile) { try { $dialog.Icon = [System.Drawing.Icon]::ExtractAssociatedIcon($iconFile) } catch { } }

    $heading = New-Object System.Windows.Forms.Label
    $heading.Text = 'Beta Browser could not finish starting'
    $heading.Font = New-Object System.Drawing.Font('Segoe UI', 15, [System.Drawing.FontStyle]::Bold)
    $heading.ForeColor = [System.Drawing.Color]::FromArgb(244, 246, 250)
    $heading.Location = New-Object System.Drawing.Point(24, 20)
    $heading.Size = New-Object System.Drawing.Size(600, 36)
    $dialog.Controls.Add($heading)

    $summary = New-Object System.Windows.Forms.Label
    $summary.Text = $message
    $summary.Font = New-Object System.Drawing.Font('Segoe UI', 9)
    $summary.ForeColor = [System.Drawing.Color]::FromArgb(197, 205, 219)
    $summary.Location = New-Object System.Drawing.Point(26, 62)
    $summary.Size = New-Object System.Drawing.Size(596, 58)
    $dialog.Controls.Add($summary)

    $logBox = New-Object System.Windows.Forms.TextBox
    $logBox.Multiline = $true
    $logBox.ReadOnly = $true
    $logBox.WordWrap = $true
    $logBox.ScrollBars = [System.Windows.Forms.ScrollBars]::Vertical
    $logBox.BorderStyle = [System.Windows.Forms.BorderStyle]::FixedSingle
    $logBox.BackColor = [System.Drawing.Color]::FromArgb(27, 33, 45)
    $logBox.ForeColor = [System.Drawing.Color]::FromArgb(194, 204, 220)
    $logBox.Font = New-Object System.Drawing.Font('Consolas', 8.5)
    $logBox.Location = New-Object System.Drawing.Point(26, 128)
    $logBox.Size = New-Object System.Drawing.Size(596, 218)
    $logBody = ''
    if ($details) { $logBody += $details.Trim() + "`r`n`r`n" }
    $logBody += "Launcher log: $logFile`r`nLogs folder: $logRoot"
    $logBox.Text = $logBody
    $dialog.Controls.Add($logBox)

    $footer = New-Object System.Windows.Forms.Label
    $footer.Text = 'Restart retries setup. Close exits Beta Browser.'
    $footer.Font = New-Object System.Drawing.Font('Segoe UI', 8.5)
    $footer.ForeColor = [System.Drawing.Color]::FromArgb(137, 149, 169)
    $footer.Location = New-Object System.Drawing.Point(26, 356)
    $footer.Size = New-Object System.Drawing.Size(360, 28)
    $dialog.Controls.Add($footer)

    $restartButton = New-Object System.Windows.Forms.Button
    $restartButton.Text = 'Restart'
    $restartButton.Font = New-Object System.Drawing.Font('Segoe UI', 9, [System.Drawing.FontStyle]::Bold)
    $restartButton.FlatStyle = [System.Windows.Forms.FlatStyle]::Flat
    $restartButton.FlatAppearance.BorderSize = 0
    $restartButton.BackColor = [System.Drawing.Color]::FromArgb(83, 105, 157)
    $restartButton.ForeColor = [System.Drawing.Color]::White
    $restartButton.Location = New-Object System.Drawing.Point(408, 365)
    $restartButton.Size = New-Object System.Drawing.Size(100, 38)
    $restartButton.add_Click({ $script:failureChoice = 'restart'; $script:failureForm.Close() })
    $dialog.Controls.Add($restartButton)

    $closeButton = New-Object System.Windows.Forms.Button
    $closeButton.Text = 'Close'
    $closeButton.Font = New-Object System.Drawing.Font('Segoe UI', 9)
    $closeButton.FlatStyle = [System.Windows.Forms.FlatStyle]::Flat
    $closeButton.FlatAppearance.BorderColor = [System.Drawing.Color]::FromArgb(70, 80, 99)
    $closeButton.BackColor = [System.Drawing.Color]::FromArgb(37, 45, 59)
    $closeButton.ForeColor = [System.Drawing.Color]::FromArgb(230, 235, 243)
    $closeButton.Location = New-Object System.Drawing.Point(520, 365)
    $closeButton.Size = New-Object System.Drawing.Size(100, 38)
    $closeButton.add_Click({ $script:failureChoice = 'close'; $script:failureForm.Close() })
    $dialog.Controls.Add($closeButton)
    $dialog.AcceptButton = $restartButton
    $dialog.CancelButton = $closeButton
    $dialog.add_FormClosing({ if ($script:failureChoice -ne 'restart') { $script:failureChoice = 'close' } })
    [void]$dialog.ShowDialog()
    $choice = $script:failureChoice
    $dialog.Dispose()
    $script:failureForm = $null
    return $choice
}

function Stop-WithMessage([string]$message, [string]$details = '') {
    Write-LauncherLog "ERROR: $message"
    $choice = Show-FailureDialog $message $details
    if ($choice -eq 'restart') {
        Write-LauncherLog 'User selected Restart. Releasing lock and relaunching with a clean Electron runtime repair.'
        Release-LauncherLock
        $powershellPath = Join-Path $env:SystemRoot 'System32\WindowsPowerShell\v1.0\powershell.exe'
        $argLine = '-NoLogo -NoProfile -STA -ExecutionPolicy Bypass -WindowStyle Hidden -File "{0}" -Retry' -f (Join-Path $PSScriptRoot 'run-browser.ps1')
        try { Start-Process -FilePath $powershellPath -ArgumentList $argLine -WindowStyle Hidden | Out-Null }
        catch { [System.Windows.Forms.MessageBox]::Show("Could not restart Beta Browser:`r`n$($_.Exception.Message)", 'Beta Browser', 'OK', 'Error') | Out-Null }
        exit 0
    }
    Write-LauncherLog 'User selected Close in the setup error window.'
    exit 1
}

function Invoke-LoggedNodeProcess([string]$arguments, [string]$outPath, [string]$errPath, [string]$statusText, [int]$timeoutSeconds) {
    $info = New-Object System.Diagnostics.ProcessStartInfo
    $info.FileName = $script:nodeExe
    $info.Arguments = $arguments
    $info.WorkingDirectory = $projectRoot
    $info.UseShellExecute = $false
    $info.CreateNoWindow = $true
    $info.RedirectStandardOutput = $true
    $info.RedirectStandardError = $true
    $process = New-Object System.Diagnostics.Process
    $process.StartInfo = $info
    if (-not $process.Start()) { throw 'Windows could not start the Node.js setup process.' }
    $script:activeSetupProcess = $process
    $stdoutTask = $process.StandardOutput.ReadToEndAsync()
    $stderrTask = $process.StandardError.ReadToEndAsync()
    $startedAt = Get-Date
    $timedOut = $false
    while (-not $process.WaitForExit(250)) {
        [System.Windows.Forms.Application]::DoEvents()
        $elapsed = (Get-Date) - $startedAt
        Set-Status ("{0}  -  {1:mm\:ss}" -f $statusText, $elapsed)
        if ($elapsed.TotalSeconds -ge $timeoutSeconds) {
            $timedOut = $true
            Write-LauncherLog "$statusText exceeded its $timeoutSeconds second limit. Stopping the setup process tree."
            try { & taskkill.exe /PID $process.Id /T /F | Out-Null } catch { }
            if (-not $process.WaitForExit(5000)) {
                try { $process.Kill() } catch { }
                if (-not $process.WaitForExit(5000)) { throw 'The setup process did not stop after the timeout. Close this window and use Task Manager to end only the named Beta Browser setup process.' }
            }
            break
        }
    }
    Invoke-LoaderAction
    $stdout = $stdoutTask.GetAwaiter().GetResult()
    $stderr = $stderrTask.GetAwaiter().GetResult()
    [System.IO.File]::WriteAllText($outPath, $stdout, [System.Text.Encoding]::UTF8)
    [System.IO.File]::WriteAllText($errPath, $stderr, [System.Text.Encoding]::UTF8)
    $exitCode = if ($timedOut) { 124 } else { $process.ExitCode }
    $process.Dispose()
    $script:activeSetupProcess = $null
    return [pscustomobject]@{ ExitCode = $exitCode; Output = ($stdout + "`r`n" + $stderr); TimedOut = $timedOut }
}

try {
    Add-Type -AssemblyName System.Windows.Forms
    Add-Type -AssemblyName System.Drawing
    $script:mutex = [System.Threading.Mutex]::new($false, $mutexName)
    try { $script:mutexAcquired = $script:mutex.WaitOne(0) }
    catch [System.Threading.AbandonedMutexException] { $script:mutexAcquired = $true; Write-LauncherLog 'Recovered an abandoned launcher lock.' }
    if (-not $script:mutexAcquired) {
        [System.Windows.Forms.MessageBox]::Show('Beta Browser is already starting or open. Check the taskbar for its window.', 'Beta Browser', [System.Windows.Forms.MessageBoxButtons]::OK, [System.Windows.Forms.MessageBoxIcon]::Information) | Out-Null
        exit 0
    }

    Show-StartupLoader
    Set-Location -LiteralPath $projectRoot
    Write-LauncherLog "Starting Beta Browser 0.8.0 from $projectRoot"
    if ($Retry) { Write-LauncherLog 'This is a user-requested setup retry.' }

    foreach ($requiredPath in @('package.json', 'electron\main.js', 'scripts\ensure-electron.js')) {
        if (-not (Test-Path -LiteralPath (Join-Path $projectRoot $requiredPath))) {
            Stop-WithMessage "The project file is missing: $requiredPath. Extract the complete BetaBrowser folder again."
        }
    }

    Set-Status 'Checking Node.js and npm...'
    $node = Get-Command 'node.exe' -ErrorAction SilentlyContinue
    $npm = Get-Command 'npm.cmd' -ErrorAction SilentlyContinue
    if (-not $node -or -not $npm) {
        Stop-WithMessage 'Node.js and npm are required for this source build. Install Node.js 22.12 or newer, then open Beta Browser again.'
    }
    $script:nodeExe = $node.Source
    $nodeVersionText = (& $script:nodeExe --version 2>&1 | Out-String).Trim()
    if ($nodeVersionText -notmatch '^v?(\d+)\.(\d+)\.(\d+)') {
        Stop-WithMessage "Could not read the Node.js version. Detected: $nodeVersionText"
    }
    $major = [int]$Matches[1]; $minor = [int]$Matches[2]
    if (($major -lt 22) -or ($major -eq 22 -and $minor -lt 12)) {
        Stop-WithMessage "Beta Browser needs Node.js 22.12 or newer. Detected: $nodeVersionText"
    }
    Write-LauncherLog "Detected Node.js $nodeVersionText"
    $npmVersionText = (& $npm.Source --version 2>&1 | Out-String).Trim()
    if ($npmVersionText -notmatch '^(\d+)\.(\d+)\.(\d+)') {
        Stop-WithMessage "Could not read the npm version. Detected: $npmVersionText"
    }
    if ([int]$Matches[1] -lt 10) {
        Stop-WithMessage "Beta Browser needs npm 10 or newer. Detected: $npmVersionText"
    }
    Write-LauncherLog "Detected npm $npmVersionText"
    # The published desktop build is Windows x64; keep Electron's runtime
    # download aligned even if the user's Node installation is ARM64.
    $env:npm_config_arch = 'x64'
    Write-LauncherLog 'Target Electron runtime architecture: x64'

    $nodeHome = Split-Path -Parent $script:nodeExe
    $npmCli = Join-Path $nodeHome 'node_modules\npm\bin\npm-cli.js'
    if (-not (Test-Path -LiteralPath $npmCli)) {
        Stop-WithMessage 'Node.js was found, but npm-cli.js is missing. Reinstall Node.js with the npm option enabled.'
    }

    $electronRoot = Join-Path $projectRoot 'node_modules\electron'
    $electronExe = Join-Path $electronRoot 'dist\electron.exe'
    $updaterFolder = Join-Path $projectRoot 'node_modules\electron-updater'
    $npmOut = Join-Path $logRoot "npm-install-$stamp-$PID.out.log"
    $npmErr = Join-Path $logRoot "npm-install-$stamp-$PID.err.log"
    $ensureOut = Join-Path $logRoot "electron-runtime-$stamp-$PID.out.log"
    $ensureErr = Join-Path $logRoot "electron-runtime-$stamp-$PID.err.log"

    $installedElectronVersion = ''
    $installedPackageJson = Join-Path $electronRoot 'package.json'
    if (Test-Path -LiteralPath $installedPackageJson) {
        try { $installedElectronVersion = (Get-Content -LiteralPath $installedPackageJson -Raw | ConvertFrom-Json).version } catch { $installedElectronVersion = '' }
    }
    $expectedElectronVersion = ''
    try { $expectedElectronVersion = (Get-Content -LiteralPath (Join-Path $projectRoot 'package.json') -Raw | ConvertFrom-Json).devDependencies.electron } catch { }
    $dependencyCheckScript = Join-Path $projectRoot 'scripts\verify-dependencies.js'
    $depCheckOut = Join-Path $logRoot "dependency-check-$stamp-$PID.out.log"
    $depCheckErr = Join-Path $logRoot "dependency-check-$stamp-$PID.err.log"
    $dependencyCheck = Invoke-LoggedNodeProcess ('"' + $dependencyCheckScript + '" --runtime') $depCheckOut $depCheckErr 'Checking browser packages' 25
    $dependenciesReady = ($dependencyCheck.ExitCode -eq 0) -and (Test-Path -LiteralPath $installedPackageJson) -and ($installedElectronVersion -eq $expectedElectronVersion)

    if (-not $dependenciesReady) {
        Write-LauncherLog 'The project dependency tree is missing or damaged. A clean project-only reinstall will be performed.'
        if ($dependencyCheck.Output) { Write-LauncherLog ($dependencyCheck.Output.Trim()) }
        $nodeModulesFolder = Join-Path $projectRoot 'node_modules'
        if (Test-Path -LiteralPath $nodeModulesFolder) {
            try {
                Remove-Item -LiteralPath $nodeModulesFolder -Recurse -Force -ErrorAction Stop
                Write-LauncherLog 'Removed the incomplete project node_modules folder. Browser user data and saved sessions were not touched.'
            } catch {
                Stop-WithMessage "Could not remove the incomplete project dependency folder: $($_.Exception.Message). Close any Node.js processes using this project and run the launcher again."
            }
        }

        Set-Status 'Installing browser packages...'
        Write-LauncherLog 'Installing npm dependencies with lifecycle scripts disabled; Electron runtime will be prepared separately.'
        $npmArgs = '"' + $npmCli + '" install --include=dev --include=optional --ignore-scripts --no-audit --no-fund --no-progress --fetch-retries=1 --fetch-timeout=180000'
        $installResult = Invoke-LoggedNodeProcess $npmArgs $npmOut $npmErr 'Installing browser packages' 240
        if ($installResult.ExitCode -ne 0) {
            $details = $installResult.Output
            if ($details.Length -gt 6000) { $details = $details.Substring($details.Length - 6000) }
            Stop-WithMessage "Package installation failed (exit code $($installResult.ExitCode)). Check the network connection and npm log, then press Restart to retry." $details
        }

        $dependencyCheck = Invoke-LoggedNodeProcess ('"' + $dependencyCheckScript + '" --runtime') $depCheckOut $depCheckErr 'Verifying browser packages' 25
        if ($dependencyCheck.ExitCode -ne 0) {
            Write-LauncherLog 'Dependency validation failed after install. Retrying once after clearing only the npm cache and project node_modules.'
            if (Test-Path -LiteralPath $nodeModulesFolder) { Remove-Item -LiteralPath $nodeModulesFolder -Recurse -Force -ErrorAction Stop }
            $cacheArgs = '"' + $npmCli + '" cache clean --force'
            $cacheResult = Invoke-LoggedNodeProcess $cacheArgs (Join-Path $logRoot "npm-cache-clean-$stamp-$PID.out.log") (Join-Path $logRoot "npm-cache-clean-$stamp-$PID.err.log") 'Repairing package cache' 90
            if ($cacheResult.ExitCode -ne 0) { Write-LauncherLog "npm cache cleanup reported exit code $($cacheResult.ExitCode); continuing with a clean package folder." }
            $installResult = Invoke-LoggedNodeProcess $npmArgs $npmOut $npmErr 'Reinstalling browser packages' 240
            if ($installResult.ExitCode -ne 0) {
                $details = $installResult.Output
                if ($details.Length -gt 6000) { $details = $details.Substring($details.Length - 6000) }
                Stop-WithMessage "The clean dependency reinstall failed (exit code $($installResult.ExitCode)). Check the npm logs and network connection." $details
            }
            $dependencyCheck = Invoke-LoggedNodeProcess ('"' + $dependencyCheckScript + '" --runtime') $depCheckOut $depCheckErr 'Verifying repaired packages' 25
            if ($dependencyCheck.ExitCode -ne 0) {
                $details = $dependencyCheck.Output
                if ($details.Length -gt 6000) { $details = $details.Substring($details.Length - 6000) }
                Stop-WithMessage 'The npm packages are still incomplete after one clean reinstall. The browser has not started; your saved browser profile remains untouched.' $details
            }
        }
        Write-LauncherLog 'Dependency integrity check passed after installation/repair.'
    } else {
        Write-LauncherLog 'The complete npm dependency tree passed integrity checks; skipping npm install.'
    }

    if ($Retry) {
        Set-Status 'Preparing a clean Chromium download...'
        $runtimeFolder = Join-Path $electronRoot 'dist'
        if (Test-Path -LiteralPath $runtimeFolder) {
            try { Remove-Item -LiteralPath $runtimeFolder -Recurse -Force -ErrorAction Stop; Write-LauncherLog 'Removed the incomplete Electron dist folder before retry.' }
            catch { Write-LauncherLog "Could not remove the old runtime folder: $($_.Exception.Message)" }
        }
    }

    Set-Status 'Checking Chromium runtime...'
    $ensureArgs = '"' + (Join-Path $projectRoot 'scripts\ensure-electron.js') + '"'
    if ($Retry) { $ensureArgs += ' --force' }
    $ensureResult = Invoke-LoggedNodeProcess $ensureArgs $ensureOut $ensureErr 'Verifying Chromium runtime' 220
    if ($ensureResult.ExitCode -ne 0) {
        $details = $ensureResult.Output
        if ($details.Length -gt 6000) { $details = $details.Substring($details.Length - 6000) }
        Stop-WithMessage "Beta Browser could not prepare Chromium (exit code $($ensureResult.ExitCode)). The setup window was stopped safely; no repeated install loop will run. Press Restart to retry once, or Close to exit." $details
    }

    $dist = Join-Path $electronRoot 'dist'
    $runtimeFiles = @(
        (Join-Path $dist 'electron.exe'),
        (Join-Path $dist 'electron_wer.dll'),
        (Join-Path $dist 'd3dcompiler_47.dll'),
        (Join-Path $dist 'dxcompiler.dll'),
        (Join-Path $dist 'ffmpeg.dll'),
        (Join-Path $dist 'icudtl.dat'),
        (Join-Path $dist 'resources.pak'),
        (Join-Path $dist 'v8_context_snapshot.bin'),
        (Join-Path $dist 'snapshot_blob.bin'),
        (Join-Path $dist 'vk_swiftshader.dll'),
        (Join-Path $dist 'vk_swiftshader_icd.json'),
        (Join-Path $dist 'vulkan-1.dll'),
        (Join-Path $dist 'chrome_100_percent.pak'),
        (Join-Path $dist 'chrome_200_percent.pak'),
        (Join-Path $dist 'resources\default_app.asar'),
        (Join-Path $dist 'locales\en-US.pak')
    )
    $missing = @($runtimeFiles | Where-Object { -not (Test-Path -LiteralPath $_) })
    if ($missing.Count -gt 0) {
        Stop-WithMessage 'The Chromium package downloaded, but its runtime files are incomplete. Press Restart to try a fresh download, or Close to exit.' ($missing -join "`r`n")
    }
    if (-not (Test-Path -LiteralPath $updaterFolder)) {
        Stop-WithMessage 'The update component is missing after package installation. Press Restart to repair the packages, or Close to exit.'
    }

    Set-Status 'Opening Beta Browser...'
    Write-LauncherLog 'Starting Electron. Startup progress is shown inside the actual Beta Browser window (maximum 10 seconds).'
    $electronOut = Join-Path $logRoot "electron-$stamp-$PID.out.log"
    $electronErr = Join-Path $logRoot "electron-$stamp-$PID.err.log"
    $electron = Start-Process -FilePath $electronExe -ArgumentList @('.') -WorkingDirectory $projectRoot -PassThru -WindowStyle Normal -RedirectStandardOutput $electronOut -RedirectStandardError $electronErr
    $script:activeElectronProcess = $electron

    $watch = [Diagnostics.Stopwatch]::StartNew()
    $hasWindow = $false
    while ($watch.Elapsed.TotalSeconds -lt 35) {
        [System.Windows.Forms.Application]::DoEvents()
        $electron.Refresh()
        if ($electron.HasExited) { break }
        if ($electron.MainWindowHandle -ne [IntPtr]::Zero) { $hasWindow = $true; break }
        Set-Status ("Opening Beta Browser...  -  {0:mm\:ss}" -f $watch.Elapsed)
        Start-Sleep -Milliseconds 150
    }
    $watch.Stop()
    if ($electron.HasExited) {
        if ($electron.ExitCode -eq 0) {
            Write-LauncherLog 'A running Beta Browser instance accepted this launch.'
            Close-Loader
            exit 0
        }
        $details = ''
        if (Test-Path -LiteralPath $electronErr) { $details = (Get-Content $electronErr -Tail 30 -ErrorAction SilentlyContinue | Out-String) }
        if (-not $details -and (Test-Path -LiteralPath $electronOut)) { $details = (Get-Content $electronOut -Tail 30 -ErrorAction SilentlyContinue | Out-String) }
        Stop-WithMessage "Beta Browser closed while starting (exit code $($electron.ExitCode)). Press Restart to retry, or Close to exit." $details
    }
    if (-not $hasWindow) {
        Write-LauncherLog 'Electron remained alive but did not expose a startup window. Stopping only the process started by this launcher before recovery.'
        try { & taskkill.exe /PID $electron.Id /T /F | Out-Null } catch { try { $electron.Kill() } catch { } }
        $details = Get-Content $electronErr -Tail 30 -ErrorAction SilentlyContinue | Out-String
        Stop-WithMessage 'Beta Browser did not show its startup window within 35 seconds. The stuck process started by this launcher was stopped. Press Restart to try again, or Close to exit.' $details
    }

    Write-LauncherLog "Electron startup window detected (PID $($electron.Id))."
    $script:activeElectronProcess = $null
    Close-Loader
}
catch {
    $exceptionText = $_.Exception.ToString()
    Write-LauncherLog "Unhandled launcher exception: $exceptionText"
    try { Stop-WithMessage 'Beta Browser encountered an unexpected setup error. Press Restart to try again, or Close to exit.' $exceptionText }
    catch { try { [System.Windows.Forms.MessageBox]::Show("Beta Browser could not start:`r`n$($_.Exception.Message)`r`n`r`nLog: $logFile", 'Beta Browser', 'OK', 'Error') | Out-Null } catch { } }
}
finally {
    Close-Loader
    Release-LauncherLock
    if ($script:mutex) { try { $script:mutex.Dispose() } catch { } }
}

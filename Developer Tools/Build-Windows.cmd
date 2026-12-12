@echo off
setlocal
cd /d "%~dp0.."
title Beta Browser - Windows Build
where node >nul 2>nul || (echo Node.js 22.12 or newer is required.& pause & exit /b 1)
echo Installing project packages...
npm install --include=dev --include=optional --ignore-scripts --no-audit --no-fund
if errorlevel 1 (echo Package installation failed.& pause & exit /b 1)
echo Preparing the bundled Chromium runtime...
node scripts\ensure-electron.js
if errorlevel 1 (echo Runtime setup failed. Use BetaBrowser.vbs to open the recovery window.& pause & exit /b 1)
echo Checking source...
npm test
if errorlevel 1 (pause & exit /b 1)
echo Building the Windows installer...
npm run dist:win
if errorlevel 1 (pause & exit /b 1)
echo.
echo Build complete. See the release folder.
pause

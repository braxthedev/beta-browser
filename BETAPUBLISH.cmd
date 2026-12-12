@echo off
setlocal
cd /d "%~dp0"
if not exist "%~dp0package.json" (
  echo ERROR: package.json is not beside BETAPUBLISH.cmd. Extract and open the complete BetaBrowser folder.
  pause
  exit /b 1
)
title Beta Browser 0.8.0 - Publish and Install
powershell.exe -NoLogo -NoProfile -ExecutionPolicy Bypass -File "%~dp0scripts\publishing\publish-release.ps1"
if errorlevel 1 (
  echo.
  echo Beta Browser publishing did not finish. Read the error above.
  pause
  exit /b 1
)
echo.
echo Beta Browser 0.8.0 publishing process finished.
pause

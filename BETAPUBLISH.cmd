@echo off
setlocal
cd /d "%~dp0"
set "PROJECT_ROOT=%~dp0"
if not exist "%PROJECT_ROOT%package.json" if exist "%PROJECT_ROOT%BetaBrowser\package.json" set "PROJECT_ROOT=%PROJECT_ROOT%BetaBrowser\"
if not exist "%PROJECT_ROOT%package.json" (
  echo ERROR: Could not find package.json. Extract the complete ZIP, then run BETAPUBLISH.cmd from the BetaBrowser project folder.
  pause
  exit /b 1
)
title Beta Browser 0.8.5 - Publish and Install
powershell.exe -NoLogo -NoProfile -ExecutionPolicy Bypass -File "%PROJECT_ROOT%scripts\publishing\publish-release.ps1"
if errorlevel 1 (
  echo.
  echo Beta Browser publishing did not finish. Read the error above.
  pause
  exit /b 1
)
echo.
echo Beta Browser 0.8.5 publishing process finished.
pause

@echo off
setlocal
set "PROJECT_ROOT=%~dp0"
if not exist "%PROJECT_ROOT%package.json" if exist "%PROJECT_ROOT%Veyro\package.json" set "PROJECT_ROOT=%PROJECT_ROOT%Veyro\"
if not exist "%PROJECT_ROOT%package.json" (
  echo ERROR: Could not find package.json. Extract the complete Veyro project folder, then run VEYROPUBLISH.cmd from it.
  pause
  exit /b 1
)
title Veyro - Publish and Install
powershell.exe -NoLogo -NoProfile -ExecutionPolicy Bypass -File "%PROJECT_ROOT%scripts\publishing\publish-release.ps1"
set "RESULT=%ERRORLEVEL%"
if not "%RESULT%"=="0" (
  echo.
  echo Veyro publishing failed with exit code %RESULT%.
  pause
  exit /b %RESULT%
)
echo.
echo Veyro publishing process finished.
pause
exit /b 0

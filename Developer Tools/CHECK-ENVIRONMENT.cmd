@echo off
setlocal
cd /d "%~dp0.."
title Beta Browser - Environment Check
where node || echo Node.js not found.
node --version 2>nul
where npm || echo npm not found.
npm --version 2>nul
if exist node_modules\electron\dist\electron.exe (echo Electron executable found.) else (echo Electron runtime is not installed yet.)
if exist node_modules\electron\dist\resources.pak (echo Chromium resources found.) else (echo Chromium resources are missing.)
echo Logs: %%LOCALAPPDATA%%\Beta Browser\Logs
pause

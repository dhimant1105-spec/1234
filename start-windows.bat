@echo off
title PF Automation - keep this window open while working
cd /d "%~dp0"
node -e "const [a,b]=process.versions.node.split('.').map(Number);process.exit(a>22||(a===22&&b>=13)?0:1)" 2>nul
if errorlevel 1 (
  echo Node.js 22.13 or newer is needed. Install it once from https://nodejs.org and then double-click this file again.
  pause
  exit /b 1
)
rem Only this computer can open the site.
set HOST=127.0.0.1
start "" /min cmd /c "timeout /t 3 >nul & start http://127.0.0.1:3000"
echo Working on http://127.0.0.1:3000  -  close this window to stop.
node server.js
echo.
echo The website has stopped. If it was already open in another window, use that one.
pause

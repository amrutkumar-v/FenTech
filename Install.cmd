@echo off
title Finance Management System - installation
cd /d "%~dp0"
node -e "process.exit(Number(process.versions.node.split('.')[0]) >= 24 ? 0 : 1)" 2>nul
if errorlevel 1 (
  echo Node.js 24 or newer is needed. Install the LTS version from https://nodejs.org and run this file again.
  goto end
)
echo Step 1 of 3: preparing the program. This can take a few minutes.
call npm ci --legacy-peer-deps --no-fund --no-audit
if errorlevel 1 goto failed
call npm run build
if errorlevel 1 goto failed
if not exist .env.local (
  copy .env.example .env.local >nul
  echo.
  echo Step 2 of 3: backup settings. Fill in the backup folders and the passphrase, and save.
  start "" notepad .env.local
  echo Press a key here AFTER you have saved the file.
  pause >nul
)
echo.
echo Step 3 of 3: the two users.
call npm run -s setup
if errorlevel 1 goto failed
echo.
echo Ready. Open Start.cmd to use the system.
goto end
:failed
echo.
echo The installation did not finish. The reason is shown above. You can run this file again.
:end
pause

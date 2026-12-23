@echo off
title Finance Management System - keep this window open
cd /d "%~dp0"
if not exist dist\index.html (
  echo Please run Install.cmd first.
  pause
  exit /b 1
)
echo Keep this window open while you work. To stop, press Ctrl+C or close it.
start "" /min cmd /c "ping -n 4 127.0.0.1 >nul & start http://localhost:8790"
node server/main.ts
echo.
echo The system has stopped.
pause

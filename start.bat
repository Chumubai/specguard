@echo off
chcp 65001 >nul
cd /d "%~dp0"

where node >nul 2>nul
if errorlevel 1 (
  echo [ERROR] Node.js not found. Install Node 20+ from https://nodejs.org
  pause
  exit /b 1
)

node scripts\launch.mjs %*
set EXITCODE=%errorlevel%

if not "%EXITCODE%"=="0" (
  echo.
  echo Startup failed with exit code %EXITCODE%. Capture the errors above.
  pause
)

exit /b %EXITCODE%

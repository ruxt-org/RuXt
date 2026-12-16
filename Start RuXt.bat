@echo off
setlocal EnableExtensions
cd /d "%~dp0"

set "PROJECT_DIR="
if exist "%~dp0server.js" (
  set "PROJECT_DIR=%~dp0"
) else if exist "%~dp0ruxt-project-path.txt" (
  set /p PROJECT_DIR=<"%~dp0ruxt-project-path.txt"
)
if not defined PROJECT_DIR set "PROJECT_DIR=%~dp0.."

if not exist "%PROJECT_DIR%\server.js" (
  echo RuXt project folder not found.
  echo Keep the RuXt folder together, then run this file again.
  pause
  exit /b 1
)

if exist "%PROJECT_DIR%\..\.node\node.exe" set "PATH=%PROJECT_DIR%\..\.node;%PATH%"
where node >nul 2>&1
if errorlevel 1 (
  echo Node.js 20 or newer is required. Install it from https://nodejs.org then double-click this file again.
  pause
  exit /b 1
)

cd /d "%PROJECT_DIR%"
node scripts\start-local.cjs
if errorlevel 1 (
  echo RuXt did not start. See data\ruxt-bridge.log in the RuXt folder.
  pause
  exit /b 1
)

node -e "fetch('http://127.0.0.1:54321/open-control-center',{method:'POST'}).catch(()=>{})" >nul 2>&1
start "" "http://127.0.0.1:12345/"
exit /b 0

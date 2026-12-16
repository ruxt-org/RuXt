@echo off
setlocal EnableExtensions
rem RuXt repair (Windows). Reinstalls RuXt's parts and starts it again. Your agents and data are kept.
rem Works from inside the RuXt folder, or from Downloads: it asks where RuXt is.
set "HERE=%~dp0"
set "ROOT="
for %%D in ("%HERE%." "%HERE%.." "%HERE%..\.." "%USERPROFILE%\RuXt\workspace" "%USERPROFILE%\RuXt" "%USERPROFILE%\Documents\RuXt" "%USERPROFILE%\Desktop\RuXt") do (
  if not defined ROOT if exist "%%~D\server.js" if exist "%%~D\scripts" set "ROOT=%%~fD"
)
echo RuXt repair
echo ===========
if not defined ROOT (
  echo Paste the full path of your RuXt folder ^(the one with server.js^), then press Enter:
  set /p "ROOT="
)
if not defined ROOT set "ROOT=."
set "ROOT=%ROOT:"=%"
if not exist "%ROOT%\server.js" (
  echo.
  echo That folder has no server.js, so RuXt's files are missing.
  echo Reinstall: download "RuXt app files (ZIP)" from the RuXt recovery page,
  echo unzip it, and copy your old data, agents and outputs folders into the new RuXt folder.
  pause
  exit /b 1
)
if exist "%ROOT%\..\.node\node.exe" set "PATH=%ROOT%\..\.node;%PATH%"
where node >nul 2>&1
if errorlevel 1 (
  echo Node.js 20+ is required. Opening nodejs.org - install it, then run this again.
  start "" "https://nodejs.org"
  pause
  exit /b 1
)
cd /d "%ROOT%"
echo RuXt folder: %ROOT%
echo 1/3 Stopping RuXt...
for %%F in (data\ruxt-bridge.pid data\ruxt-keeper.pid) do (
  if exist "%%F" (
    for /f %%i in (%%F) do taskkill /PID %%i /T /F >nul 2>&1
    del /f /q "%%F" >nul 2>&1
  )
)
for %%F in (data agents outputs logs) do if not exist "%%F" mkdir "%%F"
echo 2/3 Reinstalling RuXt's parts (needs internet)...
if exist node_modules rmdir /s /q node_modules
call npm install --no-fund --no-audit
if errorlevel 1 (
  echo Reinstall failed. See the message above; the install guide's Troubleshooting section explains common causes.
  pause
  exit /b 1
)
echo 3/3 Starting RuXt...
node scripts\start-local.cjs
if errorlevel 1 (
  echo RuXt did not start. Read data\ruxt-bridge.log and data\ruxt-keeper.log for the reason.
  pause
  exit /b 1
)
echo.
echo RuXt is running: http://127.0.0.1:12345
start "" "http://127.0.0.1:12345/"
pause

@echo off
setlocal EnableExtensions
cd /d "%~dp0.."
set "PROJECT_DIR=%cd%"

set "DEST=%RUXT_LAUNCHER_DIR%"
if defined DEST goto have_dest

set "DEST=%USERPROFILE%\Desktop\RuXt"
mkdir "%DEST%" >nul 2>&1
if exist "%DEST%" goto have_dest

set "DEST=%USERPROFILE%\Documents\RuXt"
mkdir "%DEST%" >nul 2>&1
if exist "%DEST%" goto have_dest

set "DEST=%PROJECT_DIR%\Open RuXt"
mkdir "%DEST%" >nul 2>&1

:have_dest
mkdir "%DEST%" >nul 2>&1
copy /Y "%PROJECT_DIR%\launcher\index.html" "%DEST%\Open RuXt.html" >nul
copy /Y "%PROJECT_DIR%\launcher\index.html" "%DEST%\index.html" >nul
copy /Y "%PROJECT_DIR%\launcher\center.css" "%DEST%\center.css" >nul 2>&1
copy /Y "%PROJECT_DIR%\launcher\center.js" "%DEST%\center.js" >nul 2>&1
copy /Y "%PROJECT_DIR%\launcher\catalog.js" "%DEST%\catalog.js" >nul 2>&1
copy /Y "%PROJECT_DIR%\launcher\recovery.js" "%DEST%\recovery.js" >nul 2>&1
copy /Y "%PROJECT_DIR%\launcher\offline-recovery.html" "%DEST%\offline-recovery.html" >nul 2>&1
copy /Y "%PROJECT_DIR%\launcher\Start RuXt.bat" "%DEST%\Start RuXt.bat" >nul
copy /Y "%PROJECT_DIR%\launcher\Start RuXt.command" "%DEST%\Start RuXt.command" >nul 2>&1
copy /Y "%PROJECT_DIR%\launcher\manifest.webmanifest" "%DEST%\manifest.webmanifest" >nul 2>&1
copy /Y "%PROJECT_DIR%\launcher\sw.js" "%DEST%\sw.js" >nul 2>&1
copy /Y "%PROJECT_DIR%\launcher\icon-192.png" "%DEST%\icon-192.png" >nul 2>&1
copy /Y "%PROJECT_DIR%\launcher\icon-512.png" "%DEST%\icon-512.png" >nul 2>&1
copy /Y "%PROJECT_DIR%\launcher\ruxt-logo.png" "%DEST%\ruxt-logo.png" >nul 2>&1
> "%DEST%\ruxt-project-path.txt" echo %PROJECT_DIR%

echo RuXt door installed at: %DEST%
echo   Prefer Chrome/Edge app: http://127.0.0.1:17432/  then Install app
echo   Start RuXt.bat for first-time start
echo   Connect tools uses Codex/Cursor CLI - apps stay closed
echo.
pause

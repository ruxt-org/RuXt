@echo off
cd /d "%~dp0.."
for %%F in (data\ruxt-bridge.pid data\ruxt-keeper.pid) do (
  if exist "%%F" (
    for /f %%i in (%%F) do taskkill /PID %%i /T /F >nul 2>&1
    del /f /q "%%F" >nul 2>&1
  )
)
echo RuXt stopped.

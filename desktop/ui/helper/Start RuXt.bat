@echo off
set "ROOT=%USERPROFILE%\RuXt\workspace"
set "PY=%USERPROFILE%\RuXt\.venv\Scripts\python.exe"
if not exist "%PY%" set "PY=py"
cd /d "%ROOT%"
"%PY%" -u "%ROOT%\helper\ruxt_helper.py"

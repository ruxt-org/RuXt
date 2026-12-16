@echo off
rem Windows: show the RuXt icon on .ruxt agent packages and open them in RuXt. Add --remove to undo.
chcp 65001 >nul
node "%~dp0register-file-type.cjs" %*
pause

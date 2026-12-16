@echo off
rem Double-click to remove RuXt from this PC. It asks before removing anything,
rem and offers to save a backup of your agents, chats and files to Downloads first.
setlocal EnableExtensions DisableDelayedExpansion
chcp 65001 >nul
title Uninstall RuXt
set "SCRIPT=%~dp0..\scripts\ruxt-windows.cjs"
if not exist "%SCRIPT%" set "SCRIPT=%~dp0ruxt-workspace\scripts\ruxt-windows.cjs"
if not exist "%SCRIPT%" set "SCRIPT=%~dp0scripts\ruxt-windows.cjs"
if not exist "%SCRIPT%" goto missing
rem RuXt's own Node.js: in the unzipped folder, or in the installed RuXt folder. Otherwise the one on this PC.
set "NODE=%~dp0ruxt-node\node.exe"
if not exist "%NODE%" set "NODE=%~dp0..\..\.node\node.exe"
if not exist "%NODE%" set "NODE=%ProgramFiles%\nodejs\node.exe"
if not exist "%NODE%" set "NODE=node"
rem Run a copy: the RuXt folder, and this file with it, is about to be deleted.
copy /y "%SCRIPT%" "%TEMP%\ruxt-uninstall.cjs" >nul
for %%I in ("%SCRIPT%") do set "RUXT_BACKUP_TOOL=%%~dpI..\helper\ruxt_helper.py"
rem "/quiet" is for Windows and winget: it asks nothing and always saves a backup to Downloads first.
if /i "%~1"=="/quiet" (set "RUXT_UNINSTALL_YES=1" & set "RUXT_UNINSTALL_BACKUP=") else set "RUXT_PAUSE=1"
cd /d "%TEMP%" & "%NODE%" "%TEMP%\ruxt-uninstall.cjs" uninstall & del /q "%TEMP%\ruxt-old-node-*.exe" >nul 2>nul & exit /b

:missing
echo The uninstall program is missing from this RuXt folder.
echo Download the RuXt ZIP again from https://agent.ruxt.org and run Install RuXt. Then run this file again.
pause
exit /b 1

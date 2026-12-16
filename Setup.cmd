@echo off
setlocal
cd /d "%~dp0"
set "repair="
if /i "%~1"=="--repair" set "repair=-Repair"
powershell.exe -NoProfile -ExecutionPolicy RemoteSigned -File "%~dp0scripts\offline.ps1" %repair%
if errorlevel 1 (
  if not defined VT_BATCH pause
  exit /b 1
)
exit /b 0

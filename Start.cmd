@echo off
setlocal
title VTSuite - Offline
cd /d "%~dp0"
if not exist ".runtime\build.ok" (
  call "%~dp0Setup.cmd"
  if errorlevel 1 exit /b 1
)
powershell.exe -NoProfile -ExecutionPolicy RemoteSigned -File "%~dp0scripts\start.ps1" %*
if errorlevel 1 (
  if not defined VT_BATCH pause
  exit /b 1
)

@echo off
setlocal
cd /d "%~dp0"
set "TMP=%CD%\.runtime\temp"
set "TEMP=%TMP%"
".runtime\tools\node_modules\node-win-x64\bin\node.exe" --test "src/**/tests/*.test.mjs"
if errorlevel 1 exit /b 1

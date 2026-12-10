@echo off
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0Open interface in Chrome.ps1"
if errorlevel 1 (
  echo Could not open Premiere CEP remote debugging in Chrome.
  pause
  exit /b 1
)

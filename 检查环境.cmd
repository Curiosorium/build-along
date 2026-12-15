@echo off
chcp 65001 >nul
cd /d "%~dp0"
if exist "%~dp0runtime\node.exe" (
  "%~dp0runtime\node.exe" codex-doctor.mjs
) else (
  node codex-doctor.mjs
)
pause

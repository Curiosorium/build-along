@echo off
chcp 65001 >nul
cd /d "%~dp0"
if exist "%~dp0runtime\node.exe" (
  "%~dp0runtime\node.exe" stop-workbench.mjs
) else (
  node stop-workbench.mjs
)
pause

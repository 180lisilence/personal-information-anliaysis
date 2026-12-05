@echo off
chcp 65001 >nul
cd /d "%~dp0"
set "PY=python"
if defined PYTHON_EXE set "PY=%PYTHON_EXE%"
"%PY%" crawl.py %*
echo.
pause

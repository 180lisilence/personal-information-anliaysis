@echo off
rem ============================================================
rem  Web Crawler - GUI launcher
rem  NOTE: keep this file PURE ASCII. cmd.exe parses .bat with
rem  the OEM codepage, so non-ASCII bytes here break the script.
rem  All Chinese messages are shown by gui.py via dialogs.
rem ============================================================
setlocal
cd /d "%~dp0"

rem --- pick a Python that has tkinter (the GUI needs it) ---
rem  resolution: PYTHON_EXE/PYTHONW_EXE env -> py launcher -> PATH python.
set "PYEXE="
if defined PYTHON_EXE set "PYEXE=%PYTHON_EXE%"
set "PYW="
if defined PYTHONW_EXE set "PYW=%PYTHONW_EXE%"
if not defined PYEXE (
  where py >nul 2>&1 && (set "PYEXE=py -3" & set "PYW=pyw -3")
)
if not defined PYEXE (
  set "PYEXE=python"
  set "PYW=pythonw"
)
if not defined PYW set "PYW=%PYEXE%"

rem --- sanity check: tkinter ---
"%PYEXE%" -c "import tkinter" >nul 2>&1
if errorlevel 1 (
  echo.
  echo [ERROR] This Python has no tkinter module: %PYEXE%
  echo Please edit run_gui.bat and set PYEXE to a Python with tkinter.
  echo.
  pause
  exit /b 1
)

rem --- sanity check: dependencies ---
"%PYEXE%" -c "import requests, bs4" >nul 2>&1
if errorlevel 1 (
  echo [INFO] Installing dependencies, please wait ...
  "%PYEXE%" -m pip install requests beautifulsoup4 lxml -i https://mirrors.aliyun.com/pypi/simple/ --trusted-host mirrors.aliyun.com
)

rem --- launch the GUI without a console window ---
start "" "%PYW%" gui.py

rem --- if pythonw died instantly, rerun in console mode to show the error ---
rem  use absolute System32 paths: bare "timeout" / "find" can be shadowed
rem  by Git-for-Windows unix tools sitting earlier in PATH.
"%SystemRoot%\System32\timeout.exe" /t 3 /nobreak >nul 2>&1
tasklist /fi "IMAGENAME eq pythonw.exe" 2>nul | "%SystemRoot%\System32\findstr.exe" /i /c:"pythonw.exe" >nul
if errorlevel 1 (
  echo.
  echo [WARN] The panel did not start. Showing the error below:
  echo.
  "%PYEXE%" gui.py
  echo.
  pause
)

exit /b 0

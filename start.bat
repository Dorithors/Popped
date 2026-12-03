@echo off
setlocal
cd /d "%~dp0"
title Popped

rem ---- find Python (the "py" launcher first: it avoids the Microsoft Store shortcut) ----
set "PY="
py -3 -c "import sys" >nul 2>nul && set "PY=py -3"
if not defined PY python -c "import sys" >nul 2>nul && set "PY=python"
if not defined PY goto nopython

if exist ".venv\Scripts\pythonw.exe" goto run

echo Setting up Popped for the first time. This takes a minute...
%PY% -m venv .venv
if errorlevel 1 goto failed
".venv\Scripts\python.exe" -m pip install --disable-pip-version-check -q --upgrade pip
".venv\Scripts\python.exe" -m pip install --disable-pip-version-check -q requests howlongtobeatpy orjson
if errorlevel 1 goto failed
".venv\Scripts\python.exe" -m pip install --disable-pip-version-check -q pywebview
if errorlevel 1 echo Note: the app-window part didn't install, so Popped will open in your browser instead.
echo Done.

:run
rem orjson (faster saving and loading of big libraries) is optional: add it to older setups once
if not exist ".venv\orjson.done" (
  ".venv\Scripts\python.exe" -c "import orjson" >nul 2>nul || ".venv\Scripts\python.exe" -m pip install --disable-pip-version-check -q orjson >nul 2>nul
  type nul > ".venv\orjson.done"
)
start "" ".venv\Scripts\pythonw.exe" popped.py %*
exit /b 0

:nopython
echo.
echo Python isn't installed (or isn't on PATH).
echo  1. Install it from https://www.python.org/downloads/
echo  2. In the installer, tick "Add python.exe to PATH"
echo  3. Double-click start.bat again
echo.
pause
exit /b 1

:failed
echo.
echo Setup failed. Check your internet connection and run start.bat again.
rmdir /s /q .venv 2>nul
pause
exit /b 1

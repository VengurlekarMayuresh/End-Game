@echo off
title HireSense AI Launcher
set "ROOT=%~dp0"

echo Starting all 4 HireSense AI services from:
echo %ROOT%
echo.

start "Backend API (Port 5000)" /D "%ROOT%backend" cmd /k "npm run dev"
start "Frontend UI (Port 5173)" /D "%ROOT%frontend" cmd /k "npm run dev"
start "Interview Module (Port 3000)" /D "%ROOT%interview-module" cmd /k "npm start"

if exist "%ROOT%proctoring\venv\Scripts\python.exe" (
    start "Proctoring Companion (Port 8765)" /D "%ROOT%proctoring" cmd /k "venv\Scripts\python.exe session_monitor_pro.py --server"
) else (
    start "Proctoring Companion (Port 8765)" /D "%ROOT%proctoring" cmd /k "python session_monitor_pro.py --server"
)

echo All 4 terminals launched.
pause
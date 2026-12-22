@echo off
title HireSense AI Launcher
set "ROOT=%~dp0"

echo Starting all 4 HireSense AI services...
echo.

start "Backend API (Port 5000)" cmd /k "cd /d "%ROOT%backend" && npm run dev"
start "Frontend UI (Port 5173)" cmd /k "cd /d "%ROOT%frontend" && npm run dev"
start "Interview Module (Port 3000)" cmd /k "cd /d "%ROOT%interview-module" && npm start"

if exist "%ROOT%proctoring\venv\Scripts\python.exe" (
    start "Proctoring Companion (Port 8765)" cmd /k "cd /d "%ROOT%proctoring" && venv\Scripts\python.exe session_monitor_pro.py --server"
) else (
    start "Proctoring Companion (Port 8765)" cmd /k "cd /d "%ROOT%proctoring" && python session_monitor_pro.py --server"
)

echo All 4 terminals launched.
timeout /t 3 /nobreak >nul

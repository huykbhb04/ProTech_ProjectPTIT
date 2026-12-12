@echo off
chcp 65001 >nul
setlocal
cd /d "%~dp0.."
if not exist "%~dp0..\.venv\Scripts\python.exe" (
    echo [ERROR] Missing ai_service\.venv\Scripts\python.exe
    exit /b 1
)
"%~dp0..\.venv\Scripts\python.exe" -m uvicorn app.general_ai.main:app --host 0.0.0.0 --port 8000
endlocal

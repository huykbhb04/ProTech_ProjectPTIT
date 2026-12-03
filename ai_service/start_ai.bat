@echo off
chcp 65001 >nul
echo Starting Smart PropTech AI Service...
cd /d "%~dp0"
if exist "%~dp0.venv\Scripts\python.exe" (
    "%~dp0.venv\Scripts\python.exe" api\price_api.py
) else (
    echo [ERROR] Khong tim thay moi truong Python V6 tai "%~dp0.venv\Scripts\python.exe".
    echo Vui long kiem tra lai thu muc ai_service\.venv\
    exit /b 1
)
pause

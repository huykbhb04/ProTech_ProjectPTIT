@echo off
echo ========================================
echo  Khoi dong du an ProTech
echo ========================================

echo [1/3] Khoi dong Backend (port 3000)...
start "Backend :3000" cmd /k "cd /d D:\DA\ProTech_ProjectPTIT-hieu\server && npm run dev"

timeout /t 3 /nobreak >nul

echo [2/3] Khoi dong Frontend (port 5173)...
start "Frontend :5173" cmd /k "cd /d D:\DA\ProTech_ProjectPTIT-hieu\client && npm run dev"

timeout /t 3 /nobreak >nul

echo [3/3] Khoi dong AI Service (port 8001)...
start "AI Service :8001" cmd /k "cd /d D:\DA\ProTech_ProjectPTIT-hieu\ai_service && D:\DevTools\Python\python.exe price_api.py"

echo.
echo ========================================
echo  Tat ca services dang chay!
echo  Truy cap: http://localhost:5173
echo ========================================
pause

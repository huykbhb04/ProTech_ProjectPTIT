@echo off
chcp 65001 >nul
title Smart PropTech Launcher

echo ========================================================
echo        KHOI DONG DU AN SMART PROPTECH
echo ========================================================
echo.

if exist "D:\xampp\mysql\bin\mysqld.exe" (
    echo [1/4] Khoi dong MySQL XAMPP...
    start "MySQL XAMPP" /min "D:\xampp\mysql_start.bat"
)

echo [2/4] Khoi dong Backend Server (Port 3000)...
start "PropTech Backend (Port 3000)" /D "D:\DA\ProTech_ProjectPTIT-hieu\server" cmd /k npm run dev

echo [3/4] Khoi dong AI Service (Port 8001)...
if exist "D:\DevTools\Python\python.exe" (
    start "PropTech AI Service (Port 8001)" /D "D:\DA\ProTech_ProjectPTIT-hieu\ai_service" cmd /k "D:\DevTools\Python\python.exe" price_api.py
) else (
    start "PropTech AI Service (Port 8001)" /D "D:\DA\ProTech_ProjectPTIT-hieu\ai_service" cmd /k python price_api.py
)

echo [4/4] Khoi dong Frontend Client (Port 5173)...
start "PropTech Frontend (Port 5173)" /D "D:\DA\ProTech_ProjectPTIT-hieu\client" cmd /k npm run dev

echo.
echo ========================================================
echo   Tat ca cac dich vu dang duoc khoi dong!
echo   - Frontend:   http://localhost:5173
echo   - Backend:    http://localhost:3000
echo   - AI Service: http://localhost:8001/docs
echo ========================================================
echo.
echo Dang mo trinh duyet http://localhost:5173 ...
ping 127.0.0.1 -n 4 >nul
start http://localhost:5173

Write-Host "========================================================" -ForegroundColor Cyan
Write-Host "       KHOI DONG DU AN SMART PROPTECH                  " -ForegroundColor Cyan
Write-Host "========================================================" -ForegroundColor Cyan

# 1. Khoi dong MySQL XAMPP
if (Test-Path "D:\xampp\mysql\bin\mysqld.exe") {
    Write-Host "[1/4] Dang khoi dong MySQL XAMPP..." -ForegroundColor Yellow
    Start-Process -FilePath "cmd.exe" -ArgumentList "/c D:\xampp\mysql_start.bat" -WindowStyle Minimized
}

# 2. Khoi dong Backend Server (Port 3000)
Write-Host "[2/4] Dang khoi dong Backend Server (Port 3000)..." -ForegroundColor Yellow
Start-Process -FilePath "cmd.exe" -ArgumentList "/k npm run dev" -WorkingDirectory "D:\DA\ProTech_ProjectPTIT-hieu\server"

# 3. Khoi dong AI Service (Port 8001)
Write-Host "[3/4] Dang khoi dong AI Service (Port 8001)..." -ForegroundColor Yellow
if (Test-Path "D:\DevTools\Python\python.exe") {
    Start-Process -FilePath "cmd.exe" -ArgumentList "/k D:\DevTools\Python\python.exe price_api.py" -WorkingDirectory "D:\DA\ProTech_ProjectPTIT-hieu\ai_service"
} else {
    Start-Process -FilePath "cmd.exe" -ArgumentList "/k python price_api.py" -WorkingDirectory "D:\DA\ProTech_ProjectPTIT-hieu\ai_service"
}

# 4. Khoi dong Frontend Client (Port 5173)
Write-Host "[4/4] Dang khoi dong Frontend Client (Port 5173)..." -ForegroundColor Yellow
Start-Process -FilePath "cmd.exe" -ArgumentList "/k npm run dev" -WorkingDirectory "D:\DA\ProTech_ProjectPTIT-hieu\client"

Write-Host "========================================================" -ForegroundColor Green
Write-Host "  Tat ca dich vu da duoc bat!" -ForegroundColor Green
Write-Host "  - Frontend:   http://localhost:5173" -ForegroundColor Green
Write-Host "  - Backend:    http://localhost:3000" -ForegroundColor Green
Write-Host "  - AI Service: http://localhost:8001/docs" -ForegroundColor Green
Write-Host "========================================================" -ForegroundColor Green

Start-Sleep -Seconds 3
Start-Process "http://localhost:5173"

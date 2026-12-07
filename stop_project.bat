@echo off
chcp 65001 >nul
title Smart PropTech - Tat he thong

echo Dang tat cac tien trinh Node.js va Python cua project...
taskkill /F /IM node.exe >nul 2>&1
taskkill /F /IM python.exe >nul 2>&1

if exist "D:\xampp\mysql_stop.bat" (
    echo Dang tat MySQL XAMPP...
    call "D:\xampp\mysql_stop.bat" >nul 2>&1
)

echo Da tat toan bo cac dich vu thanh cong!
ping 127.0.0.1 -n 3 >nul

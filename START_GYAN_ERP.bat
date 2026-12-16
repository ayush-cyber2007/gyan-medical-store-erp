@echo off
title GYAN MEDICAL STORE ERP - Server
echo ==================================================
echo   GYAN MEDICAL STORE ERP (Nanakmatta, Uttarakhand)
echo   Starting Central Store Server...
echo ==================================================
cd /d "%~dp0"
start "" /B cmd /c "timeout /t 3 >nul && start msedge --app=http://localhost:4000 || start http://localhost:4000"
npm start
pause

@echo off
rem Lance Jarvis en dev (Vite + Electron). Double-clic ou "dev.cmd" depuis un terminal.
cd /d "%~dp0"
if not exist node_modules call npm install || goto :err
call npm run dev || goto :err
exit /b 0

:err
echo.
echo Echec du lancement de Jarvis.
pause
exit /b 1

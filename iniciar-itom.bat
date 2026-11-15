@echo off
rem Compila las pantallas, abre ITOM en el navegador y arranca el servidor.
cd /d "%~dp0frontend"
call npm run build
if errorlevel 1 (
  echo No se pudo compilar el frontend.
  pause
  exit /b 1
)
cd /d "%~dp0backend"
start "" "http://127.0.0.1:3000"
call npm start
pause

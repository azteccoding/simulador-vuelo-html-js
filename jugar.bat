@echo off
setlocal
rem ============================================================
rem  Cielos de Mexico - abre el juego en el navegador
rem  Si tienes Python, lo sirve en http://localhost:8080 (lo mas fiable);
rem  si no, abre index.html directo.
rem ============================================================
cd /d "%~dp0"
set "DIR=dist\cielos-de-mexico"
if not exist "%DIR%\index.html" set "DIR=."

where python >nul 2>nul
if %errorlevel%==0 (
  echo Sirviendo el juego en http://localhost:8080  ^(cierra esta ventana para detenerlo^)
  start "" "http://localhost:8080/index.html"
  python -m http.server 8080 --bind 127.0.0.1 --directory "%DIR%"
) else (
  start "" "%DIR%\index.html"
)
endlocal

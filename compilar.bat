@echo off
setlocal
rem ============================================================
rem  Cielos de Mexico - arma la version jugable
rem  Copia solo lo que el juego necesita a dist\cielos-de-mexico
rem  y hace dist\cielos-de-mexico.zip (para Netlify o compartir).
rem  Uso: doble clic, o "compilar.bat jugar" para abrirlo al final.
rem ============================================================
cd /d "%~dp0"
set "DST=dist\cielos-de-mexico"

for %%F in (index.html three.min.js sky.js fisica.js arte.js arte2.js hilux.js manual.html) do (
  if not exist "%%F" (
    echo FALTA %%F : no se puede armar el juego.
    pause
    exit /b 1
  )
)
if not exist "terreno\" (
  echo FALTA la carpeta terreno : no se puede armar el juego.
  pause
  exit /b 1
)

echo Limpiando %DST% ...
if exist "%DST%" rmdir /s /q "%DST%"
mkdir "%DST%\terreno"

echo Copiando archivos del juego ...
for %%F in (index.html three.min.js sky.js fisica.js arte.js arte2.js hilux.js manual.html) do copy /y "%%F" "%DST%\" >nul
copy /y "terreno\*.js" "%DST%\terreno\" >nul

echo Revisando sintaxis (solo si tienes Node.js) ...
where node >nul 2>nul && (
  for %%F in (fisica.js sky.js) do node --check "%%F" || (echo ERROR de sintaxis en %%F & pause & exit /b 1)
)

echo Haciendo el zip ...
if exist "dist\cielos-de-mexico.zip" del /q "dist\cielos-de-mexico.zip"
powershell -NoProfile -Command "Compress-Archive -Path '%DST%\*' -DestinationPath 'dist\cielos-de-mexico.zip' -Force"

echo.
echo Listo: %DST%\index.html  y  dist\cielos-de-mexico.zip
if /i "%~1"=="jugar" call jugar.bat
endlocal

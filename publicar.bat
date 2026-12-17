@echo off
chcp 65001 >nul
cd /d "%~dp0"
echo.
echo  Publicando GDA en https://reporte2026-bab62.web.app
echo  (la primera vez se abre el navegador para entrar con tu cuenta de Google)
echo.
where node >nul 2>nul
if errorlevel 1 (
  echo  Falta Node.js. Instalalo desde https://nodejs.org ^(version LTS^) y vuelve a abrir este archivo.
  pause
  exit /b 1
)
echo  Preparando la version para publicar...
call npm install --no-save --no-audit --no-fund esbuild@0.24.2 >nul
call node construir.mjs
if errorlevel 1 (
  echo  No se pudo preparar la version. Revisa el mensaje de arriba.
  pause
  exit /b 1
)
call npx -y firebase-tools@latest login
call npx -y firebase-tools@latest deploy --only hosting,firestore:rules --project reporte2026-bab62
echo.
echo  Listo. Si no hubo errores, la app ya esta actualizada.
pause

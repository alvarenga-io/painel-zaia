@echo off
setlocal
REM Precisa de suporte a HTTP Range (python -m http.server NAO serve).
cd /d "%~dp0.."

where http-server >nul 2>&1
if errorlevel 1 (
  echo [ERRO] http-server global nao encontrado. Instale com: npm install -g http-server
  exit /b 1
)

REM Inicia o servidor minimizado em segundo plano para nao bloquear o chamador
start "Quiosque HTTP Server" /min cmd /c "http-server . -p 8080 -a 127.0.0.1 -c-1 --silent"
exit /b 0


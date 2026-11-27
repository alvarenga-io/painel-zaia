@echo off
setlocal EnableDelayedExpansion

set "URL=http://127.0.0.1:8080"
set "CHECK_URL=%URL%/manifest.json"
for %%I in ("%~dp0..") do set "ROOT_DIR=%%~fI"

REM Detecta se foi aberto por duplo clique no Explorer (sem encadeamento &&)
set "INTERACTIVE=0"
set "CMD_CHK=!cmdcmdline:"=!"
if /i not "!CMD_CHK:%~nx0=!"=="!CMD_CHK!" (
  if "!CMD_CHK:&=!"=="!CMD_CHK!" set "INTERACTIVE=1"
)

REM Verifica se o servidor ja esta respondendo para evitar instancia duplicada
curl.exe -4 -sf --max-time 2 "%CHECK_URL%" >nul 2>&1
if not errorlevel 1 (
  echo [OK] Servidor ja esta em execucao em %URL%.
  exit /b 0
)

REM Precisa de suporte a HTTP Range (python -m http.server NAO serve).
where http-server >nul 2>&1
if errorlevel 1 (
  echo [ERRO] http-server global nao encontrado. Instale com: npm install -g http-server
  if "!INTERACTIVE!"=="1" pause
  exit /b 1
)

echo [INFO] Iniciando servidor HTTP em %URL% (pasta: %ROOT_DIR%)...
REM Inicia o servidor minimizado em segundo plano para nao bloquear o chamador
start "Quiosque HTTP Server" /min /D "%ROOT_DIR%" cmd /k "http-server . -p 8080 -a 127.0.0.1 -c-1"
echo [OK] Servidor iniciado na janela minimizada "Quiosque HTTP Server".
exit /b 0

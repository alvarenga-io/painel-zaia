@echo off
setlocal EnableDelayedExpansion

set "URL=http://127.0.0.1:8080"
set "CHECK_URL=%URL%/manifest.json"
set "PROFILE_DIR=%LOCALAPPDATA%\QuiosqueChromeProfile"
set "MAX_TRIES=60"
set "TRIES=0"

REM Detecta se foi aberto por duplo clique no Explorer (sem encadeamento &&)
set "INTERACTIVE=0"
set "CMD_CHK=!cmdcmdline:"=!"
if /i not "!CMD_CHK:%~nx0=!"=="!CMD_CHK!" (
  if "!CMD_CHK:&=!"=="!CMD_CHK!" set "INTERACTIVE=1"
)

echo [INFO] Verificando servidor em %URL%...
curl.exe -4 -sf --max-time 2 "%CHECK_URL%" >nul 2>&1
if errorlevel 1 (
  echo [INFO] Servidor nao esta ativo. Iniciando scripts\serve.bat...
  call "%~dp0serve.bat"
  if errorlevel 1 (
    echo [ERRO] Falha ao iniciar o servidor local.
    if "!INTERACTIVE!"=="1" pause
    exit /b 1
  )
)

:wait_server
curl.exe -4 -sf --max-time 2 "%CHECK_URL%" >nul 2>&1
if not errorlevel 1 goto server_ready

set /a TRIES+=1
if !TRIES! GEQ %MAX_TRIES% (
  echo [ERRO] Servidor nao respondeu em %CHECK_URL% apos %MAX_TRIES% tentativas.
  if "!INTERACTIVE!"=="1" pause
  exit /b 1
)
echo [INFO] Aguardando servidor em %URL%... (!TRIES!/%MAX_TRIES%)
ping -n 2 127.0.0.1 >nul
goto wait_server

:server_ready
echo [OK] Servidor pronto em %URL%.
set "BROWSER="
if exist "%ProgramFiles%\Google\Chrome\Application\chrome.exe" set "BROWSER=%ProgramFiles%\Google\Chrome\Application\chrome.exe"
if not defined BROWSER if exist "%ProgramFiles(x86)%\Google\Chrome\Application\chrome.exe" set "BROWSER=%ProgramFiles(x86)%\Google\Chrome\Application\chrome.exe"
if not defined BROWSER if exist "%LOCALAPPDATA%\Google\Chrome\Application\chrome.exe" set "BROWSER=%LOCALAPPDATA%\Google\Chrome\Application\chrome.exe"
if not defined BROWSER if exist "%ProgramFiles(x86)%\Microsoft\Edge\Application\msedge.exe" set "BROWSER=%ProgramFiles(x86)%\Microsoft\Edge\Application\msedge.exe"
if not defined BROWSER if exist "%ProgramFiles%\Microsoft\Edge\Application\msedge.exe" set "BROWSER=%ProgramFiles%\Microsoft\Edge\Application\msedge.exe"

if not defined BROWSER (
  echo [ERRO] Google Chrome ou Microsoft Edge nao encontrado.
  if "!INTERACTIVE!"=="1" pause
  exit /b 1
)

echo [INFO] Abrindo navegador em modo quiosque: %BROWSER%
start "" "%BROWSER%" ^
  --kiosk ^
  --noerrdialogs ^
  --disable-infobars ^
  --no-first-run ^
  --autoplay-policy=no-user-gesture-required ^
  --force-device-scale-factor=1 ^
  --overscroll-history-navigation=0 ^
  --disable-pinch ^
  --disable-features=Translate,TouchpadOverscrollHistoryNavigation ^
  --check-for-update-interval=31536000 ^
  --user-data-dir="%PROFILE_DIR%" ^
  "%URL%"

exit /b 0

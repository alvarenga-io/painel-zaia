@echo off
setlocal EnableDelayedExpansion

set "URL=http://localhost:8080"
set "CHECK_URL=%URL%/manifest.json"
set "PROFILE_DIR=%LOCALAPPDATA%\QuiosqueChromeProfile"
set "MAX_TRIES=60"
set "TRIES=0"

:wait_server
curl.exe -sf "%CHECK_URL%" >nul 2>&1
if not errorlevel 1 goto server_ready

set /a TRIES+=1
if !TRIES! GEQ %MAX_TRIES% (
  echo [ERRO] Servidor nao respondeu em %CHECK_URL% apos %MAX_TRIES%s.
  exit /b 1
)
ping -n 2 127.0.0.1 >nul
goto wait_server

:server_ready
set "BROWSER="
if exist "%ProgramFiles%\Google\Chrome\Application\chrome.exe" set "BROWSER=%ProgramFiles%\Google\Chrome\Application\chrome.exe"
if not defined BROWSER if exist "%ProgramFiles(x86)%\Google\Chrome\Application\chrome.exe" set "BROWSER=%ProgramFiles(x86)%\Google\Chrome\Application\chrome.exe"
if not defined BROWSER if exist "%LOCALAPPDATA%\Google\Chrome\Application\chrome.exe" set "BROWSER=%LOCALAPPDATA%\Google\Chrome\Application\chrome.exe"
if not defined BROWSER if exist "%ProgramFiles(x86)%\Microsoft\Edge\Application\msedge.exe" set "BROWSER=%ProgramFiles(x86)%\Microsoft\Edge\Application\msedge.exe"
if not defined BROWSER if exist "%ProgramFiles%\Microsoft\Edge\Application\msedge.exe" set "BROWSER=%ProgramFiles%\Microsoft\Edge\Application\msedge.exe"

if not defined BROWSER (
  echo [ERRO] Google Chrome ou Microsoft Edge nao encontrado.
  exit /b 1
)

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


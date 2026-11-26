#!/usr/bin/env bash
# Espera o servidor subir e abre o Chromium em kiosk.
until curl -sf http://localhost:8080/manifest.json >/dev/null; do sleep 1; done
exec chromium-browser \
  --kiosk --noerrdialogs --disable-infobars --no-first-run \
  --autoplay-policy=no-user-gesture-required \
  --force-device-scale-factor=1 \
  --overscroll-history-navigation=0 --disable-pinch \
  --disable-features=Translate,TouchpadOverscrollHistoryNavigation \
  --check-for-update-interval=31536000 \
  http://localhost:8080


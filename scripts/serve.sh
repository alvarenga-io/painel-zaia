#!/usr/bin/env bash
# Precisa de suporte a HTTP Range (python -m http.server NÃO serve).
cd "$(dirname "$0")/.."
exec npx --yes http-server . -p 8080 -a 127.0.0.1 -c-1 --silent


#!/usr/bin/env bash
# Normaliza vídeos do Flow para 1080x1920, H.264 baseline-friendly p/ Raspberry Pi 3B.
# Uso:            ./scripts/normalize-videos.sh
# Plano B (Pi):   RES=720x1280 ./scripts/normalize-videos.sh
set -euo pipefail

RES="${RES:-1080x1920}"; W="${RES%x*}"; H="${RES#*x}"
SRC="assets/source"; OUT="assets/video"
FPS=30
mkdir -p "$OUT"

resolve_src() {
  for cand in "$SRC/$1.raw.mp4" "$SRC/${1}_raw.mp4" "$SRC/$1.mp4"; do
    if [[ -f "$cand" ]]; then echo "$cand"; return 0; fi
  done
  echo "Arquivo bruto não encontrado para '$1' em $SRC" >&2
  return 1
}

IDLE_SRC="$(resolve_src idle)"
CHEER_SRC="$(resolve_src cheering)"

VF="scale=${W}:${H}:force_original_aspect_ratio=increase,crop=${W}:${H},setsar=1,fps=${FPS}"
V_OPTS=(-c:v libx264 -profile:v high -level 4.0 -pix_fmt yuv420p
        -preset slow -crf 24 -maxrate 3500k -bufsize 7000k
        -g 30 -keyint_min 30 -sc_threshold 0 -movflags +faststart)

# idle: sem áudio, ~8 s, loop
ffmpeg -y -i "$IDLE_SRC" -vf "$VF" "${V_OPTS[@]}" -an -t 8 "$OUT/idle.mp4"

# cheering: com áudio, exatamente 5.0 s (= manifest.timing.shuffleMs)
ffmpeg -y -i "$CHEER_SRC" -vf "$VF" "${V_OPTS[@]}" \
       -c:a aac -b:a 128k -ar 44100 -ac 2 -af "loudnorm=I=-16:TP=-1.5:LRA=11,apad" \
       -t 5 "$OUT/cheering.mp4"

echo "--- Verificação ---"
for f in idle cheering; do
  ffprobe -v error -select_streams v:0 \
    -show_entries stream=width,height,codec_name,r_frame_rate,duration \
    -of default=nw=1 "$OUT/$f.mp4"
  ls -lh "$OUT/$f.mp4" | awk '{print "tamanho:", $5}'
done
echo "Meta: idle <= 8 MB, cheering <= 6 MB, 1080x1920 H.264."


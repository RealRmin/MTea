#!/usr/bin/env bash
# One-command setup for MTEA Bot. Works on Linux, macOS and Git Bash.
set -e
cd "$(dirname "$0")"

if ! command -v node >/dev/null 2>&1; then
  echo "[!] Node.js is not installed. Install Node.js 18 or newer, then run this again."
  exit 1
fi

MAJOR="$(node -p "process.versions.node.split('.')[0]")"
if [ "$MAJOR" -lt 18 ]; then
  echo "[!] Node.js $MAJOR is too old. Install Node.js 18 or newer."
  exit 1
fi
echo "[ok] Node.js $(node -v)"

mkdir -p music data music/downloads

echo "[..] installing packages"
npm install --no-audit --no-fund

if [ -f .env ]; then
  echo "[ok] .env already exists, not changed"
else
  cp .env.example .env
  echo "[ok] .env created from .env.example"
fi

if command -v yt-dlp >/dev/null 2>&1; then
  echo "[ok] yt-dlp found: online search and links work"
else
  echo "[!] yt-dlp not found. Local songs still work. To install: sudo apt install yt-dlp"
fi

if command -v ffmpeg >/dev/null 2>&1; then
  echo "[ok] ffmpeg found"
else
  echo "[!] ffmpeg not found. Downloads cannot be converted to mp3. To install: sudo apt install ffmpeg"
fi

echo "[..] checking the code"
npm run check

echo ""
echo "Next steps:"
echo "  1. Open .env. Every part is optional: Telegram, TeamSpeak, panel."
echo "     For Telegram: TELEGRAM_BOT_TOKEN from @BotFather."
echo "     For TeamSpeak: TS3_HOST, TS3_QUERY_USER, TS3_QUERY_PASSWORD."
echo "  2. Put your songs in the music/ folder."
echo "  3. Start with: npm start"
echo "  4. Open the panel: http://127.0.0.1:8080 and press the test button."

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

mkdir -p music data

echo "[..] installing packages"
npm install --no-audit --no-fund

if [ -f .env ]; then
  echo "[ok] .env already exists, not changed"
else
  cp .env.example .env
  echo "[ok] .env created from .env.example"
fi

echo "[..] checking the code"
npm run check

echo ""
echo "Next steps:"
echo "  1. Open .env and fill TELEGRAM_BOT_TOKEN (from @BotFather)."
echo "  2. Fill the TeamSpeak login: TS3_HOST, TS3_QUERY_USER, TS3_QUERY_PASSWORD."
echo "  3. Put your songs in the music/ folder."
echo "  4. Start the bot with: npm start"

#!/bin/bash
set -euo pipefail

cd -- "$(dirname -- "$0")"
export PATH="$PATH:/opt/homebrew/bin:/usr/local/bin"

if ! command -v node >/dev/null || ! command -v npm >/dev/null ||
  ! node -e 'const [major, minor] = process.versions.node.split(".").map(Number); process.exit(major > 22 || (major === 22 && minor >= 13) ? 0 : 1)'; then
  printf '\nInstall Node.js 24 LTS, then open Start.command again.\nhttps://nodejs.org/en/download\n'
  exit 1
fi

if [[ ! -x node_modules/.bin/wrangler ]] || ! cmp -s package-lock.json node_modules/.novel-installed-lock; then
  printf '\nInstalling the app dependencies.\n'
  npm ci
  cp package-lock.json node_modules/.novel-installed-lock
fi

printf '\nBuilding the app and preparing the local database.\n'
npm run build
npm run db:local </dev/null

printf '\nStarting the website and Remotion video renderer.\nOpen http://127.0.0.1:8787 after Wrangler is ready.\nLeave this window open. Press Control-C to stop both.\n\n'
exec npm start

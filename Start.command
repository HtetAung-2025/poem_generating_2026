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

if [[ -d .wrangler/state ]]; then
  migration_list=$(node ./node_modules/wrangler/bin/wrangler.js d1 migrations list DB \
    --config wrangler.local.json --local --persist-to .wrangler/state)
  if grep -Fq '0004_poem_only.sql' <<< "$migration_list"; then
    printf '\nThe next database migration permanently deletes saved novel and video metadata.\n'
    printf 'Older poems are retained. Stop other app instances and back up .wrangler/state first.\n'
    if [[ ! -t 0 ]]; then
      printf 'Run npm run db:local manually after making a backup.\n'
      exit 1
    fi
    read -r -p 'Type DELETE to continue: ' confirmation
    if [[ "$confirmation" != DELETE ]]; then
      printf 'Migration cancelled; no data was deleted.\n'
      exit 1
    fi
  fi
  if grep -Fq '0005_separate_poems.sql' <<< "$migration_list"; then
    printf '\nThe database will move poem data to a separate table.\n'
    printf 'Stop other app instances and back up .wrangler/state first.\n'
    if [[ ! -t 0 ]]; then
      printf 'Run npm run db:local manually after making a backup.\n'
      exit 1
    fi
    read -r -p 'Type MOVE to continue: ' confirmation
    if [[ "$confirmation" != MOVE ]]; then
      printf 'Migration cancelled; no data was moved.\n'
      exit 1
    fi
    if grep -Fq '0006_rename_id_and_poems.sql' <<< "$migration_list"; then
      printf '\nThe database tables will be renamed to ID and generated-poems.\n'
      printf 'Stop other app instances and back up .wrangler/state first.\n'
      if [[ ! -t 0 ]]; then
        printf 'Run npm run db:local manually after making a backup.\n'
        exit 1
      fi
      read -r -p 'Type RENAME to continue: ' confirmation
      if [[ "$confirmation" != RENAME ]]; then
        printf 'Migration cancelled; no tables were renamed.\n'
        exit 1
      fi
    fi
  fi
fi

printf '\nBuilding the app and preparing the local database.\n'
npm run build:local
npm run db:local </dev/null

printf '\nStarting the website.\nOpen http://127.0.0.1:8787 after Wrangler is ready.\nLeave this window open. Press Control-C to stop it.\n\n'
exec npm start

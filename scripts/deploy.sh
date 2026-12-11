#!/usr/bin/env bash
# Production deploy for sviy-maister.com. Runs on the server: GitHub Actions calls it over SSH
# (the deploy key is restricted to this script), or run it by hand.
# Standard: /root/deploy/README.md
set -Eeuo pipefail

readonly repo_dir="/root/projects/sviy-maister"
readonly health_url="https://sviy-maister.com/"

cd "$repo_dir"

exec 9>"$repo_dir/.deploy.lock"
if ! flock -n 9; then
  echo "Another deployment is already running." >&2
  exit 1
fi

if [[ "$(git branch --show-current)" != "main" ]]; then
  echo "The server checkout must be on the main branch." >&2
  exit 1
fi
if [[ -n "$(git status --porcelain --untracked-files=no)" ]]; then
  echo "Tracked files in the server checkout have local changes." >&2
  exit 1
fi

git pull --ff-only origin main

# Build first: if the build fails, the running container is left untouched.
docker compose build
docker compose up -d

curl --fail --silent --show-error --output /dev/null \
  --retry 10 --retry-delay 3 --retry-all-errors "$health_url"

echo "Deployed $(git rev-parse --short HEAD) at $(date -u +%Y-%m-%dT%H:%M:%SZ)"

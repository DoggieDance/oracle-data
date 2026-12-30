#!/usr/bin/env bash
# Pull the currently published data (orphan `site` branch) into ./public — it is the state we build on.
# Before the first upload there is no `site` branch yet: start from an empty public/.
set -euo pipefail
rm -rf public
# Exit code 2 means "no such branch". Anything else is a failure to reach GitHub, and then we must stop: publishing from an
# empty public/ would wipe the price history.
code=0
git ls-remote --exit-code --heads "https://x-access-token:${GH_TOKEN}@github.com/${GITHUB_REPOSITORY}.git" site >/dev/null 2>&1 || code=$?
if [ "$code" -eq 0 ]; then
  git clone -q --depth 1 --branch site "https://x-access-token:${GH_TOKEN}@github.com/${GITHUB_REPOSITORY}.git" public
  rm -rf public/.git
elif [ "$code" -ne 2 ]; then
  echo "could not read the site branch (git ls-remote: $code)" >&2
  exit 1
else
  echo "no site branch yet — starting empty"
  mkdir -p public
fi

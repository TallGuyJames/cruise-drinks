#!/usr/bin/env bash
# Publishes the web version to GitHub Pages without touching the old Cruise Notebook site.
# Result on the gh-pages branch:  /      = old site, exactly as on origin/main
#                                 /app/  = Port & Pour (this branch's www/)
# Usage (Git Bash, from the repo root):  scripts/publish-pages.sh
set -euo pipefail
cd "$(git rev-parse --show-toplevel)"
src=$(git rev-parse --short HEAD)
git fetch -q origin main
tmp=$(mktemp -d)
trap 'git worktree remove --force "$tmp" 2>/dev/null || true' EXIT
git worktree add -q --detach "$tmp" origin/main
(
  cd "$tmp"
  rm -rf app
  cp -r "$OLDPWD/www" app
  touch .nojekyll
  git add -A
  git -c user.name="$(git config user.name)" -c user.email="$(git config user.email)" \
    commit -q -m "Publish Port & Pour web app from $src"
  git push -q -f origin HEAD:refs/heads/gh-pages
)
echo "Published $src to gh-pages (/app/)."

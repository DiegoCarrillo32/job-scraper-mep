#!/usr/bin/env bash
# Used by the GitHub Actions workflow. Checks the MEP portal ROUNDS times, about
# one minute apart, and commits data/mep.enc.json whenever the vacancies change (and
# sends a phone notification for new vacancies that fit Mariana, see scripts/notify.mjs).
# GitHub only starts a workflow every 5 minutes at most, so this is how we check every minute.
# The data is encrypted in the repo (scripts/vault.mjs): open it first, seal it before each commit.
set -u
ROUNDS="${ROUNDS:-4}"

git config user.name "github-actions[bot]"
git config user.email "41898282+github-actions[bot]@users.noreply.github.com"

node scripts/vault.mjs open || exit 1

for ((round = 1; round <= ROUNDS; round++)); do
  started=$(date +%s)

  if node src/main.js && node scripts/vault.mjs seal data/mep.json; then
    if [[ -n "$(git status --porcelain -- data/mep.enc.json data/mep.json)" ]]; then
      node scripts/notify.mjs data/mep.json HEAD || true
      git add -A -- data/
      git commit -q -m "Actualizar vacantes del MEP"
      git push -q || { git pull -q --rebase && git push -q; }
    fi
  else
    echo "::warning::La revisión $round de $ROUNDS falló (los datos anteriores se mantienen)"
  fi

  if ((round < ROUNDS)); then
    wait=$((60 - ($(date +%s) - started)))
    ((wait > 0)) && sleep "$wait"
  fi
done
exit 0

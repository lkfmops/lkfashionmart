#!/usr/bin/env bash
# The only command the GitHub deploy key may run (installed as
# /usr/local/sbin/lkfashionmart-deploy by init-server.sh; started through sudo by
# the SSH forced command). It checks out the requested commit of main and hands
# over to that commit's deploy.sh, passing the configuration read from stdin.
set -euo pipefail
umask 077
REPO=/srv/sites/lkfashionmart/repo

commit="${1:-}"
[[ "$commit" =~ ^[0-9a-f]{40}$ ]] || { echo "Usage: lkfashionmart-deploy <full commit sha>  (configuration on stdin)" >&2; exit 2; }

config="$(mktemp /root/.lkfashionmart-deploy.XXXXXX)"
trap 'rm -f "$config"' EXIT
head -c 65536 > "$config"

git -C "$REPO" fetch --quiet origin main
git -C "$REPO" merge-base --is-ancestor "$commit" origin/main || {
  echo "Refusing: $commit is not on main." >&2; exit 1; }
git -C "$REPO" checkout --quiet --detach "$commit"

# deploy.sh deletes the configuration file once it has been read.
trap - EXIT
exec bash "$REPO/infrastructure/docker/deploy.sh" "$commit" "$config"

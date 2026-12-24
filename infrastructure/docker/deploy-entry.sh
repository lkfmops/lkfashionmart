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

# Keep the installed entry point in step with the repository, so changes to
# this file deploy themselves. Atomic rename: this running copy keeps its
# old inode, the next deploy uses the new one. Best effort only; a failure
# here must not block the release.
entry_src="$REPO/infrastructure/docker/deploy-entry.sh"
entry_dst=/usr/local/sbin/lkfashionmart-deploy
if ! cmp -s "$entry_src" "$entry_dst" 2>/dev/null; then
  entry_tmp="$(mktemp /usr/local/sbin/.lkfashionmart-deploy.XXXXXX 2>/dev/null)" || entry_tmp=""
  if [[ -n "$entry_tmp" ]]; then
    cp "$entry_src" "$entry_tmp" && chmod 0755 "$entry_tmp" \
      && mv -f "$entry_tmp" "$entry_dst" \
      || rm -f "$entry_tmp"
  fi
fi

# deploy.sh deletes the configuration file once it has been read.
trap - EXIT
exec bash "$REPO/infrastructure/docker/deploy.sh" "$commit" "$config"

#!/usr/bin/env bash
# One-time host preparation; safe to run again. Creates the deploy user that the
# GitHub deploy job logs in as, the single command it may run, the directories,
# and the scheduled database backups. It stores no secrets: those arrive from the
# GitHub environment on every deploy.
#
#   sudo bash init-server.sh '<deploy public key: ssh-ed25519 ...>'
set -euo pipefail

pubkey="${1:-}"
[[ "$pubkey" =~ ^ssh-ed25519\ [A-Za-z0-9+/]+=*(\ [^[:space:]]+)?$ ]] || {
  echo "Usage: init-server.sh '<ssh-ed25519 public key>'" >&2; exit 2; }
[[ "$(id -u)" == 0 ]] || { echo "Run as root." >&2; exit 1; }

OPS="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
SITE_DIR="${SITE_DIR:-/srv/sites/lkfashionmart}"
ETC_DIR="${ETC_DIR:-/etc/sites/lkfashionmart}"
DEPLOY_USER=lkfashionmart-deploy
ENTRY=/usr/local/sbin/lkfashionmart-deploy

# Deploy user: its key can only run the deploy entry point (SSH forced command).
id "$DEPLOY_USER" >/dev/null 2>&1 || useradd --create-home --shell /bin/bash "$DEPLOY_USER"
home="$(getent passwd "$DEPLOY_USER" | cut -d: -f6)"
install -d -o root -g root -m 0755 "$home/.ssh"
printf 'restrict,command="/usr/bin/sudo -n %s ${SSH_ORIGINAL_COMMAND}" %s\n' "$ENTRY" "$pubkey" > "$home/.ssh/authorized_keys"
chown root:root "$home/.ssh/authorized_keys"; chmod 0644 "$home/.ssh/authorized_keys"

install -o root -g root -m 0755 "$OPS/deploy-entry.sh" "$ENTRY"

sudoers="$(mktemp)"
printf 'Defaults!%s !use_pty\n%s ALL=(root) NOPASSWD: %s\n' "$ENTRY" "$DEPLOY_USER" "$ENTRY" > "$sudoers"
visudo -cqf "$sudoers"
install -o root -g root -m 0440 "$sudoers" /etc/sudoers.d/lkfashionmart-deploy
rm -f "$sudoers"

install -d -m 0750 "$ETC_DIR" "$ETC_DIR/pki" "$ETC_DIR/secrets"
install -d -m 0755 "$SITE_DIR"
install -d -m 0700 "$SITE_DIR/backups"

cat > /etc/cron.d/lkfashionmart-backup <<CRON
# Database backup every 6 hours; the script keeps 14 days.
17 */6 * * * root /bin/bash $OPS/backup.sh 2>&1 | logger -t lkfashionmart-backup
CRON
chmod 0644 /etc/cron.d/lkfashionmart-backup

echo "Host prepared: deploy user $DEPLOY_USER, $ENTRY, backups scheduled."

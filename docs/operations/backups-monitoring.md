# Backups, monitoring and repository protection

Operational hooks for LK Fashion Mart. Code and scripts live in this
repository; every secret (offsite credentials, alert webhook) lives only on
the server or in the owner's accounts, never in the repo. The repository is
public, so treat anything committed here as published.

## What runs automatically

| Job | Schedule | Script | Failure behaviour |
| --- | --- | --- | --- |
| Database backup | Every 6 hours (`:17`) and before each deploy | `infrastructure/docker/backup.sh` | Dump is verified with `pg_restore --list`, SHA-256 checksummed, copied offsite when configured, and only then marked in `backups/last-success`. Any failure alerts. Local copies kept 14 days. |
| Backup freshness | Hourly (`:37`) | `infrastructure/docker/backup-freshness.sh` | Alerts and exits non-zero when the newest backup is missing, at least `BACKUP_MAX_AGE_HOURS` old (default 8), or fails its checksum. |
| Uptime health | Every 5 minutes | `infrastructure/docker/health-check.sh` | Checks `/api/health`, the homepage and the product-feed health report. Alerts and exits non-zero on any failure. |

Cron entries and the configuration template are installed by
`infrastructure/docker/init-server.sh`. After merging changes to these
scripts, the owner re-runs `init-server.sh` once on the server (it is safe
to re-run and never overwrites an existing `monitoring.env`) so the new
cron entries take effect.

## Server-only configuration

`/etc/sites/lkfashionmart/monitoring.env` (root, mode `0600`):

```bash
# Offsite backup target for rclone, e.g. an S3/R2 bucket or Drive folder:
BACKUP_OFFSITE_RCLONE_REMOTE=remote:bucket/lkfashionmart-backups
# 1 = offsite failure fails the backup (recommended); 0 = alert only.
BACKUP_OFFSITE_REQUIRED=1
# Freshness limit in hours (backups run every 6 hours):
BACKUP_MAX_AGE_HOURS=8
# Slack or Discord incoming-webhook URL for alerts:
ALERT_WEBHOOK_URL=https://hooks.slack.com/services/REPLACE/ME
HEALTH_CHECK_BASE_URL=https://lkfashionmart.com
```

## Enabling offsite backups (owner, one time)

A backup on the same disk does not survive losing the server, so offsite
copy is the remaining gap until this is done:

1. Create the destination bucket/folder in the owner's cloud account
   (Cloudflare R2 is already used for media; S3 or Google Drive also work).
   Use a dedicated bucket with versioning/lifecycle rules if available, and
   credentials scoped to that bucket only.
2. On the server as root: install `rclone`, run `rclone config` to create
   the remote with those credentials, and test it:
   `rclone lsd remote:bucket`.
3. Set `BACKUP_OFFSITE_RCLONE_REMOTE` (and `ALERT_WEBHOOK_URL`) in
   `/etc/sites/lkfashionmart/monitoring.env`.
4. Run one backup by hand and confirm the dump and `.sha256` arrive offsite
   and `backups/last-success` shows `offsite=ok`:
   `bash /srv/sites/lkfashionmart/repo/infrastructure/docker/backup.sh manual`
5. Practise a restore into a scratch database from the **offsite** copy
   (download it, `sha256sum -c` the checksum, then `pg_restore`), and repeat
   the drill quarterly. An untested backup is a hope, not a backup.

## External uptime monitoring (owner, one time)

The on-server health check cannot report a dead server or network. Add an
external monitor (for example UptimeRobot, Better Stack or Healthchecks.io)
in the owner's account:

- HTTPS check on `https://lkfashionmart.com/api/health` every 1–5 minutes,
  alerting the owner's email/phone. Expected body contains `"status":"ok"`.
- Optionally a second check on the homepage and a keyword check that the
  product feed health report contains `"brand":"LK Fashion Mart"`.
- Optionally a dead-man's-switch (Healthchecks.io style) pinged by the
  backup cron, so a silently dead cron also alerts.

## Branch protection for `main` (owner, one time)

Merges must wait for green CI; that cannot be enforced from code or by the
Muse GitHub App (it has no repository-admin or Workflows permission), so the
repository owner enables it once:

1. **First fix the docs-only CI gap.** `.github/workflows/ci.yml` has
   `paths-ignore: ["**.md", "docs/**"]`, so a docs-only pull request never
   runs CI. If `static`/`api` are required checks, such a PR would wait
   forever. Remove the `paths-ignore` lines (owner edit in the GitHub web
   UI, or grant the Muse GitHub App the Workflows permission so it can).
2. GitHub → `lkfmops/lkfashionmart` → **Settings → Rules → Rulesets →
   New branch ruleset**. Name: `Protect main`. Enforcement: **Active**.
   Target branches: **Include default branch** (`main`).
3. Enable rules:
   - **Restrict deletions** and **Block force pushes**.
   - **Require a pull request before merging** (required approvals: 0 while
     the owner is the only reviewer, so Muse PRs are not blocked waiting
     for a self-review; raise to 1 when a second reviewer exists).
   - **Require status checks to pass**: add **`static`** and **`api`**
     (the PR CI jobs). Do not add `browser`: it only runs in the full
     nightly/release pipeline, so requiring it would block every PR.
     "Require branches to be up to date" is optional; leave it off while
     several PRs merge per day, or every merge forces the rest to update.
4. Save, then prove it: open a small docs-only PR and confirm it can merge
   only after `static` and `api` pass, and that direct pushes to `main`
   are rejected.

Until step 1–3 are done, the working rule remains manual: never merge a PR
before its `static` and `api` checks are green, and verify the deploy and
live site after every merge.

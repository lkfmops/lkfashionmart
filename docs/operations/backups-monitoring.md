# Backups, monitoring and repository protection

Operational hooks for LK Fashion Mart. Code and scripts live in this
repository; every secret (offsite credentials, alert webhook) lives only on
the server or in the owner's accounts, never in the repo. The repository is
public, so treat anything committed here as published.

## What runs automatically

| Job              | Schedule                                     | Script                                      | Failure behaviour                                                                                                                                                                              |
| ---------------- | -------------------------------------------- | ------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Database backup  | Every 6 hours (`:17`) and before each deploy | `infrastructure/docker/backup.sh`           | Dump is verified with `pg_restore --list`, SHA-256 checksummed, copied offsite when configured, and only then marked in `backups/last-success`. Any failure alerts. Local copies kept 14 days. |
| Backup freshness | Hourly (`:37`)                               | `infrastructure/docker/backup-freshness.sh` | Alerts and exits non-zero when the newest backup is missing, at least `BACKUP_MAX_AGE_HOURS` old (default 8), lacks/fails its checksum, or `backups/last-success` does not prove that exact dump was copied offsite (`offsite=ok`). Until offsite is configured this check fails hourly by design — a same-disk backup is not disaster recovery.                                                           |
| Uptime health    | Every 5 minutes                              | `infrastructure/docker/health-check.sh`     | Checks `/api/health`, the homepage and the product-feed health report. Alerts and exits non-zero on any failure.                                                                               |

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

## Branch protection for `main` (already enabled)

The `Protect main` ruleset is active on the default branch (verified
2026-12-29 against the GitHub rulesets API): deletions and force pushes
are blocked, merges require a pull request (0 required approvals while
the owner is the only reviewer), and the **`static`** and **`api`** CI
checks must pass. Branches are not required to be up to date, so several
PRs can merge per day without each forcing the rest to update.

Two workflow facts that are easy to misread:

- The `paths-ignore: ["**.md", "docs/**"]` filter lives in
  `.github/workflows/release.yml`, not `ci.yml`. A docs-only pull request
  still runs CI and can merge once `static`/`api` pass; merging it to
  `main` simply does not trigger a Release deploy, because no shipped
  code changed.
- The `browser` job (Playwright suites and production build) only runs
  when CI is called with `full: true`, which is the nightly workflow
  (03:00 Asia/Dhaka) — never on a pull request or a Release, where it is
  reported as skipped. It is deliberately not a required check: requiring
  it would block every PR. Release instead production-builds in Docker
  and smoke-tests the images before deploying.

The working rule remains: never merge a PR before its `static` and `api`
checks are green, and verify the deploy and live site after every merge.
Workflow files themselves can only be changed with the Workflows
permission or through the GitHub web UI; the Muse GitHub App does not
hold that permission.

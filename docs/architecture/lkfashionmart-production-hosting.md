# LK Fashion Mart production hosting

Status: implemented and tested locally; not yet running on the production server.
Step-by-step instructions are in the [README](../../README.md#production-deployment).
This document records the design and the reasons for it.

## Summary

LK Fashion Mart runs as a Docker Compose stack on the existing Contabo VPS (Ubuntu
24.04, shared with another site). Every push to `main` makes GitHub build and test
two images, publish them, and deploy them with the settings stored in the GitHub
environment `lkfashionmart-production`.

```text
Internet -> host Nginx (80/443, Let's Encrypt) -> 127.0.0.1:3100 (blue) or
              127.0.0.1:3101 (green), whichever slot is active
              -> web (Next.js) -> api (NestJS) -> postgres 16 (verified TLS, own volume)
                                              \-> redis 7    (ACL user, own volume)
```

## Decisions and why

| Decision                                                                                                                          | Reason                                                                                                                                         |
| --------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| Containers, one Compose project named `lkfashionmart`                                                                             | Isolates this site from the other site's processes, ports, database and Redis without touching them                                            |
| Only the web container publishes a port, on `127.0.0.1:3100`                                                                      | Loopback-only publishing is the documented way to avoid exposing container ports; Docker's published ports bypass host firewalls such as `ufw` |
| API, PostgreSQL and Redis have no published ports                                                                                 | They are reachable only on the private container network                                                                                       |
| Host Nginx stays the public entry point                                                                                           | The server already uses it for the other site; the new site is one extra file in `sites-available`                                             |
| Images built in GitHub Actions, pulled by digest                                                                                  | The code that runs is exactly what CI built and tested; the server never builds or holds source                                                |
| All settings and secrets live in the GitHub environment `lkfashionmart-production`                                                | One place to manage configuration; each deploy writes them to root-owned files on the server                                                   |
| GitHub logs in as `lkfashionmart-deploy`, whose key can run only the deploy entry point (SSH forced command plus one `sudo` rule) | A leaked deploy key can only redeploy commits that are already on `main`; it gives no shell                                                    |
| Images are pulled with the deploy job's short-lived GitHub token                                                                  | No long-lived registry credential is kept on the server                                                                                        |
| Containerized PostgreSQL and Redis per site                                                                                       | Own volumes, own credentials, no shared database; the application's verified-TLS requirement is met with a private certificate authority       |
| Secrets are root-owned files mounted read-only, read by the app with `node --env-file`                                            | Avoids secrets in image layers, command lines and `docker inspect` environment output                                                          |

Container hardening: non-root users with fixed high user IDs, `no-new-privileges`,
all capabilities dropped, read-only root filesystems for the application
containers, memory limits, health checks, `init` for signal handling, 30 to 60
second stop grace periods, and rotated logs. The Docker socket is never mounted
and no container is privileged.

## Server layout

| Path                                       | Contents                                                                                                                                                              |
| ------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `/srv/sites/lkfashionmart/repo/`           | Read-only sparse checkout of `infrastructure/docker/` from GitHub, fetched with a deploy key (`git pull` to update)                                                   |
| `/srv/sites/lkfashionmart/release.env`     | Image digests of the running release (`release.env.previous` for rollback)                                                                                            |
| `/srv/sites/lkfashionmart/backups/`        | Database dumps                                                                                                                                                        |
| `/etc/sites/lkfashionmart/`                | `runtime.env`, `migration.env`, `web.env`, `redis.acl`, `secrets/` (written from the GitHub environment on each deploy), `pki/` (database certificates, created once) |
| `/etc/nginx/sites-available/lkfashionmart` | The one Nginx site file                                                                                                                                               |
| Docker volumes                             | `lkfashionmart_postgres_data`, `lkfashionmart_redis_data`, `lkfashionmart_next_cache_blue`, `lkfashionmart_next_cache_green`                                                                                 |

## Release flow

1. Push to `main`. GitHub runs CI, builds the API and storefront images, runs
   `infrastructure/docker/smoke-test.sh` against them, and publishes them tagged
   with the commit.
2. The deploy job connects as `lkfashionmart-deploy` and sends the environment's
   settings. The entry point checks out that commit (only commits on `main`) and
   runs its `deploy.sh`, which writes the env files.
3. The script removes this app's old images, keeping those of the live and the
   rollback slot, and stops if less than 3 GB of disk space is free
   (`MIN_FREE_MB`). It pulls both images, checks they belong to that commit, records their
   digests against the idle slot, starts PostgreSQL and Redis, takes a database
   backup, runs the one-time order-address protection step if needed (stopping
   the application only then), applies Drizzle migrations as the owning role,
   and reconciles the runtime role's grants — all while the live slot keeps
   serving. It then starts the new slot beside the live one, waits for its
   health checks, switches the Nginx upstream to it with a graceful reload
   (old slot kept as backup upstream), checks the public health endpoint, and
   only then drains and stops the old slot.
4. If any step before the old slot is stopped fails, or the deploy job is
   cancelled or loses its connection, Nginx is switched back (or never
   switched), the new slot is stopped, and the previous release keeps serving
   with no downtime. The job's log ends with what is serving, and
   `infrastructure/docker/deploy-test.sh` checks these cases on every pull
   request. `deploy.sh rollback` switches back to the
   stopped slot's pinned images. Migrations are not reversed, so schema
   changes must stay backward compatible (add first, remove later).

## Database

- Two unprivileged roles: a migrator that owns the database and a restricted
  runtime role. The container superuser is used only for setup and backups.
- The API always verifies the server certificate. The first deploy creates a
  private certificate authority; the server certificate is valid 5 years and the
  CA 10 years.
- Backups: `pg_dump` custom format every 6 hours and before each release, kept 14
  days. Copy them off the server and rehearse a restore. Continuous archiving
  (point-in-time recovery) is the heavier alternative if losing up to 6 hours of
  orders is not acceptable.
- PostgreSQL 16 is supported until 9 November 2028; plan the major upgrade before then.

## Security notes

- Keep `ORDER_PII_ENCRYPTION_KEY` backed up off the server. It protects saved order
  data and cannot be recovered from a database backup.
- Production requires the Cloudflare R2 settings at startup; the API fails fast without them.
- Pathao credentials are optional but must be all present or all absent.
- Recommended host hardening (separate change on the shared server): `fail2ban`,
  a `ufw` firewall for ports 22, 80 and 443, key-only SSH login, and a small swap file.

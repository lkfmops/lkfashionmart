# LK Fashion Mart production hosting

Status: implemented and tested locally; not yet running on the production server.
Step-by-step instructions are in the [README](../../README.md#production-deployment).
This document records the design and the reasons for it.

## Summary

LK Fashion Mart runs as a Docker Compose stack on the existing Contabo VPS (Ubuntu
24.04, shared with another site). GitHub builds and tests two images; an operator
releases them with one command on the server. Nothing deploys automatically.

```text
Internet -> host Nginx (80/443, Let's Encrypt) -> 127.0.0.1:3100
              -> web (Next.js) -> api (NestJS) -> postgres 16 (verified TLS, own volume)
                                              \-> redis 7    (ACL user, own volume)
```

## Decisions and why

| Decision                                                                               | Reason                                                                                                                                         |
| -------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| Containers, one Compose project named `lkfashionmart`                                  | Isolates this site from the other site's processes, ports, database and Redis without touching them                                            |
| Only the web container publishes a port, on `127.0.0.1:3100`                           | Loopback-only publishing is the documented way to avoid exposing container ports; Docker's published ports bypass host firewalls such as `ufw` |
| API, PostgreSQL and Redis have no published ports                                      | They are reachable only on the private container network                                                                                       |
| Host Nginx stays the public entry point                                                | The server already uses it for the other site; the new site is one extra file in `sites-available`                                             |
| Images built in GitHub Actions, pulled by digest                                       | The code that runs is exactly what CI built and tested; the server never builds or holds source                                                |
| Release is a deliberate command (`deploy.sh`), not a push                              | No server credentials are stored in GitHub, so a GitHub compromise cannot reach the server                                                     |
| Containerized PostgreSQL and Redis per site                                            | Own volumes, own credentials, no shared database; the application's verified-TLS requirement is met with a private certificate authority       |
| Secrets are root-owned files mounted read-only, read by the app with `node --env-file` | Avoids secrets in image layers, command lines and `docker inspect` environment output                                                          |

Container hardening: non-root users with fixed high user IDs, `no-new-privileges`,
all capabilities dropped, read-only root filesystems for the application
containers, memory limits, health checks, `init` for signal handling, 30 to 60
second stop grace periods, and rotated logs. The Docker socket is never mounted
and no container is privileged.

## Server layout

| Path                                       | Contents                                                                                                            |
| ------------------------------------------ | ------------------------------------------------------------------------------------------------------------------- |
| `/srv/sites/lkfashionmart/repo/`           | Read-only sparse checkout of `infrastructure/docker/` from GitHub, fetched with a deploy key (`git pull` to update) |
| `/srv/sites/lkfashionmart/release.env`     | Image digests of the running release (`release.env.previous` for rollback)                                          |
| `/srv/sites/lkfashionmart/backups/`        | Database dumps                                                                                                      |
| `/etc/sites/lkfashionmart/`                | `runtime.env`, `migration.env`, `web.env`, `redis.acl`, `secrets/`, `pki/`                                          |
| `/etc/nginx/sites-available/lkfashionmart` | The one Nginx site file                                                                                             |
| Docker volumes                             | `lkfashionmart_postgres_data`, `lkfashionmart_redis_data`, `lkfashionmart_next_cache`                               |

## Release flow

1. Push to `main`. GitHub runs CI, builds the API and storefront images, runs
   `infrastructure/docker/smoke-test.sh` against them, and publishes them tagged
   with the commit.
2. On the server: `git pull` the checkout, then `sudo infrastructure/docker/deploy.sh <commit>`.
3. The script pulls both images, checks they belong to that commit, records their
   digests, starts PostgreSQL and Redis, takes a database backup, runs the one-time
   order-address conversions if needed (stopping the application only then),
   applies Drizzle migrations as the owning role, reconciles the runtime role's
   grants, starts the application, and checks the public health endpoint.
4. If any step after the swap fails, the previous release is restored
   automatically. Migrations are not reversed, so schema changes must stay
   backward compatible (add first, remove later).

## Database

- Two unprivileged roles: a migrator that owns the database and a restricted
  runtime role. The container superuser is used only for setup and backups.
- The API always verifies the server certificate. `init-server.sh` creates a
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

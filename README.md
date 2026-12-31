# LK Fashion Mart — Bangladesh Apparel Commerce

Full-stack TypeScript monorepo powered by **pnpm workspaces** and **Node.js 24 LTS**.

The implemented product slice is a clothing storefront with an admin catalog,
inventory, Bangladesh delivery quotes, COD order operations, and Pathao
fulfillment. The admin overview reads its operational order metrics from a
dedicated API endpoint. Online payment, courier settlement, returns accounting,
and profit reporting are outside the current implementation. See the
[implementation roadmap](docs/architecture/ecommerce-implementation-roadmap.md)
and [dashboard metric definitions](docs/architecture/commerce-dashboard-metrics.md).

> **Status:** deployed and live at https://lkfashionmart.com.

## Contents

- [Workspace layout](#workspace-layout)
- [Local setup](#local-setup)
- [First admin and store setup](#first-admin-and-store-setup)
- [Configuration reference](#configuration-reference)
- [External services](#external-services)
- [Commands and testing](#commands-and-testing)
- [Database changes](#database-changes)
- [Production deployment](#production-deployment)
- [Troubleshooting](#troubleshooting)
- [Architecture rules](#architecture-rules)
- [Documentation](#documentation)

---

## Workspace layout

```text
lkfashionmart/
├── apps/
│   ├── api/                 # NestJS 12 API (@lkfashionmart/api), port 3001
│   └── web/                 # Next.js 16 storefront and admin (@lkfashionmart/web), port 3000
├── packages/
│   └── contracts/           # Shared schemas and DTOs (@lkfashionmart/contracts)
├── infrastructure/
│   ├── local/               # Docker Compose for PostgreSQL and Redis, local env file
│   └── docker/              # Dockerfile, production compose stack, server scripts, Nginx files
├── docs/                    # Architecture and engineering documentation
├── .github/workflows/       # CI, and image build and publish
└── package.json             # Root task runner
```

---

## Local setup

### 1. Prerequisites

| Tool                       | Version                                                                                     | Check            |
| -------------------------- | ------------------------------------------------------------------------------------------- | ---------------- |
| Node.js                    | `>=24.15.0 <25` (CI and releases use the exact version in [`.node-version`](.node-version)) | `node --version` |
| pnpm                       | `12.15.0`                                                                                   | `pnpm --version` |
| Docker Engine with Compose | running, usable without `sudo`                                                              | `docker info`    |
| Git                        | any recent version                                                                          | `git --version`  |

Install pnpm once Node.js is available:

```bash
npm install --global pnpm@12.15.0
```

On Linux, if Docker reports "permission denied", add your user to the `docker`
group, then log out and back in:

```bash
sudo usermod -aG docker "$USER"
```

Docker group membership grants root-level access. Never run `pnpm dev` with `sudo`.

### 2. Install dependencies

```bash
pnpm install
```

### 3. Create the local environment file

Skip this if `infrastructure/local/.env.local` already exists. Do not overwrite
it: losing `ORDER_PII_ENCRYPTION_KEY` makes saved order data unreadable.

```bash
cp -n infrastructure/local/.env.example infrastructure/local/.env.local
chmod 600 infrastructure/local/.env.local
```

Fill in the two empty secrets. Run this command once for each, using a different
value for each:

```bash
node -e "console.log(require('node:crypto').randomBytes(32).toString('base64url'))"
```

```dotenv
BETTER_AUTH_SECRET=<first value>
ORDER_PII_ENCRYPTION_KEY=<second value>
```

Leave the `R2_*` and `PATHAO_*` values empty until you need them (see
[External services](#external-services)). The file is git-ignored.

### 4. Start everything

```bash
pnpm dev
```

This starts PostgreSQL and Redis, waits for them to be healthy, builds the shared
contracts, applies database migrations, and runs the API and storefront.

| URL                                      | What                               |
| ---------------------------------------- | ---------------------------------- |
| <http://localhost:3000>                  | Storefront                         |
| <http://localhost:3000/account>          | Sign in and sign up                |
| <http://localhost:3000/admin>            | Admin (requires a role, see below) |
| <http://localhost:3000/api/health/ready> | Readiness: API, database, Redis    |

Wait for Nest to report a successful start before opening the site. `Ctrl+C`
stops the applications; the database containers keep running.

```bash
pnpm dev:infra:stop   # stop PostgreSQL and Redis, keeping their data
```

---

## First admin and store setup

A new database has no users, categories, or products.

### Create the first superadmin

1. With `pnpm dev` running, sign up at <http://localhost:3000/account>.
2. Find your user ID (replace the email address):

   ```bash
   docker compose --file infrastructure/local/compose.yaml \
     --env-file infrastructure/local/.env.local exec postgres \
     psql -U lkfashionmart_local_admin -d lkfashionmart_local \
     -c "SELECT id, email FROM identity.\"user\" WHERE email = 'you@example.com';"
   ```

3. Promote that account:

   ```bash
   pnpm --filter @lkfashionmart/api access:bootstrap <user-id> --reason "Initial owner setup"
   ```

The command works only while no superadmin exists, and it is audited. Assign
further roles at `/admin/users`. Do not edit role tables by hand. Details:
[authorization guide](docs/backend/security/02-authorization.md#migration-and-first-superadmin).

### Set up the store

| Step                                                                   | Where                        |
| ---------------------------------------------------------------------- | ---------------------------- |
| Name, logo, favicon, share image, colours, contacts, social links, SEO | `/admin/settings/storefront` |
| Delivery charges (seeded: BDT 80 Dhaka District, BDT 130 elsewhere)    | `/admin/settings/delivery`   |
| Categories                                                             | `/admin/catalog/categories`  |
| Size guides                                                            | `/admin/catalog/size-guides` |
| Products and combos                                                    | `/admin/catalog`             |
| Stock                                                                  | `/admin/inventory`           |
| Home page banners                                                      | `/admin/storefront/banners`  |

Image uploads need Cloudflare R2. The full catalog walkthrough is in the
[web README](apps/web/README.md#first-catalog-setup).

#### Initial store profile

These are the starting values. Everything marked "built in" already works on a
fresh database; the rest is entered once in the admin after the first deployment.
Business contact details are deliberately not stored in this repository.

| Setting                     | Value                                               | How it is set                                                                                                                                                    |
| --------------------------- | --------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Store name                  | `LK Fashion Mart`                                   | Built in                                                                                                                                                         |
| Brand colour                | `#9472b4`                                           | Built in (the default)                                                                                                                                           |
| Logo, app icon, share image | The LK emblem in `apps/web/public/lkfashionmart-*`  | In the repository                                                                                                                                                |
| Support email and phone     | Kept outside the repository                         | Enter at `/admin/settings/storefront`. The phone must be in international format, for example `+8801XXXXXXXXX`; a local number such as `01XXXXXXXXX` is rejected |
| Address, social links       | Optional                                            | Same page                                                                                                                                                        |
| Delivery charge             | BDT 80 Dhaka District, BDT 130 every other district | Built in (tariff `LKFASHIONMART_DELIVERY_2026_10_07_V1`); change at `/admin/settings/delivery`                                                                   |
| Payment                     | Cash on delivery only                               | Built in                                                                                                                                                         |
| Pathao                      | Off until credentials arrive                        | Leave the five `PATHAO_*` secrets unset; see [Pathao](#pathao-courier)                                                                                           |

Settings are stored in the database, so they are not part of a deployment. If you
later replace the logo through the admin, the uploaded image takes priority over
the files in `apps/web/public/`.

---

## Configuration reference

Local values live in `infrastructure/local/.env.local`. In production every value
comes from the GitHub environment `lkfashionmart-production` (see
[Production deployment](#production-deployment)); each deploy writes them into
`/etc/sites/lkfashionmart/` on the server (`runtime.env` for the API,
`migration.env` for migrations, `web.env` for the storefront).

### Application settings

| Variable                        | Local default           | Production file          | Notes                                                                                                                                  |
| ------------------------------- | ----------------------- | ------------------------ | -------------------------------------------------------------------------------------------------------------------------------------- |
| `BETTER_AUTH_SECRET`            | you generate            | `runtime.env`            | At least 32 random bytes                                                                                                               |
| `BETTER_AUTH_URL`               | `http://localhost:3001` | `runtime.env`            | Production: `https://lkfashionmart.com`                                                                                                |
| `CLIENT_URL`                    | `http://localhost:3000` | `runtime.env`, `web.env` | Public origin, no path or trailing slash                                                                                               |
| `BETTER_AUTH_IP_ADDRESS_HEADER` | unset                   | `runtime.env`            | Set automatically to `x-real-ip`, which Nginx overwrites with the client address. Production needs exactly one of this or the next row |
| `BETTER_AUTH_TRUSTED_PROXIES`   | unset                   | `runtime.env`            | Only for an ingress that appends to `X-Forwarded-For`: the exact addresses of the proxies that append                                  |
| `ORDER_PII_ENCRYPTION_KEY`      | you generate            | `runtime.env`            | Canonical base64url of 32 bytes. Keep it stable and backed up                                                                          |
| `ORDER_PII_KEYRING`             | unset                   | `runtime.env`            | For key rotation. JSON with `activeKeyId` and `keys`, which must include `legacy`. Replaces the single key                             |
| `API_INTERNAL_URL`              | `http://localhost:3001` | `web.env`                | Where Next.js forwards `/api/*`. Fixed at build time (`http://api:3001` in the images)                                                 |
| `GTM_CONTAINER_ID`              | unset                   | `web.env`                | Optional, for example `GTM-XXXXXXX`. Empty disables analytics                                                                          |
| `CSP_EXTRA_CONNECT_SOURCES`     | unset                   | `web.env`                | Optional. Space-separated exact `https://` origins a GTM tag sends to, beyond the built-in list. Wildcards and paths are refused       |
| `CSP_EXTRA_SCRIPT_SOURCES`      | unset                   | `web.env`                | Optional. Space-separated exact `https://` origins a GTM tag loads scripts from. Same rules                                            |

### Database and Redis

| Variable                                                 | Local default               | Production file                | Notes                                                                   |
| -------------------------------------------------------- | --------------------------- | ------------------------------ | ----------------------------------------------------------------------- |
| `POSTGRES_HOST`, `POSTGRES_PORT`                         | `127.0.0.1`, `5432`         | `runtime.env`, `migration.env` | Production: `postgres`, matching the database certificate               |
| `POSTGRES_DB`                                            | `lkfashionmart_local`       | `runtime.env`, `migration.env` | Production: `lkfashionmart_production`                                  |
| `POSTGRES_USER`                                          | `lkfashionmart_local_admin` | `runtime.env`, `migration.env` | Production: the restricted runtime role                                 |
| `POSTGRES_PASSWORD`                                      | in the example file         | `runtime.env`                  |                                                                         |
| `MIGRATION_POSTGRES_USER`, `MIGRATION_POSTGRES_PASSWORD` | unset                       | `migration.env`                | Separate role that owns the database                                    |
| `POSTGRES_SSL_CA_FILE`                                   | unset                       | `runtime.env`, `migration.env` | CA certificate. TLS is always verified in production; generated for you |
| `REDIS_URL`                                              | local password URL          | `runtime.env`                  |                                                                         |
| `REDIS_PASSWORD`, `REDIS_PORT`                           | in the example file         | —                              | Used by Docker Compose only                                             |
| `BETTER_AUTH_REDIS_KEY_PREFIX`                           | `better-auth:`              | `runtime.env`                  | Production: `lkfashionmart:auth:`                                       |
| `CART_REDIS_KEY_PREFIX`                                  | `lkfashionmart:cart:guest:` | `runtime.env`                  | Production: `lkfashionmart:cart:`                                       |
| `THROTTLER_REDIS_KEY_PREFIX`                             | `lkfashionmart:throttler:`  | `runtime.env`                  |                                                                         |
| `CATALOG_CACHE_KEY_PREFIX`                               | built-in default            | `runtime.env`                  | Production: `lkfashionmart:catalog:`                                    |

### Integrations

| Variable                                                                                                  | Notes                                                                  |
| --------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------- |
| `R2_ACCOUNT_ID`                                                                                           | You add. 32-character hexadecimal Cloudflare account ID                |
| `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`                                                                | You add. R2 API token credentials                                      |
| `R2_BUCKET_NAME`                                                                                          | `lkfashionmart-media`                                                  |
| `PATHAO_CLIENT_ID`, `PATHAO_CLIENT_SECRET`, `PATHAO_USERNAME`, `PATHAO_PASSWORD`, `PATHAO_WEBHOOK_SECRET` | You add later. Set all five, or leave all five empty to disable Pathao |

**In production the API will not start without the four `R2_*` values.** The
deploy script checks for them first and stops with a clear message.

---

## External services

### Cloudflare R2 (images)

1. Create a private bucket named `lkfashionmart-media`.
2. Create an API token limited to reading and writing objects in that bucket.
3. Set the `R2_*` values: locally in `.env.local`, in production in the GitHub
   environment (see [Production deployment](#production-deployment)).
4. Optionally check the connection. This writes and deletes temporary objects:

   ```bash
   pnpm --filter @lkfashionmart/api test:r2:live
   ```

Use a separate bucket and token for local development.

### Pathao (courier)

> **Current state:** live and verified on 2026-12-21 — real bookings, pickup,
> and out-for-delivery movement confirmed in the Merchant Panel, webhook
> registered at `https://lkfashionmart.com/api/v1/delivery/pathao/webhook`.
> A background reconciliation poll re-checks stale non-terminal bookings
> against Pathao Order Info every 15 minutes, so a missed webhook self-heals;
> the Delivery Issues page shows the last webhook received and stale count.

Pathao uses its **live** API (`https://api-hermes.pathao.com`); there is no
sandbox switch, so bookings made with real credentials are real.

1. Get the merchant API credentials from the Pathao Merchant Panel.
2. Register the webhook `https://lkfashionmart.com/api/v1/delivery/pathao/webhook`
   with a secret that matches `PATHAO_WEBHOOK_SECRET`.
3. Locally, set the five values in `.env.local`. In production, add the five
   `PATHAO_*` secrets to the GitHub environment and run the Release workflow (see
   [Everyday operations](#everyday-operations)). Set all five or none: a partial
   set is rejected.
4. After any credential or webhook change, verify a real booking, webhook
   delivery (Delivery Issues shows last-received time), and **Sync status**.
   See [production readiness](docs/integrations/pathao-production-readiness.md).

### Google Tag Manager (optional)

Set the `GTM_CONTAINER_ID` variable in the GitHub environment and run the Release
workflow (see [Everyday operations](#everyday-operations)). The container loads only in production, on requests whose host matches an
HTTPS `CLIENT_URL`. See the [GTM checklist](docs/analytics/gtm-production-checklist.md),
including which tag hosts the Content Security Policy allows.

### Brand artwork

The LK emblem lives in [`apps/web/public/`](apps/web/public/):
`lkfashionmart-logo.svg` (header and footer), `lkfashionmart-icon.svg` (app icon)
and `lkfashionmart-social.png` (1200 × 630 share image). To change the logo,
replace those files keeping the names, or upload images in the storefront
settings, which take priority.

---

## Commands and testing

Run from the repository root.

| Command                                      | Purpose                                      |
| -------------------------------------------- | -------------------------------------------- |
| `pnpm dev`                                   | Start infrastructure, migrate, run all apps  |
| `pnpm dev:infra` / `pnpm dev:infra:stop`     | Start or stop PostgreSQL and Redis           |
| `pnpm dev:web` / `pnpm dev:api`              | Run one app (infrastructure must be running) |
| `pnpm build`                                 | Production build; see the note below         |
| `pnpm typecheck` / `pnpm lint` / `pnpm test` | Static checks and unit tests                 |
| `pnpm format` / `pnpm format:check`          | Apply or verify Prettier formatting          |

`pnpm build` needs `API_INTERNAL_URL`, and either at least one Git commit or
`RELEASE_COMMIT_SHA` set to a full commit SHA:

```bash
API_INTERNAL_URL=http://127.0.0.1:3001 CLIENT_URL=http://localhost:3000 pnpm build
```

### Integration and browser tests

Run `pnpm dev:infra` first for the API, migration, and real-API browser tests.
They create disposable databases and use Redis database 15.

```bash
pnpm --filter @lkfashionmart/api test:e2e          # API against real PostgreSQL and Redis
pnpm --filter @lkfashionmart/api test:migrations   # migration compatibility

pnpm --filter @lkfashionmart/web exec playwright install chromium   # once
pnpm --filter @lkfashionmart/web test:e2e              # browser tests, mock API
pnpm --filter @lkfashionmart/web test:e2e:integration  # browser tests, real API

# production-mode browser tests: build and test with the same API_INTERNAL_URL
API_INTERNAL_URL=http://127.0.0.1:3191 CLIENT_URL=https://lkfashionmart.invalid pnpm build
API_INTERNAL_URL=http://127.0.0.1:3191 pnpm --filter @lkfashionmart/web test:e2e:production

# test the container images end to end (build them first; see the Dockerfile header)
infrastructure/docker/smoke-test.sh <api-image> <web-image>

# break a deploy at each stage and check that the old release keeps serving (no Docker needed)
bash infrastructure/docker/deploy-test.sh
```

### Code style

Use double quotes in TypeScript, JavaScript, and JSX. Prettier may use single
quotes to avoid escaping. Preserve template literals, SQL string literals, and
shell quoting where behaviour depends on them. CI checks formatting.

---

## Database changes

1. Edit the schema files in `apps/api/src/`.
2. Generate a migration with `pnpm --filter @lkfashionmart/api db:generate`.
3. Apply it locally with `pnpm --filter @lkfashionmart/api db:migrate`.
4. When adding or removing tables, update `runtimeTableGrants` in
   `apps/api/src/platform/database/grant-runtime-privileges.ts`. If you add
   sequences, user-defined types, or `SECURITY DEFINER` routines, review the grant
   policy and revoke `PUBLIC` execution.

Never edit or delete a migration that has been released.

---

## Production deployment

**How it works.** Every push to `main` runs the **Release** workflow: CI, then
build the API and storefront images, test them end to end, publish them to the
GitHub container registry, and deploy. The deploy job reads every setting from
the GitHub environment `lkfashionmart-production` and logs in to the server as
`lkfashionmart-deploy`, whose SSH key can run exactly one command: the deploy
entry point. That command checks out the commit (only commits on `main`), writes
the settings into the server's env files, pulls the exact images by digest with
the job's short-lived token, backs up the database, and migrates while the live
release keeps serving. The application runs in two slots, blue (port 3100) and
green (port 3101): the new release starts in the idle slot, and only once it
passes its health checks does the deploy switch Nginx to it with a graceful
reload, check the public site, and stop the old slot. A failed release never
takes the site down, and deploys cause no 502 window.

```text
Internet -> host Nginx (80/443) -> 127.0.0.1:3100 or 3101 (active slot)
              -> web -> api -> postgres (TLS)
                          \-> redis
```

Only the storefront slots publish ports, on loopback. The API, database and Redis
stay on a private container network. Containers run as non-root users with all
capabilities dropped and read-only filesystems. Everything is named
`lkfashionmart`, and nothing touches the other site on the server.

### GitHub environment `lkfashionmart-production`

Repository **Settings → Environments → lkfashionmart-production**.

| Kind     | Name                                                                                                      | Value                                                                                             |
| -------- | --------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------- |
| Variable | `SITE_DOMAIN`                                                                                             | `lkfashionmart.com`                                                                               |
| Variable | `DEPLOY_HOST`                                                                                             | The server's IP address                                                                           |
| Variable | `DEPLOY_USER`                                                                                             | `lkfashionmart-deploy`                                                                            |
| Variable | `R2_BUCKET_NAME`                                                                                          | `lkfashionmart-media`                                                                             |
| Variable | `GTM_CONTAINER_ID`                                                                                        | Optional, `GTM-XXXXXXX`; leave unset to disable analytics                                         |
| Variable | `CSP_EXTRA_CONNECT_SOURCES`, `CSP_EXTRA_SCRIPT_SOURCES`                                                   | Optional; see [GTM checklist](docs/analytics/gtm-production-checklist.md#content-security-policy) |
| Secret   | `DEPLOY_SSH_KEY`                                                                                          | Private half of the deploy key (`ssh-keygen -t ed25519`)                                          |
| Secret   | `DEPLOY_KNOWN_HOSTS`                                                                                      | The server's host key line, verified against the server                                           |
| Secret   | `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`                                               | From Cloudflare R2                                                                                |
| Secret   | `BETTER_AUTH_SECRET`, `ORDER_PII_ENCRYPTION_KEY`                                                          | `openssl rand 32 \| basenc --base64url -w0 \| tr -d =` (one each)                                 |
| Secret   | `NEXT_SERVER_ACTIONS_ENCRYPTION_KEY`                                                                      | `openssl rand -base64 32`                                                                         |
| Secret   | `POSTGRES_ADMIN_PASSWORD`, `POSTGRES_MIGRATOR_PASSWORD`, `POSTGRES_RUNTIME_PASSWORD`, `REDIS_PASSWORD`    | 32 random letters and digits each                                                                 |
| Secret   | `PATHAO_CLIENT_ID`, `PATHAO_CLIENT_SECRET`, `PATHAO_USERNAME`, `PATHAO_PASSWORD`, `PATHAO_WEBHOOK_SECRET` | Optional; all five or none                                                                        |

GitHub never shows a secret again after it is saved. **Keep an offline copy of
`ORDER_PII_ENCRYPTION_KEY`**: without it, saved order data cannot be read, even
from a backup. The database passwords take effect when the database is first
created; changing them later also needs a manual password change in PostgreSQL.

### One-time server setup (as root)

**1. Install Docker Engine** (Docker's official procedure for Ubuntu):

```bash
apt-get update && apt-get install -y ca-certificates curl git
install -m 0755 -d /etc/apt/keyrings
curl -fsSL https://download.docker.com/linux/ubuntu/gpg -o /etc/apt/keyrings/docker.asc
chmod a+r /etc/apt/keyrings/docker.asc
echo "deb [arch=$(dpkg --print-architecture) signed-by=/etc/apt/keyrings/docker.asc] https://download.docker.com/linux/ubuntu $(. /etc/os-release && echo "${UBUNTU_CODENAME:-$VERSION_CODENAME}") stable" > /etc/apt/sources.list.d/docker.list
apt-get update
apt-get install -y docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin
```

**2. Give the server read access to this repository** with a GitHub deploy key
(read-only, this repository only):

```bash
ssh-keygen -t ed25519 -N "" -f /root/.ssh/lkfashionmart_deploy -C lkfashionmart-vps
cat /root/.ssh/lkfashionmart_deploy.pub
```

Add the printed line under repository **Settings → Deploy keys** with write
access unticked. Then fetch only the server files:

```bash
cat >> /root/.ssh/config <<'EOF'
Host github-lkfashionmart
  HostName github.com
  User git
  IdentityFile /root/.ssh/lkfashionmart_deploy
  IdentitiesOnly yes
EOF
chmod 600 /root/.ssh/config
git clone --filter=blob:none --sparse git@github-lkfashionmart:lkfmops/lkfashionmart.git /srv/sites/lkfashionmart/repo
git -C /srv/sites/lkfashionmart/repo sparse-checkout set --no-cone '/infrastructure/docker/'
```

Accept GitHub's host key only if it matches the fingerprint GitHub publishes
(Ed25519: `SHA256:+DiY3wvvV6TuJJhbpZisF/zLDA0zPMSvHdkr4UvCOqU`).

**3. Prepare the host** with the public half of `DEPLOY_SSH_KEY`. This creates the
deploy user, the single command its key may run, the directories and the
6-hourly database backups. It is safe to run again.

```bash
OPS=/srv/sites/lkfashionmart/repo/infrastructure/docker
bash $OPS/init-server.sh 'ssh-ed25519 AAAA... lkfashionmart-github-deploy'
```

**4. Nginx and the HTTPS certificate.** One new site file; the existing site's
configuration is not touched. The first file only serves the certificate check.

```bash
cp $OPS/nginx/lkfashionmart.http.conf /etc/nginx/sites-available/lkfashionmart
ln -s /etc/nginx/sites-available/lkfashionmart /etc/nginx/sites-enabled/lkfashionmart
nginx -t && systemctl reload nginx
certbot certonly --webroot -w /var/www/letsencrypt -d lkfashionmart.com -d www.lkfashionmart.com
cp $OPS/nginx/lkfashionmart.conf /etc/nginx/sites-available/lkfashionmart
nginx -t && systemctl reload nginx
```

**5. Deploy.** Push to `main`, or run **Actions → Release → Run workflow**.

**6. First superadmin.** Sign up on the live site, then on the server:

```bash
OPS=/srv/sites/lkfashionmart/repo/infrastructure/docker
dc() { docker compose --project-directory $OPS --env-file /srv/sites/lkfashionmart/release.env -f $OPS/compose.yaml "$@"; }
dc exec postgres psql -U lkfashionmart_admin -d lkfashionmart_production -c 'SELECT id, email FROM identity."user";'
dc run --rm migrate bootstrap-admin <user-id> --reason "Initial owner setup"
```

### Everyday operations

| Task                                  | How                                                                                                                                                                                                                              |
| ------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Release                               | Push to `main`                                                                                                                                                                                                                   |
| Change a setting (R2, Pathao, GTM, …) | Update it in the GitHub environment, then **Actions → Release → Run workflow**                                                                                                                                                   |
| Roll back                             | Re-run the **deploy** job of an earlier successful Release run, or on the server `bash $OPS/deploy.sh rollback` (database changes are not undone)                                                                                |
| Status                                | `dc ps` (shortcuts from step 6)                                                                                                                                                                                                  |
| Logs                                  | `dc logs -f --tail 100 api-blue` (or `web-blue`, `api-green`, `web-green`, `postgres`, `redis`; `cat /srv/sites/lkfashionmart/active-slot` shows the live slot)                                                                  |
| Backups                               | Every 6 hours and before each release, verified and checksummed in `/srv/sites/lkfashionmart/backups`, kept 14 days; offsite copy, freshness and uptime alerts per [backups & monitoring](docs/operations/backups-monitoring.md) |

#### Restoring a backup

```bash
dc stop web-blue api-blue web-green api-green
dc exec -T postgres pg_restore -U lkfashionmart_admin -d lkfashionmart_production \
  --clean --if-exists --no-owner < /srv/sites/lkfashionmart/backups/<file>.dump
# Start only the active slot again (see active-slot above), e.g.:
dc start api-green web-green
```

A backup on the same disk does not survive losing the server: enable the
offsite rclone copy, freshness/uptime alerts and external monitoring in
[backups & monitoring](docs/operations/backups-monitoring.md), verify the
`.sha256` checksum before restoring, and practise a restore into a scratch
database before you rely on it.

PostgreSQL 16 is supported until **9 November 2028**; plan the major upgrade before
then. Recommended host hardening for the shared server is listed in the
[hosting architecture](docs/architecture/lkfashionmart-production-hosting.md#security-notes).

---

## Ports, proxy, and security

- Storefront on port `3000`; API on port `3001` under the `/api` prefix.
- Next.js rewrites `/api/:path*` to the server-only `API_INTERNAL_URL`. The API is
  not exposed publicly in production.
- The storefront sends a per-request nonce Content Security Policy, and both apps
  set baseline security headers. Matched pages therefore render dynamically.
- HSTS is sent only in production. Terminate HTTPS in front of the application.
  Nest's default HSTS includes subdomains, so confirm they all support HTTPS.

---

## Troubleshooting

| Symptom                                                      | Cause and fix                                                                                                                     |
| ------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------- |
| `copy infrastructure/local/.env.example to .env.local first` | Create the local environment file                                                                                                 |
| Docker "permission denied"                                   | Add your user to the `docker` group and log in again                                                                              |
| Port 3000, 3001, 5432, or 6379 in use                        | Stop the other process or container; database ports can be changed with `POSTGRES_PORT` and `REDIS_PORT` (update `REDIS_URL` too) |
| Proxy errors right after `pnpm dev`                          | The API is still starting; wait for it                                                                                            |
| Image upload fails                                           | The `R2_*` values are missing or invalid                                                                                          |
| Build fails with `API_INTERNAL_URL must be configured`       | Set it for the build                                                                                                              |
| Build fails on `git rev-parse`                               | Make a first commit or set `RELEASE_COMMIT_SHA`                                                                                   |
| Deploy job: "Configuration error: X is not set"              | Add `X` to the GitHub environment and run the Release workflow again                                                              |
| Deploy job: "Permission denied (publickey)"                  | Run step 3 again with the public half of `DEPLOY_SSH_KEY`                                                                         |
| Deploy job: "Host key verification failed"                   | `DEPLOY_KNOWN_HOSTS` does not match the server; take it again from the server                                                     |

---

## Architecture rules

1. `apps/*` contains independently deployable applications; `packages/*` contains
   reusable internal libraries.
2. Dependencies may go `apps → packages` and `packages → packages`, never
   `packages → apps`.
3. Import from `@lkfashionmart/contracts` through its public exports only. Deep
   imports into `packages/*/src/...` are prohibited.

---

## Documentation

- [Engineering documentation portal](docs/README.md)
- [Production hosting architecture](docs/architecture/lkfashionmart-production-hosting.md)
- [E-commerce blueprint](docs/architecture/ecommerce-blueprint.md) and [roadmap](docs/architecture/ecommerce-implementation-roadmap.md)
- [Backend standards and reference](docs/backend/README.md)
- [API README](apps/api/README.md) and [web README](apps/web/README.md)

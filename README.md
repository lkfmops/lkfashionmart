# LK Fashion Mart — Bangladesh Apparel Commerce

Full-stack TypeScript monorepo powered by **pnpm workspaces** and **Node.js 24 LTS**.

The implemented product slice is a clothing storefront with an admin catalog,
inventory, Bangladesh delivery quotes, COD order operations, and Pathao
fulfillment. The admin overview reads its operational order metrics from a
dedicated API endpoint. Online payment, courier settlement, returns accounting,
and profit reporting are outside the current implementation. See the
[implementation roadmap](docs/architecture/ecommerce-implementation-roadmap.md)
and [dashboard metric definitions](docs/architecture/commerce-dashboard-metrics.md).

> **Status:** LK Fashion Mart has not been deployed or verified in production.
> The local setup below is tested. The server setup is derived from the files in
> `infrastructure/production/` and has not been run on a real host.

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
│   └── production/          # Release packaging, deploy scripts, server templates
├── docs/                    # Architecture and engineering documentation
├── .github/workflows/       # CI and production release
└── package.json             # Root task runner
```

---

## Local setup

### 1. Prerequisites

| Tool | Version | Check |
| --- | --- | --- |
| Node.js | `>=24.15.0 <25` (CI and releases use the exact version in [`.node-version`](.node-version)) | `node --version` |
| pnpm | `12.15.0` | `pnpm --version` |
| Docker Engine with Compose | running, usable without `sudo` | `docker info` |
| Git | any recent version | `git --version` |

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

| URL | What |
| --- | --- |
| <http://localhost:3000> | Storefront |
| <http://localhost:3000/account> | Sign in and sign up |
| <http://localhost:3000/admin> | Admin (requires a role, see below) |
| <http://localhost:3000/api/health/ready> | Readiness: API, database, Redis |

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

| Step | Where |
| --- | --- |
| Name, logo, favicon, share image, colours, contacts, social links, SEO | `/admin/settings/storefront` |
| Delivery charges (seeded: BDT 80 Dhaka District, BDT 130 elsewhere) | `/admin/settings/delivery` |
| Categories | `/admin/catalog/categories` |
| Size guides | `/admin/catalog/size-guides` |
| Products and combos | `/admin/catalog` |
| Stock | `/admin/inventory` |
| Home page banners | `/admin/storefront/banners` |

Image uploads need Cloudflare R2. The full catalog walkthrough is in the
[web README](apps/web/README.md#first-catalog-setup).

#### Initial store profile

These are the starting values. Everything marked "built in" already works on a
fresh database; the rest is entered once in the admin after the first deployment.
Business contact details are deliberately not stored in this repository.

| Setting | Value | How it is set |
| --- | --- | --- |
| Store name | `LK Fashion Mart` | Built in |
| Brand colour | `#7b2220` | Built in (the default) |
| Logo, app icon, share image | The LK emblem in `apps/web/public/lkfashionmart-*` | In the repository |
| Support email and phone | Kept outside the repository | Enter at `/admin/settings/storefront`. The phone must be in international format, for example `+8801XXXXXXXXX`; a local number such as `01XXXXXXXXX` is rejected |
| Address, social links | Optional | Same page |
| Delivery charge | BDT 80 Dhaka District, BDT 130 every other district | Built in (tariff `LKFASHIONMART_DELIVERY_2026_10_07_V1`); change at `/admin/settings/delivery` |
| Payment | Cash on delivery only | Built in |
| Pathao | Off until credentials arrive | Leave the five `PATHAO_*` secrets unset; see [Pathao](#pathao-courier) |

Settings are stored in the database, so they are not part of a deployment. If you
later replace the logo through the admin, the uploaded image takes priority over
the files in `apps/web/public/`.

---

## Configuration reference

Local values live in `infrastructure/local/.env.local`. Production values live in
three files on the server, each created from a template in
[`infrastructure/production/host/`](infrastructure/production/host/).

### Application settings

| Variable | Local default | Production file | Notes |
| --- | --- | --- | --- |
| `BETTER_AUTH_SECRET` | you generate | `runtime.env` | At least 32 random bytes |
| `BETTER_AUTH_URL` | `http://localhost:3001` | `runtime.env` | Production: `https://lkfashionmart.com` |
| `CLIENT_URL` | `http://localhost:3000` | `site.env` | Public origin, no path or trailing slash |
| `BETTER_AUTH_TRUSTED_PROXIES` | unset | `runtime.env` | `127.0.0.1` behind local Nginx |
| `BETTER_AUTH_IP_ADDRESS_HEADER` | unset | `runtime.env` | Alternative to the above; production needs exactly one of the two |
| `ORDER_PII_ENCRYPTION_KEY` | you generate | `runtime.env` | Canonical base64url of 32 bytes. Keep it stable and backed up |
| `ORDER_PII_KEYRING` | unset | `runtime.env` | For key rotation. JSON with `activeKeyId` and `keys`, which must include `legacy`. Replaces the single key |
| `API_INTERNAL_URL` | `http://localhost:3001` | set by PM2 | Where Next.js forwards `/api/*`. Required to build or run in production |
| `GTM_CONTAINER_ID` | unset | `site.env` | Optional, for example `GTM-XXXXXXX`. Empty disables analytics |

### Database and Redis

| Variable | Local default | Production file | Notes |
| --- | --- | --- | --- |
| `POSTGRES_HOST`, `POSTGRES_PORT` | `127.0.0.1`, `5432` | `runtime.env`, `migration.env` | Production host name must match the TLS certificate |
| `POSTGRES_DB` | `lkfashionmart_local` | `runtime.env`, `migration.env` | Production: `lkfashionmart_production` |
| `POSTGRES_USER` | `lkfashionmart_local_admin` | `runtime.env`, `migration.env` | Production: the restricted runtime role |
| `POSTGRES_PASSWORD` | in the example file | `runtime.env` | |
| `MIGRATION_POSTGRES_USER`, `MIGRATION_POSTGRES_PASSWORD` | unset | `migration.env` | Separate role that owns the database |
| `POSTGRES_SSL_CA_FILE` | unset | `runtime.env`, `migration.env` | CA certificate. TLS is always verified in production |
| `REDIS_URL` | local password URL | `runtime.env` | |
| `REDIS_PASSWORD`, `REDIS_PORT` | in the example file | — | Used by Docker Compose only |
| `BETTER_AUTH_REDIS_KEY_PREFIX` | `better-auth:` | `runtime.env` | Template: `lkfashionmart:auth:` |
| `CART_REDIS_KEY_PREFIX` | `lkfashionmart:cart:guest:` | `runtime.env` | Template: `lkfashionmart:cart:` |
| `THROTTLER_REDIS_KEY_PREFIX` | `lkfashionmart:throttler:` | `runtime.env` | |
| `CATALOG_CACHE_KEY_PREFIX` | built-in default | `runtime.env` | Template: `lkfashionmart:catalog:` |

### Integrations

| Variable | Notes |
| --- | --- |
| `R2_ACCOUNT_ID` | 32-character hexadecimal Cloudflare account ID |
| `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY` | R2 API token credentials |
| `R2_BUCKET_NAME` | `lkfashionmart-media` |
| `PATHAO_CLIENT_ID`, `PATHAO_CLIENT_SECRET`, `PATHAO_USERNAME`, `PATHAO_PASSWORD`, `PATHAO_WEBHOOK_SECRET` | Set all five, or leave all five empty to disable Pathao |

---

## External services

### Cloudflare R2 (images)

1. Create a private bucket named `lkfashionmart-media`.
2. Create an API token limited to reading and writing objects in that bucket.
3. Set the four `R2_*` values and restart the API.
4. Optionally check the connection. This writes and deletes temporary objects:

   ```bash
   pnpm --filter @lkfashionmart/api test:r2:live
   ```

Use a separate bucket and token for local development.

### Pathao (courier)

> **Current state:** no credentials yet, so Pathao stays disabled. Nothing else needs
> configuring; when they arrive, follow the steps below.

Pathao uses its **live** API (`https://api-hermes.pathao.com`); there is no
sandbox switch, so bookings made with real credentials are real.

1. Get the merchant API credentials from the Pathao Merchant Panel.
2. Register the webhook `https://lkfashionmart.com/api/v1/delivery/pathao/webhook`
   with a secret that matches `PATHAO_WEBHOOK_SECRET`.
3. Locally, set the five values in `.env.local`. In production, set them as GitHub
   secrets. **Every deployment rewrites the `PATHAO_*` lines in `runtime.env` from
   GitHub**, so editing them on the server does not persist, and empty secrets
   disable Pathao.
4. Verify a real booking, webhook delivery, and **Sync status** before relying on
   it. See [production readiness](docs/integrations/pathao-production-readiness.md).

### Google Tag Manager (optional)

Set `GTM_CONTAINER_ID` in the server's `site.env` and restart the application
service. The container loads only in production, on requests whose host matches an
HTTPS `CLIENT_URL`. See the [GTM checklist](docs/analytics/gtm-production-checklist.md).

### Brand artwork

The files in [`apps/web/public/`](apps/web/public/) are placeholders. Replace
`lkfashionmart-logo.svg`, `lkfashionmart-icon.svg`, and `lkfashionmart-social.png`
(1200 × 630), keeping the names, or upload images in the storefront settings.

---

## Commands and testing

Run from the repository root.

| Command | Purpose |
| --- | --- |
| `pnpm dev` | Start infrastructure, migrate, run all apps |
| `pnpm dev:infra` / `pnpm dev:infra:stop` | Start or stop PostgreSQL and Redis |
| `pnpm dev:web` / `pnpm dev:api` | Run one app (infrastructure must be running) |
| `pnpm build` | Production build; see the note below |
| `pnpm typecheck` / `pnpm lint` / `pnpm test` | Static checks and unit tests |
| `pnpm format` / `pnpm format:check` | Apply or verify Prettier formatting |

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

node --test infrastructure/production/host/*.test.cjs   # server helper tests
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
4. Classify it as `compatible` or `maintenance` in
   [`migration-impact.json`](infrastructure/production/migration-impact.json).
   An unclassified new migration fails the release.
5. When adding or removing tables, update `runtimeTableGrants` in
   `apps/api/src/platform/database/grant-runtime-privileges.ts`. If you add
   sequences, user-defined types, or `SECURITY DEFINER` routines, review the grant
   policy and revoke `PUBLIC` execution.

Never edit or delete a migration that has been released.

---

## Production deployment

Target: one Ubuntu 24.04 x64 server with shared Nginx, PM2, PostgreSQL 16, and
private Redis. GitHub Actions builds, tests, and deploys; nothing is built on the
server. Read the
[hosting architecture](docs/architecture/lkfashionmart-production-hosting.md)
before starting. It explains the security boundaries behind these steps.

> **A push to `main` starts a production deployment.** It stops at the first check
> until a version tag exists. Create that tag only after steps 1 to 5.
>
> The workflow has **no manual approval for `maintenance` migrations**: the
> classification is recorded but does not pause the release, although the hosting
> document describes a manual dispatch. To require approval, add required
> reviewers to the GitHub environment, if your plan supports them.

### 1. Server software and DNS

- Point `lkfashionmart.com` and `www.lkfashionmart.com` at the server.
- Install Node.js (the version in `.node-version`, available at `/usr/bin/node`),
  PM2 (`/usr/local/bin/pm2-runtime`), PostgreSQL 16 with TLS, Redis, Nginx,
  Certbot, and logrotate.

### 2. Users and directories (as root)

```bash
groupadd --system lkfashionmart-code
useradd --system --user-group --no-create-home --shell /usr/sbin/nologin lkfashionmart
useradd --system --user-group --no-create-home --shell /usr/sbin/nologin lkfashionmart-migrate
useradd --user-group --create-home --shell /bin/bash lkfashionmart-deploy
for account in lkfashionmart lkfashionmart-migrate lkfashionmart-deploy; do
  usermod -aG lkfashionmart-code "$account"
done

install -d -o root -g root -m 0755 /srv/sites /etc/sites /etc/sites/lkfashionmart
install -d -o root -g lkfashionmart-code -m 2750 /srv/sites/lkfashionmart
install -d -o lkfashionmart-deploy -g lkfashionmart-code -m 2750 /srv/sites/lkfashionmart/releases
install -d -o root -g lkfashionmart-code -m 2750 /srv/sites/lkfashionmart/shared
install -d -o root -g lkfashionmart -m 2770 /srv/sites/lkfashionmart/shared/next-cache
install -d -o lkfashionmart-deploy -g lkfashionmart-deploy -m 0700 /srv/sites/lkfashionmart/incoming
chmod g-s /srv/sites/lkfashionmart/incoming   # the deploy script requires exactly 0700
```

Create a dedicated deployment SSH key. Add the public key, prefixed with
`restrict`, to `/home/lkfashionmart-deploy/.ssh/authorized_keys`, and keep the
home directory, `.ssh`, and that file owned by `root` and not writable by the
deploy account.

### 3. Database and Redis

Create the two roles and the database, with your own strong passwords:

```sql
CREATE ROLE lkfashionmart_migrator LOGIN PASSWORD '<migration password>';
CREATE ROLE lkfashionmart_runtime  LOGIN PASSWORD '<runtime password>';
CREATE DATABASE lkfashionmart_production OWNER lkfashionmart_migrator;
```

Do not grant the runtime role any memberships or extra privileges. The release's
migration step applies the table grants itself and rejects an over-privileged
role.

For Redis, create an ACL user `lkfashionmart` limited to the key prefixes listed
above. The template uses Redis database 4.

### 4. Server configuration files

From a checkout of this repository on the server, as root:

```bash
cd infrastructure/production/host

install -o root -g lkfashionmart         -m 0640 runtime.env.example   /etc/sites/lkfashionmart/runtime.env
install -o root -g lkfashionmart         -m 0640 site.env.example      /etc/sites/lkfashionmart/site.env
install -o root -g lkfashionmart-migrate -m 0640 migration.env.example /etc/sites/lkfashionmart/migration.env
install -o root -g root -m 0644 ecosystem.config.cjs /etc/sites/lkfashionmart/ecosystem.config.cjs

install -o root -g root -m 0644 lkfashionmart-pm2.service        /etc/systemd/system/
install -o root -g root -m 0644 'lkfashionmart-migration@.service' /etc/systemd/system/
install -o root -g root -m 0644 logrotate.lkfashionmart          /etc/logrotate.d/lkfashionmart

bash install-migration-autostart.sh     # migration wrapper, Pathao helper, sudo rules
systemctl daemon-reload
systemctl enable lkfashionmart-pm2.service   # do not start it before the first release
```

Then:

- Replace every `__PLACEHOLDER__` in the three `.env` files. The domain is
  `lkfashionmart.com`. Run these `install` commands only once, because repeating
  them overwrites your values.
- Install the PostgreSQL CA certificate as
  `/etc/sites/lkfashionmart/postgres-ca.pem`, readable by both service accounts.
- Copy [`nginx/lkfashionmart.conf.template`](infrastructure/production/host/nginx/lkfashionmart.conf.template)
  into your Nginx configuration, replace `__LKFASHIONMART_DOMAIN__`, obtain a
  certificate covering the apex and `www`, then run `nginx -t` and reload.

### 5. GitHub

Create an environment named `lkfashionmart-production`, restricted to `main`.

| Type | Name | Value |
| --- | --- | --- |
| Variable | `LKFASHIONMART_DEPLOY_HOST` | Server host name or IP address |
| Variable | `LKFASHIONMART_DEPLOY_PORT` | SSH port, usually `22` |
| Variable | `LKFASHIONMART_DEPLOY_USER` | `lkfashionmart-deploy` |
| Variable | `LKFASHIONMART_PUBLIC_BASE_URL` | `https://lkfashionmart.com` |
| Secret | `LKFASHIONMART_DEPLOY_SSH_KEY` | Private deployment key |
| Secret | `LKFASHIONMART_DEPLOY_KNOWN_HOSTS` | Server host key line, verified through a trusted channel |
| Secret | the five `PATHAO_*` names | Optional; all or none |

Database passwords stay on the server and are never stored in GitHub.

### 6. First release

The release needs a baseline version tag. Tag the commit you want to release and
push the tag **before** pushing `main`:

```bash
git tag -a v0.0.0 -m "Initial release baseline"
git push origin v0.0.0
git push origin main
```

The workflow runs CI, packages and smoke-tests the release, provisions Pathao
settings, copies the release to the server, runs migrations, activates it, and
checks the public site.

### 7. First production superadmin

Sign up on the live site, find your user ID in the database, then on the server:

```bash
cd /srv/sites/lkfashionmart/releases/current/api
sudo -u lkfashionmart env NODE_ENV=production /usr/bin/node \
  --env-file=/etc/sites/lkfashionmart/runtime.env \
  dist/platform/authorization/bootstrap-superadmin.js <user-id> --reason "Initial owner setup"
```

### Later releases

Push to `main`. Each successful deployment records the next version tag. If a
release fails its health checks it stays active, so fix forward with a new commit.
Back up the database and the encryption key separately, and test restoring both.

### Building a release package locally

Requires the exact Node.js version in `.node-version` and a clean Git worktree:

```bash
node infrastructure/production/package-release.mjs \
  --tag v0.0.1 --commit "$(git rev-parse HEAD)" --out-dir /tmp/lkfashionmart-release
```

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

| Symptom | Cause and fix |
| --- | --- |
| `copy infrastructure/local/.env.example to .env.local first` | Create the local environment file |
| Docker "permission denied" | Add your user to the `docker` group and log in again |
| Port 3000, 3001, 5432, or 6379 in use | Stop the other process or container; database ports can be changed with `POSTGRES_PORT` and `REDIS_PORT` (update `REDIS_URL` too) |
| Proxy errors right after `pnpm dev` | The API is still starting; wait for it |
| Image upload fails | The `R2_*` values are missing or invalid |
| Build fails with `API_INTERNAL_URL must be configured` | Set it for the build |
| Build fails on `git rev-parse` | Make a first commit or set `RELEASE_COMMIT_SHA` |
| Release fails with "A stable release baseline tag is required" | Push a `vX.Y.Z` tag, see [First release](#6-first-release) |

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
- [Production hosting and release architecture](docs/architecture/lkfashionmart-production-hosting.md)
- [E-commerce blueprint](docs/architecture/ecommerce-blueprint.md) and [roadmap](docs/architecture/ecommerce-implementation-roadmap.md)
- [Backend standards and reference](docs/backend/README.md)
- [API README](apps/api/README.md) and [web README](apps/web/README.md)

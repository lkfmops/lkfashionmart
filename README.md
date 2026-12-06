# LK Fashion Mart — Bangladesh Apparel Commerce

Full-stack TypeScript monorepo powered by **pnpm workspaces** and **Node.js 24 LTS**.

The implemented product slice is a clothing storefront with an admin catalog,
inventory, Bangladesh delivery quotes, COD order operations, and Pathao
fulfillment. The admin overview reads its operational order metrics from a
dedicated API endpoint. Online payment, courier settlement, returns accounting,
and profit reporting are outside the current implementation. See the
[implementation roadmap](docs/architecture/ecommerce-implementation-roadmap.md)
and [dashboard metric definitions](docs/architecture/commerce-dashboard-metrics.md).

> **Status:** not yet deployed. The local setup and the Docker images are tested
> end to end (`infrastructure/docker/smoke-test.sh`). The server steps have not
> been run on the real host yet.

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
| Brand colour                | `#7b2220`                                           | Built in (the default)                                                                                                                                           |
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

Local values live in `infrastructure/local/.env.local`. In production,
`init-server.sh` generates every secret and writes three files in
`/etc/sites/lkfashionmart/` (`runtime.env` for the API, `migration.env` for
migrations, `web.env` for the storefront). You only edit the few values marked
"you add" below.

### Application settings

| Variable                        | Local default           | Production file          | Notes                                                                                                      |
| ------------------------------- | ----------------------- | ------------------------ | ---------------------------------------------------------------------------------------------------------- |
| `BETTER_AUTH_SECRET`            | you generate            | `runtime.env`            | At least 32 random bytes                                                                                   |
| `BETTER_AUTH_URL`               | `http://localhost:3001` | `runtime.env`            | Production: `https://lkfashionmart.com`                                                                    |
| `CLIENT_URL`                    | `http://localhost:3000` | `runtime.env`, `web.env` | Public origin, no path or trailing slash                                                                   |
| `BETTER_AUTH_TRUSTED_PROXIES`   | unset                   | `runtime.env`            | Set automatically to the storefront container's address                                                    |
| `BETTER_AUTH_IP_ADDRESS_HEADER` | unset                   | `runtime.env`            | Alternative to the above; production needs exactly one of the two                                          |
| `ORDER_PII_ENCRYPTION_KEY`      | you generate            | `runtime.env`            | Canonical base64url of 32 bytes. Keep it stable and backed up                                              |
| `ORDER_PII_KEYRING`             | unset                   | `runtime.env`            | For key rotation. JSON with `activeKeyId` and `keys`, which must include `legacy`. Replaces the single key |
| `API_INTERNAL_URL`              | `http://localhost:3001` | `web.env`                | Where Next.js forwards `/api/*`. Fixed at build time (`http://api:3001` in the images)                     |
| `GTM_CONTAINER_ID`              | unset                   | `web.env`                | Optional, for example `GTM-XXXXXXX`. Empty disables analytics                                              |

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
3. Set the four `R2_*` values (locally in `.env.local`; on the server in
   `/etc/sites/lkfashionmart/runtime.env`, see [Production deployment](#production-deployment))
   and restart the API.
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
3. Locally, set the five values in `.env.local`. On the server, set them in
   `/etc/sites/lkfashionmart/runtime.env` and restart the API (see
   [Changing settings](#changing-settings)). Set all five or none: a partial set
   stops the API from starting.
4. Verify a real booking, webhook delivery, and **Sync status** before relying on
   it. See [production readiness](docs/integrations/pathao-production-readiness.md).

### Google Tag Manager (optional)

Set `GTM_CONTAINER_ID` in the server's `/etc/sites/lkfashionmart/web.env` and
restart the storefront (see [Changing settings](#changing-settings)). The container loads only in production, on requests whose host matches an
HTTPS `CLIENT_URL`. See the [GTM checklist](docs/analytics/gtm-production-checklist.md).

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

**How it works.** On every push to `main`, GitHub runs CI, builds two container
images (API and storefront), tests them end to end, and publishes them to the
GitHub container registry tagged with the commit. Nothing deploys automatically.
You release by running one command on the server, which pulls those exact images
(pinned by digest), backs up the database, migrates, restarts, and checks health.

```text
Internet -> host Nginx (80/443) -> 127.0.0.1:3100 -> web -> api -> postgres (TLS)
                                                              \-> redis
```

Only the storefront publishes a port, on loopback. The API, database and Redis
stay on a private container network. Secrets are root-owned files mounted into
containers read-only; the database and Redis run on their own volumes. The
design follows Docker's and OWASP's container guidance (non-root users, dropped
capabilities, read-only filesystems, no Docker socket, loopback-only publishing).

The server in this project is shared with another site, so everything here is
named `lkfashionmart` and nothing touches the other site's files or Nginx config.

### What you need first

- DNS for `lkfashionmart.com` and `www` pointing at the server (done).
- A **Cloudflare R2** bucket and token. Required: the API will not start without it.
- A GitHub **classic token with only `read:packages`**, for the server to pull images.

### Step 1: Install Docker Engine (once, on the server, as root)

This is the official procedure from Docker's Ubuntu installation guide.

```bash
apt-get update && apt-get install -y ca-certificates curl
install -m 0755 -d /etc/apt/keyrings
curl -fsSL https://download.docker.com/linux/ubuntu/gpg -o /etc/apt/keyrings/docker.asc
chmod a+r /etc/apt/keyrings/docker.asc
echo "deb [arch=$(dpkg --print-architecture) signed-by=/etc/apt/keyrings/docker.asc] https://download.docker.com/linux/ubuntu $(. /etc/os-release && echo "${UBUNTU_CODENAME:-$VERSION_CODENAME}") stable" > /etc/apt/sources.list.d/docker.list
apt-get update
apt-get install -y docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin
docker --version && docker compose version
```

Installing Docker adds its own firewall rules and turns on IP forwarding. This
setup publishes only `127.0.0.1:3100`, so nothing new becomes reachable from the
internet. Check afterwards that the other site still works.

### Step 2: Get the server files from GitHub (once, on the server)

The server reads the repository with a **deploy key**: a read-only SSH key that
works for this one repository only. Nothing is copied from your own computer.

1. Create the key on the server:

   ```bash
   ssh-keygen -t ed25519 -N "" -f /root/.ssh/lkfashionmart_deploy -C lkfashionmart-vps
   cat /root/.ssh/lkfashionmart_deploy.pub
   ```

2. On GitHub: repository **Settings → Deploy keys → Add deploy key**. Title
   `lkfashionmart-vps`, paste the printed public key, and leave **Allow write
   access unticked**.

3. Tell SSH to use that key for this repository, then fetch only the server files:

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
   git -C /srv/sites/lkfashionmart/repo sparse-checkout set infrastructure/docker
   ```

   On the first connection SSH shows GitHub's host key fingerprint. Accept it
   only if it matches the one GitHub publishes in its docs ("GitHub's SSH key
   fingerprints"); for Ed25519 it is `SHA256:+DiY3wvvV6TuJJhbpZisF/zLDA0zPMSvHdkr4UvCOqU`.

To update the server files later: `git -C /srv/sites/lkfashionmart/repo pull`.

### Step 3: Create secrets and certificates (once, on the server)

```bash
sudo /srv/sites/lkfashionmart/repo/infrastructure/docker/init-server.sh lkfashionmart.com
```

It generates every password and key, a private certificate authority for the
database, and the three env files. It refuses to run a second time, so it cannot
overwrite anything. **Then copy the order-data key to a safe place off the server:**

```bash
sudo grep ORDER_PII_ENCRYPTION_KEY /etc/sites/lkfashionmart/runtime.env
```

Without that key, saved order data cannot be read, even from a backup.

Now add your R2 values:

```bash
sudo nano /etc/sites/lkfashionmart/runtime.env      # fill the four R2_* lines
sudo chown 61001:61001 /etc/sites/lkfashionmart/runtime.env
sudo chmod 0400 /etc/sites/lkfashionmart/runtime.env
```

### Step 4: Log in to the registry (once, on the server)

```bash
sudo docker login ghcr.io -u lkfmops
```

It asks for a password: paste the `read:packages` token (nothing is shown) and press Enter.

### Step 5: Nginx and the HTTPS certificate (on the server)

This adds one new site file; the existing site's configuration is not touched.
The first file is a temporary HTTP-only site used to get the certificate.

```bash
OPS=/srv/sites/lkfashionmart/repo/infrastructure/docker
sudo cp $OPS/nginx/lkfashionmart.http.conf /etc/nginx/sites-available/lkfashionmart
sudo ln -s /etc/nginx/sites-available/lkfashionmart /etc/nginx/sites-enabled/lkfashionmart
sudo nginx -t && sudo systemctl reload nginx

sudo certbot certonly --webroot -w /var/www/letsencrypt -d lkfashionmart.com -d www.lkfashionmart.com

sudo cp $OPS/nginx/lkfashionmart.conf /etc/nginx/sites-available/lkfashionmart
sudo nginx -t && sudo systemctl reload nginx
```

Certbot renews the certificate through the server's existing renewal timer.

### Step 6: First release

Push to `main` and wait for the **Release images** workflow to succeed. Its summary
prints the exact command. Otherwise use the commit hash from `git rev-parse origin/main`.

```bash
git -C /srv/sites/lkfashionmart/repo pull
sudo /srv/sites/lkfashionmart/repo/infrastructure/docker/deploy.sh <full-40-character-commit-sha>
```

On success it prints `Release <sha> is live.` and the site answers at
`https://lkfashionmart.com`.

### Step 7: First superadmin

Sign up on the live site, then:

```bash
OPS=/srv/sites/lkfashionmart/repo/infrastructure/docker
dc() { sudo docker compose --project-directory $OPS --env-file /srv/sites/lkfashionmart/release.env -f $OPS/compose.yaml "$@"; }
dc exec postgres psql -U lkfashionmart_admin -d lkfashionmart_production \
  -c 'SELECT id, email FROM identity."user";'
dc run --rm migrate bootstrap-admin <user-id> --reason "Initial owner setup"
```

### Everyday operations

These use the same two shortcuts as Step 7 (`OPS` and `dc`); define them again after logging in.

| Task                              | Command                                                                                                         |
| --------------------------------- | --------------------------------------------------------------------------------------------------------------- |
| Release a new version             | `git -C /srv/sites/lkfashionmart/repo pull && sudo $OPS/deploy.sh <commit-sha>`                                 |
| Roll back to the previous release | `sudo $OPS/deploy.sh rollback` (database changes are not undone)                                                |
| Status                            | `dc ps`                                                                                                         |
| Logs                              | `dc logs -f --tail 100 api` (or `web`, `postgres`, `redis`)                                                     |
| Backups                           | Automatic every 6 hours in `/srv/sites/lkfashionmart/backups`, keeping 14 days; also taken before every release |
| Backup by hand                    | `sudo $OPS/backup.sh`                                                                                           |

#### Changing settings

Edit the file, restore its owner and mode, restart the container:

```bash
sudo nano /etc/sites/lkfashionmart/runtime.env        # API: R2, Pathao
sudo chown 61001:61001 /etc/sites/lkfashionmart/runtime.env && sudo chmod 0400 /etc/sites/lkfashionmart/runtime.env
dc restart api

sudo nano /etc/sites/lkfashionmart/web.env            # storefront: GTM
sudo chown 61002:61002 /etc/sites/lkfashionmart/web.env && sudo chmod 0400 /etc/sites/lkfashionmart/web.env
dc restart web
```

#### Restoring a backup

Stop the application, restore into the database, start it again:

```bash
dc stop web api
dc exec -T postgres pg_restore -U lkfashionmart_admin -d lkfashionmart_production \
  --clean --if-exists --no-owner < /srv/sites/lkfashionmart/backups/<file>.dump
dc start api web
```

Copy backups off the server regularly (for example `rsync` to your computer or a
second R2 bucket); a backup on the same disk does not survive losing the server.
Practise a restore into a scratch database before you rely on it.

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
| `deploy.sh` stops with "R2_... is empty"                     | Add the Cloudflare R2 values to `/etc/sites/lkfashionmart/runtime.env`                                                            |
| `deploy.sh` says an image is not found                       | Wait for the "Release images" workflow to finish for that commit, and check `docker login ghcr.io`                                |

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

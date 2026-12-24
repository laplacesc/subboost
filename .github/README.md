# SubBoost Fork _(subboost)_

[![standard-readme compliant](https://img.shields.io/badge/readme%20style-standard-brightgreen.svg)](https://github.com/RichardLitt/standard-readme)

Self-hosted SubBoost fork for Clash/Mihomo subscriptions with GitHub sign-in and account tiers

English | [简体中文](README.zh.md)

This repository ([laplacesc/subboost](https://github.com/laplacesc/subboost)) is based on the official [SubBoost](https://subboost.org/) 2.12.0 and adds GitHub sign-in, account levels and account management to the self-hosted edition (`local/`). It is for personal use only.

For the original official documentation, see [README.md](../README.md) / [README-CN.md](../README-CN.md). Those two files are not modified.

## Table of Contents

- [Install](#install)
- [Usage](#usage)
- [Changes from upstream](#changes-from-upstream)
- [Keeping upstream merges easy](#keeping-upstream-merges-easy)
- [Maintainers](#maintainers)
- [Contributing](#contributing)
- [License](#license)

## Install

**Do not** deploy this fork with the upstream `SubBoost/subboost` images, installer or update source; doing so reverts to the official version, which cannot read the migrated account structure. Instances installed with `install.sh` from this repository's [Releases](https://github.com/laplacesc/subboost/releases) upgrade with `subboost update`. On any other instance, first make sure `SUBBOOST_RELEASE_URL` in `.env` points to `laplacesc/subboost`. The steps below build from source.

```bash
git clone https://github.com/laplacesc/subboost.git
cd subboost
```

### Dependencies

- Docker and the Docker Compose plugin on the deployment host
- Docker Buildx on the development machine (option 2 only)

### Option 1: Build from source on the deployment host

For the complete steps (initializing a new instance, configuring the GitHub OAuth App, upgrading an existing instance, rolling back), see [docs/fork-self-hosting.md](../docs/fork-self-hosting.md). Core command:

```bash
docker compose -p subboost --env-file .env \
  -f local/docker-compose.yml -f local/docker-compose.fork.yml up -d --build
```

### Option 2: Build the image locally and transfer it to a low-spec host

When the deployment host does not have enough memory or disk to build (for example, an ARM soft router with 2 GB of memory), cross-build on a development machine and transfer the image over:

```bash
# on the dev machine, from the repository root
docker buildx build --platform linux/arm64 -f local/Dockerfile \
  -t subboost-fork:<version> --load .
docker save subboost-fork:<version> | gzip | ssh <host> 'gunzip | docker load'
```

In the Compose directory on the deployment host (next to the official `docker-compose.yml`), create `docker-compose.fork.yml`:

```yaml
services:
  app:
    image: subboost-fork:<version>
    environment:
      GITHUB_OAUTH_CLIENT_ID: ${GITHUB_OAUTH_CLIENT_ID:-}
      GITHUB_OAUTH_CLIENT_SECRET: ${GITHUB_OAUTH_CLIENT_SECRET:-}
```

Reuse the existing instance's Compose project name, data volumes and `.env`. First follow the [upgrade guide](../docs/fork-self-hosting.md#升级已有实例和回退) to stop the old `app` and `cron` and back up the configuration and database, then start:

```bash
docker compose -p subboost --env-file .env \
  -f docker-compose.yml -f docker-compose.fork.yml up -d app cron
```

Migrations run automatically when the container starts. After confirming that password sign-in and existing subscription links work, fill in `GITHUB_OAUTH_CLIENT_ID` and `GITHUB_OAUTH_CLIENT_SECRET` in `.env` and run the `up -d app` command above again. The OAuth App callback URL is `${APP_URL}/api/auth/github/callback`.

### Updating

To upgrade, rebuild the image from the new code with a different tag, change `image` in `docker-compose.fork.yml`, and run the same command. For rolling back, see [docs/fork-self-hosting.md](../docs/fork-self-hosting.md#升级已有实例和回退): switching back to the old image is not enough; you need to restore the pre-upgrade database backup.

### Notes

- Once GitHub sign-in is enabled, anyone who can complete GitHub authorization can register (Level 1). Levels only limit resource counts; they are not a registration allowlist.
- `.env` contains the OAuth Secret and application keys; set its permissions to `600` and do not commit it to the repository.

## Usage

On a new instance, open the following URL to initialize the password administrator; an upgraded instance keeps its existing password and sessions. [docs/fork-self-hosting.md](../docs/fork-self-hosting.md) covers configuration and enabling GitHub sign-in.

```text
${APP_URL}/login#setup-token=<LOCAL_SETUP_TOKEN>
```

View the application logs from the repository root:

```bash
docker compose -p subboost --env-file .env \
  -f local/docker-compose.yml -f local/docker-compose.fork.yml logs app
```

## Changes from upstream

### Account model

- There is still only one account table, `LocalAdmin`; no new user table was created. The `ownerId` associations of existing subscriptions, templates and other data, as well as JWT sessions, are unchanged.
- New fields: `accountKind` (`PASSWORD` / `GITHUB`), `accountLevel`, `githubId`, `githubLogin`, `displayName`, `avatarUrl`; `username` and `passwordHash` are now nullable.
- The migration `local/prisma/migrations/20261124090000_github_accounts` backfills the sole pre-upgrade administrator as `PASSWORD` + Level 4. If an old database has more than one administrator, the migration fails outright instead of picking one to authorize.

### GitHub sign-in

- Uses the web flow of a GitHub OAuth App, with state and PKCE kept in a signed, short-lived cookie, and requests only public identity information.
- Accounts are created or updated atomically by numeric GitHub ID, so a renamed user still maps to the same account; the first sign-in gets Level 1.
- GitHub accounts cannot sign in with a password. When `GITHUB_OAUTH_CLIENT_ID` or `GITHUB_OAUTH_CLIENT_SECRET` is not configured, the login page does not show the GitHub entry, and password sign-in and the setup flow are unaffected.
- Code: `local/src/lib/github-oauth*.ts`, `local/app/api/auth/github/`, `local/src/components/github-login-entry.tsx`.

### Account levels and quotas

| Level | Subscriptions | Templates | Max nodes/subscription | Import sources/types | Notes |
| --- | --- | --- | --- | --- | --- |
| Level 1 | 1 | 1 | 100 | 2 | Default on first GitHub sign-in |
| Level 2 | 1 | 1 | 200 | 3 | |
| Level 3 | 5 | 5 | 1000 | 10 | |
| Level 4 | 9999 | 9999 | 10000 | Unlimited | Password administrator only; cannot be changed |

- Quotas are defined in `local/src/lib/account-quota.ts`; changing the values only requires editing this one place.
- Quotas are checked on the server, inside an account row lock (`local/src/lib/account-quota-store.ts`); exceeding one returns `403 QUOTA_EXCEEDED`.
- Downgrading does not delete existing data: over-quota resources can be kept, but usage cannot increase further in an over-quota dimension. For manual refreshes and scheduled jobs, the node limit is the larger of the current quota and the saved node count, and never exceeds the system hard limit.
- The setting that allows importing from LAN/insecure sources only applies to requests made by the password administrator themselves.

### Account management page

- After the password administrator signs in, Account Management (账户管理) appears in the top menu. The page is `/dashboard/accounts` and the API is `local/app/api/admin/accounts/`.
- You can view all accounts, delete GitHub accounts (cascading to their subscriptions and templates), and set GitHub accounts to Level 1–3. The administrator cannot be deleted or have their level changed.
- Modifying requests require a same-origin `Origin`.
- The account settings page shows the sign-in method, level and quota usage (`local/src/components/account-profile-card.tsx`).

## Keeping upstream merges easy

- Put new features in new files where possible, and mark new code files with `Fork extension` at the top.
- Make only small, necessary changes to existing official files: inserting entry points, passing `ownerId`, and calling quota checks.
- Only one line in the shared packages was changed: the public publishing toggle in `packages/ui/src/templates/template-upload-dialog.tsx` got a `showVisibilityControls &&` condition.
- For source builds, deployment differences live in a separate override file, `local/docker-compose.fork.yml`; the official `local/docker-compose.yml` is not modified. The Release Compose file, `local/docker-compose.image.yml`, includes the GitHub sign-in settings directly.
- Design and requirements are recorded in `openspec/specs/local-*` and `openspec/changes/archive/2026-11-25-add-github-account-levels/`.

To merge upstream updates:

```bash
git remote add upstream https://github.com/SubBoost/subboost.git   # run once
git fetch upstream
git merge upstream/main
```

Conflicts mostly occur in the few official files mentioned above and in the Prisma schema. After merging, check that any new official migration directory names sort after the fork migration `20261124090000_github_accounts`, then run:

```bash
npm ci
npm run typecheck
npm run test:unit
```

Tests involving the database need a PostgreSQL instance, passed in through `MIGRATION_TEST_DATABASE_URL`, for example `postgresql://sb:sb@localhost:55432/postgres`.

## Maintainers

[@laplacesc](https://github.com/laplacesc)

## Contributing

Issues are disabled on this fork. Ask questions about the upstream product at [SubBoost/subboost](https://github.com/SubBoost/subboost/issues); ask questions about this fork via [@laplacesc](https://github.com/laplacesc). Pull requests for fork-specific changes are accepted; run `npm run typecheck` and `npm run test:unit` first.

## License

[AGPL-3.0-only](../LICENSE) © [SubBoost](https://github.com/SubBoost/subboost)

# Production deployment: self-hosted, not Azure

We originally planned to host TimeHero on Azure and decided not to. Production
runs on our own server with Docker Compose. Addresses, accounts and network
details are deliberately left out of this public repository.

## What runs where

| Piece | Setup |
|---|---|
| Server | Ubuntu 26.04 LTS virtual machine on Hyper-V, on an isolated network segment |
| App | `docker-compose.yml`: `db` (PostgreSQL 17), `migrate`, `app`, `jobs` |
| Location | Git checkout in `/opt/timehero-oss` |
| Images | Built on the server from the checkout, not pulled from a registry |
| Access | Cloudflare Tunnel to `localhost:3000`; no inbound ports |
| Sign-in | Microsoft Entra ID |
| Email | SMTP through Microsoft 365 |
| Scheduled jobs | The `jobs` container |
| Backups | Nightly `pg_dump`, kept 14 days, in `/var/backups/timehero`, plus VM backups |

Files that exist only on the server: `.env.docker` (secrets), `.env` (pinned
release and image name) and `docker-compose.override.yml` (binds the app to
`127.0.0.1`).

## Releasing and upgrading

1. Branch, open a pull request, merge to `main`.
2. A repository admin, or another permitted maintainer, creates a `vX.Y.Z` tag.
3. On the server:

```bash
sudo timehero-upgrade --status
sudo timehero-upgrade vX.Y.Z --dry-run   # read the output first
sudo timehero-upgrade vX.Y.Z
sudo timehero-upgrade --rollback         # if needed
```

The script backs up the database, builds the release, runs migrations and rolls
back the code if the new version is not healthy. Migrations are not reversed.
It is installed on the server and is not part of this repository.

**Merging to `main` changes nothing in production. Nothing deploys
automatically.**

## Azure files

`infra/`, `docs/AZURE-SETUP.md` and `.github/workflows/deploy.yml` are not used
by our deployment. `deploy.yml` and `jobs.yml` skip while the Azure and job
variables are unset. Leave those variables unset.

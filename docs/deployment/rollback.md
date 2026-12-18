# Local Deployment and Rollback Procedure

## Scope

This procedure is for the Docker Compose deployment in this repository. It assumes the previous known-good application image or source commit is still available. It does not claim that a production rollback process has been exercised.

## Before deployment

1. Confirm the candidate commit has a green GitHub Actions build, lint, unit tests, and coverage gate.
2. Confirm the required repository secrets and environment variables are configured. Never commit `.env`.
3. Record the current deployed image tag/commit and the current database migration version.
4. Back up the SQL Server database using the team's approved backup procedure before applying a schema migration.
5. Confirm the compose file, database initialization, RabbitMQ, and mock-provider services are healthy.

## Deploy locally

```bash
# Pull the reviewed source revision
 git checkout main
 git pull --ff-only origin main

# Build and recreate the stack
 docker compose up -d --build

# Inspect services and readiness
 docker compose ps
 curl --fail http://localhost:5000/health
```

The repository's GitHub Actions `deploy-local` job is opt-in. It requires a self-hosted runner with Docker Compose access, repository variable `ENABLE_LOCAL_DEPLOY=true`, and repository secret `MSSQL_SA_PASSWORD`. The runner must have permission to access the intended local Docker host.

## Roll back an application-only failure

1. Stop the failing app container but keep the database and broker running.
2. Check out the previously recorded known-good commit or redeploy its immutable image tag.
3. Rebuild/recreate only the affected application service.
4. Check `/health`, inspect container logs, and execute a small non-destructive smoke test.
5. Record the failure, rollback commit/image, affected migration version, and verification result.

Example when deploying from a known-good Git commit:

```bash
 git checkout <KNOWN_GOOD_COMMIT>
 docker compose up -d --build app
 docker compose ps
 curl --fail http://localhost:5000/health
```

Replace `<KNOWN_GOOD_COMMIT>` with the real SHA recorded before the deployment; do not use a moving branch name as the rollback reference.

## Database migration rollback

Application rollback does not automatically reverse database changes. Before rolling back a migration:

- Inspect the migration's `down()` operation and confirm it is safe for the data currently stored.
- Prefer a forward-fix migration when a destructive rollback could lose data.
- Restore from a tested database backup if schema/data compatibility cannot be recovered safely.
- Do not run `knex migrate:rollback` blindly against a database containing important data.

## Post-rollback checks

- Application health endpoint returns HTTP 200 and `database: UP`.
- Payment, wallet, and ledger smoke tests behave as expected.
- RabbitMQ consumers reconnect and outstanding messages are visible/processed.
- No unintended schema downgrade or data loss occurred.
- The deployment record and GitHub Actions run link are added to the final evidence.

## Verification status

The rollback procedure is documented but has not been demonstrated against a running Docker stack in this work environment. The machine used to prepare the package does not have Docker installed. Perform and record the rollback exercise on the team's Docker host before marking it verified.

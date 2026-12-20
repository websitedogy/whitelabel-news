# Production API and worker processes

The backend builds two independent Node entry points. Production must run both from the same release:

- API: `npm run start:prod` (`node dist/main.js`)
- Worker: `npm run start:worker:prod` (`node dist/worker.js`)

Build the backend once with `npm ci && npm run build`, then configure two long-running process types/services. Both need the same database and Redis connection settings; the worker also needs the runtime settings used by scheduled publishing and other queue consumers. Keep at least one worker instance running. Do not run only the API and assume scheduled tasks are active.

The worker registers the recurring subscription lifecycle scheduler at startup and processes scheduled article jobs. Confirm both process types are healthy after deployment, then verify the `subscriptions-process-due` BullMQ scheduler exists and exercise a scheduled article in staging.

For systemd-based AWS EC2 instances, the repository includes service units in `deploy/systemd/`. Install both units, configure `/etc/whitelabel-news/backend.env` with the production runtime variables, then enable and start both:

```bash
sudo systemctl daemon-reload
sudo systemctl enable --now whitelabel-news-api.service whitelabel-news-worker.service
sudo systemctl is-active whitelabel-news-api.service whitelabel-news-worker.service
```

The service units expect the release at `/opt/whitelabel-news/backend`, a `whitelabel-news` system user/group, and Node at `/usr/bin/node`. Use the same release and environment file for API and worker. Store the environment file with root ownership and restrictive permissions. For other hosting platforms, configure the two process commands separately and keep at least one worker instance running.

## Revision-table permissions

The forward migration `backend/sql/migrations/20261220110000_tenant_revision_app_grants/migration.sql` grants `SELECT` and `INSERT` on both revision tables to `whitelabel_app`. The CI workflow applies this migration to an ephemeral PostgreSQL instance and exercises both operations under that role with RLS enabled.

After applying pending migrations in the target environment, verify the production role's table privileges with:

```sql
SELECT
  has_table_privilege('whitelabel_app', '"TenantHomepagePublishRevision"', 'SELECT') AS homepage_select,
  has_table_privilege('whitelabel_app', '"TenantHomepagePublishRevision"', 'INSERT') AS homepage_insert,
  has_table_privilege('whitelabel_app', '"TenantWebsitePageRevision"', 'SELECT') AS page_select,
  has_table_privilege('whitelabel_app', '"TenantWebsitePageRevision"', 'INSERT') AS page_insert;
```

This repository change does not apply the migration to production; run it through the approved database release procedure and verify with the actual production role.

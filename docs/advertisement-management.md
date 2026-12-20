# Advertisement management

Super Admins configure the advertisement placements included in each plan and
can further restrict placements for an individual tenant. A tenant's effective
allowance is always the intersection of its plan and tenant policy.

Tenant Owners and Admins manage creatives at `/admin/ads`. Supported placements
are header, below navigation, homepage banner, sidebar, in article, between
articles, footer, and mobile. Each slot can target all devices, desktop, or
mobile. Public rendering ignores disabled slots and placements not currently
allowed for the tenant.

The public site records impressions after at least half of an ad is visible and
records clicks when a linked creative is activated. Events contain the tenant,
slot, placement, event type, and timestamp; they do not store visitor identity
or IP data. Tenant reports are available from the ad management page for 7, 30,
or 90 days and show impressions, clicks, and click-through rate.

Relevant API routes:

- `GET /api/v1/admin/website-config` returns configured ads and effective
  placement allowances.
- `PUT /api/v1/admin/website-config` validates tenant ad slots against those
  allowances.
- `GET /api/v1/admin/ads/report?days=30` returns tenant-scoped ad metrics.
- `POST /api/v1/public/site/ads/events` records a validated public impression
  or click for an enabled, entitled slot.
- Super Admin plan and tenant controls are under
  `/api/v1/super-admin/plans` and `/api/v1/super-admin/tenants/:tenantId/ad-policy`.

# Subscription and Billing Engine

The platform provides tenant plan checkout, recurring Razorpay billing, scheduled plan changes, subscription price snapshots, and automated expiry/grace-period processing.

## Runtime setup

Configure these backend environment variables:

- `RAZORPAY_KEY_ID`
- `RAZORPAY_KEY_SECRET`
- `RAZORPAY_WEBHOOK_SECRET`

Configure the Razorpay webhook endpoint as `/api/v1/webhooks/razorpay` and subscribe to the payment and subscription events used by the application, including captured/failed payments, activation/charge/halt, and cancellation. The webhook signature is verified against the raw request body.

Run both the HTTP API and the worker process. The worker schedules due-subscription processing every 15 minutes. A paid period that expires without a successful renewal enters a seven-day grace period; after grace, billing-managed suspension is applied. A later confirmed payment reactivates a tenant only when billing itself suspended it.

## Tenant behavior

- Tenant owners and admins use `/admin/billing` to view their current plan and start a hosted checkout.
- A new or upgraded plan becomes active only after a confirmed payment.
- Downgrades are scheduled for the current period end. Moving to a free plan schedules recurring cancellation and applies the plan at period end.
- Plan prices and currency are snapshotted on each subscription so catalog price edits do not change existing recurring charges.
- Super Admin plan replacement is blocked for an active Razorpay-linked subscription. Use the tenant billing flow so the old provider subscription is replaced only after payment succeeds.

## Schema and rollout

The billing lifecycle migration is `backend/sql/migrations/20261220100000_subscription_billing_lifecycle/migration.sql`. It has **not** been applied by this implementation task. Back up the database, apply and verify the migration in staging first, then deploy the backend and worker together. Do not run it against a shared or production database without the operator's approval.

## Production verification still required

- Exercise checkout, renewal, failed-payment, cancellation, and scheduled-change events with Razorpay test credentials and a configured webhook before enabling live billing.
- The current checkout creates subscriptions with `total_count: 100`; confirm this is suitable for the Razorpay account and expected subscription lifetime.
- Amount conversion currently assumes a two-decimal currency when converting plan prices to/from Razorpay's minor-unit amounts. Keep billing plans on compatible currencies until currency-specific minor-unit handling is added.
- General self-service cancellation, proration, and provider reconciliation for ambiguous network failures are not implemented.

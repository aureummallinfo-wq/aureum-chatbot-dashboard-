# CRM outbox delivery schedule

Vercel Schedules calls `GET /api/internal/crm-outbox/drain` every 15 minutes in production. The static schedule in `vercel.json` is initially **inactive on preview branches**; leave preview schedules inactive. The path receives `Authorization: Bearer <CRON_SECRET>` when `CRON_SECRET` is configured. The route checks this secret before any work and returns `503 crm_delivery_disabled` unless `CHATBOT_CRM_DELIVERY_ENABLED=true` is explicitly set.

This interval meets the Hobby Schedules minimum of 15 minutes and fits its 5,000 runs/month allowance; Hobby execution can vary by up to 15 minutes. Vercel does not retry a failed path invocation automatically. The database outbox retains pending deliveries for later runs, and the worker claims batches with database locking so overlapping runs do not duplicate claims.

## Production activation

1. Apply the CRM and chatbot database migrations and runtime grants, verify the CRM receiver and field mapping, and exercise a controlled staging smoke test.
2. Configure production `CRON_SECRET` and `CRM_SYNC_URL` for the intended receiver. Keep `CHATBOT_CRM_DELIVERY_ENABLED` unset on preview environments, especially if preview `CRM_SYNC_URL` points at production.
3. Set `CHATBOT_CRM_DELIVERY_ENABLED=true` in **production only** and redeploy, then monitor the schedule, delivery status, and operational events. To stop delivery, unset the flag and redeploy. The schedule can remain configured while the route returns 503.

Avoid invoking the production drain as a smoke test until the CRM receiver and database changes are live.

Sources: [Vercel Schedules configuration](https://vercel.com/docs/schedules/configuration), [concepts and deployment activation](https://vercel.com/docs/schedules/concepts), [limits](https://vercel.com/docs/schedules/limits), and [Cron migration authorization behavior](https://vercel.com/docs/schedules/migrate-from-cron-jobs).



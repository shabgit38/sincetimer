# GUIDR

GUIDR is a lightweight personal tracker for tasks, recurring routines, goals and habits, reading, reminders, and planning tools. It is built with React, TypeScript, Vite, and Supabase.

The package and backup format retain the internal identifier `sincetimer` for compatibility.

## Local development

Requirements: Node.js 22+ and npm.

```sh
npm install
npm run dev
```

Create a `.env.local` file in the project root with the Supabase values:

```dotenv
VITE_SUPABASE_URL=https://YOUR_PROJECT.supabase.co
VITE_SUPABASE_ANON_KEY=YOUR_SUPABASE_ANON_KEY
```

For browser push notifications, also configure `VITE_VAPID_PUBLIC_KEY`.

## Reading items

The Reading page stores each new book, article, or blog post as its own item. Type, title, optional link, topic, status, and priority are saved independently. Existing grouped book lists are left intact until you choose **Split into individual entries**; the original list is deleted after its individual entries are saved.

## Supabase setup

Run the SQL files in the Supabase SQL Editor:

1. `supabase-schema.sql`
2. `supabase-expense-planner-defaults.sql` and `supabase-corpus-planner-defaults.sql`
3. `supabase-web-push.sql` if enabling push notifications
4. The latest `supabase-atomic-backup-restore.sql` for atomic backup restores and plan status transitions

Do not commit Supabase service-role or VAPID private keys.

## Tests and checks

```sh
npm test
npm run lint
npm run build
```

## Deployment

The project is configured for Vercel. `vercel.json` provides the SPA rewrite and schedules the reminder endpoint. Configure these environment variables in Vercel:

- `VITE_SUPABASE_URL`
- `VITE_SUPABASE_ANON_KEY`
- `SUPABASE_SERVICE_ROLE_KEY` (server-side only)
- `VITE_VAPID_PUBLIC_KEY` (push notifications)
- `VAPID_PRIVATE_KEY` (server-side only)
- `VAPID_SUBJECT` (optional; defaults to `mailto:admin@example.com`)
- `CRON_SECRET` (optional, but recommended to protect the scheduled endpoint)

The public VAPID key is used by the browser; the service-role and private VAPID keys must remain server-side.

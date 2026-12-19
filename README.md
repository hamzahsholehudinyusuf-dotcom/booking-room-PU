# President University — Room Booking System

React + Vite + Supabase starter with separate Student and Admin portals, room booking requests, Method C room matching, public-safe room calendar, admin approval, check-in, and realtime updates.

> This is a deployable application starter, not a pre-connected campus production system. You must connect your own Supabase project, run the SQL schema, provision authorized campus accounts, and add verified room inventory before real use.

## 1. Run locally

Requirements: Node.js 20+ and npm.

```bash
npm install
cp .env.example .env
npm run dev
```

Set these values in `.env`:

```env
VITE_SUPABASE_URL=https://YOUR_PROJECT.supabase.co
VITE_SUPABASE_ANON_KEY=YOUR_SUPABASE_PUBLISHABLE_OR_ANON_KEY
```

Never put a Supabase `service_role` key in a browser environment variable or commit `.env` to GitHub.

## 2. Configure Supabase

1. Create a Supabase project.
2. Open SQL Editor and run `supabase/schema.sql`.
3. Enable Email/Password authentication.
4. Disable Google and Microsoft providers if they are enabled.
5. Provision only campus-issued `@president.ac.id` accounts using the university-approved process. A domain suffix check alone does not verify account ownership.
6. Promote the designated, verified administrator account using the SQL statement documented at the bottom of `supabase/schema.sql`.
7. Add `booking_requests` and `rooms` to the `supabase_realtime` publication.
8. Enable `pg_cron` and schedule the automatic cancellation job using the SQL comment at the bottom of the schema.
9. Add verified campus room inventory. The names and capacities mentioned in the UI mockups are examples, not confirmed campus data.

The automatic cancellation job must run every minute. Check-in opens 15 minutes before the booking and closes at the 1-minute-before-start cutoff. The scheduled database job cancels approved reservations that have not checked in and frees the slot.

## 3. Deploy to GitHub + Netlify

### GitHub

1. Extract this ZIP.
2. Create a new GitHub repository.
3. Upload the contents of the `pu-room-booking-starter` folder (upload the files inside it, not an extra nested ZIP folder).
4. Commit and push to the repository.

### Netlify

1. Choose **Add new site → Import an existing project**.
2. Connect the GitHub repository.
3. Build command: `npm run build`.
4. Publish directory: `dist`.
5. Add environment variables in **Site configuration → Environment variables**:
   - `VITE_SUPABASE_URL`
   - `VITE_SUPABASE_ANON_KEY`
6. Trigger a new deploy after setting the variables.

`netlify.toml` already contains the build command, publish directory, and SPA fallback redirect. Do not add a service-role key to Netlify frontend environment variables.

## 4. Method C matching

The `method_c_create_booking` PostgreSQL function:
- Collects each booking request in the database.
- Filters active rooms by sufficient capacity and configured purpose tags.
- Prefers the requested room when it meets the constraints.
- Otherwise ranks adequate rooms by smallest sufficient capacity.
- Excludes overlapping pending, approved, and checked-in reservations.
- Uses a transaction-level advisory lock and a database exclusion constraint to prevent overlapping allocations.
- Returns a recommendation or an error if no suitable room is available.

Configure `purpose_tags` for actual room inventory to make purpose matching meaningful. Admin approval remains the final decision.

## 5. Important production checks

- Have the university approve the authentication and account provisioning process.
- Replace mockup/sample room information with verified campus inventory.
- Review RLS policies with the campus system administrator.
- Confirm the campus policy for pending-request slot holds.
- Test automatic cancellation and check-in with a test booking before opening the system to students.
- Configure email confirmation/SMTP according to campus policy.

## 6. Commands

```bash
npm install
npm run dev
npm run build
npm run preview
```

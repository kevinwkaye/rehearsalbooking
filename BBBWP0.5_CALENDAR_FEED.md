# BBBWP0.5: Opt-in calendar subscription

Members can enable a private read-only iCalendar (ICS) feed in the Notifications side panel. It includes confirmed practices for all **currently approved memberships** only, including multiple bands, and excludes other bands and pending requests.

## Deployment
1. Review and apply the new migration to Supabase project cpkywxtecixgmdsnfcun.
2. Deploy the `calendar-feed` Supabase Edge Function with JWT gateway verification **disabled**. Its GET subscription requests use an unguessable bearer token, while settings calls validate the user access JWT in the function.
3. Deploy the frontend through the existing Cloudflare Pages pipeline.
4. Test with two different member accounts, including a member of two bands; check that other bands' entries cannot leak. Enable, copy link, read the ICS, revoke and ensure the original URL returns 404. Edit a practice start time and cancel a booking; verify the ICS changes.

## Privacy and limitations
- The database stores a SHA-256 token hash, never a raw link. A new link rotates and invalidates the old one.
- The raw subscription URL is shown only when generated, so members must replace the subscription when they regenerate it.
- Sharing a link grants read access to relevant bookings; treat it like a password.
- Calendar apps refresh on their own schedules. The app cannot guarantee immediate updates.
- Practices appear from their start time until midnight Europe/London, since the booking reserves the rest of the day. The feed includes dates from 30 days ago forward, up to 2000 confirmed events.
- Disabling/revoking a link does not remove entries already cached in a user's calendar app.

## Rollback
Roll back the frontend release, disable/delete the new Edge Function and revoke token rows if necessary. The independent table may be retained without affecting bookings.

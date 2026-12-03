# Superadmin subscription QA

A private test event for 1 January 2027 can be inserted in `calendar_test_events` for an approved superadmin. It is not a room booking and must never occupy the shared booking calendar. The calendar-feed server includes it only for its owner, and other band-member subscriptions remain unchanged.

The **Download calendar (.ics)** action opens a new HTTPS browser tab and asks the server for an attachment download. That file is a snapshot; use the private subscription URL for ongoing automatic updates. Never share subscription URLs publicly.

To clear the QA record, delete the superadmin's entry from `calendar_test_events` after testing. Keep the database table for future isolated QA if required.

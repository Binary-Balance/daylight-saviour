# Notification service

Azure Functions hosts installation-scoped Change Reminder registration, daily
[retention cleanup](#stored-data-and-retention), which can also
[expire silent subscriptions](#expiring-a-silent-subscription), and
[scheduled dispatch](#scheduled-dispatch), which stays suspended until an
operator enables it. This package also provides reusable APNs and FCM senders,
and keyless FCM access-token primitives. The APNs sender accepts an injected
signed provider token and HTTP/2 transport; it does not persist or log signing
material. The owner-gated on-demand handler composes FCM or APNs only when that
provider's two gates are enabled. No Google service-account key or long-lived
FCM credential is accepted.

The registration HTTP surface accepts a strictly validated `POST`. The
installation-scoped `PUT` and `DELETE` endpoints, and a body-less `POST` to
`reminder-subscriptions/{installationId}/check-in`, require the current bearer
credential. Registration, update and check-in each set the subscription's last
contact time. A check-in changes nothing else, ignores any request body, and
counts against the same per-installation throttle as the other
installation-scoped requests. Deletes physically remove subscription fields
from the Table row with an ETag check and retry concurrent mutations. The
deleted subscription fields are replaced by a credential-free
retired-identity marker for 30 days so delayed registration
replays cannot recreate the identity; the marker is removed by the existing
operational cleanup timer. New registrations use versioned, time-bounded
request IDs, while active legacy rows remain recoverable during the rollout.
Well-formed missing or mismatched credentials return the same empty `204` as a
completed delete so idempotent retries do not reveal whether another
installation exists; malformed requests and storage failures remain coarse
errors. An update or check-in for an installation with no row or a retired
marker answers `404` with `{"error":"Registration unavailable"}`, and the app
clears its registration only on that response, never on a bare `404` from the
platform, such as from a service that predates check-in. The mobile and
service versions must be rolled out together: old backends reject new versioned
IDs and new backends do not create absent legacy IDs.

## Portable reminder dispatch

The [ledger](src/reminder-dispatch-ledger.ts) and
[dispatcher](src/reminder-dispatch.ts) consume planner facts and current
registration state through injected boundaries. Delivery identity is the
installation, canonical Home Time Zone, Change Event instant and reminder
timing. Token rotation, registration generation, pack updates and the
[warning](#warning-a-silent-subscription) do not create a second delivery
identity. Accepted and uncertain records stay closed when
registration changes.

Conditional creates and ETag updates give one worker a claim. Before calling
the provider, that worker saves its send intent. An abandoned claim without
send intent can be retried while eligible; an abandoned send intent becomes
uncertain and is never replayed automatically. A live worker may cancel its own
intent only before invoking the provider. Lost acknowledgements require
reconciliation against stored claim state, including when an Azure SDK retry
returns a conflict after a write committed. See
[Azure conditional updates](https://learn.microsoft.com/en-us/rest/api/storageservices/update-entity2).

Only a confirmed retryable failure permits another provider attempt. A thrown
provider error or unknown response is uncertain. This conservative policy can
miss a reminder after a crash between saving intent and sending; it does not
claim exactly-once provider delivery. Provider acceptance stays accepted even
when completion is recorded after the window. An eligible unsent reminder
expires rather than becoming overnight or post-event catch-up work.

Planner and ledger eligibility include exactly 09:00 and 21:00 in the Home
Time Zone and the pack's Validity Horizon. The Change Event instant itself is
ineligible. An operation deadline may stop an attempt sooner. The provider
contract carries explicit expiry and a complete-operation deadline, bounded by
the window, pack horizon and event. Final authorization must recheck current
registration, plan and time after credential acquisition, immediately before
the external send. Cancellation or a deadline alone cannot prove that a
provider rejected an attempted send.

Invalid-token cleanup has separate progress and retries without resending the
notification. It checks the rejected registration's generation and token, and
preserves registrations newer than an APNs invalidation timestamp. Ledger
records contain no push token or credential.

Provider acceptance does not establish arrival on a device. FCM TTL bounds
offline storage, while APNs explicitly treats expiry as best effort and allows
delivery delays. The dispatcher prevents stale send attempts; it cannot
guarantee when a device displays an accepted notification. See
[FCM message lifespan](https://firebase.google.com/docs/cloud-messaging/customize-messages/setting-message-lifespan)
and [APNs requests](https://developer.apple.com/documentation/usernotifications/sending-notification-requests-to-apns).

The FCM sender requires an explicit message expiry. A queued send expires at
its delivery deadline, and a controlled smoke send 15 minutes after it is sent,
so the provider holds and retries both but never delivers a test notification
long after the test. The sender sets the TTL from the whole seconds left just
before the request. It rejects an invalid expiry or one more than FCM's
four-week maximum away. If the expiry has passed by the time of the request, it
sends nothing and reports the send as expired. The APNs sender takes the same
expiry and sets `apns-expiration` in whole seconds, rounded down.

The FCM transport bounds each request, including its response body, to 10
seconds, and stops waiting even if `fetch` ignores the abort. A
request that fails or times out in transit is reported as uncertain, not as a
rejection, because FCM may still have accepted it.

The APNs transport has the same 10-second default bound, and the APNs sender
follows the same rule. A failed or invalid provider token stays a transient
rejection, because nothing was sent.

A scheduled send also passes a guard. After credentials are ready, each sender
calls the dispatcher's final authorization, then gives the transport only the
time left before the complete-operation deadline, within its 10-second bound.
If the deadline has passed, it sends nothing and reports the send as expired.

## Scheduled dispatch

The `reminder-dispatch` timer runs every five minutes. It sends only when
`REMINDER_DISPATCH_ENABLED` is exactly `true`. Any other value stops the run
before anything is read, sent or recorded, so deploying the function cannot send
anything:

| Value                  | Event                            | Meaning                                                                                          |
| ---------------------- | -------------------------------- | ------------------------------------------------------------------------------------------------ |
| `true`                 | None                             | Dispatch runs.                                                                                   |
| `false`                | `reminder-dispatch-suspended`    | Dispatch is stopped on purpose, or was never enabled. Alert on this event once dispatch is live. |
| Anything else, or none | `reminder-dispatch-gate-invalid` | **The setting is missing or malformed, so dispatch stopped with no decision.** Alert on this.    |

An enabled run:

1. Reads and verifies the signed manifest and pack, within 10 seconds. A failure
   stops planning for that run, and the next run retries. A pack promoted
   meanwhile applies from the next run.
2. Plans each pack zone at the run's start, and queries subscriptions only in
   zones with an open Delivery Window, one zone after another in the pack's
   order. Each query reads pages of up to 100 rows, with at most 8 dispatches in
   flight. An empty page does not end a query: Azure can return one with a
   continuation token.
3. Dispatches each subscription's planned reminders. The provider expiry and
   complete-operation deadline are both the earliest of the Delivery Window end,
   Validity Horizon and Change Event. When a zone's query ends, the run records
   a sweep marker for that zone's open windows. The zones share a
   [time budget](#time-budget-and-zone-size) of 8 minutes from the start of the
   run. Once it is spent, the run starts no more dispatches or pages, lets the
   dispatches in flight finish, and records the zone it was in, and each zone it
   never reached, as not having reached its last page. The next run starts every
   zone again at its first page and skips what is recorded.
4. [Checks windows that closed recently](#closed-delivery-windows) against their
   sweep markers.
5. Settles records no later plan will reach: a pending or claimed record whose
   window has closed, and a rejected token whose cleanup is unfinished. This
   needs no pack and makes no provider send. It has a time budget of its own, 8
   minutes from when it starts, so sweeps that spent theirs cannot starve it. A
   cleanup that keeps failing retries until the daily purge removes its record,
   30 days after its last update.

Overlapping runs are safe: ledger claims admit one worker for each delivery, and
a send intent left by an interrupted run becomes uncertain and is not replayed.

The run logs as it goes, so a killed run keeps what it has already counted. That
matters because the next run counts an `expired` written by this one as
`already-recorded`. It logs `reminder-dispatch-<event> zone=<zone> count=<n>`
after each due zone, and `reminder-dispatch-<event> count=<n>` for planning and
after each page of settlement. That is at most one line for each event in each
zone and settlement page, with no installation identifier, token, payload or
provider detail:

| Event                           | Meaning                                                                                                                                                                                                                                                                                         |
| ------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `accepted`                      | The provider accepted a send.                                                                                                                                                                                                                                                                   |
| `uncertain`                     | The provider may have accepted a send. It is not repeated.                                                                                                                                                                                                                                      |
| `transient-failure`             | A send failed safely, or final authorization refused it for time or its lease, and it retries in a later run, inside its window.                                                                                                                                                                |
| `permanent-failure`             | The provider rejected a send for good.                                                                                                                                                                                                                                                          |
| `invalid-token-cleanup-failed`  | A rejected token is still stored. A later run retries without sending.                                                                                                                                                                                                                          |
| `expired`                       | **Eligible work was not delivered.** Alert on this event.                                                                                                                                                                                                                                       |
| `window-not-swept`              | **No run finished this zone during this window, so its reminders were not sent.** Logged at most once for each window, with its zone and timing.                                                                                                                                                |
| `window-sweep-incomplete`       | **No sweep of this zone reached its last page during this window, so later rows got no reminder.** Logged at most once for each window, with its zone and timing.                                                                                                                               |
| `stale`                         | Registration or plan changed before the send, so nothing was sent.                                                                                                                                                                                                                              |
| `claimed`, `pending`, `not-due` | Another worker holds the record, or there was nothing to do yet.                                                                                                                                                                                                                                |
| `already-recorded`              | An earlier run recorded this delivery. It is not counted twice.                                                                                                                                                                                                                                 |
| `no-event`                      | No zone has an open Delivery Window.                                                                                                                                                                                                                                                            |
| `pack-unavailable`              | **The pack could not be read or verified, so nothing was planned.**                                                                                                                                                                                                                             |
| `pack-horizon-invalid`          | **The run's time is outside the active pack's coverage or Validity Horizon, so nothing was planned.**                                                                                                                                                                                           |
| `operation-failed`              | A storage call failed. The ledger keeps the delivery safe to retry.                                                                                                                                                                                                                             |
| `time-budget-reached`           | The run's time budget ended before a query reached its last page. With a `zone`, its later rows wait for a later run, as expected while a large zone is worked through; `window-sweep-incomplete` reports one no run finished. Without one, settlement stopped.                                 |
| `ledger-row-invalid`            | **A ledger row could not be read, so settlement or the purge skipped it.** It repeats until the purge deletes it. A row with no readable last update may never reach the purge, because the purge query compares that field. Settlement still reports it on every run while it looks unsettled. |

Senders still write their own fixed events, such as
`fcm-credential-sts-denied`, to the same invocation log.

### Closed Delivery Windows

`expired` needs a ledger record, and the planner returns nothing once a window
closes. So an outage across a whole window, whether of the timer, the pack or
the runtime load, leaves no record to expire. An outage under 12 hours only
delays sends, so this is the one case that loses reminders.

A sweep marker covers it. It is one ledger row for each zone, Change Event and
timing, with no installation data. A run writes it when it finishes a due zone,
recording whether that sweep reached the last page. A sweep the
[time budget](#time-budget-and-zone-size) stopped did not, and nor did a zone
the budget stopped before it started. One sweep that did reach it completes the
window, and a later sweep cannot undo that.

Each run then plans every pack zone for the instant 13 hours ago. A window lasts
12 hours, so any window open then has closed, and its last run has had an hour to
finish. Every run from 1 to 13 hours after a window closes therefore checks it,
so a fault that clears in that time is still reported. Older windows are not
checked, which keeps this to a few reads a run.

| Marker               | Event                     |
| -------------------- | ------------------------- |
| None                 | `window-not-swept`        |
| No sweep finished it | `window-sweep-incomplete` |
| A sweep finished it  | None                      |

The check marks the window reported with a conditional write, so at most one run
raises each event, even when runs overlap. The mark is written before the log
line, so a run killed between the two loses the event. A window that closed
while dispatch was suspended is reported by the first enabled run within the
lookback, which is accurate. A pack promoted after a window closed can report a
window that no earlier pack planned.

The check needs the pack. A run that cannot read it, or whose time is outside
its coverage, skips the check and logs `pack-unavailable` or
`pack-horizon-invalid`. Every run during the fault logs that, so alert on those
events. If the fault clears within 13 hours of a window closing, the next run
reports the window too. If it lasts longer, those events are the only record. A
failed runtime load is the same, with `reminder-dispatch-unavailable`. A timer
that does not run at all logs nothing, so an outage that outlasts a window by
more than 13 hours needs an alert on missing runs.

### Warning a silent subscription

[ADR 0022](../../docs/adr/0022-expire-silent-reminder-subscriptions-after-warning.md)
requires a warning before a subscription with no contact can expire. A reminder
for a subscription whose last contact was 365 days or more before the start of
the run says `Your Home Time Zone changes soon. Tap to keep Change Reminders
on.` in place of `Your Home Time Zone changes soon.` The FCM notification body
and the APNs alert body change; the title, the data and the rest of the payload
do not. Both payloads stay far below the 4096 bytes that FCM and APNs allow.

Last contact is the subscription's last contact time, or its registration time
for a row saved before contact was recorded. With neither, nothing is warned.
The warning is not stored and is no part of a delivery's identity. It follows
the subscription as read for each send, so a retry of the same delivery stops
being warned once the installation has made contact.

On Android the device shows FCM's notification body, in the foreground through
Expo as well as in the background, so the app only has to accept the warned body
as reviewed copy. A tap from the Android tray reaches the app without any copy,
so the app judges it on the reminder fields alone.

### Kill switch

`REMINDER_DISPATCH_ENABLED` is the kill switch from
[ADR 0016](../../docs/adr/0016-provide-a-reminder-dispatch-kill-switch.md). It
stops scheduled reminder sends through APNs and FCM. It does not change
subscriptions, credentials or the Time-Zone Data Pack, and the app is not told,
so its status does not change. Registration and retention cleanup keep running,
including any [expiry](#expiring-a-silent-subscription).
The owner-gated test send has [its own gates](#deployment-settings), so turn
those off separately.

The private operations path sets it through `reminderDispatch.enabled` in the
[Functions module](../../infra/modules/README.md). Use the deployment that owns
the app's settings. It writes the whole set, so it would overwrite a value
changed any other way, and that could resume dispatch with nobody deciding to.

Changing an app setting
[restarts a Flex Consumption app](https://learn.microsoft.com/en-us/azure/azure-functions/flex-consumption-site-updates).
The module uses the default strategy, which ends a run in progress at once. A
send intent that run left becomes `uncertain` and is not replayed. Rolling
updates let a run finish, so enabling them would weaken the switch.

Only an explicit `true` resumes dispatch. A restart or a deployment with the same
value does not. Sends then continue only inside windows that are still open: a
closed window has no plan, so it is never replayed. The first enabled run expires
what the stop left unsent and [reports each closed window](#closed-delivery-windows)
within its lookback.

Each stop needs a private change record: who decided, why, and the deployment
run that applied it. The
[Azure Activity Log](https://learn.microsoft.com/en-us/azure/azure-monitor/platform/activity-log)
backs that up with when the settings were written, but its caller is the
deployment identity, not the person who decided, and it keeps entries for 90
days unless a diagnostic setting exports them. Once dispatch is live, the first
`suspended` event dates activation and the last dates resumption. These events
hold no token or secret.

### Measured limits

Storage requests measured with local stores and injected providers, for 250
subscriptions in one zone, 3 pages and 8 due zones:

| Work                     | First run: each send | Later runs: each subscription |
| ------------------------ | -------------------- | ----------------------------- |
| Ledger reads             | 9                    | 1                             |
| Ledger writes            | 4                    | 0                             |
| Subscription point reads | 3                    | 0                             |

Sweep markers add 1 ledger read each run for each due zone, 1 write the first
time and 1 more if a later sweep completes it. The 250-subscription run above
therefore totals 2,258 reads and 1,008 writes, then 258 reads and no writes. A
closed window adds 1 ledger read each run for 12 hours, and 1 write if reported.

Provider requests come from the code path, not a live measurement. Each FCM send
makes 1 FCM request, plus an STS and an impersonation request, because the
provider has no token cache, and asks for a managed-identity token, which the
Azure SDK may answer from its cache. Each APNs send opens 1 HTTP/2 session for 1
request. A run also makes 2 pack requests, and at most 8 sends are in flight, so
up to 24 FCM credential requests can run at once.

These counts do not yet justify token caching, connection pooling or new
infrastructure. The filter is on a non-key column, so Azure scans the shared
partition, and a sparse zone can return empty pages. They cost time, which the
budget below bounds, and nothing else: the sweep reads on past them.

Portable tests use injected stores, time and providers; they provide no
live-send or deployment evidence.

#### Time budget and zone size

A run starts no zone work after 8 minutes (`runBudgetMs`), and no settlement
work after 8 more. Flex Consumption stops an execution after
[30 minutes by default](https://learn.microsoft.com/en-us/azure/azure-functions/functions-scale#function-app-timeout-duration),
and `host.json` sets no `functionTimeout`, so that default applies. The budgets
leave 14 minutes for the sends in flight, whose provider requests each stop
within 10 seconds, the closed-window check, and recording the sweeps. A run with
little to settle ends in about 9 minutes, inside the
[10 minutes a platform update waits](https://learn.microsoft.com/en-us/azure/azure-functions/functions-scale#function-app-timeout-duration)
for a running execution.

The timer does not
[start a run while another is outstanding](https://learn.microsoft.com/en-us/azure/azure-functions/functions-bindings-timer#scale-out),
so a run that spends its budget is followed soon after it ends. The figures below
assume one run every ten minutes, 72 in a 12-hour window. A run that overruns
its five minutes can be followed at once, so that is a lower bound on runs, not
a bound on cost: the app runs almost continuously through a large window.

Request latency is not measured, so the figures below rest on two assumptions
to replace with hosted ones: 20 ms for each storage request and 500 ms of
provider time for each send, with 8 in flight.

| Work                                        | Cost                                    | Time with 8 in flight                |
| ------------------------------------------- | --------------------------------------- | ------------------------------------ |
| Skip a subscription an earlier run recorded | 1 ledger read, and 1/100 of a page read | 1.01 × 20 ms ÷ 8, taken as 3 ms      |
| Send to a subscription the first time       | 16 storage requests and a provider call | (16 × 20 + 500) ÷ 8, taken as 100 ms |

Every run starts a zone at its first page, so it skips what earlier runs
recorded before it reaches anything new. With 480 s of budget:

- A run that skips nothing sends 480 ÷ 0.1 = 4,800 times.
- A run that only skips reaches 480 ÷ 0.003 = 160,000 subscriptions. No number
  of runs takes a zone further.
- Each run closes 3% (3 ms ÷ 100 ms) of the gap to that ceiling, so after k runs
  a zone has reached 160,000 × (1 − 0.97^k). A window's 72 runs reach about
  142,000.

The documented scale is 100,000 subscriptions in the zones due in a window
together. That takes 33 runs, about 5½ hours of the window. The zones share the
budget and run in the pack's order, so this is their total, not the size of each
zone, and a large first zone is skipped in every run before the zones behind it
get any time. Past it, `time-budget-reached` on every run and
`window-sweep-incomplete` are the signals to add a durable cursor, which
removes the skip.

The 72 runs assume settlement is light. If it uses its whole budget, a run takes
up to about 18 minutes, so a window holds about 40 runs and the 33 above take
about 10 hours. That run is past the 10 minutes a platform update waits, which
is safe: an interrupted send becomes `uncertain` and is not replayed, and
settlement logs after each page.

The margin is thin. At 35 ms a storage request, 72 runs reach only about 99,000,
and at 38 ms even the ceiling is 100,000. Measure these on the first large
window, as they ignore planning CPU too, about 0.1 ms a row.

Cost is bounded by time, not rows. At 8 reads in flight and 20 ms each, a run
makes at most about 192,000 reads and a window about 15 million. At the
documented scale that is about 1.6 million requests for first sends, plus 100,000
reads for every run, so 7 to 12 million a window. Settlement also scans the
ledger with a non-key filter on every run, all year, until the rows are purged.
Only its budget limits that scan, and it has not been measured.

## Stored data and retention

| Record                                                 | Purpose                                                   | Contents                                                                                                                                                  | Kept until                                                                                                             |
| ------------------------------------------------------ | --------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------- |
| Subscription (`ReminderSubscriptions`)                 | Send reminders and authorise changes to them              | Installation ID, credential hash, push token, platform, Home Time Zone, timing preferences, generation, registration time and last contact time           | Disable, deletion, a permanent invalid-token response, or [24 months without contact](#expiring-a-silent-subscription) |
| Retired-identity marker (`ReminderSubscriptions`)      | Stop a delayed registration recreating a removed identity | Installation ID, generation and retirement time                                                                                                           | 30 days after the subscription is removed                                                                              |
| Registration throttle (`ReminderRegistrationThrottle`) | Limit registration, update, check-in and delete requests  | Hashed client IP address or installation ID, ten-minute window and request count                                                                          | 30 days after its window starts                                                                                        |
| Dispatch ledger (`ReminderDispatchLedger`)             | Send each reminder at most once and record its outcome    | Installation ID, Home Time Zone, Change Event, timing, generation, delivery window, pack horizon, status, claim, expiry and cleanup state, and timestamps | 30 days after its last update                                                                                          |
| Sweep marker (`ReminderDispatchLedger`)                | Report a Delivery Window that no run fully swept          | Home Time Zone, Change Event, timing, sweep state and last update                                                                                         | 30 days after its last update                                                                                          |
| Request log (Application Insights)                     | Report service health and faults                          | Function name, URL path, result, duration and user agent. The path holds the installation ID of an update, delete or check-in request                     | The deployment's log retention period after the request; the platform module's default is 30 days                      |

The last contact time is set at registration and by every authenticated update
or check-in. The app checks in on its next return to the foreground once 30
days have passed since its last successful contact. A subscription saved before
the service recorded contact has no last contact time until its next contact, so
[dispatch](#warning-a-silent-subscription) judges it on its registration time.
[ADR 0022](../../docs/adr/0022-expire-silent-reminder-subscriptions-after-warning.md)
uses it for the warning and expiry it describes.

Uninstalling the app does not tell the service. An uninstalled app's
subscription stays until APNs or FCM rejects its token as permanently invalid,
which can only happen when something is sent to it, or until it
[expires](#expiring-a-silent-subscription) after 24 months without contact.
Apple does not promise when, or whether, APNs starts rejecting a token after an
uninstall, so without expiry such a subscription may be kept indefinitely. When
a reinstalled iOS app finds the previous install's registration in the
keychain, it makes one attempt to delete that registration from the service
before starting again.

Removing a subscription replaces its row with the marker at once. The daily
`reminder-throttle-cleanup` timer deletes the other expired rows, so a row can
outlive its limit by up to a day. Each run makes one pass over rows already
past their limit. Marker and ledger deletes carry the row's ETag, so a row that
changed is skipped; a row already gone is skipped too, so overlapping runs are
safe.

As a safeguard, the purge also keeps a ledger row until its Change Event has
passed, because a deleted row no longer stops that reminder being sent again.
Dispatch first writes a row when its delivery window opens, at most about
eight days before the event, so this does not arise in practice. A row with no
readable Change Event has none to wait for, so its age alone decides.

A storage error or function timeout ends the run, and the next day's run
continues. A ledger row the purge cannot date or key does not: the purge skips
it, logs `reminder-dispatch-ledger-row-invalid` with a count, and carries on.
Such a row stays, and the count repeats each day, until someone repairs or
deletes it. The query compares `updatedAt`, so the purge may never list a row
without a readable date. Settlement reports such a row on every run while it
matches the unsettled query, and any other such row raises no event.

### Expiring a silent subscription

[ADR 0022](../../docs/adr/0022-expire-silent-reminder-subscriptions-after-warning.md)
removes a subscription after 24 months without contact, so an uninstalled
app's data is not kept indefinitely. Opening the app or tapping a reminder is
contact. When `REMINDER_SUBSCRIPTION_EXPIRY_ENABLED` is exactly `true`, the
daily cleanup run, after its purges, removes each subscription whose last
contact was 730 days or more before the run: two of the fixed 365-day years
that [warning](#warning-a-silent-subscription) uses. It judges the same time as
the warning, so a row with neither time never expires, as it was never warned.

Expiry removes a subscription the way a disable does: the row becomes the
30-day retired-identity marker, and the app shows Change Reminders as off when
it next makes contact. Each removal reads the row again and carries its ETag,
so a check-in or update that races it keeps the subscription. A subscription
for a Home Time Zone with no Change Event gets no warning, but still expires.

Each enabled run that finishes logs `reminder-subscriptions-expired count=<n>`
with the number it removed, even zero, so a quiet run differs from one that did
not run; a run that fails shows as a function error instead. The event names no
token or installation ID. A disabled run logs nothing about expiry.

Expiry is off by default and must stay off until scheduled dispatch can deliver
the warning, or users lose reminders without notice. For the same reason, turn
it off while the [kill switch](#kill-switch) stops dispatch for long.

## Deployment settings

The deployed registration functions read the reminder settings below. The
owner-gated on-demand handler reads provider settings only after both of that
provider's gates are enabled. Enabled scheduled dispatch needs all the FCM and
APNs provider settings and both pack settings; if any is missing it logs
`reminder-dispatch-unavailable` and sends nothing. It does not depend on the
test gates.

| Setting                                | Purpose                                                                                            |
| -------------------------------------- | -------------------------------------------------------------------------------------------------- |
| `REMINDER_MANAGED_IDENTITY_CLIENT_ID`  | User-assigned Azure managed identity used by deployed registration and throttle-cleanup functions. |
| `REMINDER_STORAGE_ACCOUNT_NAME`        | Azure Table account used by deployed registration and throttle-cleanup functions.                  |
| `FCM_ENTRA_ASSERTION_AUDIENCE`         | Reserved Entra Application ID URI for the reusable keyless access-token provider.                  |
| `FCM_WORKLOAD_IDENTITY_PROVIDER`       | Reserved Google workload identity provider resource beginning `//iam.googleapis.com/projects/…`.   |
| `FCM_SERVICE_ACCOUNT_EMAIL`            | Reserved exact Google service account to impersonate for FCM.                                      |
| `FCM_PROJECT_ID`                       | Reserved exact Firebase/Google project for FCM HTTP v1 send URLs.                                  |
| `REMINDER_DISPATCH_ENABLED`            | The [kill switch](#kill-switch). Enables scheduled dispatch when exactly `true`.                   |
| `REMINDER_SUBSCRIPTION_EXPIRY_ENABLED` | Enables [expiry](#expiring-a-silent-subscription) of silent subscriptions when exactly `true`.     |
| `TIME_ZONE_DATA_MANIFEST_URL`          | Signed Time-Zone Data Pack manifest. Read only when dispatch is enabled.                           |
| `TIME_ZONE_DATA_TRUSTED_KEYS_JSON`     | JSON object of pack key IDs and Ed25519 public keys. Read only when dispatch is enabled.           |
| `FCM_RUNTIME_ENABLED`                  | Enables the retained owner-controlled Android Change Reminder test composition.                    |
| `FCM_TEST_SEND_ENABLED`                | Existing default-disabled owner test-send gate shared by Android and iOS smoke sends.              |
| `APNS_RUNTIME_ENABLED`                 | Enables the retained owner-controlled iOS Change Reminder test composition.                        |
| `APNS_ENVIRONMENT`                     | Required APNs host selection: exactly `sandbox` or `production`; no default is used.               |
| `APNS_TOPIC`                           | Required iOS bundle topic sent as the APNs topic header.                                           |
| `APNS_TEAM_ID`                         | Required ten-character Apple developer team ID for the provider JWT issuer.                        |
| `APNS_KEY_ID`                          | Required ten-character Apple signing key ID for the provider JWT header.                           |
| `APNS_PRIVATE_KEY`                     | Required PEM P-256 private key; it signs provider JWTs only in memory.                             |

When composed, the keyless access-token provider accepts only short-lived
credentials: managed-identity assertions must have a valid future expiry, while
Google STS tokens and impersonated FCM access tokens are each bounded to one
hour. The reusable provider and senders produce fixed events for exchange
denials, transport failures, parsing, expiry, delivery, and failed invalid-token
cleanup. Tokens, assertions, provider bodies, and transport errors never enter
those events. The controlled handler writes them to the log of the Function
invocation that produced them, so an operator can tell a credential failure, a
provider rejection and a failed cleanup apart. A warm worker reuses the
composed runtime across overlapping invocations, so the logger finds the
current invocation through `AsyncLocalStorage` rather than keeping the first.
A logging failure never changes a send result.

## Least privilege

Private environment composition must:

- restrict Entra application assignment to runtime managed identity and match
  `FCM_ENTRA_ASSERTION_AUDIENCE` to Google provider allowed audience;
- restrict workload identity provider attributes to expected Azure tenant and
  managed-identity subject;
- grant federated principal service-account impersonation only on exact
  `FCM_SERVICE_ACCOUNT_EMAIL`;
- grant that service account only FCM message-send permission in exact
  `FCM_PROJECT_ID` (a custom role containing
  `cloudmessaging.messages.create` is narrowest; predefined
  `roles/firebasecloudmessaging.admin` is broader);
- grant Azure runtime identity only Storage Table Data Contributor for
  registration cleanup and omit Google keys from Key Vault and app settings.

References:
[Google Azure workload federation](https://cloud.google.com/iam/docs/workload-identity-federation-with-other-clouds),
[service-account impersonation roles](https://cloud.google.com/iam/docs/service-account-permissions),
and [FCM IAM permissions](https://cloud.google.com/iam/docs/roles-permissions/firebasecloudmessaging).

Generic Bicep defaults `fcm.enabled` to `false` and maps it to lowercase `true`
or `false` in `FCM_RUNTIME_ENABLED`. `FCM_TEST_SEND_ENABLED` remains `false`
until a private owner enables controlled testing for either provider. APNs
provider JWTs use ES256, cache only in memory for 50 minutes, and are never
logged or persisted. Deployment configuration remains private operations work.

The function-key-protected controlled handler keeps failures coarse. Its sole
exception is HTTP 410 with the fixed `apns-unregistered-token-removed` outcome:
that means APNs classified the response as `410/Unregistered` and conditional
removal of that exact stored registration returned `removed`. It exposes no
provider response, token, credential, or other failure detail; every other
sender result remains the fixed unavailable outcome.

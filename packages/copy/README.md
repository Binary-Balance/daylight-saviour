# Copy

`@daylight-saviour/copy` is the dependency-light, reviewed Australian-English
catalogue for product interface text. It owns visible interface wording,
accessibility wording, validation and safe error messages, civil-time
presentation grammar, and deterministic secondary copy.

## Public API

The package's application API exports one immutable value,
`australianEnglish`. Mobile code imports it as `copy`. Its stable semantic paths
follow user concepts:

- `copy.homeTimeZone`
- `copy.civilTimeReport`
- `copy.dataFreshness`
- `copy.settings`
- `copy.changeReminders`

Static messages are constants. Dynamic messages are typed functions accepting
structured facts and returning one complete plain string. There is no mutable
locale, generic message dispatcher, runtime localization framework, AI, network,
storage, React, React Native, Expo, or Azure dependency. The implemented
ordinary Change Reminder journey owns its fixed notification title and body
here, with a warned body that replaces the body once a subscription has had no
contact for a year (ADR 0022). Other notification copy will be added only with
implemented notification journeys.

### Node runtime bridge

The emitting ordinary Change Reminder notification service imports
`@daylight-saviour/copy/change-reminder-notification`. Its authoritative source
is `src/change-reminder-notification.ts`; `npm run build` emits JavaScript and a
declaration to ignored `dist/`, and the public subpath resolves only to that
compiled output. `pretest` builds it before copy tests. Notification
`pretypecheck`, `pretest`, and `prebuild` build it first, so a clean checkout
resolves the same runtime artifact during local checks and production builds.
Tests assert source and public runtime wording plus immutability. Mobile code
continues through the `australianEnglish` facade; no other copy may bypass these
boundaries.

`@daylight-saviour/contracts/node` and `@daylight-saviour/domain/node` are the
same kind of bridge, for the notification service's reminder planner and pack
verification. Node refuses TypeScript under `node_modules`, so a deployed
service cannot load either package root. Each `build` emits the package to
ignored `dist/`. The domain build then points its compiled imports at the
compiled contracts, so a pack activated by one is recognised by the other.

## Ownership boundaries

The canonical domain and contract packages continue to own Friendly Zone
Labels, Daylight Saving Status values, Change Direction, IANA identifiers, pack
versions, transition calculations, persistence values, and typed failure
reasons. View models pass those structured facts into copy functions; they do
not assemble translated sentence fragments.

Formatting is explicitly Australian English. Civil-time functions receive a
Home Time Zone context and explicit device 12/24-hour preference. They never
read ambient machine locale or time zone. Validity Horizon instants are rendered
in Australian-English order with an explicit UTC label and device 12/24-hour
preference. Accessibility paths accept structured facts and return complete
labels; they remain separate from playful prose when their wording differs.

Known error codes have exhaustive reviewed mappings. Unknown runtime values use
a reviewed safe fallback. Raw exception messages remain diagnostic-only and are
never passed to a rendered copy function.

## Secondary copy

Secondary selection receives an opening number, the canonical zone ID,
Daylight Saving Status, Civil Time Report phase, and the Change Event direction
when there is one. The catalogue holds at least 400 lines: at least 80 for each
broad status, 15 for each Change Event phase and direction, and 10 for each
region. Ordinary and no-event pools add the eligible regional lines to the
broad-status pool.

Each opening number shows one line from the eligible pool, in a fixed shuffled
order. Consecutive numbers never show the same line, and every eligible line
shows once before any repeats. The line stays the same for an opening however
long the app stays open. It changes only if the pool does: a new phase, status,
direction or Home Time Zone.

Each line must be true whenever its pool can show it. Where the screen already
states the fact, in the status heading, the phase stamp or the Change Event
card, a status or Change Event line is the joke alone. A line keeps an opening
fact where the joke points back at it ("The chooks never left it.") or the
screen does not state it ("Clocks are an hour ahead."). Regional lines keep
theirs, because it sets up the joke. Notification copy always states the fact
first, because a notification stands alone.

Lines that say the clocks move by an hour sit in a pool's `wholeHourLines`.
Lord Howe Island moves its clocks 30 minutes, so it sees only `lines`, with
lower minimums of 60 for each broad status and 8 for each Change Event pool.

Mobile moves to the next opening number on launch and on each return from the
background, and stores it locally. A new installation starts at a random
number, so installations differ and the number does not count how often the app
was opened. It is never transmitted, logged, or included in diagnostics. If it
cannot be stored, a restart may repeat a line; copy variety never blocks saved
Home Time Zone data or factual output.

## Tests

Package tests own exact wording, interpolation, Australian-English date/time
formatting, pluralisation, punctuation, error fallbacks, catalogue counts,
regional and proximity eligibility, and the selection rules above. Screen tests
retain responsibility for roles, actions, layout, critical facts, and
integration with the catalogue without becoming prose snapshots.

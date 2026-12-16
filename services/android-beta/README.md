# Android beta registration

The temporary [website form](../../site/registration.html) records interest.
It does not send email, verify ownership of an address, grant tester access or
enrol anyone. Treat all submissions as untrusted. Review them privately before
inviting testers. Joining the test requires a separate Google Play opt-in.

## Data and access

`POST /android-beta` accepts at most 2,048 bytes of JSON from the configured
site origin. It requires a first name, a Google Play email address and an empty
`website` honeypot. There is no public read or update route.

The private `AndroidBeta` table uses partition `android` and the SHA-256 hex
digest of the trimmed, lower-case address as the row key. Treat that digest as
personal data too. Each insert stores `name`, `email`, `registeredAt` (UTC ISO
string) and `status` (initially `registered`). Repeating an address returns the
same empty 204 response and leaves the original row and date intact.

CORS and origin checks restrict browsers. Other clients can forge these headers.
Each worker allows six attempts per client address and 30 total per minute.
Requests without a client address share one limit. These counters reset on
restart and are independent across workers. Keep SDK debug and request logging
off. Never include submitted values, row keys or raw exceptions in diagnostics.

## Build and enable

From the repository root after installing dependencies, run

```sh
npm run build --workspace @daylight-saviour/android-beta
npm test --workspace @daylight-saviour/android-beta
npm run infra:validate
npm run site:check
ANDROID_BETA_API_ORIGIN=https://sample-beta.azurewebsites.net npm run site:check
```

The last command builds a fixture. Intercept network requests before testing
submissions and use synthetic contacts only.

Deploy [the Bicep module](../../infra/modules/android-beta.bicep) in a dedicated
stack with new names for the Function App, plan, identity and storage account.
Supply the exact site hostname as `siteHost`. The module sets the host storage
identity, site origin and body limit. Grant operator access separately at table
scope. Package the workspace’s `host.json`, `package.json`, compiled `dist/` and
production dependencies at the archive root.

Before enabling the form, verify the deployed origin and preflight, anonymous
storage denial, duplicate handling, throttling, expiry and log redaction with
synthetic contacts. Remove the test rows. Set the Pages repository variable
`ANDROID_BETA_API_ORIGIN` to `https://` plus the module’s `defaultHostName`
without a trailing slash. Follow the [publication procedure](../../docs/development.md#public-website).
The endpoint is visible in published HTML. It must contain no secrets.

## Retention and removal

The daily 03:37 UTC timer deletes rows at least 60 days old, conditional on
their last observed ETag. Check for failed runs. Handle withdrawal requests
privately and delete the matching row earlier. Manage any existing Play
access separately.

At the end of recruitment, disable the HTTP function first so cached forms
cannot write. Clear the repository variable and republish to show registrations
are closed. Verify writes have stopped, purge remaining contacts with approval
and retire the dedicated stack and operator grants. Remove the temporary route
and notice when they are no longer needed.

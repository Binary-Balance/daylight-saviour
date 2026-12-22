# Development Guide

## Supported toolchain

| Tool                  | Version           |
| --------------------- | ----------------- |
| Node.js               | 24.21.0           |
| npm                   | 11.19.0           |
| Expo                  | 57.0.34           |
| Expo Router           | 57.0.32           |
| React                 | 19.2.3            |
| React Native          | 0.86.3            |
| TypeScript            | 6.0.3             |
| Eclipse Temurin JDK   | 17.0.19+10        |
| Gradle wrapper        | 9.3.1             |
| Android Gradle Plugin | 8.12.0            |
| Android platform      | API 36            |
| Android build tools   | 35.0.0 and 36.0.0 |
| Android NDK           | 27.1.12297006     |
| CMake                 | 3.22.1            |
| Xcode                 | 27.2 (27B52)      |
| CocoaPods             | 1.17.0            |
| Maestro               | 2.12.0            |

`.nvmrc`, `package.json`, `package-lock.json`, Expo configuration, and generated Gradle files are authoritative. Update this table in the same pull request when changing them.

## Dependency management

This repository uses one npm workspace install and one root `package-lock.json`.

```sh
npm ci
npm install <package> --workspace <workspace-name> --save-exact
npm install <dev-package> --workspace <workspace-name> --save-dev --save-exact
npm exec --workspace=@daylight-saviour/mobile -- expo install <expo-package>
```

Add each dependency to its consuming workspace. Keep React, React DOM, and React Test Renderer exact and aligned with root overrides. Do not run installs inside workspace directories or commit nested lockfiles.

Keep React Native Reanimated 4.5.1 and React Native Worklets 0.10.1 aligned across app dependencies, root overrides, and root development hoisting constraints: npm 11 otherwise materializes incompatible optional-peer copies.

Router's drawer layout requires the native module `react-native-gesture-handler`. The mobile workspace lists it directly so `expo-doctor` checks it against the Expo SDK version. Otherwise npm installs the latest release as a peer dependency.

Seshat accepts only the `jest-expo` versions in its [runner compatibility guide](https://github.com/Binary-Balance/seshat/blob/main/docs/runner-compatibility.md#jestexpo-versions), currently 57.0.5 and 57.0.6. Check it before updating `jest-expo`.

Do not use `--legacy-peer-deps`, `npm audit fix --force`, or unreviewed lifecycle-script approvals to suppress dependency problems. Resolve conflicts explicitly, document accepted advisories, and verify dependency shape with `npm run dependencies:check`.

`npm run audit` fails closed for moderate, high, and critical advisories.
`scripts/audit.mjs` lists each temporary exception with its advisory, severity,
installed copies and the only packages allowed to depend directly on it. A new
copy, a new direct dependent or a changed severity fails the audit. So does an
exception that no longer matches an advisory, so a patched release forces its
removal.

The shipped `expo-router` 57.0.32 → `query-string` 7.1.3 →
`decode-uri-component` 0.2.2 chain
([GHSA-vcc3-ghjq-m6fr](https://github.com/advisories/GHSA-vcc3-ghjq-m6fr),
[GHSA-qr28-fpjm-wq7f](https://github.com/advisories/GHSA-qr28-fpjm-wq7f)) is
temporarily accepted but dormant under standard routing: its active
`getStateFromPath` fork uses `URL` and
`URLSearchParams`, while `query-string` is used to stringify paths. Externally
supplied navigation or deep-link query text can cause CPU exhaustion and client
unresponsiveness only if future app or upstream routing uses the included React
Navigation core fallback or otherwise calls `query-string.parse`. Version 0.5.1
is patched, but it is ESM-only and outside the `^0.2.2` that `query-string`
requires. Remove this exception when Router adopts a compatible patched parser.
`expo-router` 58.0.28 no longer depends on `query-string`, so an Expo 58 upgrade
would do this.

Four more advisories have no compatible patched release. They affect only
build, test and lint tooling, and none of these packages appears in the
exported web or Android bundle:

- `minimatch` 10.2.6, nested under `@expo/fingerprint`, which every release
  requires as `^10.2.6`. Versions 11.0.8 and later fix both advisories.
  - [GHSA-g3hv-75wg-m249](https://github.com/advisories/GHSA-g3hv-75wg-m249):
    a crafted pattern can grow until matching exhausts the CPU.
    `@expo/fingerprint` doesn't set the optimisation level the flaw needs.
  - [GHSA-c859-jr93-m5j4](https://github.com/advisories/GHSA-c859-jr93-m5j4):
    `minimatch.escape()` output can match more or less than its input.
    `@expo/fingerprint` never calls `escape()`.

  It matches only ignore patterns from repository configuration and installed
  packages. The root 3.1.5 copy, used by ESLint and Jest, is outside both
  advisories.

- `parse5` 7.3.0, required by `jsdom` 20 and `@types/jsdom`
  ([GHSA-wp8c-jm64-5g84](https://github.com/advisories/GHSA-wp8c-jm64-5g84)):
  two low surrogates in a row make the parser throw. `jest-expo` installs
  `jsdom` for its web presets. The tests here use its default preset, which
  never loads `jsdom`. Version 8.1.1 is patched, but `jsdom` 20 requires
  `parse5` 7, and `jest-expo` 57 requires the Jest 29 environment that brings
  `jsdom` 20.

- `plist` 3.1.1, required by `simple-plist`, which Expo's config plugins reach
  through `xcode`
  ([GHSA-rwwr-mcmf-whxp](https://github.com/advisories/GHSA-rwwr-mcmf-whxp)):
  a crafted binary property list makes `parseBinary` exhaust memory. The 3.1.1
  copy has no `parseBinary`: it parses only XML property lists, and
  `simple-plist` reads binary ones with `bplist-parser`. Version 5.0.1 is
  patched, but the latest `simple-plist` requires `plist` 3.

Remove each exception when its dependents accept a patched release.

Portable signed-pack verification pins `@noble/ed25519` 3.1.0 and
`@noble/hashes` 2.2.0 in `@daylight-saviour/contracts`. Both are MIT,
zero-runtime-dependency modules. Verification wires pure JavaScript SHA
functions, so React Native needs no randomness or crypto polyfill. Node's
built-in crypto performs deterministic artifact signing.

The root `allowScripts` policy denies the optional `unrs-resolver@1.12.2` postinstall inherited through `eslint-config-expo`; repository linting works without it. The exact `fsevents@2.3.3` install script is approved for optional native macOS file watching. `strict-allow-scripts=true` makes clean installs fail before any future unreviewed lifecycle script runs. Review and pin a script before approving it.

## Public environment

Expo reads `.env` files only from its project root, `apps/mobile`. A `.env` in the
repository root does nothing. From the repository root:

```sh
cp apps/mobile/.env.example apps/mobile/.env
npm run web
```

The app runs with the example's placeholders. Replace them to test against a
real environment. Remote refresh stays off unless both
`EXPO_PUBLIC_TIME_ZONE_DATA_MANIFEST_URL` and
`EXPO_PUBLIC_TIME_ZONE_DATA_TRUSTED_KEYS_JSON` are valid, and Change Reminder
registration needs `EXPO_PUBLIC_REMINDER_REGISTRATION_URL`.

Expo writes every `EXPO_PUBLIC_` value into the bundle, where anyone can read
it, so never put a secret in one. Git ignores local `.env` files, apart from the
example. An exported site or a built app keeps the values it was bundled with
until you export or build it again.

The development server reads `.env` when it starts. Restart it after changing or
removing a value. It does not need `--clear`. An export is different: Metro caches
production code with these values inside. After changing or removing a value,
clear the cache, or the export silently keeps the old one:

```sh
npm run web:export -- --clear
```

## JDK 17

Android Gradle Plugin can run on newer JDKs, but React Native 0.86 requests a Java 17 Gradle toolchain. Use Temurin 17 rather than overriding generated upstream build configuration.

Use Linux x64 archive `OpenJDK17U-jdk_x64_linux_hotspot_17.0.19_10.tar.gz`. Verify SHA-256 before extraction:

```text
d8afc263758141a66e0e3aafc321e783f7016696f4eaea067d340a269037d331
```

Install under a user-owned JDK directory and expose it through `JAVA_HOME`:

```sh
export JAVA_HOME="$HOME/.local/share/jdks/temurin-17"
export PATH="$JAVA_HOME/bin:$PATH"
```

## Android SDK

Install Android command-line tools 20.0 from `commandlinetools-linux-14742923_latest.zip`. Published SHA-1 and observed SHA-256 checksums:

```text
SHA-1   48833c34b761c10cb20bcd16582129395d121b27
SHA-256 04453066b540409d975c676d781da1477479dde3761310f1a7eb92a1dfb15af7
```

Place tools at `$ANDROID_HOME/cmdline-tools/latest`, accept standard Android SDK licence, then install pinned packages:

```sh
export ANDROID_HOME="$HOME/Android/Sdk"
export PATH="$ANDROID_HOME/cmdline-tools/latest/bin:$ANDROID_HOME/platform-tools:$PATH"
sdkmanager \
  "platform-tools" \
  "platforms;android-36" \
  "build-tools;35.0.0" \
  "build-tools;36.0.0" \
  "ndk;27.1.12297006" \
  "cmake;3.22.1"
```

No emulator or system image is required for compilation. Runtime testing can use a physical Android device or the [App screenshots](#app-screenshots) workflow's hosted emulator. iOS compilation uses hosted macOS infrastructure.

## Android build architecture

Android builds must target only `arm64-v8a` by default. The Gradle command below
is for local debug validation:

```bash
NODE_ENV=development apps/mobile/android/gradlew \
  -p apps/mobile/android \
  assembleDebug \
  --no-daemon \
  -PreactNativeArchitectures=arm64-v8a
```

The [store build](#store-builds) also supplies
`-PreactNativeArchitectures=arm64-v8a`.

Do not omit the architecture property. Build another architecture only when the
current work has an explicit, documented need for it, such as an `x86_64`
emulator or a release that explicitly supports that ABI. Build only the required
architecture rather than the full ABI list. The App screenshots workflow builds
`x86_64` only, because hosted Linux runners can run only an `x86_64` emulator.

JavaScript/TypeScript changes normally need Metro, tests, typecheck, lint, and
web export only. Preserve caches unless validating reproducibility or responding
to native changes. `npm ci`, clean Expo prebuild, `gradlew clean`, native
dependency changes, and changes to Expo, React Native, Gradle, Android Gradle
Plugin, NDK, or CMake invalidate expensive build outputs.

## Public website

Edit the HTML in [site](../site). Run `npm run site:check` from the repository
root to build `dist/site`, check the internal links and compare the destinations
with [Settings](../apps/mobile/src/features/status/support-links.json).
The build uses the domain workspace and the bundled Australian pack. It
precomputes the Sydney weekends and regional comparisons. The homepage
advances them on the visitor's device without contacting a service. Republish
when the reviewed pack changes. Once dates run out, the homepage labels the
last change as an example. The Expo web export is separate.

Use `https://daylightsaviour.binarybalance.com.au/` for public links.
Keep `help/`, `privacy/` and `acknowledgements/` stable. Use relative links
so the same files work at the domain root and the original Pages project path.
Check that old addresses redirect to the corresponding pages after a domain
change. The reading pages work without JavaScript. Check the
homepage with both motion settings and the regional controls before release.

The direct link `android-beta/` shows registrations as closed unless the site
build has a configured endpoint. See [Android beta registration](../services/android-beta/README.md)
for the temporary form, data retention and shutdown procedure.

With owner approval, set the repository’s **Pages** source to **GitHub Actions**
and run [Publish public site](../.github/workflows/pages.yml) from reviewed
`main`. This workflow publishes only the checked static files. A push or pull
request cannot publish them. Check the homepage, methodology and reading pages
on a phone and follow the links from Settings. Confirm the issue chooser and
private vulnerability report links
before store submission. To roll back, revert the change through review and
publish the corrected `main` again.

## Store builds

Under [ADR 0011](adr/0011-promote-tested-store-builds.md), build once per
platform and promote the tested artifacts. A fix needs a new patch tag.
The protected workflow supplies the following inputs in a fresh checkout
with a clean Metro cache. Use the supported toolchain and run `npm ci` at
the repository root before setting production variables.

- Fetch the immutable `DAYLIGHT_SAVIOUR_RELEASE_TAG` (`vMAJOR.MINOR.PATCH`).
  Pin `DAYLIGHT_SAVIOUR_RELEASE_COMMIT` independently to the approved full
  commit SHA. The tag, HEAD and SHA must agree and the checkout must be clean.
  The version without `v` becomes Android `versionName` and iOS
  `CFBundleShortVersionString`.
- Serialise reservations in the protected workflow. Check the store and
  existing reservations for the platform. Pass the previous maximum as
  `DAYLIGHT_SAVIOUR_LAST_BUILD_NUMBER` (zero for the first build) and reserve
  a higher `DAYLIGHT_SAVIOUR_BUILD_NUMBER`. The command checks this comparison
  locally. Use integers 1–9999 for both Android `versionCode` and the single
  component of [Apple's CFBundleVersion](https://developer.apple.com/library/archive/documentation/General/Reference/InfoPlistKeyReference/Articles/CoreFoundationKeys.html).
- Inject all three [public environment](#public-environment) values. Use
  credential-free HTTPS URLs without query strings or fragments and a map of
  key IDs to base64 Ed25519 public keys. Leave test and screenshot modes off.
  Release commands disable Expo dotenv loading.

The tagged [app configuration](../apps/mobile/app.json) fixes both identifiers
to `au.com.binarybalance.daylightsaviour` and selects the Android adaptive,
monochrome and notification icons and the iOS icon from
[`apps/mobile/assets`](../apps/mobile/assets). Each command regenerates its
native project, replacing any previous output for that platform.

### Android

Set `DAYLIGHT_SAVIOUR_ANDROID_GOOGLE_SERVICES_FILE` to the absolute path of
the matching Firebase client file outside the checkout. Run
`npm run release:android`. Only prebuild receives the Firebase path.
The store manifest declares notification permission and removes unused
overlay, shared storage and biometric permissions. Gradle produces an
unsigned arm64 bundle at
`apps/mobile/android/app/build/outputs/bundle/release/app-release.aab`.
Sign a copy with the upload key in a separate protected step. Keep signing
credentials out of Expo, Metro and Gradle.

### iOS

On macOS, install the distribution identity and push-enabled profile
temporarily. Set `DAYLIGHT_SAVIOUR_IOS_XCCONFIG` to an absolute path outside
the checkout containing Xcode team and signing settings. Keep passwords and
keys out of that file. Run `npm run release:ios` to install pods and archive
with production push entitlements. Export the IPA from
`apps/mobile/ios/DaylightSaviour.xcarchive` in the protected workflow.

### Record the final artifact

Verify the signature, identifier, version and build number in the protected
workflow. In the same checkout with the original version inputs, run the
matching command before upload.

```sh
npm run release:record -- android /absolute/path/signed.aab
npm run release:record -- ios /absolute/path/exported.ipa
```

The command checks the saved build inputs and compares the packaged JavaScript
with the build. It writes `provenance.json` beside `release-inputs.json` under
`apps/mobile/<platform>/`. Retain the record, signed artifact and debugging
files privately before disposing of the runner. The record includes the tag,
commit, asset tree ID, identifier, versions and SHA-256 hashes of the root
lockfile, artifact and source map.

- Android paths under `app/build/` are
  `generated/sourcemaps/react/release/index.android.bundle.map` and, when
  minification is enabled, `outputs/mapping/release/mapping.txt`. The record
  lists embedded native symbols and hashes the mapping when present.
- iOS produces `main.jsbundle.map` and the archive's `dSYMs/`. The record
  hashes each DWARF file.

Public CI uses synthetic inputs with `npm run release:generate -- android`
and `npm run release:generate -- ios`, then inspects both projects with
`node --test scripts/generated-release.test.mjs`. It needs no store access,
signing identity or real client configuration.

## App screenshots

The manual **App screenshots** workflow captures the app on an Android
emulator and an iOS simulator, in light and dark appearance, at the default
text size and the largest one each platform offers. Run it from the Actions
tab, or:

```sh
gh workflow run app-screenshots.yml
```

The iOS simulator defaults to iPhone 17. For the narrowest supported iPhone,
add `-f ios_simulator='iPhone SE (3rd generation)'`.

The run keeps two artifacts, `android-screenshots` and `ios-screenshots`. Each
file is named for its platform, device, appearance, text size, evidence kind
and screen, for example
`android-pixel-7-api-35-dark-text-default-emulator-civil-time-report.png`.
These are emulator and simulator captures, not physical-device evidence.

The workflow builds development builds with
`EXPO_PUBLIC_SCREENSHOT_MODE=true` and no other public configuration. Screenshot
mode replaces Change Reminder registration with local stand-ins, so the app
contacts no service and asks for no notification permission. It also starts
secondary copy from a fixed line, so every run captures the same one, and
reports Sydney as the device's time zone, so first launch suggests a Home Time
Zone as it does in Australia. It works only when `__DEV__` is true. Release
bundles, including every store build, cannot enable it.

[Maestro](https://maestro.mobile.dev) drives the app.
`apps/mobile/screenshots/common/open-report.yaml` starts a fresh install,
captures the zone search with the keyboard open, and opens the Civil Time
Report for Sydney. Each other flow in
`apps/mobile/screenshots/` runs the common flow and captures one or more
screens with `takeScreenshot: ${PREFIX}-<screen-name>`, stopping as often as
the largest text size needs. A screen reached from one already captured, such
as Settings from the report, goes at the end of that flow to skip another
fresh install; otherwise add a flow. `capture.sh` runs every flow in each
appearance and text size.

To capture locally on an Android emulator, install Maestro and build the debug
APK for the emulator's ABI. From the repository root, start Metro with the flag:

```sh
EXPO_NO_DOTENV=1 EXPO_PUBLIC_SCREENSHOT_MODE=true npm exec --workspace=@daylight-saviour/mobile -- expo start --port 8081
```

Metro stays in the foreground, so run the rest in a second terminal:

```sh
adb install apps/mobile/android/app/build/outputs/apk/debug/app-debug.apk
apps/mobile/screenshots/capture.sh android <device-name> /tmp/daylight-saviour-screenshots
```

`EXPO_NO_DOTENV=1` stops Metro reading a local `apps/mobile/.env`, which could
point at a real environment. Use an empty output directory, since the script
only adds files to it. It replaces `maestro-reports` beside the output
directory, and leaves the device in dark appearance with a fixed status bar.

## Browser screenshot evidence

Linux contributors can capture repeatable web evidence with distribution-managed
Chromium, ChromeDriver, and Selenium. These tools are workstation capabilities,
not product dependencies: do not add browser binaries or Selenium to this
repository.

Install and inspect the native packages:

```sh
sudo apt-get update
sudo apt-get install --yes chromium chromium-driver python3-selenium

chromium --version
/usr/bin/chromedriver --version
/usr/bin/python3 -c 'import selenium; print(selenium.__version__)'
```

Keep Chromium and ChromeDriver on matching major versions by upgrading them
together through the operating-system package manager. Use `/usr/bin/python3`
so Python loads the distribution-managed Selenium package.

Start Expo from the repository root on a fixed loopback port:

```sh
npm run web --workspace @daylight-saviour/mobile -- --port 8087 --localhost
```

Use `http://localhost:8087` for automation. On this Linux workbench, Expo has
been observed listening on IPv6 localhost while `127.0.0.1` did not connect.
The following disposable example opens the same-origin page before seeding the
persisted Home Time Zone, refreshes into the Civil Time Report, waits for semantic UI
content, and captures a mobile-sized screenshot:

```sh
/usr/bin/python3 <<'PY'
from tempfile import TemporaryDirectory

from selenium import webdriver
from selenium.webdriver.chrome.options import Options
from selenium.webdriver.chrome.service import Service
from selenium.webdriver.common.by import By
from selenium.webdriver.support.ui import WebDriverWait

with TemporaryDirectory(prefix="daylight-saviour-chromium-") as profile:
    options = Options()
    options.binary_location = "/usr/bin/chromium"
    options.add_argument("--headless=new")
    options.add_argument(f"--user-data-dir={profile}")
    options.add_argument("--window-size=430,789")

    driver = webdriver.Chrome(
        service=Service("/usr/bin/chromedriver"),
        options=options,
    )
    try:
        driver.get("http://localhost:8087")
        driver.execute_script(
            "window.localStorage.setItem(arguments[0], arguments[1])",
            "home-time-zone",
            "Australia/Sydney",
        )
        driver.refresh()
        WebDriverWait(driver, 20).until(
            lambda browser: "Home Time Zone"
            in browser.find_element(By.TAG_NAME, "body").text
        )
        driver.save_screenshot("/tmp/daylight-saviour-web.png")
    finally:
        driver.quit()
PY
```

Use ChromeDriver's explicit system path because Selenium Manager may not manage
distribution-packaged Chromium correctly. Run Chromium with its normal sandbox;
never add `--no-sandbox` to this workflow. The temporary profile and browser
process are cleaned when the example exits. Stop the Expo process after capture
and keep evidence free of private or environment-specific data.

Web screenshots provide fast layout evidence only. They complement rather than
replace physical-device or native-runtime validation for Android and iOS
behavior, including permissions, notifications, secure storage, and lifecycle
handling.

## Signed-pack local HTTP evidence

Run time-zone data tests with loopback listener permission. Suite generates
deterministic test-only signed artifacts in temporary directories, serves them
through reference HTTP harness, proves validators and immutable cache headers,
then closes listener:

```sh
npm run test --workspace @daylight-saviour/time-zone-data
```

No cloud deployment, production endpoint, resource identifier, or production
key participates. See `packages/time-zone-data/README.md` for manual harness
commands.

## Validation

Run repository checks from root:

```sh
npm run format:check
npm run audit
npm run typecheck
npm run lint
npm test
npm run dependencies:check
npm run web:export
npm run native:generate:android
NODE_ENV=development apps/mobile/android/gradlew -p apps/mobile/android assembleDebug --no-daemon -PreactNativeArchitectures=arm64-v8a
```

Generated native directories are disposable and ignored. Regenerate after Expo
configuration or native dependency changes. All Android validation compiles only
`arm64-v8a` unless the work identifies and documents a specific need for another
architecture.

Production identifier `au.com.binarybalance.daylightsaviour` applies to both the Android application ID and iOS bundle identifier. Signing and environment-specific release configuration remain private operations concerns.

## Code assurance

[Seshat](https://github.com/Binary-Balance/seshat) measures how well the
TypeScript is tested. For each function it reports:

- **CRAP**: complexity weighted by missing branch coverage. A fully covered
  function scores its complexity, so a high CRAP means complex, untested code.
- **Cognitive complexity**: how hard the function is to follow.
- **Mutation score**: the share of small code changes (mutants), such as `<`
  to `<=`, that make a test fail. Surviving mutants show untested behaviour.
- **Pseudo-tested functions**: covered functions whose body can be removed
  without any test failing.
- **Inferred `any`**: expression sites whose type TypeScript infers as `any`,
  for example a `JSON.parse` result, so the compiler does not check them.
- **Type escapes**: `any` written in the code and `@ts-ignore`,
  `@ts-expect-error` or `@ts-nocheck` comments. Type assertions (`as`) and
  non-null assertions (`!`) are not counted.

Each area has its own configuration, so a mutant reruns only that area's tests:
`seshat.packages.json`, `seshat.notifications.json` and `seshat.mobile.json`.
All three set the same thresholds: CRAP at most 30, cognitive complexity at
most 15 and mutation score at least 80%. An area's job only warns when these
are missed until the area meets them and its `blocking` entry in the Code
assurance workflow matrix is set to true.

Each configuration also sets `maxTypeEscapes` to 0 and `maxInferredAny` to that
area's current count of inferred `any` sites. These limits block the Code
assurance job, so new `any` cannot be added. When you remove sites, lower the
area's `maxInferredAny` to the new count in the same change. Seshat keeps no
baseline, so a new site offset by a removed one still passes. The summary lists
every function with a site.

Seshat counts inferred `any` only when a setup's `typecheck` runs the compiler
directly, as `node node_modules/typescript/bin/tsc --project <config>`.
`packages/tsconfig.json` covers the four shared packages for this. An `unknown`
count, for example from a failed typecheck, makes the run incomplete. Keep
counts independent of generated files: the mobile `tsconfig.json` lists
`expo/types` in `types` instead of relying on the git-ignored `expo-env.d.ts`.

Run from root after `npm ci`:

```sh
npm run build --workspace @daylight-saviour/copy
npm run build --workspace @daylight-saviour/domain
npx --no-install seshat crap --config seshat.packages.json --json > seshat-packages.json
node scripts/seshat-summary.mjs seshat-packages.json
```

Use `check` instead of `crap` to add mutation testing. It is slow: about 20
minutes for packages on a four-core CI runner, and hours for mobile. Exit
status 0 means complete with thresholds met, 1 means a threshold was missed and
2 means the run was incomplete or invalid. For an area that is not yet
blocking, the workflow fails a status of 1 only when a type-safety limit is
missed and warns for the other thresholds.

The Code assurance workflow runs `check` for packages and `crap` for
notifications and mobile on each change, and `check` for every area weekly. A
`check` of either takes an hour or more, too long for each change, so a change
there can pass and the next weekly run still fail on its mutation score.
The summary appears on the workflow run, and the JSON report is kept as an
artifact.

Seshat must be able to resolve every mutant, so keep tests and modules in this
shape:

- Call product code inside tests, not while a test file or module loads. Seshat
  cannot attribute an implicit error thrown during loading, so the mutant stays
  unresolved and the mutation score is withheld.
- Make a test fail, not hang, when awaited work never settles. In notifications,
  Seshat treats a timeout as unresolved and withholds the mutation score.
- Avoid reading properties of results in background work that tests do not
  await. If a mutant empties the function that produced the result, or removes
  a `?.`, the read throws an uncaught error. Seshat attributes that error to a
  test only if the test also fails an assertion; otherwise the mutant stays
  unresolved and the score is withheld. The token refresh loop therefore only
  compares its result with `null`.

Seshat runs, for each mutant, only the test files that execute the mutated
source file, except for code that runs when its module loads. This test-file
selection is on by default, so test files must not rely on each other: a file
that is left out could change a verdict. `"testSelection": false` restores full
runs. A report shows whether selection is available in
`result.setups[].selection`, with the reason when it is not. For
packages and notifications, selection needs `scripts/seshat-collect-node.mjs`
to keep following Seshat's
[Istanbul collector recipe](https://github.com/Binary-Balance/seshat/blob/v0.20.2/benchmarks/proofs/collect-node.mjs),
including `SESHAT_NODE_ISTANBUL=1` on its test process.

Seshat stops each mutant job at a time limit: five times the area's slowest
baseline test run, at least 30 seconds and at most the setup's `timeoutMs`. That
is 30 seconds for packages, and for mobile about 128 seconds in November 2026
(five times a 25-second baseline). A `timeoutMs` below that limit makes Seshat
stop counting jobs cut off there as timeouts: at 120 seconds three were left
unresolved. Mobile's `timeoutMs` is 180 seconds to stay above it. Notifications sets
`mutantTimeoutMinMs` and `timeoutMs` to 120 seconds, because mutants that skip a
`clearTimeout` hold a real 10-second timer open in each test file that reaches
it, and the large zone test in dispatch makes every run slower. Its slowest
mutant took 51 seconds in November 2026.
A mutant whose tests are still running at the limit is a timeout, even if they
would have finished.

Some mutants hang no matter how the tests are written. Removing
`index += decoded.width;` from `strictUtf8` in the contracts package makes its
loop endless, and the test runner's own timer cannot stop synchronous code.
`seshat.packages.json` therefore sets `countTimeoutsAsKilled`: a mutant that
reaches the limit and stops cleanly counts as detected. The report keeps its
`timed-out` verdict and adds it to `countedTimeouts`, which the summary shows.
The cost is that a slow mutant that would have survived also counts as detected,
so check any new counted timeout.

`seshat.mobile.json` sets it too, because a test can also time out on a mutant
it has caught. A mutant that removes a timeout from the code leaves its test
waiting, and one that crashes the screen can leave a test on fake timers waiting
for a report that never appears. A test that times out has still failed.
Notifications leaves the setting off.

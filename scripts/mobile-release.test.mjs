import assert from 'node:assert/strict';
import { Buffer } from 'node:buffer';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
  copyFileSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import test from 'node:test';
import { createAppConfig } from '../apps/mobile/app.config.js';
import {
  releaseVersion,
  unsignedRelease,
} from '../apps/mobile/build/release-config.cjs';
import {
  iosSigningSettings,
  releaseEnvironments,
  releaseInputs,
  releaseRecord,
} from './mobile-release.mjs';

const app = createRequire(import.meta.url)('../apps/mobile/app.json');
const env = {
  DAYLIGHT_SAVIOUR_RELEASE_TAG: 'v1.2.3',
  DAYLIGHT_SAVIOUR_BUILD_NUMBER: '42',
  DAYLIGHT_SAVIOUR_LAST_BUILD_NUMBER: '41',
  DAYLIGHT_SAVIOUR_RELEASE_PLATFORM: 'ios',
  EXPO_PUBLIC_TIME_ZONE_DATA_MANIFEST_URL:
    'https://data.example.test/manifest.json',
  EXPO_PUBLIC_TIME_ZONE_DATA_TRUSTED_KEYS_JSON: JSON.stringify({
    test: Buffer.alloc(32).toString('base64'),
  }),
  EXPO_PUBLIC_REMINDER_REGISTRATION_URL:
    'https://reminders.example.test/registrations',
};

test('keeps normal Expo builds unchanged and derives the store version from the tag', () => {
  assert.deepEqual(createAppConfig(app.expo, {}), app.expo);
  const config = createAppConfig(app.expo, env);
  assert.equal(config.version, '1.2.3');
  assert.equal(config.android.versionCode, 42);
  assert.equal(config.ios.buildNumber, '42');
  assert.equal(config.ios.entitlements['aps-environment'], 'production');
  assert.equal(config.ios.bundleIdentifier, config.android.package);
  assert.deepEqual(config.android.adaptiveIcon, app.expo.android.adaptiveIcon);
  assert.equal(config.ios.icon, app.expo.ios.icon);
  assert.doesNotMatch(
    JSON.stringify(config),
    /example\.test|trustedKeys|DAYLIGHT_SAVIOUR/,
  );
});

test('rejects ambiguous tags, missing sequence evidence and collisions', () => {
  for (const tag of [
    undefined,
    'main',
    '1.2.3',
    'v1.02.3',
    'v1.2',
    'v1.2.3-beta.1',
    'v1.2.3+42',
  ]) {
    assert.throws(
      () => releaseVersion({ ...env, DAYLIGHT_SAVIOUR_RELEASE_TAG: tag }),
      /release tag/,
    );
  }
  for (const build of [
    undefined,
    '',
    '042',
    '0',
    '1.5',
    '-1',
    '1e2',
    '10000',
    '40',
    '41',
  ]) {
    assert.throws(
      () => releaseVersion({ ...env, DAYLIGHT_SAVIOUR_BUILD_NUMBER: build }),
      /build number/i,
    );
  }
  assert.throws(
    () =>
      releaseVersion({ ...env, DAYLIGHT_SAVIOUR_LAST_BUILD_NUMBER: undefined }),
    /last build/,
  );
  assert.equal(
    releaseVersion({
      ...env,
      DAYLIGHT_SAVIOUR_BUILD_NUMBER: '1',
      DAYLIGHT_SAVIOUR_LAST_BUILD_NUMBER: '0',
    }).buildNumber,
    1,
  );
});

test('a release cannot silently lose updates or enable testing', () => {
  for (const override of [
    { EXPO_PUBLIC_TIME_ZONE_DATA_MANIFEST_URL: undefined },
    { EXPO_PUBLIC_TIME_ZONE_DATA_TRUSTED_KEYS_JSON: '{}' },
    {
      EXPO_PUBLIC_REMINDER_REGISTRATION_URL:
        'https://example.test/path?secret=secret',
    },
    { EXPO_PUBLIC_REMINDER_REGISTRATION_URL: undefined },
    { EXPO_PUBLIC_CHANGE_REMINDER_TEST_BUILD: 'true' },
    { EXPO_PUBLIC_SCREENSHOT_MODE: 'true' },
  ]) {
    assert.throws(
      () => createAppConfig(app.expo, { ...env, ...override }),
      /Invalid release|Disable test/,
    );
  }
});

test('leaves debug signing alone and refuses an unfamiliar release template', () => {
  const debug = 'debug { signingConfig signingConfigs.debug }';
  const output = unsignedRelease(
    debug + '\nrelease {\n // default\n signingConfig signingConfigs.debug\n}',
  );
  assert.ok(output.startsWith(debug));
  assert.doesNotMatch(output.slice(debug.length), /signingConfig/);
  assert.throws(() => unsignedRelease(debug), /changed Expo/);
});

function temporaryDirectory(t) {
  const dir = mkdtempSync(join(tmpdir(), 'release-test-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  return dir;
}

function put(file, data) {
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, data);
}

const hash = (content) => createHash('sha256').update(content).digest('hex');

test('exposes the Firebase path only during Android prebuild', (t) => {
  assert.throws(() => releaseEnvironments('android', env), /external Firebase/);
  const file = join(temporaryDirectory(t), 'google-services.json');
  copyFileSync(
    'apps/mobile/build/__fixtures__/configured.google-services.json',
    file,
  );
  const source = {
    ...env,
    DAYLIGHT_SAVIOUR_ANDROID_GOOGLE_SERVICES_FILE: file,
    DAYLIGHT_SAVIOUR_IOS_XCCONFIG: '/private/signing.xcconfig',
  };
  const { prebuild, native } = releaseEnvironments('android', source);
  assert.equal(
    createAppConfig(app.expo, prebuild).android.googleServicesFile,
    file,
  );
  const bundled = createAppConfig(app.expo, native);
  assert.equal(bundled.android.googleServicesFile, undefined);
  assert.equal(bundled.android.versionCode, 42);
  assert.equal(bundled.version, '1.2.3');
  const ios = releaseEnvironments('ios', source);
  assert.equal(
    ios.prebuild.DAYLIGHT_SAVIOUR_ANDROID_GOOGLE_SERVICES_FILE,
    undefined,
  );
  assert.equal(ios.native.DAYLIGHT_SAVIOUR_IOS_XCCONFIG, undefined);
});

test('requires an external file for Xcode signing settings', (t) => {
  const directory = temporaryDirectory(t);
  const file = join(directory, 'release.xcconfig');
  const internal = join(process.cwd(), 'package.json');
  const link = join(directory, 'link.xcconfig');
  symlinkSync(internal, link);
  for (const path of [
    undefined,
    'package.json',
    internal,
    link,
    directory,
    file,
  ]) {
    assert.throws(() => iosSigningSettings(path), /external iOS/);
  }
  put(file, '// fixture');
  assert.equal(iosSigningSettings(file), realpathSync(file));
});

test('binds an annotated tag to the expected clean checkout, lockfile and assets', (t) => {
  const cwd = temporaryDirectory(t);
  const git = (...args) =>
    execFileSync(
      'git',
      [
        '-c',
        'user.name=Test',
        '-c',
        'user.email=test@example.invalid',
        '-c',
        'commit.gpgsign=false',
        '-c',
        'tag.gpgsign=false',
        ...args,
      ],
      { cwd, encoding: 'utf8' },
    ).trim();
  git('init', '-q', '-b', 'main');
  put(join(cwd, 'apps/mobile/assets/icon.png'), 'icon');
  put(join(cwd, 'package-lock.json'), 'lock');
  git('add', '.');
  git('commit', '-qm', 'fixture');
  git('tag', '-a', 'v1.2.3', '-m', 'test');
  const commit = git('rev-parse', 'HEAD');
  const vars = { ...env, DAYLIGHT_SAVIOUR_RELEASE_COMMIT: commit };
  const inputs = releaseInputs('android', vars, cwd);
  assert.deepEqual(inputs, {
    platform: 'android',
    ...releaseVersion(vars),
    commit,
    identifier: 'au.com.binarybalance.daylightsaviour',
    assetsTree: git('rev-parse', 'HEAD:apps/mobile/assets'),
    lockfileSha256: hash('lock'),
  });
  assert.throws(() => releaseInputs('ios', env, cwd), /must match/);
  put(join(cwd, 'package-lock.json'), 'changed');
  assert.throws(() => releaseInputs('android', vars, cwd), /clean checkout/);
  git('commit', '-qam', 'new source');
  assert.throws(() => releaseInputs('ios', vars, cwd), /must match/);
  assert.throws(
    () =>
      releaseInputs(
        'ios',
        { ...vars, DAYLIGHT_SAVIOUR_RELEASE_COMMIT: git('rev-parse', 'HEAD') },
        cwd,
      ),
    /must match/,
  );
});

test('records the artifact and debug files without recording their external paths', (t) => {
  const cwd = process.cwd();
  process.chdir(temporaryDirectory(t));
  t.after(() => process.chdir(cwd));
  const ios = { platform: 'ios', ...releaseVersion(env) };
  put('apps/mobile/ios/release-inputs.json', JSON.stringify(ios));
  const archive = 'apps/mobile/ios/DaylightSaviour.xcarchive';
  const iosBundle = `${archive}/Products/Applications/App.app/main.jsbundle`;
  put(iosBundle, 'old code');
  const payload = 'Payload/App.app/main.jsbundle';
  put(payload, 'code');
  mkdirSync('private');
  execFileSync('zip', ['-q', 'private/fixture.ipa', payload]);
  assert.throws(
    () => releaseRecord(ios, 'private/fixture.ipa'),
    /built JavaScript/,
  );
  put(iosBundle, 'code');
  put('apps/mobile/ios/main.jsbundle.map', 'source map');
  assert.throws(() => releaseRecord(ios, 'private/fixture.ipa'), /symbols/);
  put(`${archive}/dSYMs/app.dSYM/Contents/Resources/DWARF/app`, 'symbols');
  const record = releaseRecord(ios, 'private/fixture.ipa');
  assert.equal(
    record.artifactSha256,
    hash(readFileSync('private/fixture.ipa')),
  );
  assert.equal(record.sourceMapSha256, hash('source map'));
  assert.equal(record.symbols[0].sha256, hash('symbols'));
  assert.equal(record.mappingSha256, null);
  assert.doesNotMatch(JSON.stringify(record), /private/);
  assert.throws(
    () => releaseRecord({ ...ios, buildNumber: 43 }, 'private/fixture.ipa'),
    /changed/,
  );
  assert.throws(() => releaseRecord(ios, 'private/fixture.aab'), /final/);

  const android = {
    ...ios,
    platform: 'android',
    identifier: app.expo.android.package,
  };
  put('apps/mobile/android/release-inputs.json', JSON.stringify(android));
  const entry =
    'BUNDLE-METADATA/com.android.tools.build.debugsymbols/arm64-v8a/libapp.so.sym';
  put(entry, 'symbols');
  const asset = 'base/assets/index.android.bundle';
  put(asset, 'code');
  const config = 'base/assets/app.config';
  put(config, JSON.stringify(createAppConfig(app.expo, env)));
  execFileSync('zip', ['-q', 'fixture.aab', entry, asset, config]);
  const build = 'apps/mobile/android/app/build';
  put(build + '/generated/assets/react/release/index.android.bundle', 'code');
  put(
    build + '/generated/sourcemaps/react/release/index.android.bundle.map',
    'source map',
  );
  put(build + '/outputs/mapping/release/mapping.txt', 'mapping');
  const bundle = releaseRecord(android, 'fixture.aab');
  assert.deepEqual(bundle.symbols, [{ entry }]);
  assert.equal(bundle.mappingSha256, hash('mapping'));
  assert.deepEqual(bundle, releaseRecord(android, 'fixture.aab'));
  const leaked = createAppConfig(app.expo, env);
  leaked.android.googleServicesFile = '/private/google-services.json';
  put(config, JSON.stringify(leaked));
  execFileSync('zip', ['-q', 'leaked.aab', entry, asset, config]);
  assert.throws(
    () => releaseRecord(android, 'leaked.aab'),
    /Unexpected Android/,
  );
});

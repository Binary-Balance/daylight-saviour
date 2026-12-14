import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
  existsSync,
  globSync,
  readFileSync,
  realpathSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { createRequire } from 'node:module';
import { isAbsolute, resolve } from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import { releaseVersion } from '../apps/mobile/build/release-config.cjs';

const app = createRequire(import.meta.url)('../apps/mobile/app.json');
const androidBuild = 'apps/mobile/android/app/build';
const iosArchive = 'apps/mobile/ios/DaylightSaviour.xcarchive';
const iosMap = 'apps/mobile/ios/main.jsbundle.map';

function digest(path) {
  const bytes = readFileSync(path);
  if (!bytes.length) throw new Error('Empty release file');
  return createHash('sha256').update(bytes).digest('hex');
}

export function releaseInputs(platform, env, cwd = process.cwd()) {
  if (platform !== 'android' && platform !== 'ios') {
    throw new Error('Expected android or ios');
  }
  const version = releaseVersion(env);
  const commit = env.DAYLIGHT_SAVIOUR_RELEASE_COMMIT;
  const git = (...args) =>
    execFileSync('git', args, { cwd, encoding: 'utf8' }).trim();
  const tagRef = `refs/tags/${version.tag}^{commit}`;
  if (
    !/^[a-f0-9]{40}$/.test(commit) ||
    git('rev-parse', 'HEAD') !== commit ||
    git('rev-parse', '--verify', tagRef) !== commit
  ) {
    throw new Error('Release tag, expected commit and HEAD must match');
  }
  if (git('status', '--porcelain', '--untracked-files=all')) {
    throw new Error('Release requires a clean checkout');
  }
  return {
    platform,
    ...version,
    commit,
    identifier:
      platform === 'android'
        ? app.expo.android.package
        : app.expo.ios.bundleIdentifier,
    lockfileSha256: digest(resolve(cwd, 'package-lock.json')),
    assetsTree: git('rev-parse', 'HEAD:apps/mobile/assets'),
  };
}

function run(command, args, options = {}) {
  execFileSync(command, args, { stdio: 'inherit', ...options });
}

export function iosSigningSettings(path) {
  if (
    path &&
    isAbsolute(path) &&
    statSync(path, { throwIfNoEntry: false })?.isFile()
  ) {
    const file = realpathSync(path);
    if (!file.startsWith(process.cwd() + '/')) return file;
  }
  throw new Error('Supply an absolute path to external iOS signing settings');
}

function archiveIos({ version, buildNumber }, env) {
  const settings = iosSigningSettings(
    process.env.DAYLIGHT_SAVIOUR_IOS_XCCONFIG,
  );
  run('pod', ['install'], { cwd: 'apps/mobile/ios', env });
  run(
    'xcodebuild',
    [
      '-workspace',
      'apps/mobile/ios/DaylightSaviour.xcworkspace',
      '-scheme',
      'DaylightSaviour',
      '-configuration',
      'Release',
      '-destination',
      'generic/platform=iOS',
      '-archivePath',
      resolve(iosArchive),
      '-xcconfig',
      settings,
      `MARKETING_VERSION=${version}`,
      `CURRENT_PROJECT_VERSION=${buildNumber}`,
      `SOURCEMAP_FILE=${resolve(iosMap)}`,
      'archive',
    ],
    { env },
  );
}

export function releaseEnvironments(platform, source) {
  const native = {
    ...source,
    NODE_ENV: 'production',
    EXPO_NO_DOTENV: '1',
    DAYLIGHT_SAVIOUR_RELEASE_PLATFORM: platform,
  };
  delete native.EXPO_NO_CLIENT_ENV_VARS;
  delete native.DAYLIGHT_SAVIOUR_IOS_XCCONFIG;
  // Expo Constants serialises android.googleServicesFile into app.config
  // during compilation. Only prebuild needs the path to copy the file.
  delete native.DAYLIGHT_SAVIOUR_ANDROID_GOOGLE_SERVICES_FILE;
  const prebuild = { ...native };
  if (platform === 'android') {
    const file = source.DAYLIGHT_SAVIOUR_ANDROID_GOOGLE_SERVICES_FILE;
    if (!file?.trim()) {
      throw new Error(
        'Android releases require external Firebase client configuration',
      );
    }
    prebuild.DAYLIGHT_SAVIOUR_ANDROID_GOOGLE_SERVICES_FILE = file;
  }
  return { prebuild, native };
}

function build(inputs, generateOnly) {
  const { platform } = inputs;
  const { prebuild, native } = releaseEnvironments(platform, process.env);
  run(
    'npm',
    [
      'exec',
      '--workspace=@daylight-saviour/mobile',
      '--',
      'expo',
      'prebuild',
      '--platform',
      platform,
      '--clean',
      '--no-install',
    ],
    { env: prebuild },
  );
  if (generateOnly) return;
  if (platform === 'android') {
    run(
      'apps/mobile/android/gradlew',
      [
        '-p',
        'apps/mobile/android',
        ':app:bundleRelease',
        '--no-daemon',
        '-PreactNativeArchitectures=arm64-v8a',
      ],
      { env: native },
    );
  } else {
    archiveIos(inputs, native);
  }
  writeFileSync(
    `apps/mobile/${platform}/release-inputs.json`,
    JSON.stringify(inputs),
  );
}

export function releaseRecord(inputs, artifact) {
  const android = inputs.platform === 'android';
  if (!artifact?.endsWith(android ? '.aab' : '.ipa')) {
    throw new Error('Supply the final AAB or IPA for this platform');
  }
  const saved = JSON.parse(
    readFileSync(`apps/mobile/${inputs.platform}/release-inputs.json`, 'utf8'),
  );
  if (!isDeepStrictEqual(saved, inputs))
    throw new Error('Release inputs changed since build');

  if (android) {
    const config = JSON.parse(
      execFileSync(
        'unzip',
        ['-p', resolve(artifact), 'base/assets/app.config'],
        { encoding: 'utf8' },
      ),
    );
    if (
      config.android?.googleServicesFile ||
      config.version !== inputs.version ||
      config.android?.versionCode !== inputs.buildNumber ||
      config.android?.package !== inputs.identifier
    ) {
      throw new Error('Unexpected Android configuration in the final bundle');
    }
  }

  // Signing or exporting changes the archive bytes, but preserves the bundle.
  const bundle = android
    ? `${androidBuild}/generated/assets/react/release/index.android.bundle`
    : globSync(`${iosArchive}/Products/Applications/*.app/main.jsbundle`)[0];
  const entry = android
    ? 'base/assets/index.android.bundle'
    : 'Payload/*.app/main.jsbundle';
  const packaged = execFileSync('unzip', ['-p', resolve(artifact), entry], {
    maxBuffer: 64 * 1024 * 1024,
  });
  if (!bundle || !packaged.length || !packaged.equals(readFileSync(bundle))) {
    throw new Error('Final artifact does not contain the built JavaScript');
  }

  const mapping = `${androidBuild}/outputs/mapping/release/mapping.txt`;
  const sourceMap = android
    ? `${androidBuild}/generated/sourcemaps/react/release/index.android.bundle.map`
    : iosMap;
  const symbols = android
    ? execFileSync('unzip', ['-Z1', resolve(artifact)], { encoding: 'utf8' })
        .split('\n')
        .filter((name) =>
          /^BUNDLE-METADATA\/com\.android\.tools\.build\.debugsymbols\/.+\.(sym|dbg)$/.test(
            name,
          ),
        )
    : globSync(`${iosArchive}/dSYMs/*.dSYM/Contents/Resources/DWARF/*`);
  if (!symbols.length) throw new Error('Missing native symbols');
  return {
    ...inputs,
    artifactSha256: digest(artifact),
    sourceMapSha256: digest(sourceMap),
    mappingSha256: android && existsSync(mapping) ? digest(mapping) : null,
    symbols: symbols
      .sort()
      .map((path) =>
        android ? { entry: path } : { path, sha256: digest(path) },
      ),
  };
}

if (import.meta.main) {
  const [action, platform, artifact] = process.argv.slice(2);
  const inputs = releaseInputs(platform, process.env);
  if (action === 'record') {
    const record = releaseRecord(inputs, artifact);
    writeFileSync(
      `apps/mobile/${platform}/provenance.json`,
      JSON.stringify(record, null, 2) + '\n',
    );
  } else if (action === 'generate' || action === 'build') {
    build(inputs, action === 'generate');
  } else {
    throw new Error('Expected generate, build or record');
  }
}

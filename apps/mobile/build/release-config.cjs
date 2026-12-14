const { withAppBuildGradle } = require('expo/config-plugins');

const {
  parseReminderRegistrationEndpoint,
} = require('../src/features/change-reminders/reminder-registration-endpoint.cjs');
const {
  parseTimeZoneDataPackRemoteConfig,
} = require('../src/features/time-zone-data/time-zone-data-remote-configuration.cjs');

function releaseVersion(env) {
  const tag = env.DAYLIGHT_SAVIOUR_RELEASE_TAG;
  const build = env.DAYLIGHT_SAVIOUR_BUILD_NUMBER;
  const last = env.DAYLIGHT_SAVIOUR_LAST_BUILD_NUMBER;

  if (!/^v(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/.test(tag)) {
    throw new Error('Expected a stable vMAJOR.MINOR.PATCH release tag');
  }
  // One decimal component fits both CFBundleVersion and versionCode.
  if (!/^[1-9]\d{0,3}$/.test(build) || !/^(0|[1-9]\d{0,3})$/.test(last)) {
    throw new Error(
      'Supply a build number (1–9999) and last build number (0–9999)',
    );
  }
  if (Number(build) <= Number(last)) {
    throw new Error(
      'Build number must exceed the last reserved or uploaded build',
    );
  }
  return { tag, version: tag.slice(1), buildNumber: Number(build) };
}

function checkClientInputs(platform, env) {
  if (platform !== 'android' && platform !== 'ios') {
    throw new Error('Expected android or ios');
  }
  if (
    env.EXPO_PUBLIC_CHANGE_REMINDER_TEST_BUILD === 'true' ||
    env.EXPO_PUBLIC_SCREENSHOT_MODE === 'true'
  ) {
    throw new Error('Disable test and screenshot modes for release');
  }
  const endpoint = parseReminderRegistrationEndpoint(
    env.EXPO_PUBLIC_REMINDER_REGISTRATION_URL,
  );
  const data = parseTimeZoneDataPackRemoteConfig({
    manifestUrl: env.EXPO_PUBLIC_TIME_ZONE_DATA_MANIFEST_URL,
    trustedKeysJson: env.EXPO_PUBLIC_TIME_ZONE_DATA_TRUSTED_KEYS_JSON,
  });
  if (!endpoint || /[?#]/.test(endpoint) || !data) {
    throw new Error(
      'Invalid release reminder endpoint, data manifest or trusted keys',
    );
  }
}

// Expo signs release builds with its debug key. The private workflow signs
// the unsigned bundle separately, after Gradle and Metro have exited.
function unsignedRelease(gradle) {
  const debugSigning =
    /(\brelease\s*\{(?:\s*\/\/[^\n]*)*\s*)signingConfig signingConfigs\.debug\b/;
  if (!debugSigning.test(gradle)) {
    throw new Error('Review the changed Expo release signing configuration');
  }
  return gradle.replace(
    debugSigning,
    "$1ndk.debugSymbolLevel = 'SYMBOL_TABLE'",
  );
}

function withUnsignedBundle(config) {
  return withAppBuildGradle(config, (mod) => {
    mod.modResults.contents = unsignedRelease(mod.modResults.contents);
    return mod;
  });
}

function configureRelease(config, env) {
  const platform = env.DAYLIGHT_SAVIOUR_RELEASE_PLATFORM;
  const { version, buildNumber } = releaseVersion(env);
  checkClientInputs(platform, env);
  return {
    ...config,
    version,
    android: {
      ...config.android,
      versionCode: buildNumber,
      permissions: [
        ...(config.android.permissions ?? []),
        'android.permission.POST_NOTIFICATIONS',
      ],
      // Expo and its dependencies declare these for features the app never uses.
      blockedPermissions: [
        ...(config.android.blockedPermissions ?? []),
        'android.permission.SYSTEM_ALERT_WINDOW',
        'android.permission.READ_EXTERNAL_STORAGE',
        'android.permission.WRITE_EXTERNAL_STORAGE',
        'android.permission.USE_BIOMETRIC',
        'android.permission.USE_FINGERPRINT',
      ],
    },
    ios: {
      ...config.ios,
      buildNumber: String(buildNumber),
      entitlements: {
        ...config.ios.entitlements,
        'aps-environment': 'production',
      },
    },
    plugins: [...config.plugins, withUnsignedBundle],
  };
}

module.exports = { configureRelease, releaseVersion, unsignedRelease };

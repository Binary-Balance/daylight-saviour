const { configureAndroidFcm } = require('./build/android-fcm-build-input.cjs');
const { configureRelease } = require('./build/release-config.cjs');

function createAppConfig(config, environment = process.env) {
  const app = {
    ...config,
    android: configureAndroidFcm(config.android, environment),
  };
  return environment.DAYLIGHT_SAVIOUR_RELEASE_PLATFORM
    ? configureRelease(app, environment)
    : app;
}

module.exports = ({ config }) => createAppConfig(config);
module.exports.createAppConfig = createAppConfig;

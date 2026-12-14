// Run after CI generates both platforms with its synthetic release inputs.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const text = (file) => readFileSync(`apps/mobile/${file}`, 'utf8');

test('Android generates the expected unsigned bundle configuration', () => {
  const gradle = text('android/app/build.gradle');
  assert.match(
    gradle,
    /applicationId 'au\.com\.binarybalance\.daylightsaviour'/,
  );
  assert.match(gradle, /versionCode 42$/m);
  assert.match(gradle, /versionName "1\.2\.3"/);
  const release = gradle.match(/\brelease\s*\{([^}]*)\}/)[1];
  assert.doesNotMatch(release, /signingConfig/);
  assert.match(release, /ndk.debugSymbolLevel = 'SYMBOL_TABLE'/);
  assert.match(gradle, /apply plugin: 'com.google.gms.google-services'/);
  assert.equal(
    text('android/app/google-services.json'),
    text('build/__fixtures__/configured.google-services.json'),
  );
  const manifest = text('android/app/src/main/AndroidManifest.xml');
  assert.match(manifest, /android.permission.POST_NOTIFICATIONS/);
  assert.match(manifest, /@drawable\/notification_icon/);
  for (const permission of [
    'SYSTEM_ALERT_WINDOW',
    'READ_EXTERNAL_STORAGE',
    'WRITE_EXTERNAL_STORAGE',
    'USE_BIOMETRIC',
    'USE_FINGERPRINT',
  ]) {
    assert.ok(
      manifest.includes(
        `android:name="android.permission.${permission}" tools:node="remove"`,
      ),
      permission,
    );
  }
  const icon = text(
    'android/app/src/main/res/mipmap-anydpi-v26/ic_launcher.xml',
  );
  assert.match(icon, /ic_launcher_foreground/);
  assert.match(icon, /ic_launcher_monochrome/);
});

test('iOS generates the store version, production push and approved icon without a team', () => {
  const project = text('ios/DaylightSaviour.xcodeproj/project.pbxproj');
  assert.match(
    project,
    /PRODUCT_BUNDLE_IDENTIFIER = "au\.com\.binarybalance\.daylightsaviour";/,
  );
  assert.match(
    project,
    /CODE_SIGN_ENTITLEMENTS = DaylightSaviour\/DaylightSaviour.entitlements;/,
  );
  assert.match(project, /ASSETCATALOG_COMPILER_APPICON_NAME = app-icon;/);
  assert.equal(
    text('ios/DaylightSaviour/app-icon.icon/icon.json'),
    text('assets/app-icon.icon/icon.json'),
  );
  assert.doesNotMatch(
    project,
    /DEVELOPMENT_TEAM =|PROVISIONING_PROFILE_SPECIFIER =/,
  );
  const plist = text('ios/DaylightSaviour/Info.plist');
  assert.match(
    plist,
    /<key>CFBundleShortVersionString<\/key>\s*<string>1\.2\.3<\/string>/,
  );
  assert.match(plist, /<key>CFBundleVersion<\/key>\s*<string>42<\/string>/);
  assert.match(plist, /<key>ITSAppUsesNonExemptEncryption<\/key>\s*<false\/>/);
  const entitlements = text('ios/DaylightSaviour/DaylightSaviour.entitlements');
  assert.match(
    entitlements,
    /<key>aps-environment<\/key>\s*<string>production<\/string>/,
  );
});

/**
 * Screenshot mode swaps reminder registration for local fakes so automated
 * captures need no service, secret or notification permission, starts
 * secondary copy from a fixed line so every capture shows the same one, and
 * reports Sydney as the device's time zone so first launch suggests it. It
 * works only in development builds: Metro sets `__DEV__` to false in every
 * release bundle, so a store build cannot enable it whatever its environment.
 */
export function screenshotModeEnabled(
  development = __DEV__,
  value = process.env.EXPO_PUBLIC_SCREENSHOT_MODE,
) {
  return development && value === 'true';
}

export const settings = Object.freeze({
  accessibility: Object.freeze({
    openHint: 'Opens compact app and data details',
    openLabel: 'Settings',
  }),
  appVersion: (version: string, build: string) =>
    `App version: ${version} (${build})`,
  closeButton: 'Close settings',
  heading: 'Settings',
  homeTimeZone: (friendlyZoneLabel: string) =>
    `Home Time Zone: ${friendlyZoneLabel}`,
  openButton: 'Settings',
});

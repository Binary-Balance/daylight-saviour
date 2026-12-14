import type { DataFreshnessState } from './data-freshness.ts';

interface DiagnosticFacts {
  readonly appVersion: string | null;
  readonly platform: 'Android' | 'iOS' | 'web';
  readonly osVersion: string | null;
  readonly zoneId: string | null;
  readonly packVersion: string;
  readonly schemaVersion: number;
  readonly freshness: DataFreshnessState;
  readonly permission: 'granted' | 'denied' | 'undetermined' | 'unknown';
  readonly reminders: 'off' | 'both' | 'week' | 'day' | 'pending' | 'unknown';
}

const timings = {
  off: 'off',
  both: 'one week and one day',
  week: 'one week',
  day: 'one day',
  pending: 'change unconfirmed',
  unknown: 'unknown',
};

// Name each field explicitly. Never serialise an app snapshot or device object.
function diagnostic(facts: DiagnosticFacts) {
  return [
    `App version: ${facts.appVersion ?? 'unknown'}`,
    `Platform: ${facts.platform}`,
    `OS version: ${facts.osVersion ?? 'unknown'}`,
    `Home Time Zone: ${facts.zoneId ?? 'unknown'}`,
    `Time-Zone Data Pack: ${facts.packVersion}`,
    `Schema version: ${facts.schemaVersion}`,
    `Freshness: ${facts.freshness}`,
    `Notification permission: ${facts.permission}`,
    `Change Reminders: ${timings[facts.reminders]}`,
  ].join('\n');
}

export const settings = Object.freeze({
  accessibility: Object.freeze({
    openHint: 'Opens app details, data updates and help',
    openLabel: 'Settings',
    external: 'Opens in your browser',
  }),
  appVersion: (version: string, build: string) =>
    `App version: ${version} (${build})`,
  closeButton: 'Close settings',
  heading: 'Settings',
  homeTimeZone: (friendlyZoneLabel: string) =>
    `Home Time Zone: ${friendlyZoneLabel}`,
  openButton: 'Settings',
  helpHeading: 'Help and information',
  links: Object.freeze({
    help: 'Help',
    privacy: 'Privacy policy',
    report: 'Report an issue',
    security: 'Report a security vulnerability',
    source: 'Source code',
    acknowledgements: 'Acknowledgements',
  }),
  linkFailed: 'Couldn’t open this page. Copy the address into your browser.',
  diagnostic,
  diagnosticHint:
    'Includes your Home Time Zone and app settings. Review before sharing. Nothing is sent automatically.',
  copy: 'Copy diagnostic summary',
  copied: 'Diagnostic summary copied.',
  copyFailed: 'Couldn’t copy. Select the text below to copy it manually.',
});

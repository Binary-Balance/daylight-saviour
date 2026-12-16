import { Platform } from 'react-native';

import { getPermissionsAsync } from 'expo-notifications';
import { supportDiagnostic } from './support-diagnostic';

afterEach(() => {
  jest.restoreAllMocks();
});
jest.mock('expo-application', () => ({
  nativeApplicationVersion: '1.2.3',
  nativeBuildVersion: 'secret-build',
}));
jest.mock('expo-notifications', () => ({ getPermissionsAsync: jest.fn() }));

const facts = {
  zoneId: 'Australia/Sydney',
  packVersion: '2026f-1',
  schemaVersion: 2,
  freshness: 'offline-valid',
  reminders: {
    kind: 'enabled',
    preferences: {
      oneWeekEnabled: false,
      oneDayEnabled: true,
      credential: 'secret-credential',
    },
    deviceToken: 'secret-push-token',
    installationId: 'secret-id',
    registrationRequestId: 'secret-request-id',
  },
  secondaryCopySeed: 'secret-seed',
  logs: 'secret-log',
  environment: 'secret-environment',
  device: 'secret-hardware',
} as const;

it('lists only the nine approved fields, even with sensitive extra inputs', async () => {
  jest.replaceProperty(Platform, 'OS', 'android');
  const device = {
    ...Platform.constants,
    Release: '15',
    Model: 'secret-model',
    Fingerprint: 'secret-identifier',
  };
  jest.spyOn(Platform, 'constants', 'get').mockReturnValue(device);
  const permissions = {
    status: 'granted',
    granted: true,
    expires: 'never',
    canAskAgain: true,
    deviceToken: 'secret-token',
  } as const;
  jest
    .mocked(getPermissionsAsync)
    .mockResolvedValue(
      permissions as Awaited<ReturnType<typeof getPermissionsAsync>>,
    );
  const summary = await supportDiagnostic(facts);
  expect(summary).toBe(
    [
      'App version: 1.2.3',
      'Platform: Android',
      'OS version: 15',
      'Home Time Zone: Australia/Sydney',
      'Time-Zone Data Pack: 2026f-1',
      'Schema version: 2',
      'Freshness: offline-valid',
      'Notification permission: granted',
      'Change Reminders: one day',
    ].join('\n'),
  );
  expect(summary).not.toContain('secret');
});

it('does not copy an unrecognised zone, native errors or unconfirmed preferences', async () => {
  jest.mocked(getPermissionsAsync).mockRejectedValue(new Error('secret-log'));
  const summary = await supportDiagnostic({
    ...facts,
    zoneId: 'secret-id',
    reminders: { kind: 'retry-pending' },
  });
  expect(summary).toContain('Home Time Zone: unknown');
  expect(summary).toContain('Notification permission: unknown');
  expect(summary).toContain('Change Reminders: change unconfirmed');
  expect(summary).not.toContain('secret');
});

it('distinguishes both reminder timings from a confirmed deletion', async () => {
  const enabled = await supportDiagnostic({
    ...facts,
    reminders: {
      kind: 'enabled',
      preferences: { oneDayEnabled: true, oneWeekEnabled: true },
    },
  });
  expect(enabled).toContain('Change Reminders: one week and one day');
  const disabled = await supportDiagnostic({
    ...facts,
    reminders: { kind: 'disabled' },
  });
  expect(disabled).toContain('Change Reminders: off');
});

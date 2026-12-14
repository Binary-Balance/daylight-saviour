import { Platform } from 'react-native';
import { nativeApplicationVersion } from 'expo-application';
import { getPermissionsAsync } from 'expo-notifications';
import {
  australianEnglish as copy,
  type DataFreshnessState,
} from '@daylight-saviour/copy';
import { getAustralianZone } from '@daylight-saviour/domain';
import type { ChangeReminderSessionSnapshot } from '../change-reminders/change-reminder-session';

export interface SupportFacts {
  readonly zoneId: string;
  readonly freshness: DataFreshnessState;
  readonly packVersion: string;
  readonly schemaVersion: number;
  readonly reminders: ChangeReminderSessionSnapshot;
}

function timings(snapshot: ChangeReminderSessionSnapshot) {
  switch (snapshot.kind) {
    case 'enabled':
    case 'confirm-disable': {
      const { oneDayEnabled, oneWeekEnabled } = snapshot.preferences;
      if (oneWeekEnabled && oneDayEnabled) return 'both';
      if (oneWeekEnabled) return 'week';
      if (oneDayEnabled) return 'day';
      return 'off';
    }
    case 'untouched':
    case 'explainer':
    case 'disabled':
    case 'os-blocked':
    case 'permission-denied':
      return 'off';
    case 'loading':
    case 'load-failed':
    case 'permission-revoked':
    case 'unavailable':
      return 'unknown';
    default:
      return 'pending';
  }
}

async function permission() {
  if (Platform.OS !== 'web') {
    try {
      const { status } = await getPermissionsAsync();
      if (
        status === 'granted' ||
        status === 'denied' ||
        status === 'undetermined'
      )
        return status;
    } catch {
      // An unavailable permission check must never expose a native error.
    }
  }
  return 'unknown' as const;
}

export async function supportDiagnostic(facts: SupportFacts) {
  const platform =
    Platform.OS === 'android'
      ? 'Android'
      : Platform.OS === 'ios'
        ? 'iOS'
        : 'web';
  // Android Version is the API level. Release is the user-facing OS version.
  const osVersion =
    Platform.OS === 'android'
      ? Platform.constants.Release
      : Platform.OS === 'ios'
        ? Platform.Version
        : null;
  return copy.settings.diagnostic({
    appVersion: nativeApplicationVersion,
    platform,
    osVersion,
    zoneId: getAustralianZone(facts.zoneId)?.id ?? null,
    freshness: facts.freshness,
    packVersion: facts.packVersion,
    schemaVersion: facts.schemaVersion,
    permission: await permission(),
    reminders: timings(facts.reminders),
  });
}

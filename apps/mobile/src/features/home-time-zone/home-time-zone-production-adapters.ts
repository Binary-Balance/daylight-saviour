import AsyncStorage from '@react-native-async-storage/async-storage';
import { fetch as expoFetch } from 'expo/fetch';
import { getCalendars } from 'expo-localization';
import { bundledAustralianDataPack } from '@daylight-saviour/time-zone-data';

import { screenshotModeEnabled } from '../screenshots/screenshot-mode';
import type { HomeTimeZoneAdapters } from './home-time-zone-adapters';
import {
  createTimeZoneDataPackManager,
  parseTimeZoneDataPackRemoteConfig,
} from '../time-zone-data/time-zone-data-manager';

const storageKey = 'home-time-zone';
// Reuses the key that held the seed this number replaced. A stored seed is not
// a number, so it reads as nothing stored and is overwritten.
const secondaryCopyOpeningStorageKey = 'secondary-copy-seed-v1';
const aftermathStorageKey = (canonicalZoneId: string) =>
  `civil-time-report-aftermath:${canonicalZoneId}`;
const timeZoneDataPackStorageKey = 'time-zone-data-pack-cache-v1';

const timeZoneDataPacks = createTimeZoneDataPackManager({
  bundledPack: bundledAustralianDataPack,
  remoteConfig: parseTimeZoneDataPackRemoteConfig({
    manifestUrl: process.env.EXPO_PUBLIC_TIME_ZONE_DATA_MANIFEST_URL,
    trustedKeysJson: process.env.EXPO_PUBLIC_TIME_ZONE_DATA_TRUSTED_KEYS_JSON,
  }),
  request: expoFetch,
  storage: {
    load: () => AsyncStorage.getItem(timeZoneDataPackStorageKey),
    save: (value) => AsyncStorage.setItem(timeZoneDataPackStorageKey, value),
  },
});

export const productionHomeTimeZoneAdapters: HomeTimeZoneAdapters = {
  aftermathAcknowledgements: {
    load: (canonicalZoneId) =>
      AsyncStorage.getItem(aftermathStorageKey(canonicalZoneId)),
    save: (canonicalZoneId, eventAt) =>
      AsyncStorage.setItem(aftermathStorageKey(canonicalZoneId), eventAt),
  },
  localization: {
    read: () => {
      const calendar = getCalendars()[0];
      return {
        // Capture devices sit outside Australia, where first launch shows a
        // notice instead of the suggestion an Australian user sees.
        timeZone: screenshotModeEnabled()
          ? 'Australia/Sydney'
          : (calendar?.timeZone ?? null),
        uses24hourClock: calendar?.uses24hourClock ?? null,
      };
    },
  },
  secondaryCopyOpenings: {
    load: async () => {
      const saved = await AsyncStorage.getItem(secondaryCopyOpeningStorageKey);
      const opening = saved === null ? Number.NaN : Number(saved);
      return Number.isSafeInteger(opening) ? opening : null;
    },
    save: (opening) =>
      AsyncStorage.setItem(secondaryCopyOpeningStorageKey, String(opening)),
    // Screenshots start from the same line every time.
    start: screenshotModeEnabled() ? 0 : Math.floor(Math.random() * 1_000_000),
  },
  storage: {
    load: () => AsyncStorage.getItem(storageKey),
    save: (canonicalZoneId) =>
      AsyncStorage.setItem(storageKey, canonicalZoneId),
  },
  timeZoneDataPacks,
};

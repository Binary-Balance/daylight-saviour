import { bundledAustralianDataPack } from '@daylight-saviour/time-zone-data';

import type * as ProductionAdapters from './home-time-zone-production-adapters';

interface DeviceCalendar {
  readonly timeZone: string | null;
  readonly uses24hourClock: boolean | null;
}

const mockGetItem = jest.fn<Promise<string | null>, [string]>();
const mockSetItem = jest.fn<Promise<void>, [string, string]>();
const mockGetCalendars = jest.fn<readonly DeviceCalendar[], []>();
const mockExpoFetch = jest.fn<Promise<never>, [string, unknown]>();

jest.mock('@react-native-async-storage/async-storage', () => ({
  __esModule: true,
  default: { getItem: mockGetItem, setItem: mockSetItem },
}));
jest.mock('expo-localization', () => ({ getCalendars: mockGetCalendars }));
jest.mock('expo/fetch', () => ({ fetch: mockExpoFetch }));

// The module builds its adapters, and picks a starting opening number, when it
// loads, so each test imports it afresh instead of sharing them.
function loadAdapters() {
  jest.resetModules();
  return jest.requireActual<typeof ProductionAdapters>(
    './home-time-zone-production-adapters',
  ).productionHomeTimeZoneAdapters;
}

const manifestUrlVariable = 'EXPO_PUBLIC_TIME_ZONE_DATA_MANIFEST_URL';
const trustedKeysVariable = 'EXPO_PUBLIC_TIME_ZONE_DATA_TRUSTED_KEYS_JSON';
const screenshotModeVariable = 'EXPO_PUBLIC_SCREENSHOT_MODE';
const openingKey = 'secondary-copy-seed-v1';
const packCacheKey = 'time-zone-data-pack-cache-v1';

describe('productionHomeTimeZoneAdapters', () => {
  beforeEach(() => {
    mockGetItem.mockReset().mockResolvedValue(null);
    mockSetItem.mockReset().mockResolvedValue();
    mockGetCalendars.mockReset().mockReturnValue([]);
    mockExpoFetch.mockReset();
  });

  afterEach(() => {
    delete process.env[manifestUrlVariable];
    delete process.env[trustedKeysVariable];
    delete process.env[screenshotModeVariable];
    jest.restoreAllMocks();
    jest.useRealTimers();
  });

  describe('Home Time Zone storage', () => {
    it.each(['Australia/Perth', null])(
      'loads the saved zone %s',
      async (saved) => {
        mockGetItem.mockResolvedValue(saved);
        const { storage } = loadAdapters();

        await expect(storage.load()).resolves.toBe(saved);
        expect(mockGetItem).toHaveBeenCalledWith('home-time-zone');
      },
    );

    it('saves the canonical zone', async () => {
      const { storage } = loadAdapters();

      await storage.save('Australia/Perth');

      expect(mockSetItem).toHaveBeenCalledWith(
        'home-time-zone',
        'Australia/Perth',
      );
    });

    it('lets a storage failure reach the session', async () => {
      mockGetItem.mockRejectedValue(new Error('storage down'));
      mockSetItem.mockRejectedValue(new Error('disk full'));
      const { storage } = loadAdapters();

      await expect(storage.load()).rejects.toThrow('storage down');
      await expect(storage.save('Australia/Perth')).rejects.toThrow(
        'disk full',
      );
    });
  });

  describe('Aftermath acknowledgements', () => {
    it('keeps one acknowledgement per zone', async () => {
      mockGetItem.mockResolvedValue('2026-10-03T16:00:00.000Z');
      const { aftermathAcknowledgements } = loadAdapters();

      await aftermathAcknowledgements.save(
        'Australia/Sydney',
        '2026-10-03T16:00:00.000Z',
      );
      await expect(
        aftermathAcknowledgements.load('Australia/Melbourne'),
      ).resolves.toBe('2026-10-03T16:00:00.000Z');

      expect(mockSetItem).toHaveBeenCalledWith(
        'civil-time-report-aftermath:Australia/Sydney',
        '2026-10-03T16:00:00.000Z',
      );
      expect(mockGetItem).toHaveBeenCalledWith(
        'civil-time-report-aftermath:Australia/Melbourne',
      );
    });

    it('reports no acknowledgement for a zone that has none', async () => {
      const { aftermathAcknowledgements } = loadAdapters();

      await expect(
        aftermathAcknowledgements.load('Australia/Sydney'),
      ).resolves.toBeNull();
    });
  });

  describe('device localization', () => {
    it.each([
      ['no calendar', [], null, null],
      ['an empty zone', [{ timeZone: '', uses24hourClock: null }], '', null],
      [
        'no preference',
        [{ timeZone: null, uses24hourClock: null }],
        null,
        null,
      ],
      [
        'a 12-hour clock',
        [{ timeZone: 'Australia/Perth', uses24hourClock: false }],
        'Australia/Perth',
        false,
      ],
      [
        'a 24-hour clock',
        [{ timeZone: 'Australia/Perth', uses24hourClock: true }],
        'Australia/Perth',
        true,
      ],
      [
        'several calendars',
        [
          { timeZone: 'Australia/Perth', uses24hourClock: true },
          { timeZone: 'Europe/London', uses24hourClock: false },
        ],
        'Australia/Perth',
        true,
      ],
    ] as const)(
      'reads %s from the first calendar',
      async (_case, calendars, timeZone, uses24hourClock) => {
        mockGetCalendars.mockReturnValue(calendars);
        const { localization } = loadAdapters();

        expect(localization.read()).toEqual({ timeZone, uses24hourClock });
      },
    );

    it('reports Sydney in screenshots whatever the device says', () => {
      process.env[screenshotModeVariable] = 'true';
      mockGetCalendars.mockReturnValue([
        { timeZone: 'UTC', uses24hourClock: true },
      ]);
      const { localization } = loadAdapters();

      expect(localization.read()).toEqual({
        timeZone: 'Australia/Sydney',
        uses24hourClock: true,
      });
    });
  });

  describe('secondary copy opening number', () => {
    it('loads a saved number', async () => {
      mockGetItem.mockResolvedValue('41');
      const { secondaryCopyOpenings } = loadAdapters();

      await expect(secondaryCopyOpenings.load()).resolves.toBe(41);
      expect(mockGetItem).toHaveBeenCalledWith(openingKey);
    });

    it.each([
      ['none is saved', null],
      ['an earlier version left its seed', '4fzyo82m-9x1c-k3j7-q0p5'],
      ['the saved value is not a whole number', '1.5'],
    ])('loads nothing when %s', async (_case, saved) => {
      mockGetItem.mockResolvedValue(saved);
      const { secondaryCopyOpenings } = loadAdapters();

      await expect(secondaryCopyOpenings.load()).resolves.toBeNull();
    });

    it('saves the number as text', async () => {
      const { secondaryCopyOpenings } = loadAdapters();

      await secondaryCopyOpenings.save(42);

      expect(mockSetItem).toHaveBeenCalledWith(openingKey, '42');
    });

    it('starts each installation at a whole number of its own', () => {
      jest.spyOn(Math, 'random').mockReturnValue(0.123_456_789);
      const { secondaryCopyOpenings } = loadAdapters();

      expect(secondaryCopyOpenings.start).toBe(123_456);
    });

    it('starts screenshots from the same place every time', () => {
      process.env[screenshotModeVariable] = 'true';
      const { secondaryCopyOpenings } = loadAdapters();

      expect(secondaryCopyOpenings.start).toBe(0);
    });
  });

  describe('Time-Zone Data Pack manager', () => {
    it('serves the bundled pack and makes no request without remote configuration', async () => {
      const { timeZoneDataPacks } = loadAdapters();

      expect(timeZoneDataPacks.getSnapshot()).toMatchObject({
        remoteEnabled: false,
        source: 'bundled',
      });
      expect(timeZoneDataPacks.getSnapshot().pack.packVersion).toBe(
        bundledAustralianDataPack.packVersion,
      );

      await timeZoneDataPacks.initialize();

      expect(mockGetItem).toHaveBeenCalledWith(packCacheKey);
      expect(mockExpoFetch).not.toHaveBeenCalled();
    });

    it('requests the manifest through Expo fetch and records the attempt in its cache', async () => {
      // A check arms a 30-second deadline timer.
      jest.useFakeTimers();
      process.env[manifestUrlVariable] =
        'https://data.example.test/manifest.json';
      process.env[trustedKeysVariable] = JSON.stringify({
        'key-1': `${'A'.repeat(43)}=`,
      });
      // Handled at once, so a mutant that drops this promise fails an
      // assertion rather than crashing Jest on an unhandled rejection.
      mockExpoFetch.mockImplementation(() => {
        const offline = Promise.reject<never>(new Error('offline'));
        offline.catch(() => undefined);
        return offline;
      });
      const { timeZoneDataPacks } = loadAdapters();
      expect(timeZoneDataPacks.getSnapshot().remoteEnabled).toBe(true);

      await timeZoneDataPacks.refresh('manual');

      expect(mockExpoFetch).toHaveBeenCalledWith(
        'https://data.example.test/manifest.json',
        expect.objectContaining({ headers: { Accept: 'application/json' } }),
      );
      expect(mockSetItem).toHaveBeenCalledWith(
        packCacheKey,
        expect.stringContaining('"lastCheckedAt"'),
      );
      expect(timeZoneDataPacks.getSnapshot()).toMatchObject({
        freshness: 'retry-failed',
        source: 'bundled',
      });
    });
  });
});

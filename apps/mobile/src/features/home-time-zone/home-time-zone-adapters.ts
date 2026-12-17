import type { TimeZoneDataPackManager } from '../time-zone-data/time-zone-data-manager';

export interface HomeTimeZoneStorage {
  readonly load: () => Promise<string | null>;
  readonly save: (canonicalZoneId: string) => Promise<void>;
}

export interface AftermathAcknowledgementStorage {
  readonly load: (canonicalZoneId: string) => Promise<string | null>;
  readonly save: (canonicalZoneId: string, eventAt: string) => Promise<void>;
}

export interface DeviceLocalization {
  readonly timeZone: string | null;
  // `null` when the device reports no preference, which is not the same as
  // preferring the 12-hour clock.
  readonly uses24hourClock: boolean | null;
}

export interface DeviceLocalizationReader {
  readonly read: () => DeviceLocalization;
}

export interface SecondaryCopyOpeningStorage {
  readonly load: () => Promise<number | null>;
  readonly save: (opening: number) => Promise<void>;
  // Where a new installation starts. Random in production, so installations
  // differ and the stored number does not count how often the app was opened.
  readonly start: number;
}

export interface HomeTimeZoneAdapters {
  readonly aftermathAcknowledgements: AftermathAcknowledgementStorage;
  readonly localization: DeviceLocalizationReader;
  readonly secondaryCopyOpenings: SecondaryCopyOpeningStorage;
  readonly storage: HomeTimeZoneStorage;
  readonly timeZoneDataPacks: TimeZoneDataPackManager;
}

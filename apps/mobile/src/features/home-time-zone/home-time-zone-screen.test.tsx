import { act, fireEvent, render, screen } from '@testing-library/react-native';
import {
  AccessibilityInfo,
  AppState,
  ScrollView,
  StyleSheet,
  useColorScheme,
  type AppStateStatus,
} from 'react-native';
import { australianEnglish as copy } from '@daylight-saviour/copy';
import { bundledAustralianDataPack } from '@daylight-saviour/time-zone-data';

import appConfig from '../../../app.json';
import { textBreakingDisplayLimit } from '../../../test-support/display-text';
import { daylightSaviourPalettes } from '../../theme';
import HomeTimeZoneScreen from './home-time-zone-screen';
import type { HomeTimeZoneAdapters } from './home-time-zone-adapters';
import type { ChangeReminderEnableResult } from '../change-reminders/change-reminder-adapters';
import { productionChangeReminderAdapters } from '../change-reminders/change-reminder-production-adapters';
import {
  createTimeZoneDataPackManager,
  type TimeZoneDataPackManager,
  type TimeZoneDataPackSnapshot,
} from '../time-zone-data/time-zone-data-manager';

jest.mock('../change-reminders/change-reminder-production-adapters', () => ({
  productionChangeReminderAdapters: {
    enable: jest.fn(),
    openSettings: jest.fn(),
    restore: jest.fn(() => new Promise(() => undefined)),
    startTokenRefresh: jest.fn(() => () => undefined),
  },
}));

function createAdapters({
  acknowledgedEventAt = null,
  deviceZone = 'Australia/Sydney',
  savedZone = null,
  uses24hourClock = false,
}: {
  readonly acknowledgedEventAt?: string | null;
  readonly deviceZone?: string | null;
  readonly savedZone?: string | null;
  readonly uses24hourClock?: boolean;
} = {}) {
  let stored = savedZone;
  const acknowledgements = new Map<string, string>();
  if (savedZone !== null && acknowledgedEventAt !== null) {
    acknowledgements.set(savedZone, acknowledgedEventAt);
  }
  const adapters: HomeTimeZoneAdapters = {
    aftermathAcknowledgements: {
      load: jest.fn(
        async (canonicalZoneId) =>
          acknowledgements.get(canonicalZoneId) ?? null,
      ),
      save: jest.fn(async (canonicalZoneId, eventAt) => {
        acknowledgements.set(canonicalZoneId, eventAt);
      }),
    },
    localization: {
      read: jest.fn(() => ({ timeZone: deviceZone, uses24hourClock })),
    },
    secondaryCopyOpenings: {
      load: jest.fn(async () => 41),
      save: jest.fn(async () => {}),
      start: 100,
    },
    storage: {
      load: jest.fn(async () => stored),
      save: jest.fn(async (canonicalZoneId) => {
        stored = canonicalZoneId;
      }),
    },
    timeZoneDataPacks: createTimeZoneDataPackManager({
      bundledPack: bundledAustralianDataPack,
      now: () => now,
      remoteConfig: null,
      storage: {
        load: jest.fn(async () => null),
        save: jest.fn(async () => undefined),
      },
    }),
  };
  return adapters;
}

const now = new Date('2026-07-19T00:00:00.000Z');

// Sydney's Forward Change in October 2026; its Aftermath lasts 48 hours.
const changeEventAt = '2026-10-03T16:00:00.000Z';
const duringAftermath = new Date('2026-10-03T17:00:00.000Z');

describe('HomeTimeZoneScreen', () => {
  beforeEach(() => {
    jest
      .spyOn(AccessibilityInfo, 'isReduceMotionEnabled')
      .mockReturnValue(new Promise<boolean>(() => undefined));
  });

  afterEach(() => {
    jest.restoreAllMocks();
    // Jest's colour scheme mock is shared, so restoreAllMocks leaves it as a
    // test set it.
    jest.mocked(useColorScheme).mockReturnValue('light');
  });

  it('confirms a supported aliased device zone without location permission', async () => {
    const adapters = createAdapters({ deviceZone: 'Australia/ACT' });

    render(<HomeTimeZoneScreen adapters={adapters} now={now} />);

    expect(
      await screen.findByRole('header', {
        name: 'Sydney, Canberra & most of NSW',
      }),
    ).toBeTruthy();
    expect(screen.getByText('Australia/Sydney')).toBeTruthy();
    expect(screen.getByText(/No location permission needed/)).toBeTruthy();

    fireEvent.press(
      screen.getByRole('button', { name: 'Use this Home Time Zone' }),
    );

    expect(
      await screen.findByRole('header', { name: 'Standard time applies' }),
    ).toBeTruthy();
  });

  it('lets the user choose another region instead of the suggested zone', async () => {
    const adapters = createAdapters({ deviceZone: 'Australia/Sydney' });
    render(<HomeTimeZoneScreen adapters={adapters} now={now} />);

    fireEvent.press(
      await screen.findByRole('button', { name: 'Choose another region' }),
    );

    expect(
      screen.getByRole('header', { name: 'Choose Home Time Zone' }),
    ).toBeTruthy();
    // Nothing was saved, so there is no zone to return to.
    expect(
      screen.queryByRole('button', { name: 'Cancel Home Time Zone selection' }),
    ).toBeNull();
    expect(adapters.storage.save).not.toHaveBeenCalled();
  });

  it('opens searchable grouped chooser for unsupported device zones', async () => {
    const adapters = createAdapters({ deviceZone: 'Europe/London' });

    render(<HomeTimeZoneScreen adapters={adapters} now={now} />);

    expect(
      await screen.findByRole('header', { name: 'Choose Home Time Zone' }),
    ).toBeTruthy();
    expect(screen.getByText('Mainland & state regions')).toBeTruthy();
    expect(screen.getByText(/outside Australian Coverage/)).toBeTruthy();
    expect(
      screen.queryByRole('button', {
        name: 'Cancel Home Time Zone selection',
      }),
    ).toBeNull();

    fireEvent.changeText(
      screen.getByLabelText('Search Australian Home Time Zones'),
      'keeling',
    );

    expect(screen.getByText('Islands & external territories')).toBeTruthy();
    expect(
      screen.getByRole('button', {
        name: 'Cocos (Keeling) Islands, Indian/Cocos',
      }),
    ).toBeTruthy();
    expect(screen.queryByText('Australia/Sydney')).toBeNull();
    expect(screen.queryByText('Mainland & state regions')).toBeNull();
  });

  it('stops only display-size text at the display maximum', async () => {
    const adapters = createAdapters({ deviceZone: 'Australia/Sydney' });
    render(<HomeTimeZoneScreen adapters={adapters} now={now} />);

    const chooseAnother = await screen.findByRole('button', {
      name: 'Choose another region',
    });
    expect(textBreakingDisplayLimit()).toEqual([]);
    fireEvent.press(chooseAnother);
    expect(textBreakingDisplayLimit()).toEqual([]);
  });

  it('says so when no zone matches the search', async () => {
    const adapters = createAdapters({ deviceZone: 'Europe/London' });
    render(<HomeTimeZoneScreen adapters={adapters} now={now} />);

    fireEvent.changeText(
      await screen.findByLabelText('Search Australian Home Time Zones'),
      'no such place',
    );

    expect(
      screen.getByText('No matching Australian Home Time Zone.'),
    ).toBeTruthy();
    expect(screen.queryByText('Mainland & state regions')).toBeNull();
    expect(screen.queryByText('Islands & external territories')).toBeNull();
  });

  it.each(['light', 'dark'] as const)(
    'themes the Home Time Zone confirmation in %s appearance',
    async (appearance) => {
      jest.mocked(useColorScheme).mockReturnValue(appearance);
      const adapters = createAdapters({ deviceZone: 'Australia/Sydney' });

      render(<HomeTimeZoneScreen adapters={adapters} now={now} />);

      const heading = await screen.findByRole('header', {
        name: 'Sydney, Canberra & most of NSW',
      });
      expect(StyleSheet.flatten(heading.props.style).color).toBe(
        daylightSaviourPalettes[appearance].ink,
      );
    },
  );

  it('keeps onboarding actions scrollable at maximum text scale', async () => {
    const adapters = createAdapters({ deviceZone: 'Australia/Sydney' });
    render(<HomeTimeZoneScreen adapters={adapters} now={now} />);

    await screen.findByRole('header', {
      name: 'Sydney, Canberra & most of NSW',
    });
    expect(
      screen.UNSAFE_getByType(ScrollView).props.contentContainerStyle,
    ).toMatchObject({ flexGrow: 1 });
    expect(
      screen.getByRole('button', { name: 'Use this Home Time Zone' }),
    ).toBeTruthy();
  });

  it('bypasses onboarding after a canonical selection', async () => {
    const adapters = createAdapters({ deviceZone: 'Australia/West' });
    const first = render(<HomeTimeZoneScreen adapters={adapters} now={now} />);
    await screen.findByRole('header', {
      name: 'Perth & most of Western Australia',
    });

    fireEvent.press(
      screen.getByRole('button', { name: 'Use this Home Time Zone' }),
    );
    await screen.findByRole('header', { name: 'Standard time applies' });

    first.unmount();
    render(<HomeTimeZoneScreen adapters={adapters} now={now} />);

    expect(
      await screen.findByLabelText(
        'Home Time Zone, Perth & most of Western Australia, Australia/Perth',
      ),
    ).toBeTruthy();
    expect(screen.queryByText('Suggested Home Time Zone')).toBeNull();
  });

  it.each([
    [false, '10:00 am'],
    [true, '10:00'],
  ] as const)(
    'uses device %s-hour preference for onboarding and saved report',
    async (uses24hourClock, expectedClock) => {
      const adapters = createAdapters({ uses24hourClock });
      const first = render(
        <HomeTimeZoneScreen adapters={adapters} now={now} />,
      );

      expect(
        await screen.findByLabelText(`${expectedClock} AEST`),
      ).toBeTruthy();
      fireEvent.press(
        screen.getByRole('button', { name: 'Use this Home Time Zone' }),
      );
      const clockLabel = `Current time, ${expectedClock}, AEST, UTC+10:00`;
      expect(await screen.findByLabelText(clockLabel)).toBeTruthy();

      first.unmount();
      render(<HomeTimeZoneScreen adapters={adapters} now={now} />);

      expect(await screen.findByLabelText(clockLabel)).toBeTruthy();
    },
  );

  it('returns corrupt saved selection safely to chooser', async () => {
    const adapters = createAdapters({ savedZone: 'Australia/West' });

    render(<HomeTimeZoneScreen adapters={adapters} now={now} />);

    expect(
      await screen.findByText(/Saved Home Time Zone is unsupported or invalid/),
    ).toBeTruthy();
    expect(
      screen.getByRole('header', { name: 'Choose Home Time Zone' }),
    ).toBeTruthy();
  });

  it('reopens chooser from Home Time Zone control and updates report', async () => {
    const adapters = createAdapters({ savedZone: 'Australia/Brisbane' });

    render(<HomeTimeZoneScreen adapters={adapters} now={now} />);

    fireEvent.press(
      await screen.findByRole('button', {
        name: 'Home Time Zone, Brisbane & most of Queensland, Australia/Brisbane',
      }),
    );
    fireEvent.changeText(
      screen.getByLabelText('Search Australian Home Time Zones'),
      'lord howe',
    );
    fireEvent.press(
      screen.getByRole('button', {
        name: 'Lord Howe Island, Australia/Lord_Howe',
      }),
    );

    expect(
      await screen.findByLabelText(
        'Home Time Zone, Lord Howe Island, Australia/Lord_Howe',
      ),
    ).toBeTruthy();
    expect(screen.getAllByText(/UTC\+10:30/).length).toBeGreaterThan(0);
  });

  it('cancels report chooser and restores prior zone', async () => {
    const adapters = createAdapters({ savedZone: 'Australia/Brisbane' });

    render(<HomeTimeZoneScreen adapters={adapters} now={now} />);

    const priorZone = await screen.findByRole('button', {
      name: 'Home Time Zone, Brisbane & most of Queensland, Australia/Brisbane',
    });
    fireEvent.press(priorZone);
    fireEvent.press(
      screen.getByRole('button', {
        name: 'Cancel Home Time Zone selection',
      }),
    );

    expect(
      await screen.findByRole('button', {
        name: 'Home Time Zone, Brisbane & most of Queensland, Australia/Brisbane',
      }),
    ).toBeTruthy();
  });

  it('prevents cancel from racing a pending zone save', async () => {
    const adapters = createAdapters({ savedZone: 'Australia/Brisbane' });
    let resolveSave: (() => void) | undefined;
    jest.mocked(adapters.storage.save).mockImplementation(
      () =>
        new Promise<void>((resolve) => {
          resolveSave = resolve;
        }),
    );

    render(<HomeTimeZoneScreen adapters={adapters} now={now} />);

    fireEvent.press(
      await screen.findByRole('button', {
        name: 'Home Time Zone, Brisbane & most of Queensland, Australia/Brisbane',
      }),
    );
    fireEvent.changeText(
      screen.getByLabelText('Search Australian Home Time Zones'),
      'lord howe',
    );
    fireEvent.press(
      screen.getByRole('button', {
        name: 'Lord Howe Island, Australia/Lord_Howe',
      }),
    );

    const cancel = screen.getByRole('button', {
      name: 'Cancel Home Time Zone selection',
    });
    expect(cancel).toBeDisabled();
    fireEvent.press(cancel);
    expect(
      screen.getByRole('header', { name: 'Choose Home Time Zone' }),
    ).toBeTruthy();
    expect(
      screen.queryByLabelText(
        'Home Time Zone, Brisbane & most of Queensland, Australia/Brisbane',
      ),
    ).toBeNull();

    await act(async () => resolveSave?.());

    expect(
      await screen.findByLabelText(
        'Home Time Zone, Lord Howe Island, Australia/Lord_Howe',
      ),
    ).toBeTruthy();
  });

  it('keeps the chooser open with an error when a zone cannot be saved', async () => {
    const adapters = createAdapters({ savedZone: 'Australia/Brisbane' });
    jest
      .mocked(adapters.storage.save)
      .mockRejectedValue(new Error('storage down'));
    render(<HomeTimeZoneScreen adapters={adapters} now={now} />);

    fireEvent.press(
      await screen.findByRole('button', {
        name: 'Home Time Zone, Brisbane & most of Queensland, Australia/Brisbane',
      }),
    );
    expect(screen.queryByRole('alert')).toBeNull();
    fireEvent.changeText(
      screen.getByLabelText('Search Australian Home Time Zones'),
      'lord howe',
    );
    fireEvent.press(
      screen.getByRole('button', {
        name: 'Lord Howe Island, Australia/Lord_Howe',
      }),
    );

    expect(
      await screen.findByRole('alert', {
        name: 'Could not save Home Time Zone. Try again.',
      }),
    ).toBeTruthy();
    expect(
      screen.getByRole('header', { name: 'Choose Home Time Zone' }),
    ).toBeTruthy();
  });

  it('renders Aftermath Civil Time Report when required', async () => {
    const adapters = createAdapters({ savedZone: 'Australia/Sydney' });
    const aftermathNow = new Date('2026-10-03T17:00:00.000Z');
    render(<HomeTimeZoneScreen adapters={adapters} now={aftermathNow} />);

    expect(
      await screen.findByTestId('aftermath-civil-time-report'),
    ).toBeTruthy();
  });

  it('does not replay acknowledged Aftermath after chooser cancel in same opening', async () => {
    const adapters = createAdapters({ savedZone: 'Australia/Sydney' });
    render(
      <HomeTimeZoneScreen
        adapters={adapters}
        now={new Date('2026-10-03T17:00:00.000Z')}
      />,
    );

    expect(
      await screen.findByTestId('aftermath-civil-time-report'),
    ).toBeTruthy();
    fireEvent.press(
      screen.getByRole('button', {
        name: 'Home Time Zone, Sydney, Canberra & most of NSW, Australia/Sydney',
      }),
    );
    fireEvent.press(
      screen.getByRole('button', {
        name: 'Cancel Home Time Zone selection',
      }),
    );

    expect(
      await screen.findByTestId('ordinary-civil-time-report'),
    ).toBeTruthy();
    expect(screen.queryByTestId('aftermath-civil-time-report')).toBeNull();
  });

  describe('when the app returns from the background', () => {
    // The screen and the reminder section it shows each add an AppState
    // listener, and Jest's AppState mock otherwise ignores them.
    const listeners = new Set<(state: AppStateStatus) => void>();

    function setAppState(...states: AppStateStatus[]) {
      act(() => {
        for (const state of states) {
          for (const listener of [...listeners]) listener(state);
        }
      });
    }

    // Changes what the device reports, as the settings app would while this
    // one is in the background.
    function changeDevice(
      adapters: HomeTimeZoneAdapters,
      uses24hourClock: boolean | null,
      timeZone = 'Australia/Perth',
    ) {
      jest
        .mocked(adapters.localization.read)
        .mockReturnValue({ timeZone, uses24hourClock });
    }

    // Sydney's report at `now`, with its clock, next event and, in Settings,
    // data freshness.
    const sydneyReport = {
      '12-hour': {
        clock: '10:00 am',
        event: '2:00 am → 3:00 am',
        freshness: /Valid through .* (am|pm) UTC$/,
      },
      '24-hour': {
        clock: '10:00',
        event: '02:00 → 03:00',
        freshness: /Valid through .* \d{2}:\d{2}:\d{2} UTC$/,
      },
    } as const;

    function expectSydneyReportIn(format: keyof typeof sydneyReport) {
      const shown = sydneyReport[format];
      const hidden = sydneyReport[format === '12-hour' ? '24-hour' : '12-hour'];
      const clockLabel = (clock: string) =>
        `Current time, ${clock}, AEST, UTC+10:00`;

      expect(screen.getByLabelText(clockLabel(shown.clock))).toBeTruthy();
      expect(screen.queryByLabelText(clockLabel(hidden.clock))).toBeNull();
      expect(screen.getByText(shown.event)).toBeTruthy();
      expect(screen.queryByText(hidden.event)).toBeNull();
      fireEvent.press(screen.getByRole('button', { name: 'Settings' }));
      expect(screen.getByText(shown.freshness)).toBeTruthy();
      expect(screen.queryByText(hidden.freshness)).toBeNull();
      fireEvent.press(screen.getByRole('button', { name: 'Close settings' }));
      expect(
        screen.getByLabelText(
          'Home Time Zone, Sydney, Canberra & most of NSW, Australia/Sydney',
        ),
      ).toBeTruthy();
    }

    beforeEach(() => {
      jest
        .mocked(AppState.addEventListener)
        .mockImplementation((_type, listener) => {
          listeners.add(listener);
          return { remove: () => listeners.delete(listener) };
        });
    });

    afterEach(() => {
      listeners.clear();
      jest
        .mocked(AppState.addEventListener)
        .mockImplementation(() => ({ remove: jest.fn() }));
      jest.useRealTimers();
    });

    it('releases its AppState listener and data pack subscription on unmount', async () => {
      const base = createAdapters({ savedZone: 'Australia/Sydney' });
      let subscriptions = 0;
      const adapters: HomeTimeZoneAdapters = {
        ...base,
        timeZoneDataPacks: {
          ...base.timeZoneDataPacks,
          subscribe: (listener) => {
            subscriptions += 1;
            const unsubscribe = base.timeZoneDataPacks.subscribe(listener);
            return () => {
              subscriptions -= 1;
              unsubscribe();
            };
          },
        },
      };
      const view = render(<HomeTimeZoneScreen adapters={adapters} now={now} />);
      await screen.findByTestId('ordinary-civil-time-report');
      expect(listeners.size).toBeGreaterThan(0);
      expect(subscriptions).toBe(1);

      view.unmount();

      expect(listeners.size).toBe(0);
      expect(subscriptions).toBe(0);
    });

    it('moves on from an Aftermath it has already acknowledged', async () => {
      const adapters = createAdapters({ savedZone: 'Australia/Sydney' });
      render(<HomeTimeZoneScreen adapters={adapters} now={duringAftermath} />);

      expect(
        await screen.findByTestId('aftermath-civil-time-report'),
      ).toBeTruthy();
      expect(adapters.aftermathAcknowledgements.save).toHaveBeenCalledWith(
        'Australia/Sydney',
        changeEventAt,
      );
      await act(async () => undefined);
      setAppState('background');
      expect(screen.getByTestId('aftermath-civil-time-report')).toBeTruthy();
      const motionReads = jest.mocked(AccessibilityInfo.isReduceMotionEnabled)
        .mock.calls.length;

      setAppState('active');

      expect(screen.getByTestId('ordinary-civil-time-report')).toBeTruthy();
      expect(screen.queryByTestId('aftermath-civil-time-report')).toBeNull();
      // A remounted report would read the motion preference again.
      expect(AccessibilityInfo.isReduceMotionEnabled).toHaveBeenCalledTimes(
        motionReads,
      );
    });

    it('keeps the next-event report through repeated returns', async () => {
      const adapters = createAdapters({ savedZone: 'Australia/Sydney' });
      render(<HomeTimeZoneScreen adapters={adapters} now={duringAftermath} />);
      await screen.findByTestId('aftermath-civil-time-report');

      for (const states of [
        ['background', 'active'],
        ['inactive', 'background', 'active'],
        ['background', 'active'],
      ] as const) {
        setAppState(...states);
        expect(screen.getByTestId('ordinary-civil-time-report')).toBeTruthy();
      }
      expect(adapters.aftermathAcknowledgements.save).toHaveBeenCalledTimes(1);
    });

    it('shows the next secondary line on each return, but not while only inactive', async () => {
      const adapters = createAdapters({ savedZone: 'Australia/Sydney' });
      render(<HomeTimeZoneScreen adapters={adapters} now={now} />);
      const lineAt = (opening: number) =>
        copy.civilTimeReport.secondary.select({
          event: { direction: 'Forward Change' },
          opening,
          phase: 'ordinary',
          status: 'Standard time applies',
          zoneId: 'Australia/Sydney',
        });
      const lineShownAt = (opening: number) =>
        screen.queryByText(lineAt(opening), { includeHiddenElements: true });
      await screen.findByTestId('ordinary-civil-time-report');
      // The stored opening was 41, so this cold start is opening 42.
      expect(lineShownAt(42)).toBeTruthy();
      // Screen readers skip the line, so a new one is never announced.
      expect(screen.queryByText(lineAt(42))).toBeNull();

      setAppState('inactive', 'active');
      expect(lineShownAt(42)).toBeTruthy();

      setAppState('background', 'active');
      expect(lineShownAt(42)).toBeNull();
      expect(lineShownAt(43)).toBeTruthy();

      setAppState('inactive', 'background', 'active');
      expect(lineShownAt(44)).toBeTruthy();
    });

    it('keeps the Aftermath while the app is only inactive', async () => {
      const adapters = createAdapters({ savedZone: 'Australia/Sydney' });
      const refresh = jest.spyOn(adapters.timeZoneDataPacks, 'refresh');
      render(<HomeTimeZoneScreen adapters={adapters} now={duringAftermath} />);
      await screen.findByTestId('aftermath-civil-time-report');
      const reads = jest.mocked(adapters.localization.read).mock.calls.length;

      setAppState('inactive', 'active', 'active');

      expect(screen.getByTestId('aftermath-civil-time-report')).toBeTruthy();
      expect(refresh).not.toHaveBeenCalled();
      expect(adapters.localization.read).toHaveBeenCalledTimes(reads);

      setAppState('background', 'active', 'active');

      expect(screen.getByTestId('ordinary-civil-time-report')).toBeTruthy();
      expect(refresh).toHaveBeenCalledTimes(1);
      expect(refresh).toHaveBeenCalledWith('foreground');
      expect(adapters.localization.read).toHaveBeenCalledTimes(reads + 1);
    });

    // Android sends the app to the background for its permission dialog. The
    // permission result can arrive before or after the app is active again.
    it.each([
      ['after', ['background', 'active'], []],
      ['before', ['background'], ['active']],
    ] as const)(
      'keeps the Aftermath through the permission dialog, answered %s the return',
      async (_order, beforeAnswer, afterAnswer) => {
        jest
          .spyOn(productionChangeReminderAdapters, 'restore')
          .mockResolvedValue({ kind: 'unregistered' });
        let answer: (result: ChangeReminderEnableResult) => void = () => {};
        jest
          .spyOn(productionChangeReminderAdapters, 'enable')
          .mockImplementation((_homeTimeZone, onPermissionDialog) => {
            onPermissionDialog?.();
            return new Promise((resolve) => {
              answer = resolve;
            });
          });
        const adapters = createAdapters({ savedZone: 'Australia/Sydney' });
        const refresh = jest.spyOn(adapters.timeZoneDataPacks, 'refresh');
        render(
          <HomeTimeZoneScreen adapters={adapters} now={duringAftermath} />,
        );
        await screen.findByTestId('aftermath-civil-time-report');
        fireEvent.press(
          await screen.findByRole('button', {
            name: 'Warn me before time misbehaves',
          }),
        );
        fireEvent.press(
          screen.getByRole('button', { name: 'Enable reminders' }),
        );
        const motionReads = jest.mocked(AccessibilityInfo.isReduceMotionEnabled)
          .mock.calls.length;

        setAppState(...beforeAnswer);
        await act(async () => answer({ kind: 'permission-denied' }));
        setAppState(...afterAnswer);

        expect(screen.getByTestId('aftermath-civil-time-report')).toBeTruthy();
        // The enable finished in the same section, not a remounted one.
        expect(screen.getByRole('button', { name: 'Ask again' })).toBeTruthy();
        expect(AccessibilityInfo.isReduceMotionEnabled).toHaveBeenCalledTimes(
          motionReads,
        );
        expect(refresh).toHaveBeenCalledTimes(1);
        expect(refresh).toHaveBeenCalledWith('foreground');

        setAppState('background', 'active');

        expect(screen.getByTestId('ordinary-civil-time-report')).toBeTruthy();
        expect(refresh).toHaveBeenCalledTimes(2);
      },
    );

    it('resumes the next-event report after a cold restart', async () => {
      const adapters = createAdapters({ savedZone: 'Australia/Sydney' });
      const first = render(
        <HomeTimeZoneScreen adapters={adapters} now={duringAftermath} />,
      );
      await screen.findByTestId('aftermath-civil-time-report');
      first.unmount();

      render(<HomeTimeZoneScreen adapters={adapters} now={duringAftermath} />);

      expect(
        await screen.findByTestId('ordinary-civil-time-report'),
      ).toBeTruthy();
      expect(adapters.aftermathAcknowledgements.save).toHaveBeenCalledTimes(1);
    });

    it('shows and acknowledges the Aftermath at the exact event instant', async () => {
      jest.useFakeTimers({ now: new Date('2026-10-03T15:59:59.000Z') });
      const adapters = createAdapters({ savedZone: 'Australia/Sydney' });
      render(<HomeTimeZoneScreen adapters={adapters} />);
      await screen.findByTestId('reminder-day-civil-time-report');
      expect(adapters.aftermathAcknowledgements.save).not.toHaveBeenCalled();

      act(() => jest.advanceTimersByTime(1_000));

      expect(screen.getByTestId('aftermath-civil-time-report')).toBeTruthy();
      expect(adapters.aftermathAcknowledgements.save).toHaveBeenCalledWith(
        'Australia/Sydney',
        changeEventAt,
      );

      setAppState('background', 'active');

      expect(screen.getByTestId('ordinary-civil-time-report')).toBeTruthy();
    });

    it('ends the Aftermath in place at the exact 48-hour boundary', async () => {
      jest.useFakeTimers({ now: new Date('2026-10-05T15:59:59.000Z') });
      const adapters = createAdapters({ savedZone: 'Australia/Sydney' });
      render(<HomeTimeZoneScreen adapters={adapters} />);
      await screen.findByTestId('aftermath-civil-time-report');
      expect(adapters.aftermathAcknowledgements.save).toHaveBeenCalledTimes(1);

      act(() => jest.advanceTimersByTime(1_000));

      expect(screen.getByTestId('ordinary-civil-time-report')).toBeTruthy();
    });

    it.each([
      ['before the event instant', 'reminder-day', '2026-10-03T15:59:59.999Z'],
      ['at the event instant', 'aftermath', '2026-10-03T16:00:00.000Z'],
      ['before 48 hours', 'aftermath', '2026-10-05T15:59:59.999Z'],
      ['at 48 hours', 'ordinary', '2026-10-05T16:00:00.000Z'],
    ] as const)(
      'opens %s with the %s report',
      async (_case, phase, instant) => {
        const adapters = createAdapters({ savedZone: 'Australia/Sydney' });
        render(
          <HomeTimeZoneScreen adapters={adapters} now={new Date(instant)} />,
        );

        expect(
          await screen.findByTestId(`${phase}-civil-time-report`),
        ).toBeTruthy();
        expect(adapters.aftermathAcknowledgements.save).toHaveBeenCalledTimes(
          phase === 'aftermath' ? 1 : 0,
        );
      },
    );

    it('reopens the Aftermath for a verified reminder tap', async () => {
      const adapters = createAdapters({ savedZone: 'Australia/Sydney' });
      const view = render(
        <HomeTimeZoneScreen adapters={adapters} now={duringAftermath} />,
      );
      await screen.findByTestId('aftermath-civil-time-report');
      setAppState('background', 'active');
      expect(screen.getByTestId('ordinary-civil-time-report')).toBeTruthy();

      view.rerender(
        <HomeTimeZoneScreen
          adapters={adapters}
          notificationTap={{
            changeDirection: 'forward',
            changeEventAt,
            homeTimeZone: 'Australia/Sydney',
            reminderTiming: 'one-week',
          }}
          now={duringAftermath}
        />,
      );

      expect(screen.getByTestId('aftermath-civil-time-report')).toBeTruthy();
      expect(adapters.aftermathAcknowledgements.save).toHaveBeenCalledTimes(1);
    });

    it.each([
      ['12-hour', '24-hour'],
      ['24-hour', '12-hour'],
    ] as const)(
      'switches the report from %s to %s time without a restart',
      async (from, to) => {
        const adapters = createAdapters({
          savedZone: 'Australia/Sydney',
          uses24hourClock: from === '24-hour',
        });
        render(<HomeTimeZoneScreen adapters={adapters} now={now} />);
        await screen.findByTestId('ordinary-civil-time-report');
        expectSydneyReportIn(from);
        const motionReads = jest.mocked(AccessibilityInfo.isReduceMotionEnabled)
          .mock.calls.length;

        // The device has also moved to Perth, which the saved zone ignores.
        setAppState('background');
        changeDevice(adapters, to === '24-hour');
        setAppState('active');

        expectSydneyReportIn(to);
        // A remounted report would read the motion preference again.
        expect(AccessibilityInfo.isReduceMotionEnabled).toHaveBeenCalledTimes(
          motionReads,
        );
      },
    );

    it.each([
      ['unchanged', true],
      ['unavailable', null],
    ] as const)(
      'keeps the 24-hour report when the device preference is %s',
      async (_case, reported) => {
        const adapters = createAdapters({
          savedZone: 'Australia/Sydney',
          uses24hourClock: true,
        });
        render(<HomeTimeZoneScreen adapters={adapters} now={now} />);
        await screen.findByTestId('ordinary-civil-time-report');
        const reads = jest.mocked(adapters.localization.read).mock.calls.length;

        setAppState('background');
        changeDevice(adapters, reported);
        setAppState('active');

        expect(adapters.localization.read).toHaveBeenCalledTimes(reads + 1);
        expectSydneyReportIn('24-hour');
      },
    );

    it('switches the suggested time while onboarding', async () => {
      const adapters = createAdapters();
      render(<HomeTimeZoneScreen adapters={adapters} now={now} />);
      expect(await screen.findByLabelText('10:00 am AEST')).toBeTruthy();

      setAppState('background');
      changeDevice(adapters, true, 'Australia/Sydney');
      setAppState('active');

      expect(screen.getByLabelText('10:00 AEST')).toBeTruthy();
      expect(screen.queryByLabelText('10:00 am AEST')).toBeNull();

      fireEvent.press(
        screen.getByRole('button', { name: 'Use this Home Time Zone' }),
      );
      await screen.findByTestId('ordinary-civil-time-report');
      expectSydneyReportIn('24-hour');
    });

    it('keeps a preference change made while the chooser is open', async () => {
      const adapters = createAdapters({ savedZone: 'Australia/Sydney' });
      render(<HomeTimeZoneScreen adapters={adapters} now={now} />);
      fireEvent.press(
        await screen.findByRole('button', {
          name: 'Home Time Zone, Sydney, Canberra & most of NSW, Australia/Sydney',
        }),
      );

      setAppState('background');
      changeDevice(adapters, true);
      setAppState('active');

      expect(
        screen.getByRole('header', { name: 'Choose Home Time Zone' }),
      ).toBeTruthy();
      fireEvent.press(
        screen.getByRole('button', { name: 'Cancel Home Time Zone selection' }),
      );

      await screen.findByTestId('ordinary-civil-time-report');
      expectSydneyReportIn('24-hour');
    });

    it('uses a preference change made while the chooser is open for the zone picked', async () => {
      const adapters = createAdapters({ savedZone: 'Australia/Sydney' });
      render(<HomeTimeZoneScreen adapters={adapters} now={now} />);
      fireEvent.press(
        await screen.findByRole('button', {
          name: 'Home Time Zone, Sydney, Canberra & most of NSW, Australia/Sydney',
        }),
      );

      setAppState('background');
      changeDevice(adapters, true);
      setAppState('active');

      fireEvent.changeText(
        screen.getByLabelText('Search Australian Home Time Zones'),
        'brisbane',
      );
      fireEvent.press(
        screen.getByRole('button', {
          name: 'Brisbane & most of Queensland, Australia/Brisbane',
        }),
      );

      expect(
        await screen.findByLabelText(
          'Home Time Zone, Brisbane & most of Queensland, Australia/Brisbane',
        ),
      ).toBeTruthy();
      expect(
        screen.getByLabelText('Current time, 10:00, AEST, UTC+10:00'),
      ).toBeTruthy();
    });
  });

  it('rerenders report when session data-pack snapshot changes', async () => {
    const base = createAdapters({ savedZone: 'Australia/Sydney' });
    let snapshot = base.timeZoneDataPacks.getSnapshot();
    const listeners = new Set<() => void>();
    const manager: TimeZoneDataPackManager = {
      getSnapshot: () => snapshot,
      initialize: jest.fn(async () => undefined),
      refresh: jest.fn(async () => undefined),
      subscribe: jest.fn((listener) => {
        listeners.add(listener);
        return () => listeners.delete(listener);
      }),
    };
    const adapters: HomeTimeZoneAdapters = {
      ...base,
      timeZoneDataPacks: manager,
    };

    render(<HomeTimeZoneScreen adapters={adapters} now={now} />);
    await screen.findByTestId('ordinary-civil-time-report');
    expect(screen.queryByTestId('data-freshness-notice')).toBeNull();

    act(() => {
      snapshot = {
        ...snapshot,
        freshness: 'retry-failed',
      } satisfies TimeZoneDataPackSnapshot;
      for (const listener of listeners) listener();
    });

    // Still-valid data gets no report warning; Settings shows the new state.
    expect(screen.queryByTestId('data-freshness-notice')).toBeNull();
    fireEvent.press(screen.getByRole('button', { name: 'Settings' }));
    expect(
      screen.getByText('Refresh failed · verified data remains active'),
    ).toBeTruthy();
  });

  it('refreshes the data pack when Settings is asked to check again', async () => {
    const base = createAdapters({ savedZone: 'Australia/Sydney' });
    const snapshot: TimeZoneDataPackSnapshot = {
      ...base.timeZoneDataPacks.getSnapshot(),
      freshness: 'retry-failed',
      remoteEnabled: true,
    };
    const manager: TimeZoneDataPackManager = {
      getSnapshot: () => snapshot,
      initialize: jest.fn(async () => undefined),
      refresh: jest.fn(async () => undefined),
      subscribe: jest.fn(() => () => undefined),
    };
    render(
      <HomeTimeZoneScreen
        adapters={{ ...base, timeZoneDataPacks: manager }}
        now={now}
      />,
    );

    fireEvent.press(await screen.findByRole('button', { name: 'Settings' }));
    fireEvent.press(
      screen.getByRole('button', {
        name: 'Retry Time-Zone Data Pack refresh',
      }),
    );

    expect(manager.refresh).toHaveBeenCalledTimes(1);
    expect(manager.refresh).toHaveBeenCalledWith('manual');
  });

  it('shows literal load and save errors', async () => {
    const loadFailure: HomeTimeZoneAdapters = {
      ...createAdapters(),
      aftermathAcknowledgements: {
        load: jest.fn(async () => null),
        save: jest.fn(async () => undefined),
      },
      localization: {
        read: jest.fn(() => ({
          timeZone: 'Australia/Sydney',
          uses24hourClock: false,
        })),
      },
      storage: {
        load: jest.fn(async () => Promise.reject(new Error('storage down'))),
        save: jest.fn(async () => undefined),
      },
    };
    const first = render(
      <HomeTimeZoneScreen adapters={loadFailure} now={now} />,
    );
    expect(
      await screen.findByRole('alert', {
        name: 'Could not load saved Home Time Zone.',
      }),
    ).toBeTruthy();
    first.unmount();

    const baseAdapters = createAdapters();
    const saveFailure: HomeTimeZoneAdapters = {
      ...baseAdapters,
      storage: {
        ...baseAdapters.storage,
        save: jest.fn(async () => Promise.reject(new Error('storage down'))),
      },
    };
    render(<HomeTimeZoneScreen adapters={saveFailure} now={now} />);
    await screen.findByRole('header', {
      name: 'Sydney, Canberra & most of NSW',
    });
    fireEvent.press(
      screen.getByRole('button', { name: 'Use this Home Time Zone' }),
    );
    expect(
      await screen.findByRole('alert', {
        name: 'Could not save Home Time Zone. Try again.',
      }),
    ).toBeTruthy();
  });

  it('offers no retry while the saved zone is loading', () => {
    const adapters = createAdapters();
    jest
      .mocked(adapters.storage.load)
      .mockImplementation(() => new Promise<string | null>(() => undefined));

    render(<HomeTimeZoneScreen adapters={adapters} now={now} />);

    expect(screen.getByText('Loading Home Time Zone…')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Retry' })).toBeNull();
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('retries loading the saved zone after a load error', async () => {
    const adapters = createAdapters();
    jest
      .mocked(adapters.storage.load)
      .mockRejectedValueOnce(new Error('storage down'));
    render(<HomeTimeZoneScreen adapters={adapters} now={now} />);
    await screen.findByRole('alert', {
      name: 'Could not load saved Home Time Zone.',
    });

    fireEvent.press(screen.getByRole('button', { name: 'Retry' }));

    expect(
      await screen.findByRole('header', {
        name: 'Sydney, Canberra & most of NSW',
      }),
    ).toBeTruthy();
    expect(screen.queryByRole('alert')).toBeNull();
    expect(adapters.storage.load).toHaveBeenCalledTimes(2);
  });

  it('declares localization only and no GPS location permission', () => {
    const expo = appConfig.expo as typeof appConfig.expo & {
      android: { permissions?: string[] };
    };
    expect(expo.plugins).toContain('expo-localization');
    expect(expo.plugins).not.toContain('expo-location');
    expect(expo.android.permissions).toBeUndefined();
  });
});

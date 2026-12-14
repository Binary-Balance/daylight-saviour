import { act, fireEvent, render, screen } from '@testing-library/react-native';
import type { ComponentProps } from 'react';
import { setStringAsync } from 'expo-clipboard';
import * as ReactNative from 'react-native';
import { activateAustralianTimeZoneDataPack } from '@daylight-saviour/domain';
import { bundledAustralianDataPack } from '@daylight-saviour/time-zone-data';

import { textBreakingDisplayLimit } from '../../../test-support/display-text';
import { daylightSaviourPalettes } from '../../theme';
import { productionChangeReminderAdapters } from '../change-reminders/change-reminder-production-adapters';
import type { ChangeReminderRestoreResult } from '../change-reminders/change-reminder-adapters';
import RawStatusScreen from './status-screen';

jest.mock('expo-clipboard', () => ({ setStringAsync: jest.fn() }));
jest.mock('expo-notifications', () => ({
  getPermissionsAsync: async () => ({ status: 'granted' }),
}));

jest.mock('../change-reminders/change-reminder-production-adapters', () => ({
  productionChangeReminderAdapters: {
    enable: jest.fn(),
    openSettings: jest.fn(),
    restore: jest.fn(
      () => new Promise<ChangeReminderRestoreResult>(() => undefined),
    ),
    startTokenRefresh: jest.fn(() => () => undefined),
  },
}));

const mockReminderRestore = jest.mocked(
  productionChangeReminderAdapters.restore,
);

const bundledSnapshot = {
  freshness: 'current',
  lastCheckedAt: null,
  lastError: null,
  pack: activateAustralianTimeZoneDataPack(bundledAustralianDataPack),
  remoteEnabled: false,
  source: 'bundled',
} as const;

const dormantCopy =
  'No change scheduled. Keep reminders on and we’ll warn you if that changes.';

function restoredReminderRegistration(homeTimeZone: string) {
  return {
    kind: 'registered' as const,
    notificationPermissionGranted: true,
    registration: {
      attemptGeneration: 1,
      credential: 'c'.repeat(43),
      deviceToken: 'fcm-token:with_valid.characters-123',
      homeTimeZone,
      installationId: 'i'.repeat(43),
      oneDayEnabled: true,
      oneWeekEnabled: true,
      registrationRequestId: 'a'.repeat(64),
      state: 'registered' as const,
      version: 4 as const,
    },
  };
}

function StatusScreen(
  props: Omit<
    ComponentProps<typeof RawStatusScreen>,
    'dataPackSnapshot' | 'secondaryCopySeed'
  >,
) {
  return (
    <RawStatusScreen
      dataPackSnapshot={bundledSnapshot}
      secondaryCopySeed="test-installation"
      {...props}
    />
  );
}

// AccessibilityInfo.addEventListener has an overload for each event, and
// jest.mocked cannot narrow it to 'reduceMotionChanged'.
function mockReduceMotionListener(
  register: (handler: (enabled: boolean) => void) => { remove: () => void },
) {
  jest
    .mocked(ReactNative.AccessibilityInfo.addEventListener)
    .mockImplementation(((
      _event: string,
      handler: (enabled: boolean) => void,
    ) => register(handler)) as never);
}

type RenderNode = {
  readonly children?: readonly (RenderNode | string)[];
  readonly props?: {
    readonly accessibilityElementsHidden?: boolean;
    readonly accessibilityLabel?: string;
    readonly accessibilityRole?: string;
  };
};

function explicitAccessibilityOrder(node: RenderNode | string | null) {
  const order: string[] = [];
  function visit(current: RenderNode | string) {
    if (
      typeof current === 'string' ||
      current.props?.accessibilityElementsHidden
    )
      return;
    const label = current.props?.accessibilityLabel;
    if (label !== undefined) {
      order.push(label);
      return;
    }
    const text = current.children?.filter(
      (child): child is string => typeof child === 'string',
    );
    if (text?.length) order.push(text.join(''));
    current.children?.forEach(visit);
  }
  if (node !== null) visit(node);
  return order;
}

describe('StatusScreen facade', () => {
  afterEach(() => {
    jest.clearAllMocks();
    jest.restoreAllMocks();
    jest.useRealTimers();
    mockReminderRestore.mockImplementation(
      () => new Promise<ChangeReminderRestoreResult>(() => undefined),
    );
    // Jest's AccessibilityInfo mock is shared, so restoreAllMocks leaves these
    // as a test set them. Put the defaults back.
    jest
      .mocked(ReactNative.AccessibilityInfo.isReduceMotionEnabled)
      .mockImplementation(() => Promise.resolve(false));
    mockReduceMotionListener(() => ({ remove: jest.fn() }));
  });

  it('copies only confirmed reminder timings and report facts from the live session', async () => {
    const restored = restoredReminderRegistration('Australia/Sydney');
    restored.registration.oneDayEnabled = false;
    mockReminderRestore.mockResolvedValueOnce(restored);
    jest.mocked(setStringAsync).mockResolvedValue(true);
    render(
      <StatusScreen now={new Date('2026-04-04T15:59:59.000Z')} reducedMotion />,
    );
    await screen.findByRole('switch', { name: 'One-week Change Reminder' });
    fireEvent.press(screen.getByRole('button', { name: 'Settings' }));
    fireEvent.press(
      screen.getByRole('button', { name: 'Copy diagnostic summary' }),
    );
    expect(await screen.findByText('Diagnostic summary copied.')).toBeTruthy();
    const summary = jest.mocked(setStringAsync).mock.calls[0]![0];
    expect(summary).toContain('Change Reminders: one week');
    expect(summary).toContain(
      'Time-Zone Data Pack: ' + bundledSnapshot.pack.packVersion,
    );
    expect(summary).toContain(
      'Schema version: ' + bundledSnapshot.pack.schemaVersion,
    );
    expect(summary).toContain('Notification permission: granted');
    expect(summary).not.toContain(restored.registration.credential);
    expect(summary).not.toContain(restored.registration.installationId);
    expect(summary).not.toContain(restored.registration.deviceToken);
    expect(summary).not.toContain('test-installation');
  });

  it.each(['light', 'dark'] as const)(
    'composes deterministic Sydney report in %s appearance',
    (appearance) => {
      jest.spyOn(ReactNative, 'useColorScheme').mockReturnValue(appearance);

      render(
        <StatusScreen
          now={new Date('2026-04-04T15:59:59.000Z')}
          reducedMotion
        />,
      );

      expect(
        screen.getByLabelText(
          'Home Time Zone, Sydney, Canberra & most of NSW, Australia/Sydney',
        ),
      ).toBeTruthy();
      const status = screen.getByRole('header', {
        name: 'Daylight saving time applies',
      });
      expect(status).toBeTruthy();
      expect(ReactNative.StyleSheet.flatten(status.props.style).color).toBe(
        daylightSaviourPalettes[appearance].ink,
      );
      expect(
        screen.getByRole('header', { name: 'Next Change Event' }),
      ).toBeTruthy();
      expect(screen.getByText('Backward Change')).toBeTruthy();
      expect(screen.getByText('In 1 second')).toBeTruthy();
      // Current data needs no warning, and freshness details live in Settings.
      expect(screen.queryByTestId('data-freshness-notice')).toBeNull();
      expect(
        screen.queryByText(new RegExp(bundledSnapshot.pack.packVersion), {
          includeHiddenElements: true,
        }),
      ).toBeNull();
      fireEvent.press(screen.getByRole('button', { name: 'Settings' }));
      expect(screen.getByLabelText(/bundled data current/)).toBeTruthy();
      // The pack version appears once in Settings; the header repeated it
      // until PUB-266.
      expect(
        screen.getAllByText(new RegExp(bundledSnapshot.pack.packVersion), {
          includeHiddenElements: true,
        }),
      ).toHaveLength(1);
    },
  );

  it.each([
    ['ready', '2026-04-04T15:59:59.000Z', 'Australia/Sydney'],
    ['aftermath', '2026-04-05T00:00:00.000Z', 'Australia/Sydney'],
    ['no-event', '2026-04-04T15:59:59.000Z', 'Australia/Brisbane'],
    ['unavailable', '2031-01-01T00:00:00.000Z', 'Australia/Sydney'],
  ])(
    'stops only display-size text at the display maximum in the %s report',
    (_, now, zoneId) => {
      render(
        <StatusScreen now={new Date(now)} reducedMotion zoneId={zoneId} />,
      );
      fireEvent.press(screen.getByRole('button', { name: 'Settings' }));

      expect(textBreakingDisplayLimit()).toEqual([]);
    },
  );

  it('does not start a live clock when an explicit instant is supplied', () => {
    const intervalSpy = jest.spyOn(globalThis, 'setInterval');

    render(
      <StatusScreen now={new Date('2026-07-19T00:00:00.000Z')} reducedMotion />,
    );

    expect(intervalSpy).not.toHaveBeenCalled();
    const clockFacts = screen.getByLabelText(
      'Current time, 10:00 am, AEST, UTC+10:00',
    );
    expect(clockFacts.props.accessibilityLiveRegion).toBe('none');
  });

  it('updates status atomically while mounted', () => {
    jest.useFakeTimers();
    jest.setSystemTime(new Date('2026-04-04T15:59:59.000Z'));
    const timingSpy = jest.spyOn(ReactNative.Animated, 'timing');

    render(<StatusScreen reducedMotion />);
    const initialMotionCalls = timingSpy.mock.calls.length;

    expect(
      screen.getByRole('header', { name: 'Daylight saving time applies' }),
    ).toBeTruthy();
    expect(screen.getByText('Backward Change')).toBeTruthy();
    expect(screen.getByTestId('status-motion-short-fade')).toBeTruthy();

    act(() => jest.advanceTimersByTime(1_000));

    expect(
      screen.getByRole('header', { name: 'Standard time applies' }),
    ).toBeTruthy();
    expect(screen.getByText('Backward Change')).toBeTruthy();
    expect(
      screen.getByText('Change recorded', { includeHiddenElements: true }),
    ).toBeTruthy();
    expect(screen.getByText('Applied now')).toBeTruthy();
    expect(screen.getByTestId('status-motion-short-fade')).toBeTruthy();
    expect(timingSpy.mock.calls.length).toBeGreaterThan(initialMotionCalls);
    expect(screen.queryByText('Forward Change')).toBeNull();
  });

  it('composes unavailable report without civil-time claims', () => {
    const result = render(
      <StatusScreen now={new Date('2031-01-01T00:00:00.000Z')} reducedMotion />,
    );

    expect(
      screen.getByRole('header', { name: 'Civil-time decision unavailable' }),
    ).toBeTruthy();
    expect(screen.queryByText(/time applies$/)).toBeNull();
    expect(screen.queryByText(/UTC\+\d/)).toBeNull();
    expect(screen.getByTestId('expired-civil-time-report')).toBeTruthy();
    expect(screen.getByTestId('data-freshness-notice')).toBeTruthy();
    const order = explicitAccessibilityOrder(result.toJSON() as RenderNode);
    const warning = order.indexOf('Validity Horizon passed · refresh required');
    const reminders = order.indexOf('Change Reminders');
    expect(reminders).toBeGreaterThanOrEqual(0);
    expect(warning).toBeGreaterThan(reminders);
    expect(warning).toBeLessThan(order.indexOf('Settings'));
    fireEvent.press(screen.getByRole('button', { name: 'Settings' }));
    expect(screen.getByLabelText(/validity expired/)).toBeTruthy();
  });

  it('keeps the report quiet and retries from Settings when a refresh fails', () => {
    const retry = jest.fn();
    render(
      <RawStatusScreen
        dataPackSnapshot={{
          ...bundledSnapshot,
          freshness: 'retry-failed',
          remoteEnabled: true,
        }}
        now={new Date('2026-04-04T15:59:59.000Z')}
        onRetryDataPack={retry}
        reducedMotion
        secondaryCopySeed="test-installation"
      />,
    );

    // Still-valid data gets no report warning, and the report keeps its facts.
    expect(screen.queryByTestId('data-freshness-notice')).toBeNull();
    expect(
      screen.getByRole('header', { name: 'Daylight saving time applies' }),
    ).toBeTruthy();
    expect(
      screen.queryByRole('button', {
        name: 'Retry Time-Zone Data Pack refresh',
      }),
    ).toBeNull();

    fireEvent.press(screen.getByRole('button', { name: 'Settings' }));
    fireEvent.press(
      screen.getByRole('button', { name: 'Retry Time-Zone Data Pack refresh' }),
    );
    expect(retry).toHaveBeenCalledTimes(1);
  });

  it('keeps reminders available in verified no-event zones only', async () => {
    mockReminderRestore.mockResolvedValue(
      restoredReminderRegistration('Australia/Brisbane'),
    );
    const current = render(
      <StatusScreen
        now={new Date('2026-04-04T15:59:59.000Z')}
        reducedMotion
        zoneId="Australia/Brisbane"
      />,
    );
    expect(await screen.findByText(dormantCopy)).toBeTruthy();
    expect(
      screen.getByRole('switch', { name: 'One-week Change Reminder' }),
    ).toBeTruthy();
    current.unmount();

    const expired = render(
      <StatusScreen
        now={new Date('2031-01-01T00:00:00.000Z')}
        reducedMotion
        zoneId="Australia/Brisbane"
      />,
    );
    expect(screen.getByTestId('expired-civil-time-report')).toBeTruthy();
    expect(
      await screen.findByText(
        /one-week and one-day Change Reminders are enabled/i,
      ),
    ).toBeTruthy();
    expect(screen.queryByText(dormantCopy)).toBeNull();
    expired.unmount();

    const unavailable = render(
      <StatusScreen
        now={new Date('2026-04-04T15:59:59.000Z')}
        reducedMotion
        zoneId="Australia/Nowhere"
      />,
    );
    expect(screen.getByTestId('unavailable-civil-time-report')).toBeTruthy();
    expect(screen.queryByText(dormantCopy)).toBeNull();
    expect(
      await screen.findByText(
        /saved change reminders still follow a different home/i,
      ),
    ).toBeTruthy();
    unavailable.unmount();

    // A zone with a change coming up is ready, but not a no-event zone.
    mockReminderRestore.mockResolvedValue(
      restoredReminderRegistration('Australia/Sydney'),
    );
    render(
      <StatusScreen
        now={new Date('2026-07-19T00:00:00.000Z')}
        reducedMotion
        zoneId="Australia/Sydney"
      />,
    );
    expect(
      await screen.findByText(
        /one-week and one-day Change Reminders are enabled/i,
      ),
    ).toBeTruthy();
    expect(screen.queryByText(dormantCopy)).toBeNull();
  });

  it('puts a reminder notice above the Home Time Zone and scrolls it into view', () => {
    const scrollTo = jest.spyOn(ReactNative.ScrollView.prototype, 'scrollTo');
    const tap = {
      changeDirection: 'forward' as const,
      changeEventAt: '2026-10-03T16:00:00.000Z',
      homeTimeZone: 'Australia/Sydney',
      reminderTiming: 'one-week' as const,
    };
    const { rerender, toJSON } = render(
      <StatusScreen
        now={new Date('2026-09-26T16:00:00.000Z')}
        notificationTap={null}
        reducedMotion
      />,
    );
    expect(scrollTo).not.toHaveBeenCalled();

    rerender(
      <StatusScreen
        now={new Date('2026-09-26T16:00:00.000Z')}
        notificationTap={tap}
        reducedMotion
      />,
    );

    expect(scrollTo).toHaveBeenCalledWith({ animated: false, y: 0 });
    const order = explicitAccessibilityOrder(toJSON() as RenderNode);
    const notice = order.findIndex((label) =>
      label.startsWith('Change Reminder opened.'),
    );
    expect(notice).toBeGreaterThanOrEqual(0);
    expect(notice).toBeLessThan(
      order.findIndex((label) => label.startsWith('Home Time Zone,')),
    );
  });

  it('uses a report-unavailable alert when a tap opens unavailable civil-time data', () => {
    render(
      <StatusScreen
        now={new Date('2031-01-01T00:00:00.000Z')}
        notificationTap={{
          changeDirection: 'forward',
          changeEventAt: '2026-10-03T16:00:00.000Z',
          homeTimeZone: 'Australia/Sydney',
          reminderTiming: 'one-week',
        }}
        reducedMotion
      />,
    );

    expect(
      screen.getByRole('alert', {
        name: /reminder report unavailable\. verified civil time report details are unavailable/i,
      }),
    ).toBeTruthy();
    expect(
      screen.queryByText(/current civil time report details are shown/i),
    ).toBeNull();
  });

  it.each([
    [
      'matched upcoming',
      '2026-09-26T16:00:00.000Z',
      {
        changeDirection: 'forward' as const,
        changeEventAt: '2026-10-03T16:00:00.000Z',
        homeTimeZone: 'Australia/Sydney',
        reminderTiming: 'one-week' as const,
      },
      /change reminder opened\. this civil time report shows the upcoming/i,
    ],
    [
      'matched past',
      '2026-10-03T16:00:00.000Z',
      {
        changeDirection: 'forward' as const,
        changeEventAt: '2026-10-03T16:00:00.000Z',
        homeTimeZone: 'Australia/Sydney',
        reminderTiming: 'one-week' as const,
      },
      /change reminder opened\. this civil time report shows the change event from/i,
    ],
    [
      'aged-out',
      '2026-10-05T16:00:00.000Z',
      {
        changeDirection: 'forward' as const,
        changeEventAt: '2026-10-03T16:00:00.000Z',
        homeTimeZone: 'Australia/Sydney',
        reminderTiming: 'one-week' as const,
      },
      /reminder event passed\. this reminder's change event passed 48 hours ago or more/i,
    ],
    [
      'unavailable',
      '2026-09-26T16:00:00.000Z',
      {
        changeDirection: 'forward' as const,
        changeEventAt: '2028-10-03T16:00:00.000Z',
        homeTimeZone: 'Australia/Sydney',
        reminderTiming: 'one-week' as const,
      },
      /reminder event unavailable\. this reminder refers to a change event no longer available/i,
    ],
    [
      'mismatch',
      '2026-09-26T16:00:00.000Z',
      {
        changeDirection: 'backward' as const,
        changeEventAt: '2026-10-03T16:00:00.000Z',
        homeTimeZone: 'Australia/Sydney',
        reminderTiming: 'one-week' as const,
      },
      /reminder event mismatch\. this reminder does not match/i,
    ],
    [
      'zone changed',
      '2026-09-26T16:00:00.000Z',
      {
        changeDirection: 'forward' as const,
        changeEventAt: '2026-10-03T16:00:00.000Z',
        homeTimeZone: 'Australia/Brisbane',
        reminderTiming: 'one-week' as const,
      },
      /reminder home time zone changed\. this reminder was sent for a different/i,
    ],
  ] as const)(
    'renders alert context for %s reminder taps',
    (_case, now, notificationTap, label) => {
      render(
        <StatusScreen
          now={new Date(now)}
          notificationTap={notificationTap}
          reducedMotion
        />,
      );
      expect(screen.getByRole('alert', { name: label })).toBeTruthy();
    },
  );

  it.each([
    [
      '2026-09-05T15:59:59.000Z',
      'ordinary-civil-time-report',
      'No change imminent',
    ],
    [
      '2026-09-05T16:00:00.000Z',
      'approaching-civil-time-report',
      'Change approaching',
    ],
    [
      '2026-09-26T16:00:00.000Z',
      'reminder-week-civil-time-report',
      'Change within 7 days',
    ],
    [
      '2026-10-02T16:00:00.000Z',
      'reminder-day-civil-time-report',
      'Change within 24 hours',
    ],
    [
      '2026-10-03T16:00:00.000Z',
      'aftermath-civil-time-report',
      'Change recorded',
    ],
    [
      '2026-10-05T16:00:00.000Z',
      'ordinary-civil-time-report',
      'No change imminent',
    ],
  ] as const)(
    'composes deterministic phase at %s',
    (instant, reportTestId, phaseLabel) => {
      render(
        <StatusScreen
          now={new Date(instant)}
          reducedMotion
          zoneId="Australia/Sydney"
        />,
      );

      expect(screen.getByTestId(reportTestId)).toBeTruthy();
      expect(
        screen.getByText(phaseLabel, { includeHiddenElements: true }),
      ).toBeTruthy();
      expect(screen.queryByText(/underway/i)).toBeNull();
    },
  );

  it('waits for async reduced-motion preference before composing motion', async () => {
    let resolvePreference: ((enabled: boolean) => void) | undefined;
    jest
      .spyOn(ReactNative.AccessibilityInfo, 'isReduceMotionEnabled')
      .mockReturnValue(
        new Promise<boolean>((resolve) => {
          resolvePreference = resolve;
        }),
      );
    const timingSpy = jest.spyOn(ReactNative.Animated, 'timing');

    render(<StatusScreen now={new Date('2026-04-04T15:59:59.000Z')} />);

    expect(screen.getByTestId('motion-awaiting-preference')).toBeTruthy();
    expect(timingSpy).not.toHaveBeenCalled();

    await act(async () => resolvePreference?.(true));

    expect(screen.getByTestId('motion-short-fade')).toBeTruthy();
    expect(
      screen.getAllByText('3:00 am → 2:00 am', {
        includeHiddenElements: true,
      }),
    ).toHaveLength(1);
  });

  it('keeps event facts visible when reduced-motion lookup rejects', async () => {
    jest
      .spyOn(ReactNative.AccessibilityInfo, 'isReduceMotionEnabled')
      .mockRejectedValue(new Error('preference unavailable'));

    render(<StatusScreen now={new Date('2026-04-04T15:59:59.000Z')} />);
    await act(async () => undefined);

    expect(screen.getByTestId('motion-short-fade')).toBeTruthy();
    expect(screen.getByText('Backward Change')).toBeTruthy();
    expect(screen.getByText('3:00 am → 2:00 am')).toBeTruthy();
    expect(
      screen.getByTestId('semantic-event-content').props.style.transform[0]
        .translateX,
    ).toBe(0);
  });

  it('does not look up or follow the system setting when the caller sets motion', () => {
    render(
      <StatusScreen now={new Date('2026-04-04T15:59:59.000Z')} reducedMotion />,
    );

    expect(
      ReactNative.AccessibilityInfo.isReduceMotionEnabled,
    ).not.toHaveBeenCalled();
    expect(
      ReactNative.AccessibilityInfo.addEventListener,
    ).not.toHaveBeenCalledWith('reduceMotionChanged', expect.anything());
  });

  it('follows the system motion setting while mounted and stops on unmount', async () => {
    let changeSetting: ((enabled: boolean) => void) | undefined;
    const remove = jest.fn();
    mockReduceMotionListener((handler) => {
      changeSetting = handler;
      return { remove };
    });

    const view = render(
      <StatusScreen now={new Date('2026-04-04T15:59:59.000Z')} />,
    );
    await act(async () => undefined);
    expect(screen.getByTestId('motion-reverse-fading-echo')).toBeTruthy();

    act(() => changeSetting?.(true));

    expect(screen.getByTestId('motion-short-fade')).toBeTruthy();
    expect(remove).not.toHaveBeenCalled();

    view.unmount();

    expect(remove).toHaveBeenCalledTimes(1);
  });

  it('ignores a motion answer that arrives after the caller took over', async () => {
    let answerFirstLookup: ((enabled: boolean) => void) | undefined;
    jest
      .mocked(ReactNative.AccessibilityInfo.isReduceMotionEnabled)
      .mockReturnValueOnce(
        new Promise<boolean>((resolve) => {
          answerFirstLookup = resolve;
        }),
      )
      .mockReturnValueOnce(new Promise<boolean>(() => undefined));
    const now = new Date('2026-04-04T15:59:59.000Z');

    const view = render(<StatusScreen now={now} />);
    view.rerender(<StatusScreen now={now} reducedMotion />);
    view.rerender(<StatusScreen now={now} />);
    await act(async () => answerFirstLookup?.(true));

    expect(screen.getByTestId('motion-awaiting-preference')).toBeTruthy();
  });

  it('stops the live clock when it unmounts', () => {
    jest.useFakeTimers();
    jest.setSystemTime(new Date('2026-04-04T15:59:59.000Z'));
    const setIntervalSpy = jest.spyOn(globalThis, 'setInterval');
    const clearIntervalSpy = jest.spyOn(globalThis, 'clearInterval');

    const view = render(<StatusScreen reducedMotion />);
    const clock = setIntervalSpy.mock.calls.findIndex(
      ([, delay]) => delay === 1_000,
    );
    expect(clock).toBeGreaterThanOrEqual(0);
    expect(clearIntervalSpy).not.toHaveBeenCalled();

    view.unmount();

    expect(clearIntervalSpy).toHaveBeenCalledWith(
      setIntervalSpy.mock.results[clock]?.value,
    );
  });

  it('acknowledges first aftermath opening and skips it on repeat opening', () => {
    const acknowledge = jest.fn();
    const first = render(
      <StatusScreen
        now={new Date('2026-10-03T17:00:00.000Z')}
        onAcknowledgeAftermath={acknowledge}
        reducedMotion
      />,
    );
    expect(screen.getByTestId('aftermath-civil-time-report')).toBeTruthy();
    expect(acknowledge).toHaveBeenCalledWith('2026-10-03T16:00:00.000Z');

    first.unmount();
    render(
      <StatusScreen
        now={new Date('2026-10-03T17:00:00.000Z')}
        onAcknowledgeAftermath={acknowledge}
        openingAcknowledgedEventAt="2026-10-03T16:00:00.000Z"
        reducedMotion
      />,
    );
    expect(screen.getByTestId('ordinary-civil-time-report')).toBeTruthy();
    expect(screen.queryByTestId('aftermath-civil-time-report')).toBeNull();
    expect(acknowledge).toHaveBeenCalledTimes(1);
  });

  it('acknowledges an Aftermath once when the caller passes a new callback', () => {
    const now = new Date('2026-10-03T17:00:00.000Z');
    const first = jest.fn();
    const second = jest.fn();
    const view = render(
      <StatusScreen now={now} onAcknowledgeAftermath={first} reducedMotion />,
    );

    view.rerender(
      <StatusScreen now={now} onAcknowledgeAftermath={second} reducedMotion />,
    );

    expect(first).toHaveBeenCalledTimes(1);
    expect(second).not.toHaveBeenCalled();
  });

  it('orders every critical fact and action before visual-header settings', () => {
    const result = render(
      <RawStatusScreen
        dataPackSnapshot={{ ...bundledSnapshot, freshness: 'retry-failed' }}
        now={new Date('2026-10-02T16:00:00.000Z')}
        onChooseZone={jest.fn()}
        reducedMotion
        secondaryCopySeed="test-installation"
      />,
    );
    const order = explicitAccessibilityOrder(result.toJSON() as RenderNode);
    const positions = [
      order.findIndex((label) => label.startsWith('Home Time Zone,')),
      order.findIndex((label) => label.startsWith('Current time,')),
      order.indexOf('Standard time applies'),
      order.indexOf('Next Change Event'),
      order.indexOf('4 October 2026'),
      order.indexOf('Forward Change'),
      order.indexOf('2:00 am → 3:00 am'),
      order.indexOf('UTC+10:00 → UTC+11:00'),
      order.indexOf('Clocks move 1 hour'),
      order.indexOf('Countdown'),
      order.findIndex((label) =>
        label.startsWith('Countdown, 1 day until Change Event'),
      ),
      order.indexOf('Change Reminders'),
      order.indexOf('Checking reminder registration…'),
      order.indexOf('Settings'),
    ];

    expect(positions.every((position) => position >= 0)).toBe(true);
    expect(positions).toEqual(
      [...positions].sort((left, right) => left - right),
    );
    expect(
      screen.getByTestId('phase-stamp', { includeHiddenElements: true }).props
        .accessibilityElementsHidden,
    ).toBe(true);
    expect(
      screen.getByText('→', { includeHiddenElements: true }).props
        .accessibilityElementsHidden,
    ).toBe(true);
    expect(screen.getAllByText('2:00 am → 3:00 am')).toHaveLength(1);
    expect(screen.getAllByText('UTC+10:00 → UTC+11:00')).toHaveLength(1);

    result.unmount();
    render(
      <StatusScreen
        now={new Date('2026-04-04T15:59:59.000Z')}
        reducedMotion={false}
      />,
    );
    const echo = screen
      .getAllByText('3:00 am → 2:00 am', { includeHiddenElements: true })
      .find((node) => node.props.accessibilityElementsHidden);
    expect(echo).toBeDefined();
  });
});

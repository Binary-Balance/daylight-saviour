import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react-native';
import type { ReactElement } from 'react';
import { AccessibilityInfo, AppState, Platform } from 'react-native';
import { PermissionStatus } from 'expo-notifications';
import { australianEnglish as copy } from '@daylight-saviour/copy';

import { daylightSaviourPalettes } from '../../theme';
import type { ChangeReminderAdapters } from './change-reminder-adapters';
import { createProductionChangeReminderAdapters } from './change-reminder-production-adapters';
import ChangeReminderSection from './change-reminder-section';

interface Permission {
  readonly canAskAgain: boolean;
  readonly granted: boolean;
  readonly status: PermissionStatus;
}

const undetermined: Permission = {
  canAskAgain: true,
  granted: false,
  status: PermissionStatus.UNDETERMINED,
};
const granted: Permission = {
  canAskAgain: true,
  granted: true,
  status: PermissionStatus.GRANTED,
};
const blocked: Permission = {
  canAskAgain: false,
  granted: false,
  status: PermissionStatus.DENIED,
};
const registration = {
  credential: 'c'.repeat(43),
  installationId: 'i'.repeat(43),
};
const deadlineMs = 10_000;
// A mutant that retries without end must fail a test, not exhaust memory.
const maximumRequests = 5;

let returnToApp: ((state: string) => void) | undefined;
let announce: jest.SpiedFunction<
  typeof AccessibilityInfo.announceForAccessibility
>;
const spoken = () => announce.mock.calls.map(([message]) => message);
let focus: jest.SpiedFunction<typeof AccessibilityInfo.sendAccessibilityEvent>;
// The text each accessibility event went to. Each ref holds the element it
// was rendered from: see `createNodeMock` below.
const focused = () =>
  focus.mock.calls.map(([node, event]) => [
    (node as unknown as ReactElement<{ children: string }>).props.children,
    event,
  ]);

beforeEach(() => {
  // React Native's Jest setup already mocks these, so calls outlive each test.
  announce = jest.spyOn(AccessibilityInfo, 'announceForAccessibility');
  announce.mockClear();
  focus = jest.spyOn(AccessibilityInfo, 'sendAccessibilityEvent');
  focus.mockClear();
  // Response bodies settle on microtasks, which must keep running.
  jest.useFakeTimers({ doNotFake: ['nextTick', 'queueMicrotask'] });
  jest
    .spyOn(AppState, 'addEventListener')
    .mockImplementation((_event, listener) => {
      returnToApp = listener as (state: string) => void;
      return { remove: jest.fn() };
    });
});

afterEach(() => {
  jest.useRealTimers();
  jest.restoreAllMocks();
});

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((onResolve) => {
    resolve = onResolve;
  });
  return { promise, resolve };
}

// Answers each request with the next reply, so no test reaches a real server.
function inOrder(...replies: readonly Promise<Response>[]) {
  let next = 0;
  return async () =>
    replies[next++] ?? Promise.reject(new Error('Unexpected request'));
}

const deviceToken = { data: 'fcm-token:with_valid.characters-123' };

function setup({
  beforeSave,
  fetchImplementation,
  getDevicePushTokenAsync = async () => deviceToken,
  platform = 'android',
  prompt = async () => granted,
}: {
  readonly beforeSave?: (value: string) => Promise<void>;
  readonly fetchImplementation: () => Promise<Response>;
  readonly getDevicePushTokenAsync?: () => Promise<typeof deviceToken>;
  readonly platform?: string;
  readonly prompt?: () => Promise<Permission>;
}) {
  const storage: { value: string | null } = { value: null };
  let permission = undetermined;
  let requests = 0;
  const request = jest.fn(() =>
    ++requests > maximumRequests
      ? Promise.reject(new Error('Too many registration requests'))
      : fetchImplementation(),
  ) as unknown as jest.MockedFunction<typeof fetch>;
  const adapters = createProductionChangeReminderAdapters({
    createRegistrationRequestId: async () => 'a'.repeat(64),
    endpoint: 'https://reminders.example.test/reminder-subscriptions',
    fetch: request,
    notifications: {
      addPushTokenListener: () => ({ remove: () => undefined }),
      getDevicePushTokenAsync,
      getPermissionsAsync: async () => permission,
      requestPermissionsAsync: async () => {
        permission = await prompt();
        return permission;
      },
      setNotificationChannelAsync: async () => null,
    },
    openSettings: async () => undefined,
    platform,
    secureStore: {
      deleteItemAsync: async () => {
        storage.value = null;
      },
      getItemAsync: async () => storage.value,
      setItemAsync: async (_key, value) => {
        await beforeSave?.(value);
        storage.value = value;
      },
    },
    timeoutMs: deadlineMs,
  });
  return {
    adapters,
    request,
    setPermission: (next: Permission) => {
      permission = next;
    },
    stored: () => (storage.value === null ? null : JSON.parse(storage.value)),
  };
}

async function startRegistration(adapters: ChangeReminderAdapters) {
  render(
    <ChangeReminderSection
      adapters={adapters}
      homeTimeZone="Australia/Sydney"
      palette={daylightSaviourPalettes.light}
    />,
    // The test renderer leaves refs empty unless given something to hold.
    { createNodeMock: (element) => element },
  );
  fireEvent.press(
    await screen.findByRole('button', {
      name: copy.changeReminders.untouched.action,
    }),
  );
  fireEvent.press(
    screen.getByRole('button', {
      name: copy.changeReminders.explainer.confirm,
    }),
  );
}

// Registers, turns the one-week timing off, then turns the one-day timing off
// and confirms the deletion.
async function startDeletion(adapters: ChangeReminderAdapters) {
  await startRegistration(adapters);
  // By label: Android's switch is not matched by role in tests.
  fireEvent(
    await screen.findByLabelText(copy.changeReminders.accessibility.oneWeek),
    'valueChange',
    false,
  );
  await screen.findByText(
    copy.changeReminders.enabled.body({
      oneDayEnabled: true,
      oneWeekEnabled: false,
    }),
  );
  fireEvent(
    screen.getByLabelText(copy.changeReminders.accessibility.oneDay),
    'valueChange',
    false,
  );
  announce.mockClear();
  focus.mockClear();
  fireEvent.press(
    await screen.findByRole('button', {
      name: copy.changeReminders.disableConfirmation.confirm,
    }),
  );
}

// Registration, then the one-week timing turned off, then the given deletion.
function deletionReplies(deletion: Response) {
  return inOrder(
    Promise.resolve(Response.json(registration)),
    Promise.resolve(new Response(null, { status: 204 })),
    Promise.resolve(deletion),
  );
}

// Focus waits for the new card to be on screen, which takes a later turn on
// device.
async function settleFocus() {
  await act(async () => {
    await jest.advanceTimersByTimeAsync(1_000);
  });
}

async function passDeadline() {
  await act(async () => {
    await jest.advanceTimersByTimeAsync(deadlineMs);
  });
}

function expectRegistrationInProgress() {
  expect(screen.getByText(copy.changeReminders.saving.heading)).toBeTruthy();
  const busy = screen.getByText(copy.changeReminders.saving.body);
  expect(busy).toBeBusy();
  expect(busy.props.accessibilityLabel).toBe(copy.changeReminders.saving.body);
  expect(busy.props.accessibilityLiveRegion).toBe('none');
  expect(screen.queryByText(copy.changeReminders.enabled.heading)).toBeNull();
  expect(screen.queryByRole('button')).toBeNull();
}

async function expectRetryThenEnabled(
  test: ReturnType<typeof setup>,
  failure: string,
) {
  expect(await screen.findByRole('alert')).toHaveTextContent(failure);
  expect(screen.queryByText(copy.changeReminders.enabled.heading)).toBeNull();
  // The unconfirmed attempt stays saved for the retry, but is not success.
  expect(test.stored()).toMatchObject({ state: 'pending' });

  fireEvent.press(
    screen.getByRole('button', { name: copy.changeReminders.failed.retry }),
  );
  expectRegistrationInProgress();
  expect(
    await screen.findByText(copy.changeReminders.enabled.heading),
  ).toBeTruthy();
  expect(test.stored()).toMatchObject({ ...registration, state: 'registered' });
}

it.each(['android', 'ios'])(
  'on %s keeps showing registration in progress until the response is validated and saved',
  async (platform) => {
    const prompt = deferred<Permission>();
    const response = deferred<Response>();
    const finalSave = deferred<void>();
    let finalSaveReached = false;
    const test = setup({
      beforeSave: async (value) => {
        if (JSON.parse(value).state !== 'registered') return;
        finalSaveReached = true;
        await finalSave.promise;
      },
      fetchImplementation: () => response.promise,
      platform,
      prompt: () => prompt.promise,
    });

    await startRegistration(test.adapters);
    // The permission prompt is open and the busy state is already showing.
    expectRegistrationInProgress();

    await act(async () => prompt.resolve(granted));
    // Android reports a return to the app when its prompt closes.
    act(() => returnToApp?.('active'));
    expectRegistrationInProgress();
    await waitFor(() => expect(test.request).toHaveBeenCalledTimes(1));
    expect(test.stored()).toMatchObject({ state: 'pending' });

    await act(async () => response.resolve(Response.json(registration)));
    await waitFor(() => expect(finalSaveReached).toBe(true));
    expectRegistrationInProgress();
    expect(test.stored()).toMatchObject({ state: 'pending' });

    await act(async () => finalSave.resolve());
    expect(
      await screen.findByText(copy.changeReminders.enabled.heading),
    ).toBeTruthy();
    expect(screen.queryByText(copy.changeReminders.saving.heading)).toBeNull();
    expect(test.stored()).toMatchObject({
      ...registration,
      state: 'registered',
    });
    expect(test.request).toHaveBeenCalledTimes(1);
  },
);

describe('announcements', () => {
  const enabledBody = copy.changeReminders.enabled.body({
    oneDayEnabled: true,
    oneWeekEnabled: true,
  });

  // On iOS the retry button replaces the button VoiceOver was on and takes
  // its focus, which cut off an announced failure. Android's assertive region
  // reads failures, so focusing them there would read them twice.
  const failureFocus = (failure: string) => ({
    android: [],
    ios: [[failure, 'focus']],
  });

  it.each(['android', 'ios'] as const)(
    'on %s reads the explainer when it opens',
    async (platform) => {
      jest.replaceProperty(Platform, 'OS', platform);
      const test = setup({ fetchImplementation: inOrder() });
      render(
        <ChangeReminderSection
          adapters={test.adapters}
          homeTimeZone="Australia/Sydney"
          palette={daylightSaviourPalettes.light}
        />,
        { createNodeMock: (element) => element },
      );
      fireEvent.press(
        await screen.findByRole('button', {
          name: copy.changeReminders.untouched.action,
        }),
      );
      // Not yet: on device the new card is not on screen in this turn.
      expect(focused()).toEqual([]);
      await settleFocus();

      expect(focused()).toEqual([
        [copy.changeReminders.explainer.heading, 'focus'],
      ]);
    },
  );

  it.each(['android', 'ios'] as const)(
    'on %s reads registration starting and its confirmed outcome once each',
    async (platform) => {
      jest.replaceProperty(Platform, 'OS', platform);
      const test = setup({
        fetchImplementation: inOrder(
          Promise.resolve(Response.json(registration)),
        ),
      });

      await startRegistration(test.adapters);
      await screen.findByText(enabledBody);
      await settleFocus();

      // Focus reads the outcome, so it is not announced as well.
      expect(spoken()).toEqual([copy.changeReminders.saving.body]);
      expect(focused()).toEqual([[enabledBody, 'focus']]);
      expect(screen.getByText(enabledBody).props.accessibilityLiveRegion).toBe(
        'none',
      );
    },
  );

  it('does not reuse the busy view for the message that follows it', async () => {
    const response = deferred<Response>();
    const test = setup({ fetchImplementation: () => response.promise });

    await startRegistration(test.adapters);
    const busy = screen.getByText(copy.changeReminders.saving.body);
    await act(async () => response.resolve(Response.json(registration)));

    await screen.findByText(enabledBody);
    // Reading a view that has unmounted throws.
    expect(() => busy.props).toThrow();
  });

  it.each(['android', 'ios'] as const)(
    'on %s says nothing when a blocked permission is rechecked with no change',
    async (platform) => {
      jest.replaceProperty(Platform, 'OS', platform);
      const test = setup({
        fetchImplementation: inOrder(
          Promise.resolve(Response.json(registration)),
          Promise.resolve(new Response(null, { status: 204 })),
          Promise.resolve(new Response(null, { status: 204 })),
        ),
        prompt: async () => blocked,
      });
      await startRegistration(test.adapters);
      await screen.findByText(copy.changeReminders.osBlocked.body);
      await settleFocus();
      expect(focused()).toEqual(
        failureFocus(copy.changeReminders.osBlocked.body)[platform],
      );
      announce.mockClear();
      focus.mockClear();

      await act(async () => returnToApp?.('active'));
      await screen.findByText(copy.changeReminders.osBlocked.body);
      await settleFocus();
      expect(spoken()).toEqual([]);
      expect(focused()).toEqual([]);

      // Allowed in Settings: the one recheck worth announcing.
      test.setPermission(granted);
      await act(async () => returnToApp?.('active'));
      await screen.findByText(enabledBody);
      await settleFocus();
      expect(spoken()).toEqual([enabledBody]);
      expect(focused()).toEqual([]);
      announce.mockClear();

      // Actions after the recheck are read as usual, by focus alone.
      const oneDayBody = copy.changeReminders.enabled.body({
        oneDayEnabled: true,
        oneWeekEnabled: false,
      });
      fireEvent(
        screen.getByLabelText(copy.changeReminders.accessibility.oneWeek),
        'valueChange',
        false,
      );
      await screen.findByText(oneDayBody);
      await settleFocus();
      expect(spoken()).toEqual([]);
      expect(focused()).toEqual([[oneDayBody, 'focus']]);

      fireEvent(
        screen.getByLabelText(copy.changeReminders.accessibility.oneDay),
        'valueChange',
        false,
      );
      focus.mockClear();
      fireEvent.press(
        screen.getByRole('button', {
          name: copy.changeReminders.disableConfirmation.confirm,
        }),
      );
      await screen.findByText(copy.changeReminders.disabled.body);
      await settleFocus();
      expect(spoken()).toEqual([copy.changeReminders.disabling]);
      expect(focused()).toEqual([
        [copy.changeReminders.disabled.heading, 'focus'],
      ]);
    },
  );

  it.each(['android', 'ios'] as const)(
    'on %s stays silent and keeps focus when the card restores itself',
    async (platform) => {
      jest.replaceProperty(Platform, 'OS', platform);
      const test = setup({
        fetchImplementation: inOrder(
          Promise.resolve(Response.json(registration)),
        ),
      });
      await startRegistration(test.adapters);
      await screen.findByText(enabledBody);
      await settleFocus();
      announce.mockClear();
      focus.mockClear();

      // Each return to the app passes through a saving state and back.
      act(() => returnToApp?.('active'));
      await screen.findByText(enabledBody);
      act(() => returnToApp?.('active'));
      await screen.findByText(enabledBody);
      await settleFocus();
      expect(spoken()).toEqual([]);
      expect(focused()).toEqual([]);

      screen.unmount();
      render(
        <ChangeReminderSection
          adapters={test.adapters}
          homeTimeZone="Australia/Sydney"
          palette={daylightSaviourPalettes.light}
        />,
        { createNodeMock: (element) => element },
      );
      await screen.findByText(enabledBody);
      await settleFocus();
      expect(spoken()).toEqual([]);
      expect(focused()).toEqual([]);
    },
  );

  it.each(['android', 'ios'] as const)(
    'on %s reads the new card after each timing is turned off',
    async (platform) => {
      jest.replaceProperty(Platform, 'OS', platform);
      const test = setup({
        fetchImplementation: inOrder(
          Promise.resolve(Response.json(registration)),
          Promise.resolve(new Response(null, { status: 204 })),
        ),
      });
      await startRegistration(test.adapters);
      await screen.findByText(enabledBody);
      await settleFocus();
      focus.mockClear();
      fireEvent(
        await screen.findByLabelText(
          copy.changeReminders.accessibility.oneWeek,
        ),
        'valueChange',
        false,
      );
      await screen.findByText(
        copy.changeReminders.enabled.body({
          oneDayEnabled: true,
          oneWeekEnabled: false,
        }),
      );
      await settleFocus();
      // The switches unmount while the timing saves.
      expect(focused()).toEqual([
        [
          copy.changeReminders.enabled.body({
            oneDayEnabled: true,
            oneWeekEnabled: false,
          }),
          'focus',
        ],
      ]);
      focus.mockClear();

      fireEvent(
        screen.getByLabelText(copy.changeReminders.accessibility.oneDay),
        'valueChange',
        false,
      );
      await screen.findByText(copy.changeReminders.disableConfirmation.heading);
      await settleFocus();

      expect(focused()).toEqual([
        [copy.changeReminders.disableConfirmation.heading, 'focus'],
      ]);
    },
  );

  it.each(['android', 'ios'] as const)(
    'on %s reads the start card when the service no longer has the registration',
    async (platform) => {
      jest.replaceProperty(Platform, 'OS', platform);
      const test = setup({
        fetchImplementation: inOrder(
          Promise.resolve(
            new Response('Registration unavailable', { status: 404 }),
          ),
        ),
      });

      await startRegistration(test.adapters);
      await screen.findByText(copy.changeReminders.untouched.body);
      await settleFocus();

      // The start card has no heading, so its message takes focus.
      expect(focused()).toEqual([
        [copy.changeReminders.untouched.body, 'focus'],
      ]);
    },
  );

  it.each(['android', 'ios'] as const)(
    'on %s reads a failure before its retry button',
    async (platform) => {
      jest.replaceProperty(Platform, 'OS', platform);
      const response = deferred<Response>();
      const test = setup({ fetchImplementation: () => response.promise });

      await startRegistration(test.adapters);
      await waitFor(() => expect(test.request).toHaveBeenCalledTimes(1));
      await act(async () =>
        response.resolve(Response.json({}, { status: 500 })),
      );
      expect(screen.getByRole('alert')).toHaveTextContent(
        copy.changeReminders.failed.body,
      );
      // Not yet: on device the message is not mounted in this turn.
      expect(focused()).toEqual([]);
      await settleFocus();

      expect(spoken()).toEqual([copy.changeReminders.saving.body]);
      expect(focused()).toEqual(
        failureFocus(copy.changeReminders.failed.body)[platform],
      );
    },
  );

  it.each(['android', 'ios'] as const)(
    'on %s reads a failed timing change',
    async (platform) => {
      jest.replaceProperty(Platform, 'OS', platform);
      const test = setup({
        fetchImplementation: inOrder(
          Promise.resolve(Response.json(registration)),
          Promise.resolve(Response.json({}, { status: 500 })),
        ),
      });
      await startRegistration(test.adapters);
      await screen.findByText(enabledBody);
      await settleFocus();
      announce.mockClear();
      focus.mockClear();

      fireEvent(
        screen.getByLabelText(copy.changeReminders.accessibility.oneWeek),
        'valueChange',
        false,
      );
      expect(await screen.findByRole('alert')).toHaveTextContent(
        copy.changeReminders.preferencesFailed.body,
      );
      await settleFocus();

      expect(spoken()).toEqual([]);
      expect(focused()).toEqual(
        failureFocus(copy.changeReminders.preferencesFailed.body)[platform],
      );
    },
  );

  const retries: readonly {
    readonly content: { readonly body: string; readonly retry: string };
    readonly overrides: Partial<
      Pick<ChangeReminderAdapters, 'restore' | 'updateHomeTimeZone'>
    >;
    readonly retried: string;
  }[] = [
    {
      content: copy.changeReminders.loadFailed,
      overrides: { restore: () => Promise.reject(new Error('Offline')) },
      retried: 'status check',
    },
    {
      content: copy.changeReminders.zoneFailed,
      overrides: {
        restore: async () => ({
          homeTimeZone: 'Australia/Sydney',
          kind: 'pending',
        }),
        updateHomeTimeZone: () => Promise.reject(new Error('Offline')),
      },
      retried: 'Home Time Zone update',
    },
  ];
  it.each(
    retries.flatMap((retry) => [
      { ...retry, platform: 'android' as const },
      { ...retry, platform: 'ios' as const },
    ]),
  )(
    'on $platform reads a failed $retried only after its retry',
    async ({ content, overrides, platform }) => {
      jest.replaceProperty(Platform, 'OS', platform);
      const test = setup({ fetchImplementation: inOrder() });
      render(
        <ChangeReminderSection
          adapters={{ ...test.adapters, ...overrides }}
          homeTimeZone="Australia/Sydney"
          palette={daylightSaviourPalettes.light}
        />,
        { createNodeMock: (element) => element },
      );
      await screen.findByText(content.body);
      await settleFocus();
      expect(focused()).toEqual([]);

      fireEvent.press(screen.getByRole('button', { name: content.retry }));
      expect(screen.queryByText(content.body)).toBeNull();
      await screen.findByText(content.body);
      await settleFocus();

      expect(spoken()).toEqual([]);
      expect(focused()).toEqual(failureFocus(content.body)[platform]);
    },
  );

  it.each(['android', 'ios'] as const)(
    'on %s reads a new failure from rechecking a blocked permission',
    async (platform) => {
      jest.replaceProperty(Platform, 'OS', platform);
      const test = setup({
        fetchImplementation: inOrder(
          Promise.resolve(Response.json({}, { status: 500 })),
        ),
        prompt: async () => blocked,
      });
      await startRegistration(test.adapters);
      await screen.findByText(copy.changeReminders.osBlocked.body);
      await settleFocus();
      announce.mockClear();
      focus.mockClear();

      test.setPermission(granted);
      await act(async () => returnToApp?.('active'));
      await screen.findByText(copy.changeReminders.failed.body);
      await settleFocus();

      expect(spoken()).toEqual([]);
      expect(focused()).toEqual(
        failureFocus(copy.changeReminders.failed.body)[platform],
      );
    },
  );

  it.each(['android', 'ios'] as const)(
    'on %s reads deletion starting and its outcome once each',
    async (platform) => {
      jest.replaceProperty(Platform, 'OS', platform);
      const test = setup({
        fetchImplementation: deletionReplies(
          new Response(null, { status: 204 }),
        ),
      });

      await startDeletion(test.adapters);
      await screen.findByText(copy.changeReminders.disabled.body);
      await settleFocus();

      expect(spoken()).toEqual([copy.changeReminders.disabling]);
      expect(focused()).toEqual([
        [copy.changeReminders.disabled.heading, 'focus'],
      ]);
    },
  );

  it.each(['android', 'ios'] as const)(
    'on %s reads a failed deletion before its retry button',
    async (platform) => {
      jest.replaceProperty(Platform, 'OS', platform);
      const test = setup({
        fetchImplementation: deletionReplies(
          Response.json({}, { status: 500 }),
        ),
      });

      await startDeletion(test.adapters);
      await screen.findByRole('alert');
      await settleFocus();

      expect(spoken()).toEqual([copy.changeReminders.disabling]);
      expect(focused()).toEqual(
        failureFocus(copy.changeReminders.disableFailed.body)[platform],
      );
    },
  );
});

describe('when the service refuses too many requests', () => {
  const throttled = () => Response.json({}, { status: 429 });

  it('asks for a wait before registering again', async () => {
    const test = setup({
      fetchImplementation: inOrder(Promise.resolve(throttled())),
    });

    await startRegistration(test.adapters);

    expect(await screen.findByRole('alert')).toHaveTextContent(
      copy.changeReminders.failed.throttledBody,
    );
    expect(screen.getByText(copy.changeReminders.failed.heading)).toBeTruthy();
    // The saved registration must not be sent again.
    await act(async () => returnToApp?.('active'));
    await settleFocus();
    expect(test.request).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('alert')).toHaveTextContent(
      copy.changeReminders.failed.throttledBody,
    );
    expect(
      screen.getByRole('button', { name: copy.changeReminders.failed.retry }),
    ).toBeTruthy();
  });

  it('asks for a wait before deleting again, and reads it on iOS', async () => {
    jest.replaceProperty(Platform, 'OS', 'ios');
    const test = setup({ fetchImplementation: deletionReplies(throttled()) });

    await startDeletion(test.adapters);

    expect(await screen.findByRole('alert')).toHaveTextContent(
      copy.changeReminders.disableFailed.throttledBody,
    );
    expect(
      screen.getByText(copy.changeReminders.disableFailed.heading),
    ).toBeTruthy();
    expect(
      screen.getByRole('button', {
        name: copy.changeReminders.disableFailed.confirm,
      }),
    ).toBeTruthy();
    await settleFocus();
    expect(spoken()).toEqual([copy.changeReminders.disabling]);
    expect(focused()).toEqual([
      [copy.changeReminders.disableFailed.throttledBody, 'focus'],
    ]);
  });
});

it.each<[string, () => Response]>([
  ['a refusal', () => Response.json({}, { status: 500 })],
  [
    'a response that fails validation',
    () => Response.json({ credential: 'x' }),
  ],
])(
  'shows a failure and a working retry after %s',
  async (_description, failedResponse) => {
    const test = setup({
      fetchImplementation: inOrder(
        Promise.resolve(failedResponse()),
        Promise.resolve(Response.json(registration)),
      ),
    });

    await startRegistration(test.adapters);

    await expectRetryThenEnabled(test, copy.changeReminders.failed.body);
  },
);

it('leaves the busy state at the deadline when the device token never arrives', async () => {
  // iOS never settles this request without a network connection.
  const tokens = [new Promise<typeof deviceToken>(() => undefined)];
  const test = setup({
    fetchImplementation: inOrder(Promise.resolve(Response.json(registration))),
    getDevicePushTokenAsync: () =>
      tokens.shift() ?? Promise.resolve(deviceToken),
  });

  await startRegistration(test.adapters);
  expectRegistrationInProgress();
  await passDeadline();

  expect(await screen.findByRole('alert')).toHaveTextContent(
    copy.changeReminders.failed.body,
  );
  expect(test.request).not.toHaveBeenCalled();

  fireEvent.press(
    screen.getByRole('button', { name: copy.changeReminders.failed.retry }),
  );
  expect(
    await screen.findByText(copy.changeReminders.enabled.heading),
  ).toBeTruthy();
  expect(test.stored()).toMatchObject({ ...registration, state: 'registered' });
});

it('leaves the busy state at the deadline and lets a retry finish before a late first response', async () => {
  const first = deferred<Response>();
  const second = deferred<Response>();
  const test = setup({
    fetchImplementation: inOrder(first.promise, second.promise),
  });

  await startRegistration(test.adapters);
  await waitFor(() => expect(test.request).toHaveBeenCalledTimes(1));
  expectRegistrationInProgress();
  await passDeadline();
  expect(await screen.findByRole('alert')).toHaveTextContent(
    copy.changeReminders.failed.body,
  );

  fireEvent.press(
    screen.getByRole('button', { name: copy.changeReminders.failed.retry }),
  );
  await waitFor(() => expect(test.request).toHaveBeenCalledTimes(2));
  expectRegistrationInProgress();

  // The first attempt answers after its deadline and must not win.
  await act(async () =>
    first.resolve(
      Response.json({
        credential: 'd'.repeat(43),
        installationId: 'j'.repeat(43),
      }),
    ),
  );
  expectRegistrationInProgress();
  expect(test.stored()).toMatchObject({
    attemptGeneration: 2,
    state: 'pending',
  });

  await act(async () => second.resolve(Response.json(registration)));
  expect(
    await screen.findByText(copy.changeReminders.enabled.heading),
  ).toBeTruthy();
  expect(test.stored()).toMatchObject({ ...registration, state: 'registered' });
});

it('leaves the busy state at the deadline when the response body stalls', async () => {
  const test = setup({
    fetchImplementation: inOrder(
      // Headers arrive, but the body never finishes.
      Promise.resolve(
        new Response(new ReadableStream({ start: () => undefined })),
      ),
      Promise.resolve(Response.json(registration)),
    ),
  });

  await startRegistration(test.adapters);
  await waitFor(() => expect(test.request).toHaveBeenCalledTimes(1));
  expectRegistrationInProgress();
  await passDeadline();

  await expectRetryThenEnabled(test, copy.changeReminders.failed.body);
});

describe('check-in on return to the app', () => {
  const day = 24 * 60 * 60 * 1_000;
  const enabledBody = copy.changeReminders.enabled.body({
    oneDayEnabled: true,
    oneWeekEnabled: true,
  });

  // Registers through the card, then sets the clock `elapsed` after the
  // contact that recorded. Waiting moves the fake clock on a little, so the
  // recorded time is read back rather than assumed. Replies after the first
  // answer the check-ins that follow.
  async function registeredThen(
    checkIn: () => Promise<Response>,
    elapsed = 30 * day,
  ) {
    jest.setSystemTime(new Date('2026-08-01T00:00:00.000Z'));
    let requests = 0;
    const test = setup({
      fetchImplementation: async () =>
        ++requests === 1 ? Response.json(registration) : checkIn(),
    });
    await startRegistration(test.adapters);
    await screen.findByText(enabledBody);
    const registeredAt = Date.parse(test.stored().lastContactAt);
    jest.setSystemTime(registeredAt + elapsed);
    return { registeredAt, test };
  }

  it('sends nothing before 30 days after the last contact', async () => {
    const { test } = await registeredThen(
      async () => new Response(null, { status: 204 }),
      29 * day,
    );

    await act(async () => returnToApp?.('active'));

    expect(await screen.findByText(enabledBody)).toBeTruthy();
    expect(test.request).toHaveBeenCalledTimes(1);
  });

  it('records the check-in without showing anything', async () => {
    const { registeredAt, test } = await registeredThen(
      async () => new Response(null, { status: 204 }),
    );

    await act(async () => returnToApp?.('active'));

    await waitFor(() =>
      expect(Date.parse(test.stored().lastContactAt)).toBeGreaterThanOrEqual(
        registeredAt + 30 * day,
      ),
    );
    expect(test.request).toHaveBeenCalledTimes(2);
    expect(screen.getByText(enabledBody)).toBeTruthy();
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('shows nothing when a check-in fails, and tries again on the next return', async () => {
    let attempts = 0;
    const { registeredAt, test } = await registeredThen(async () => {
      if (++attempts === 1) throw new TypeError('Network request failed');
      return new Response(null, { status: 204 });
    });

    await act(async () => returnToApp?.('active'));
    await waitFor(() => expect(test.request).toHaveBeenCalledTimes(2));
    expect(screen.getByText(enabledBody)).toBeTruthy();
    expect(screen.queryByRole('alert')).toBeNull();
    expect(Date.parse(test.stored().lastContactAt)).toBe(registeredAt);

    await act(async () => returnToApp?.('active'));
    await waitFor(() =>
      expect(Date.parse(test.stored().lastContactAt)).toBeGreaterThanOrEqual(
        registeredAt + 30 * day,
      ),
    );
    expect(test.request).toHaveBeenCalledTimes(3);
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('shows Change Reminders off when the service no longer has the registration', async () => {
    const { test } = await registeredThen(async () =>
      Response.json({ error: 'Registration unavailable' }, { status: 404 }),
    );

    await act(async () => returnToApp?.('active'));

    expect(
      await screen.findByText(copy.changeReminders.untouched.body),
    ).toBeTruthy();
    expect(screen.queryByText(enabledBody)).toBeNull();
    expect(
      screen.getByRole('button', {
        name: copy.changeReminders.untouched.action,
      }),
    ).toBeTruthy();
    expect(test.stored()).toBeNull();
  });

  it('keeps showing reminders on when the platform answers 404 for a route it lacks', async () => {
    const { registeredAt, test } = await registeredThen(
      async () => new Response(null, { status: 404 }),
    );

    await act(async () => returnToApp?.('active'));

    await waitFor(() => expect(test.request).toHaveBeenCalledTimes(2));
    expect(screen.getByText(enabledBody)).toBeTruthy();
    expect(test.stored()).toMatchObject({
      lastContactAt: new Date(registeredAt).toISOString(),
      state: 'registered',
    });
  });
});

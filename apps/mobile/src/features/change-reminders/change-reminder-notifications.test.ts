import {
  createChangeReminderNotificationRuntime,
  createChangeReminderTapVisit,
  parseChangeReminderTap,
  type ChangeReminderNotificationContent,
} from './change-reminder-notification-runtime';
import { useProductionChangeReminderTap as useIosChangeReminderTap } from './change-reminder-notifications.ios';
import { useProductionChangeReminderTap as useNativeChangeReminderTap } from './change-reminder-notifications.native';

const payload = {
  changeDirection: 'forward',
  changeEventAt: '2026-10-03T16:00:00.000Z',
  homeTimeZone: 'Australia/Sydney',
  reminderKind: 'change-reminder',
  reminderTiming: 'one-week',
} as const;

const content: ChangeReminderNotificationContent = {
  body: 'Your Home Time Zone changes soon.',
  data: payload,
  title: 'Change Reminder',
};

// Sent instead of the body above once a subscription has been silent a year.
const warnedBody =
  'Your Home Time Zone changes soon. Tap to keep Change Reminders on.';

function response(overrides: Partial<ChangeReminderNotificationContent> = {}) {
  return {
    actionIdentifier: 'default',
    notification: { request: { content: { ...content, ...overrides } } },
  };
}

// What an Android tray tap delivers, with the key set a physical phone logged
// (PUB-246): Firebase keeps the title and body out of the launch intent and
// adds its own keys beside the reminder fields. Values are made up.
const trayContent: ChangeReminderNotificationContent = {
  // Expo leaves the body out of a tray tap, despite its type.
  body: undefined as unknown as null,
  data: {
    ...payload,
    collapse_key: 'com.example.app',
    from: '123456789',
    'gcm.n.analytics_data': {},
    'google.delivered_priority': 'high',
    'google.message_id': '0:1762000000000000%abc',
    'google.original_priority': 'high',
    'google.product_id': 123,
    'google.sent_time': 1762000000000,
  },
  title: null,
};

function harness({
  coldResponse = null,
  trayTapsLackCopy = false,
}: {
  readonly coldResponse?: ReturnType<typeof response> | null;
  readonly trayTapsLackCopy?: boolean;
} = {}) {
  let responseListener:
    | ((next: ReturnType<typeof response>) => void)
    | undefined;
  let notificationHandler:
    | {
        readonly handleNotification: (notification: {
          readonly request: {
            readonly content: ChangeReminderNotificationContent;
          };
        }) => Promise<unknown>;
      }
    | undefined;
  const remove = jest.fn();
  const notifications = {
    addNotificationResponseReceivedListener: jest.fn((listener) => {
      responseListener = listener;
      return { remove };
    }),
    clearLastNotificationResponseAsync: jest.fn(async () => undefined),
    defaultActionIdentifier: 'default',
    getLastNotificationResponseAsync: jest.fn(async () => coldResponse),
    setNotificationHandler: jest.fn((handler) => {
      notificationHandler = handler;
    }),
  };
  const taps: unknown[] = [];
  return {
    emitResponse: (next: ReturnType<typeof response>) =>
      responseListener?.(next),
    notificationHandler: () => notificationHandler,
    notifications,
    runtime: createChangeReminderNotificationRuntime({
      notifications,
      onTap: (tap) => taps.push(tap),
      trayTapsLackCopy,
    }),
    taps,
    remove,
  };
}

describe('Change Reminder notification runtime', () => {
  it('binds iOS to the reviewed native notification hook', () => {
    expect(useIosChangeReminderTap).toBe(useNativeChangeReminderTap);
  });

  it('accepts only exact fixed reminder fields', () => {
    expect(parseChangeReminderTap(payload)).toEqual({
      changeDirection: 'forward',
      changeEventAt: '2026-10-03T16:00:00.000Z',
      homeTimeZone: 'Australia/Sydney',
      reminderTiming: 'one-week',
    });
    expect(parseChangeReminderTap({ ...payload, extra: 'nope' })).toBeNull();
    expect(
      parseChangeReminderTap({ ...payload, homeTimeZone: 'Australia/ACT' }),
    ).toBeNull();
    expect(
      parseChangeReminderTap({ ...payload, changeEventAt: '2026-10-03' }),
    ).toBeNull();
  });

  it('fails closed for malformed or unreviewed foreground receipt copy', async () => {
    const test = harness();
    const stop = await test.runtime.start();
    const handler = test.notificationHandler();
    if (handler === undefined) throw new Error('Expected notification handler');

    await expect(
      handler.handleNotification({ request: { content } }),
    ).resolves.toEqual({
      shouldPlaySound: true,
      shouldSetBadge: false,
      shouldShowBanner: true,
      shouldShowList: true,
    });
    await expect(
      handler.handleNotification({
        request: { content: { ...content, body: 'Unreviewed body' } },
      }),
    ).resolves.toEqual({
      shouldPlaySound: false,
      shouldSetBadge: false,
      shouldShowBanner: false,
      shouldShowList: false,
    });
    stop();
    expect(test.remove).toHaveBeenCalledTimes(1);
    expect(test.notifications.setNotificationHandler).toHaveBeenLastCalledWith(
      null,
    );
  });

  it('shows a reminder that carries the warned body', async () => {
    const test = harness();
    const stop = await test.runtime.start();
    const handler = test.notificationHandler();
    if (handler === undefined) throw new Error('Expected notification handler');

    await expect(
      handler.handleNotification({
        request: { content: { ...content, body: warnedBody } },
      }),
    ).resolves.toEqual({
      shouldPlaySound: true,
      shouldSetBadge: false,
      shouldShowBanner: true,
      shouldShowList: true,
    });
    stop();
  });

  it('opens a tap on a reminder that carries the warned body', async () => {
    const test = harness({ coldResponse: response({ body: warnedBody }) });
    await test.runtime.start();

    expect(test.taps).toEqual([
      {
        changeDirection: 'forward',
        changeEventAt: '2026-10-03T16:00:00.000Z',
        homeTimeZone: 'Australia/Sydney',
        reminderTiming: 'one-week',
      },
    ]);
    test.emitResponse(
      response({ body: warnedBody, title: 'Unreviewed title' }),
    );
    expect(test.taps).toHaveLength(1);
  });

  it('consumes one cold-start response and opens only valid default taps', async () => {
    const test = harness({ coldResponse: response() });
    await test.runtime.start();

    expect(
      test.notifications.clearLastNotificationResponseAsync,
    ).toHaveBeenCalledTimes(1);
    expect(test.taps).toEqual([
      {
        changeDirection: 'forward',
        changeEventAt: '2026-10-03T16:00:00.000Z',
        homeTimeZone: 'Australia/Sydney',
        reminderTiming: 'one-week',
      },
    ]);
    test.emitResponse({ ...response(), actionIdentifier: 'dismiss' });
    test.emitResponse(response({ title: 'Unreviewed title' }));
    expect(test.taps).toHaveLength(1);
  });

  it('opens an Android tray tap judged on the reminder fields alone', async () => {
    const test = harness({
      coldResponse: response(trayContent),
      trayTapsLackCopy: true,
    });
    await test.runtime.start();
    test.emitResponse(response(trayContent));

    expect(test.taps).toEqual([
      {
        changeDirection: 'forward',
        changeEventAt: '2026-10-03T16:00:00.000Z',
        homeTimeZone: 'Australia/Sydney',
        reminderTiming: 'one-week',
      },
      expect.objectContaining({ reminderTiming: 'one-week' }),
    ]);
  });

  it('ignores a tap without copy where taps carry it, or with bad fields', async () => {
    const elsewhere = harness({ coldResponse: response(trayContent) });
    await elsewhere.runtime.start();
    expect(elsewhere.taps).toEqual([]);

    const android = harness({ trayTapsLackCopy: true });
    await android.runtime.start();
    const { reminderKind: _omitted, ...withoutKind } =
      trayContent.data as Record<string, unknown>;
    android.emitResponse(response({ ...trayContent, data: withoutKind }));
    android.emitResponse(
      response({
        ...trayContent,
        data: { ...payload, reminderTiming: 'soon' },
      }),
    );
    android.emitResponse(response({ ...trayContent, data: null }));
    android.emitResponse(response({ ...trayContent, data: undefined }));
    android.emitResponse(
      response({ ...trayContent, title: 'Change Reminder' }),
    );
    android.emitResponse(response({ ...trayContent, body: 'Unreviewed body' }));
    expect(android.taps).toEqual([]);
  });

  describe('when the data carries the copy', () => {
    const dataCopy = {
      body: 'Your Home Time Zone changes soon.',
      title: 'Change Reminder',
    };
    const tap = {
      changeDirection: 'forward',
      changeEventAt: '2026-10-03T16:00:00.000Z',
      homeTimeZone: 'Australia/Sydney',
      reminderTiming: 'one-week',
    };
    // Expo puts the data's title, but not its body, into the content of an
    // Android tray tap.
    const trayWithCopy = (copy: object = dataCopy) =>
      response({
        ...trayContent,
        data: { ...(trayContent.data as object), ...copy },
        title: 'Change Reminder',
      });

    // Expo shows a foreground Android reminder, so its tap has all its copy.
    it.each([
      ['Android', 'the body', dataCopy],
      ['Android', 'the warned body', { ...dataCopy, body: warnedBody }],
      ['iOS', 'the body', dataCopy],
      ['iOS', 'the warned body', { ...dataCopy, body: warnedBody }],
    ])(
      'on %s shows and opens a reminder that repeats %s',
      async (platform, _name, copy) => {
        const sent = {
          ...content,
          body: copy.body,
          data: { ...payload, ...copy },
        };
        const test = harness({
          coldResponse: response(sent),
          trayTapsLackCopy: platform === 'Android',
        });
        const stop = await test.runtime.start();

        expect(test.taps).toEqual([tap]);
        await expect(
          test
            .notificationHandler()
            ?.handleNotification({ request: { content: sent } }),
        ).resolves.toMatchObject({ shouldShowBanner: true });
        stop();
      },
    );

    it('opens a tap whose only copy is in its data', async () => {
      const test = harness({
        coldResponse: response({
          body: null,
          data: { ...payload, ...dataCopy },
          title: null,
        }),
      });
      await test.runtime.start();
      expect(test.taps).toEqual([tap]);
    });

    it.each([dataCopy, { ...dataCopy, body: warnedBody }])(
      'opens an Android tray tap with a title but no body of its own: $body',
      async (copy) => {
        const test = harness({
          coldResponse: trayWithCopy(copy),
          trayTapsLackCopy: true,
        });
        await test.runtime.start();
        expect(test.taps).toEqual([tap]);
      },
    );

    it('ignores unreviewed copy and other extra data', async () => {
      const ios = harness();
      await ios.runtime.start();
      const data = { ...payload, ...dataCopy };
      ios.emitResponse(
        response({ body: null, data: { ...data, body: 'Unreviewed' } }),
      );
      ios.emitResponse(
        response({ data: { ...data, title: 'Unreviewed' }, title: null }),
      );
      ios.emitResponse(response({ body: 'Unreviewed', data }));
      ios.emitResponse(response({ data, title: 'Unreviewed' }));
      ios.emitResponse(response({ data: { ...data, extra: 'nope' } }));
      // Firebase's own keys are only expected on Android.
      ios.emitResponse(trayWithCopy());
      expect(ios.taps).toEqual([]);

      const android = harness({ trayTapsLackCopy: true });
      await android.runtime.start();
      android.emitResponse(trayWithCopy({ ...dataCopy, body: 'Unreviewed' }));
      android.emitResponse(
        response({
          ...trayContent,
          data: { ...(trayContent.data as object), ...dataCopy, title: 'No' },
        }),
      );
      // Only the body, or only the title, in the data.
      for (const copy of [{ body: dataCopy.body }, { title: dataCopy.title }]) {
        android.emitResponse(
          response({
            ...trayContent,
            data: { ...(trayContent.data as object), ...copy },
          }),
        );
      }
      // A tap with a body of its own did not come from the tray.
      android.emitResponse(response({ data: trayContent.data as object }));
      expect(android.taps).toEqual([]);
    });
  });

  it('keeps a warm response when an older cold response resolves later', async () => {
    let resolveCold!: (value: ReturnType<typeof response> | null) => void;
    const test = harness();
    test.notifications.getLastNotificationResponseAsync.mockImplementation(
      () =>
        new Promise((resolve) => {
          resolveCold = resolve;
        }),
    );
    const starting = test.runtime.start();
    test.emitResponse(
      response({
        data: { ...payload, reminderTiming: 'one-day' },
      }),
    );
    resolveCold(response());
    await starting;

    expect(test.taps).toEqual([
      expect.objectContaining({ reminderTiming: 'one-day' }),
    ]);
  });

  it('clears a tap while backgrounded and delivers a buffered response on activation', () => {
    const values: unknown[] = [];
    const visit = createChangeReminderTapVisit({
      onChange: (value) => values.push(value),
    });
    const tap = parseChangeReminderTap(payload);
    if (tap === null) throw new Error('Expected valid tap');

    visit.receive(tap);
    visit.setAppState('background');
    visit.receive(tap);
    visit.setAppState('active');

    expect(values).toEqual([tap, null, tap]);
  });

  it('delivers a response immediately when activation arrives first', () => {
    const values: unknown[] = [];
    const visit = createChangeReminderTapVisit({
      onChange: (value) => values.push(value),
    });
    const tap = parseChangeReminderTap(payload);
    if (tap === null) throw new Error('Expected valid tap');

    visit.setAppState('inactive');
    visit.setAppState('active');
    visit.receive(tap);

    expect(values).toEqual([null, tap]);
  });
});

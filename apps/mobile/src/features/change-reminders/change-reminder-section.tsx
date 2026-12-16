import {
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type ComponentType,
  type RefObject,
} from 'react';
import {
  AccessibilityInfo,
  AppState,
  Platform,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { australianEnglish as copy } from '@daylight-saviour/copy';

import type { DaylightSaviourPalette } from '../../theme';
import type { AppSleepAdapters, AppSleepPrompt } from './app-sleep-adapters';
import {
  useAppSleepGuidance,
  type AppSleepGuidance,
} from './app-sleep-guidance';
import type { ChangeReminderAdapters } from './change-reminder-adapters';
import {
  ActionButton,
  ConfirmDisableActions,
  DisableFailedActions,
  ExplainerActions,
  FailedActions,
  LoadFailedActions,
  OsBlockedActions,
  PermissionDeniedActions,
  PermissionRevokedActions,
  PreferencesFailedActions,
  RetryPendingActions,
  StartActions,
  TimingControls,
  ZoneFailedActions,
  type ActionProps,
} from './change-reminder-controls';
import {
  createChangeReminderSession,
  type ChangeReminderSessionEvent,
  type ChangeReminderSessionSnapshot,
} from './change-reminder-session';

type Kind = ChangeReminderSessionSnapshot['kind'];

// What registration and deletion say when they start.
const startAnnouncements: Partial<Record<Kind, string>> = {
  disabling: copy.changeReminders.disabling,
  saving: copy.changeReminders.saving.body,
};

// Announces registration and deletion starting, and a new outcome from
// rechecking a blocked permission on return to the app. `useFocusAfterAction`
// reads the outcome of an action. Live regions do not suit this: iOS ignores
// them, and on Android the enabled text would be read on every launch and
// return to the app, because the card restores itself.
function useProgressAnnouncements(
  kind: Kind,
  outcome: string | undefined,
  failure: boolean,
  message: RefObject<Text | null>,
) {
  const previousKind = useRef(kind);
  const recheckingBlock = useRef(false);
  useEffect(() => {
    const previous = previousKind.current;
    previousKind.current = kind;
    const start = startAnnouncements[kind];
    if (start !== undefined) {
      // Every return to the app rechecks a blocked permission, usually with no
      // change, so only a new outcome is worth saying.
      recheckingBlock.current = previous === 'os-blocked';
      if (!recheckingBlock.current) {
        AccessibilityInfo.announceForAccessibility(start);
      }
    } else if (
      startAnnouncements[previous] !== undefined &&
      outcome !== undefined &&
      recheckingBlock.current &&
      kind !== 'os-blocked'
    ) {
      if (!failure) {
        AccessibilityInfo.announceForAccessibility(outcome);
      } else if (Platform.OS === 'ios') {
        // VoiceOver may move to the retry button and cut off an announced
        // failure, as it did after an action. Focus on the message reads it
        // first. Android's alert region reads it already.
        // React Native passes this render to iOS only after this task, so a
        // focus event sent sooner finds no view. The next task runs after it.
        const timer = setTimeout(() => {
          if (message.current !== null) {
            AccessibilityInfo.sendAccessibilityEvent(message.current, 'focus');
          }
        }, 0);
        return () => clearTimeout(timer);
      }
    }
  }, [kind, outcome, failure, message]);
}

// An action in the card unmounts the control the screen reader was on. TalkBack
// then moved to the report's status line and VoiceOver to the top of the
// screen, and neither read the card's new state. So once the card settles
// after an action in it, focus moves to its heading, or to its message when it
// has none. The enabled card's message names the timings that are on, so it
// takes focus there. So does an error's message, but only on iOS: Android
// already reads it as an alert. Restores and rechecks are not actions, so they
// never move focus here. Returns the ref for the card's heading.
function useFocusAfterAction(
  kind: Kind,
  tone: Card['tone'],
  actedRef: RefObject<boolean>,
  message: RefObject<Text | null>,
) {
  const heading = useRef<Text>(null);
  useEffect(() => {
    if (!actedRef.current || tone === 'busy') return;
    actedRef.current = false;
    if (tone === 'error' && Platform.OS !== 'ios') return;
    // Sent during this effect, the event reached a view Android had created
    // but not yet put on screen, and Android dropped it. The next task runs
    // after React Native has passed this render to the platform.
    const timer = setTimeout(() => {
      const target =
        kind === 'enabled' || tone === 'error'
          ? message.current
          : (heading.current ?? message.current);
      if (target !== null) {
        AccessibilityInfo.sendAccessibilityEvent(target, 'focus');
      }
    }, 0);
    return () => clearTimeout(timer);
  }, [kind, tone, actedRef, message]);
  return heading;
}

function useChangeReminderSession(
  adapters: ChangeReminderAdapters,
  homeTimeZone: string,
  onPermissionDialog: (() => void) | undefined,
) {
  const session = useMemo(
    () =>
      createChangeReminderSession({
        adapters,
        homeTimeZone,
        onPermissionDialog,
      }),
    [adapters, homeTimeZone, onPermissionDialog],
  );
  const snapshot = useSyncExternalStore(
    session.subscribe,
    session.getSnapshot,
    session.getSnapshot,
  );

  useEffect(() => session.start(), [session]);
  useEffect(() => {
    const subscription = AppState.addEventListener('change', (nextState) => {
      if (nextState === 'active') session.dispatch({ type: 'foreground' });
    });
    return () => subscription.remove();
  }, [session]);
  useEffect(() => {
    if (snapshot.kind !== 'enabled') return;
    return adapters.startTokenRefresh(homeTimeZone, (result) => {
      session.dispatch({ result, type: 'token-refresh' });
    });
  }, [adapters, homeTimeZone, session, snapshot.kind]);

  return { dispatch: session.dispatch, snapshot };
}

function useTestInstallationId(
  adapters: ChangeReminderAdapters,
  snapshot: ChangeReminderSessionSnapshot,
  testBuild: boolean,
) {
  const [installationId, setInstallationId] = useState<string | null>(null);

  useEffect(() => {
    if (
      !testBuild ||
      snapshot.kind !== 'enabled' ||
      adapters.readInstallationId === undefined
    )
      return;
    let active = true;
    void adapters
      .readInstallationId()
      .then((value) => {
        if (active) setInstallationId(value);
      })
      .catch(() => {
        if (active) setInstallationId(null);
      });
    return () => {
      active = false;
    };
  }, [adapters, snapshot, testBuild]);

  return installationId;
}

const reminders = copy.changeReminders;

interface Card {
  readonly Actions?: ComponentType<ActionProps>;
  readonly content: { readonly body: string; readonly heading?: string };
  // `busy` states wait on something; `error` states are read out as alerts.
  readonly tone: 'busy' | 'error' | 'plain';
}

// What each state says. `enabled` is left out because its message names the
// timings that are on.
const cards: Record<Exclude<Kind, 'enabled'>, Card> = {
  'confirm-disable': {
    Actions: ConfirmDisableActions,
    content: reminders.disableConfirmation,
    tone: 'plain',
  },
  'disable-failed': {
    Actions: DisableFailedActions,
    content: reminders.disableFailed,
    tone: 'error',
  },
  disabled: {
    Actions: StartActions,
    content: reminders.disabled,
    tone: 'plain',
  },
  disabling: { content: { body: reminders.disabling }, tone: 'busy' },
  explainer: {
    Actions: ExplainerActions,
    content: reminders.explainer,
    tone: 'plain',
  },
  failed: { Actions: FailedActions, content: reminders.failed, tone: 'error' },
  'load-failed': {
    Actions: LoadFailedActions,
    content: reminders.loadFailed,
    tone: 'error',
  },
  loading: { content: { body: reminders.loading }, tone: 'busy' },
  'os-blocked': {
    Actions: OsBlockedActions,
    content: reminders.osBlocked,
    tone: 'error',
  },
  'permission-denied': {
    Actions: PermissionDeniedActions,
    content: reminders.permissionDenied,
    tone: 'error',
  },
  'permission-revoked': {
    Actions: PermissionRevokedActions,
    content: reminders.permissionRevoked,
    tone: 'error',
  },
  'preferences-failed': {
    Actions: PreferencesFailedActions,
    content: reminders.preferencesFailed,
    tone: 'error',
  },
  'retry-pending': {
    Actions: RetryPendingActions,
    content: reminders.retryPending,
    tone: 'error',
  },
  saving: { content: reminders.saving, tone: 'busy' },
  'saving-preferences': {
    content: { body: reminders.savingPreferences },
    tone: 'busy',
  },
  'saving-zone': { content: { body: reminders.savingZone }, tone: 'busy' },
  unavailable: { content: reminders.webUnavailable, tone: 'plain' },
  untouched: {
    Actions: StartActions,
    content: reminders.untouched,
    tone: 'plain',
  },
  'zone-failed': {
    Actions: ZoneFailedActions,
    content: reminders.zoneFailed,
    tone: 'error',
  },
  'zone-mismatch': { content: reminders.zoneMismatch, tone: 'error' },
};

// Retrying at once after the service throttled a request is refused again,
// so these say how long to wait instead.
const throttledBodies = {
  'disable-failed': reminders.disableFailed.throttledBody,
  failed: reminders.failed.throttledBody,
};

function cardOf(snapshot: ChangeReminderSessionSnapshot): Card {
  if (snapshot.kind === 'enabled') {
    return {
      content: {
        body: reminders.enabled.body(snapshot.preferences),
        heading: reminders.enabled.heading,
      },
      tone: 'plain',
    };
  }
  const card = cards[snapshot.kind];
  return 'throttled' in snapshot
    ? {
        ...card,
        content: { ...card.content, body: throttledBodies[snapshot.kind] },
      }
    : card;
}

function CardMessage({
  card: { content, tone },
  headingRef,
  messageRef,
  palette,
}: {
  readonly card: Card;
  readonly headingRef: RefObject<Text | null>;
  readonly messageRef: RefObject<Text | null>;
  readonly palette: DaylightSaviourPalette;
}) {
  return (
    <>
      {'heading' in content ? (
        <Text
          ref={headingRef}
          style={[styles.metadata, { color: palette.secondaryInk }]}
        >
          {content.heading}
        </Text>
      ) : null}
      {tone === 'busy' ? (
        /*
          Text, not a spinner: nothing in this design loops, so reduced
          motion keeps the same meaning. The label keeps Android from
          reading only "busy". The key stops the message that follows
          reusing this view, because Android keeps a reused view's busy
          state and would read "busy" for that message.
        */
        <Text
          accessibilityLabel={content.body}
          accessibilityLiveRegion="none"
          accessibilityState={{ busy: true }}
          key="pending"
          style={[styles.body, { color: palette.ink }]}
        >
          {content.body}
        </Text>
      ) : (
        <Text
          accessibilityLiveRegion={tone === 'error' ? 'assertive' : 'none'}
          accessibilityRole={tone === 'error' ? 'alert' : undefined}
          ref={messageRef}
          style={[styles.body, { color: palette.ink }]}
        >
          {content.body}
        </Text>
      )}
    </>
  );
}

function appSleepCopy(prompt: AppSleepPrompt, guidance: AppSleepGuidance) {
  return prompt === 'android-pause'
    ? {
        body: reminders.androidPause.body(guidance),
        heading: reminders.androidPause.heading,
        line: reminders.androidPause.line(guidance),
        open: reminders.androidPause.open,
        openHint: reminders.accessibility.openAppSettingsHint,
      }
    : {
        ...reminders.samsungSleep,
        openHint: reminders.accessibility.openNeverSleepingAppsHint,
      };
}

function AppSleepPromptMessage({
  guidance,
  onNotNow,
  palette,
  prompt,
}: {
  readonly guidance: AppSleepGuidance;
  readonly onNotNow: (prompt: AppSleepPrompt) => void;
  readonly palette: DaylightSaviourPalette;
  readonly prompt: AppSleepPrompt;
}) {
  const { answer, openSetting } = guidance;
  const content = appSleepCopy(prompt, guidance);
  return (
    <>
      <Text style={[styles.metadata, { color: palette.secondaryInk }]}>
        {content.heading}
      </Text>
      <Text style={[styles.body, { color: palette.ink }]}>{content.body}</Text>
      <View style={styles.actions}>
        <ActionButton
          hint={content.openHint}
          label={content.open}
          onPress={() => {
            answer(prompt);
            openSetting(prompt);
          }}
          palette={palette}
          primary
        />
        <ActionButton
          label={reminders.appSleepNotNow}
          onPress={() => {
            answer(prompt);
            onNotNow(prompt);
          }}
          palette={palette}
        />
      </View>
    </>
  );
}

// Explains, once, a setting that can stop reminders arriving, then keeps a
// one-line reminder of it in the card. Lines come first, so the Android line
// stays above a waiting Samsung prompt.
function AppSleepMessages({
  guidance,
  palette,
}: {
  readonly guidance: AppSleepGuidance;
  readonly palette: DaylightSaviourPalette;
}) {
  // "Not now" unmounts the button TalkBack was on, and TalkBack then moved to
  // the line's own button, skipping the line. So focus moves to the line.
  // "Open …" is left alone: TalkBack restores its own focus once the
  // user is back from Settings, replacing any focus the app sends before then.
  const [declined, setDeclined] = useState<AppSleepPrompt>();
  const declinedLine = useRef<Text>(null);
  useEffect(() => {
    if (declined === undefined) return;
    // As in `useFocusAfterAction`: Android drops a focus event sent before
    // React Native has passed this render to it. The next task runs after.
    const timer = setTimeout(() => {
      if (declinedLine.current !== null) {
        AccessibilityInfo.sendAccessibilityEvent(declinedLine.current, 'focus');
      }
    }, 0);
    return () => clearTimeout(timer);
  }, [declined]);
  return (
    <>
      {guidance.lines.map((line) => {
        const content = appSleepCopy(line, guidance);
        return (
          <View key={line} style={styles.line}>
            <Text
              ref={line === declined ? declinedLine : undefined}
              style={[styles.body, { color: palette.ink }]}
            >
              {content.line}
            </Text>
            <ActionButton
              hint={content.openHint}
              label={content.open}
              onPress={() => guidance.openSetting(line)}
              palette={palette}
            />
          </View>
        );
      })}
      {guidance.prompt === undefined ? null : (
        <AppSleepPromptMessage
          guidance={guidance}
          onNotNow={setDeclined}
          palette={palette}
          prompt={guidance.prompt}
        />
      )}
    </>
  );
}

export default function ChangeReminderSection({
  adapters,
  appSleepAdapters = null,
  homeTimeZone,
  onPermissionDialog,
  onSnapshotChange,
  palette,
  testBuild = false,
  verifiedNoEvent = false,
}: {
  readonly adapters: ChangeReminderAdapters;
  readonly appSleepAdapters?: AppSleepAdapters | null;
  readonly homeTimeZone: string;
  // Keep it stable: a new one starts a new session, losing an enable in
  // progress.
  readonly onPermissionDialog?: (() => void) | undefined;
  readonly onSnapshotChange?: (snapshot: ChangeReminderSessionSnapshot) => void;
  readonly palette: DaylightSaviourPalette;
  readonly testBuild?: boolean;
  readonly verifiedNoEvent?: boolean;
}) {
  const { dispatch, snapshot } = useChangeReminderSession(
    adapters,
    homeTimeZone,
    onPermissionDialog,
  );
  const installationId = useTestInstallationId(adapters, snapshot, testBuild);
  useEffect(() => onSnapshotChange?.(snapshot), [onSnapshotChange, snapshot]);
  const appSleep = useAppSleepGuidance(appSleepAdapters);

  const card = cardOf(snapshot);
  const Actions = card.Actions;
  // Every action changes the card, which clears this. One the session ignored
  // would leave it set, and the next restore or recheck would take focus.
  const actedRef = useRef(false);
  const dispatchAction = (event: ChangeReminderSessionEvent) => {
    actedRef.current = true;
    dispatch(event);
  };
  // Owned here rather than returned by `useProgressAnnouncements`, so a
  // mutation test that empties that hook still leaves `useFocusAfterAction` a
  // ref. Otherwise its timer threw outside any failing test (PUB-330).
  const message = useRef<Text>(null);
  useProgressAnnouncements(
    snapshot.kind,
    card.tone === 'busy' ? undefined : card.content.body,
    card.tone === 'error',
    message,
  );
  const heading = useFocusAfterAction(
    snapshot.kind,
    card.tone,
    actedRef,
    message,
  );

  return (
    <View style={[styles.card, { borderColor: palette.rule }]}>
      <Text
        accessibilityRole="header"
        style={[styles.metadata, { color: palette.secondaryInk }]}
      >
        {copy.changeReminders.heading}
      </Text>
      <CardMessage
        card={card}
        headingRef={heading}
        messageRef={message}
        palette={palette}
      />
      {snapshot.kind === 'enabled' && verifiedNoEvent ? (
        <Text style={[styles.body, { color: palette.ink }]}>
          {copy.changeReminders.noEvent}
        </Text>
      ) : null}
      {snapshot.kind === 'enabled' ||
      snapshot.kind === 'preferences-failed' ||
      snapshot.kind === 'disable-failed' ? (
        <TimingControls
          disabled={snapshot.kind !== 'enabled'}
          onChange={(preferences) =>
            dispatchAction({ type: 'change-preferences', preferences })
          }
          palette={palette}
          preferences={snapshot.preferences}
        />
      ) : null}
      {snapshot.kind === 'enabled' && appSleep !== null ? (
        <AppSleepMessages guidance={appSleep} palette={palette} />
      ) : null}
      {Actions === undefined ? null : (
        <Actions
          adapters={adapters}
          dispatch={dispatchAction}
          kind={snapshot.kind}
          palette={palette}
        />
      )}
      {testBuild && snapshot.kind === 'enabled' && installationId !== null ? (
        <Text
          selectable
          style={[styles.metadata, { color: palette.secondaryInk }]}
        >
          Test installation ID: {installationId}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  body: { fontSize: 17, lineHeight: 25 },
  card: { borderTopWidth: StyleSheet.hairlineWidth, gap: 12, paddingTop: 16 },
  line: { gap: 8 },
  metadata: {
    fontSize: 12,
    fontWeight: '800',
    lineHeight: 18,
  },
});

import {
  type RefObject,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react';
import {
  AppState,
  KeyboardAvoidingView,
  Pressable,
  SectionList,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  useColorScheme,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  australianEnglish as copy,
  type HomeTimeZoneErrorCode,
  type HomeTimeZoneNoticeCode,
} from '@daylight-saviour/copy';
import {
  australianZoneGroups,
  searchAustralianZones,
  type AustralianZone,
} from '@daylight-saviour/domain';

import StatusScreen from '../status/status-screen';
import {
  daylightSaviourPalettes,
  displayTextMaxScale,
  type DaylightSaviourPalette,
} from '../../theme';
import type { HomeTimeZoneAdapters } from './home-time-zone-adapters';
import { createHomeTimeZoneSession } from './home-time-zone-session';
import { searchScrollOffset } from './search-scroll-offset';
import type { ReviewedNotificationTap } from '../change-reminders/change-reminder-notification-runtime';

interface HomeTimeZoneScreenProps {
  readonly adapters: HomeTimeZoneAdapters;
  readonly now?: Date;
  readonly notificationTap?: ReviewedNotificationTap | null;
}

interface ChooserProps {
  readonly notice: HomeTimeZoneNoticeCode | null;
  readonly onCancel?: (() => void) | undefined;
  readonly onSelect: (zoneId: string) => void;
  readonly palette: DaylightSaviourPalette;
  readonly saveError: HomeTimeZoneErrorCode | null;
  readonly saving: boolean;
}

function ZoneChooser({
  notice,
  onCancel,
  onSelect,
  palette,
  saveError,
  saving,
}: ChooserProps) {
  const [query, setQuery] = useState('');
  const sections = useMemo(() => {
    const matches = searchAustralianZones(query);
    return australianZoneGroups
      .map((group) => ({
        data: matches.filter((zone) => zone.group === group.id),
        title: copy.homeTimeZone.chooser.groupHeading(group.id),
      }))
      .filter((section) => section.data.length > 0);
  }, [query]);
  const listRef = useRef<SectionList<AustralianZone, { title: string }>>(null);
  const listContentRef = useRef<View>(null);
  const searchRef = useRef<TextInput>(null);
  const firstMatchRef = useRef<View>(null);
  const scrollOffset = useRef(0);
  const viewportHeight = useRef(0);
  const contentHeight = useRef(0);
  const awaitingContentSize = useRef(false);

  // At large text sizes the field sits low on the screen, so the keyboard
  // would cover it and the matches below it (#296). Runs when the keyboard
  // opens or the matches change. It reads only refs, so it never changes.
  const keepSearchInView = useCallback(() => {
    const content = listContentRef.current;
    const field = searchRef.current;
    if (content === null || field === null || !field.isFocused()) {
      return;
    }
    const lastShown = firstMatchRef.current ?? field;
    field.measureLayout(content, (_fieldX, fieldTop) => {
      lastShown.measureLayout(content, (_x, top, _width, height) => {
        listRef.current?.getScrollResponder()?.scrollTo({
          animated: false,
          y: searchScrollOffset({
            current: scrollOffset.current,
            fieldTop,
            matchBottom: top + height,
            viewportHeight: viewportHeight.current,
          }),
        });
      });
    });
  }, []);

  // After the matches change, scroll once they are laid out. When the
  // content height changes, the native scroll view still has the old height
  // and would cut the scroll short; onContentSizeChange arrives after it has
  // the new one. Otherwise, as after a trailing space, scroll now and leave
  // nothing pending.
  useLayoutEffect(() => {
    listContentRef.current?.measure((_x, _y, _width, height) => {
      // The two reports of one height can differ in the fourth decimal.
      awaitingContentSize.current =
        Math.abs(height - contentHeight.current) > 0.5;
      if (!awaitingContentSize.current) {
        keepSearchInView();
      }
    });
  }, [keepSearchInView, sections]);

  return (
    <SafeAreaView
      edges={['top', 'right', 'bottom', 'left']}
      style={[styles.safeArea, { backgroundColor: palette.background }]}
    >
      <KeyboardAvoidingView behavior="padding" style={styles.safeArea}>
        {/* Measures the list's visible height. The list's own onLayout also
            reports its empty-result text, and a closing keyboard must not
            pull the list back to the field. */}
        <View
          onLayout={(event) => {
            const { height } = event.nativeEvent.layout;
            const keyboardOpened = height < viewportHeight.current;
            viewportHeight.current = height;
            if (keyboardOpened) {
              keepSearchInView();
            }
          }}
          style={styles.safeArea}
        >
          <SectionList
            // React Native's types predate React 19's nullable RefObject.
            innerViewRef={listContentRef as RefObject<View>}
            onContentSizeChange={(_width, height) => {
              contentHeight.current = height;
              if (awaitingContentSize.current) {
                awaitingContentSize.current = false;
                keepSearchInView();
              }
            }}
            onScroll={(event) => {
              scrollOffset.current = event.nativeEvent.contentOffset.y;
            }}
            ref={listRef}
            ListHeaderComponent={
              <View style={styles.chooserHeader}>
                {onCancel === undefined ? null : (
                  <Pressable
                    accessibilityHint={
                      copy.homeTimeZone.accessibility.cancelHint
                    }
                    accessibilityLabel={
                      copy.homeTimeZone.accessibility.cancelLabel
                    }
                    accessibilityRole="button"
                    disabled={saving}
                    onPress={onCancel}
                    style={styles.cancelButton}
                  >
                    <Text style={[styles.buttonText, { color: palette.ink }]}>
                      {copy.homeTimeZone.chooser.cancelButton}
                    </Text>
                  </Pressable>
                )}
                <Text
                  accessibilityRole="header"
                  maxFontSizeMultiplier={displayTextMaxScale(
                    styles.title.fontSize,
                  )}
                  style={[styles.title, { color: palette.ink }]}
                >
                  {copy.homeTimeZone.chooser.heading}
                </Text>
                <Text style={[styles.body, { color: palette.secondaryInk }]}>
                  {copy.homeTimeZone.chooser.introduction}
                </Text>
                {notice === null ? null : (
                  <Text
                    accessibilityRole="alert"
                    style={[styles.body, { color: palette.ink }]}
                  >
                    {copy.homeTimeZone.notice(notice)}
                  </Text>
                )}
                {saveError === null ? null : (
                  <Text
                    accessibilityRole="alert"
                    style={[styles.body, { color: palette.ink }]}
                  >
                    {copy.homeTimeZone.errorMessage(saveError)}
                  </Text>
                )}
                <TextInput
                  accessibilityLabel={
                    copy.homeTimeZone.accessibility.searchLabel
                  }
                  autoCapitalize="none"
                  onChangeText={setQuery}
                  placeholder={copy.homeTimeZone.chooser.searchPlaceholder}
                  placeholderTextColor={palette.secondaryInk}
                  ref={searchRef}
                  style={[
                    styles.search,
                    {
                      borderColor: palette.controlBoundary,
                      color: palette.ink,
                      backgroundColor: palette.surface,
                    },
                  ]}
                  value={query}
                />
              </View>
            }
            contentContainerStyle={styles.listContent}
            keyboardShouldPersistTaps="handled"
            ListEmptyComponent={
              <Text style={[styles.body, { color: palette.ink }]}>
                {copy.homeTimeZone.chooser.emptyResult}
              </Text>
            }
            renderItem={({ index, item, section }) => (
              <Pressable
                accessibilityHint={
                  copy.homeTimeZone.accessibility.zoneOptionHint
                }
                accessibilityLabel={copy.homeTimeZone.accessibility.zoneOption({
                  friendlyLabel: item.friendlyLabel,
                  zoneId: item.id,
                })}
                accessibilityRole="button"
                disabled={saving}
                onPress={() => onSelect(item.id)}
                ref={
                  index === 0 && section === sections[0] ? firstMatchRef : null
                }
                style={[styles.zoneRow, { backgroundColor: palette.surface }]}
              >
                <Text
                  maxFontSizeMultiplier={displayTextMaxScale(
                    styles.zoneLabel.fontSize,
                  )}
                  style={[styles.zoneLabel, { color: palette.ink }]}
                >
                  {item.friendlyLabel}
                </Text>
                <Text
                  style={[styles.identifier, { color: palette.secondaryInk }]}
                >
                  {item.id}
                </Text>
              </Pressable>
            )}
            renderSectionHeader={({ section: { title } }) => (
              <Text
                accessibilityRole="header"
                maxFontSizeMultiplier={displayTextMaxScale(
                  styles.sectionHeading.fontSize,
                )}
                style={[
                  styles.sectionHeading,
                  { color: palette.ink, backgroundColor: palette.background },
                ]}
              >
                {title}
              </Text>
            )}
            sections={sections}
            stickySectionHeadersEnabled
          />
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

// iOS also reports `inactive` for system alerts and the notification centre.
// Becoming active again from there is not a new opening of the app, so only
// a return from the background counts. Android reports `background` whenever
// the activity pauses, including for its permission dialog; the session skips
// the opening for that return.
function onReturnFromBackground(onReturn: () => void) {
  let wasBackgrounded = false;
  return AppState.addEventListener('change', (nextState) => {
    if (nextState === 'background') {
      wasBackgrounded = true;
    } else if (nextState === 'active' && wasBackgrounded) {
      wasBackgrounded = false;
      onReturn();
    }
  });
}

export default function HomeTimeZoneScreen({
  adapters,
  now,
  notificationTap = null,
}: HomeTimeZoneScreenProps) {
  const appearance = useColorScheme() === 'dark' ? 'dark' : 'light';
  const palette = daylightSaviourPalettes[appearance];
  const session = useMemo(
    () =>
      createHomeTimeZoneSession(
        now === undefined ? { adapters } : { adapters, now: () => now },
      ),
    [adapters, now],
  );
  const snapshot = useSyncExternalStore(
    session.subscribe,
    session.getSnapshot,
    session.getSnapshot,
  );

  // Stable, because the reminder section restarts its session for a new one.
  const onPermissionDialog = useCallback(
    () => session.dispatch({ type: 'permission-dialog' }),
    [session],
  );

  useEffect(() => {
    const stop = session.start();
    const appStateSubscription = onReturnFromBackground(() =>
      session.dispatch({ type: 'foreground' }),
    );
    return () => {
      appStateSubscription.remove();
      stop();
    };
  }, [session]);

  if (snapshot.kind === 'ready') {
    return (
      <StatusScreen
        dataPackSnapshot={snapshot.dataPackSnapshot}
        key={snapshot.zoneId}
        now={now}
        notificationTap={notificationTap}
        onAcknowledgeAftermath={(eventAt) =>
          session.dispatch({ eventAt, type: 'acknowledge-aftermath' })
        }
        onChooseZone={() => session.dispatch({ type: 'choose-zone' })}
        onPermissionDialog={onPermissionDialog}
        onRetryDataPack={() => session.dispatch({ type: 'manual-refresh' })}
        openingAcknowledgedEventAt={snapshot.openingAcknowledgedEventAt}
        secondaryCopyOpening={snapshot.secondaryCopyOpening}
        uses24hourClock={snapshot.uses24hourClock}
        zoneId={snapshot.zoneId}
      />
    );
  }

  if (snapshot.kind === 'choose') {
    return (
      <ZoneChooser
        notice={snapshot.notice}
        onCancel={
          !snapshot.canCancel
            ? undefined
            : () => session.dispatch({ type: 'cancel-selection' })
        }
        onSelect={(zoneId) => session.dispatch({ type: 'select-zone', zoneId })}
        palette={palette}
        saveError={snapshot.saveError}
        saving={snapshot.saving}
      />
    );
  }

  if (snapshot.kind === 'confirm') {
    return (
      <SafeAreaView
        edges={['top', 'right', 'bottom', 'left']}
        style={[styles.safeArea, { backgroundColor: palette.background }]}
      >
        <ScrollView contentContainerStyle={styles.confirmation}>
          <Text style={[styles.metadata, { color: palette.secondaryInk }]}>
            {copy.homeTimeZone.confirmation.heading}
          </Text>
          <Text
            accessibilityRole="header"
            maxFontSizeMultiplier={displayTextMaxScale(styles.title.fontSize)}
            style={[styles.title, { color: palette.ink }]}
          >
            {snapshot.friendlyZoneLabel}
          </Text>
          <Text style={[styles.identifier, { color: palette.secondaryInk }]}>
            {snapshot.zoneId}
          </Text>
          {snapshot.currentTime === null ? null : (
            <Text
              accessibilityLabel={copy.homeTimeZone.accessibility.currentTime({
                abbreviation: snapshot.currentTime.abbreviation,
                clock: snapshot.currentTime.clock,
              })}
              maxFontSizeMultiplier={displayTextMaxScale(
                styles.suggestedTime.fontSize,
              )}
              style={[styles.suggestedTime, { color: palette.ink }]}
            >
              {snapshot.currentTime.clock} {snapshot.currentTime.abbreviation}
            </Text>
          )}
          <Text style={[styles.body, { color: palette.ink }]}>
            {copy.homeTimeZone.confirmation.explanation}
          </Text>
          {snapshot.saveError === null ? null : (
            <Text
              accessibilityRole="alert"
              style={[styles.body, { color: palette.ink }]}
            >
              {copy.homeTimeZone.errorMessage(snapshot.saveError)}
            </Text>
          )}
          <Pressable
            accessibilityRole="button"
            disabled={snapshot.saving}
            onPress={() =>
              session.dispatch({
                type: 'select-zone',
                zoneId: snapshot.zoneId,
              })
            }
            style={[
              styles.primaryButton,
              { backgroundColor: palette.actionFill },
            ]}
          >
            <Text
              style={[
                styles.primaryButtonText,
                { color: palette.onActionFill },
              ]}
            >
              {copy.homeTimeZone.confirmation.useSuggestedButton}
            </Text>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            disabled={snapshot.saving}
            onPress={() => session.dispatch({ type: 'choose-zone' })}
            style={[
              styles.secondaryButton,
              { borderColor: palette.controlBoundary },
            ]}
          >
            <Text style={[styles.buttonText, { color: palette.ink }]}>
              {copy.homeTimeZone.confirmation.chooseAnotherButton}
            </Text>
          </Pressable>
        </ScrollView>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView
      edges={['top', 'right', 'bottom', 'left']}
      style={[styles.safeArea, { backgroundColor: palette.background }]}
    >
      <ScrollView contentContainerStyle={styles.confirmation}>
        <Text
          accessibilityRole={
            snapshot.kind === 'load-error' ? 'alert' : undefined
          }
          style={[styles.body, { color: palette.ink }]}
        >
          {snapshot.kind === 'load-error'
            ? copy.homeTimeZone.errorMessage('load-failed')
            : copy.homeTimeZone.loading.message}
        </Text>
        {snapshot.kind === 'load-error' ? (
          <Pressable
            accessibilityRole="button"
            onPress={() => session.dispatch({ type: 'retry-load' })}
            style={[
              styles.secondaryButton,
              { borderColor: palette.controlBoundary },
            ]}
          >
            <Text style={[styles.buttonText, { color: palette.ink }]}>
              {copy.homeTimeZone.loading.retryButton}
            </Text>
          </Pressable>
        ) : null}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  body: { fontSize: 17, lineHeight: 25 },
  buttonText: { fontSize: 17, fontWeight: '700' },
  cancelButton: { alignSelf: 'flex-start', minHeight: 44, paddingVertical: 10 },
  chooserHeader: { gap: 12, paddingHorizontal: 24, paddingTop: 24 },
  confirmation: { flexGrow: 1, gap: 20, justifyContent: 'center', padding: 24 },
  identifier: { fontSize: 14 },
  listContent: { padding: 24 },
  metadata: { fontSize: 12, fontWeight: '700' },
  primaryButton: { alignItems: 'center', minHeight: 52, padding: 16 },
  primaryButtonText: { fontSize: 17, fontWeight: '800' },
  safeArea: { flex: 1 },
  search: { borderWidth: 1, fontSize: 17, minHeight: 52, padding: 14 },
  secondaryButton: {
    alignItems: 'center',
    borderWidth: 1,
    minHeight: 52,
    padding: 16,
  },
  sectionHeading: { fontSize: 20, fontWeight: '800', paddingVertical: 12 },
  suggestedTime: { fontSize: 42, fontWeight: '800' },
  title: { fontSize: 36, fontWeight: '800', lineHeight: 42 },
  zoneLabel: { fontSize: 18, fontWeight: '700' },
  zoneRow: { gap: 6, marginBottom: 12, minHeight: 64, padding: 16 },
});

import { Fragment, useState, type ReactNode } from 'react';
import {
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { nativeApplicationVersion, nativeBuildVersion } from 'expo-application';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { australianEnglish as copy } from '@daylight-saviour/copy';

import { displayTextMaxScale, type DaylightSaviourPalette } from '../../theme';
import SettingsSupport from './settings-support';
import type { SupportFacts } from './support-diagnostic';

export interface SettingsSheetFacts extends SupportFacts {
  readonly friendlyZoneLabel: string;
}

interface SettingsSheetProps {
  readonly dataFreshness: ReactNode;
  readonly facts: SettingsSheetFacts;
  readonly palette: DaylightSaviourPalette;
  readonly reducedMotion: boolean | null;
}

export default function SettingsSheet({
  dataFreshness,
  facts,
  palette,
  reducedMotion,
}: SettingsSheetProps) {
  const [open, setOpen] = useState(false);

  return (
    <Fragment>
      <Pressable
        accessibilityHint={copy.settings.accessibility.openHint}
        accessibilityLabel={copy.settings.accessibility.openLabel}
        accessibilityRole="button"
        onPress={() => setOpen(true)}
        style={({ pressed }) => [
          styles.settingsButton,
          {
            borderColor: palette.controlBoundary,
            backgroundColor: palette.background,
            opacity: pressed ? 0.72 : 1,
          },
        ]}
      >
        <Text style={[styles.settingsButtonText, { color: palette.ink }]}>
          {copy.settings.openButton}
        </Text>
      </Pressable>

      <Modal
        animationType={reducedMotion === false ? 'fade' : 'none'}
        onRequestClose={() => setOpen(false)}
        transparent
        visible={open}
      >
        {/*
          On iOS the modal's views are outside the app's provider, and without
          one a safe-area view keeps the zero insets it read before layout.
        */}
        <SafeAreaProvider>
          <SafeAreaView
            edges={['top', 'right', 'bottom', 'left']}
            style={styles.modalSafeArea}
            testID="settings-modal-safe-area"
          >
            <View style={styles.modalBackdrop}>
              <View
                accessibilityViewIsModal
                style={[styles.sheet, { backgroundColor: palette.surface }]}
              >
                <ScrollView contentContainerStyle={styles.settingsSheet}>
                  <Text
                    accessibilityRole="header"
                    maxFontSizeMultiplier={displayTextMaxScale(
                      styles.heading.fontSize,
                    )}
                    style={[styles.heading, { color: palette.ink }]}
                  >
                    {copy.settings.heading}
                  </Text>
                  <Text style={[styles.body, { color: palette.ink }]}>
                    {copy.settings.homeTimeZone(facts.friendlyZoneLabel)}
                  </Text>
                  {nativeApplicationVersion && nativeBuildVersion ? (
                    <Text style={[styles.body, { color: palette.ink }]}>
                      {copy.settings.appVersion(
                        nativeApplicationVersion,
                        nativeBuildVersion,
                      )}
                    </Text>
                  ) : null}
                  {dataFreshness}
                  <SettingsSupport facts={facts} palette={palette} />
                </ScrollView>
                <View style={[styles.footer, { borderTopColor: palette.rule }]}>
                  <Pressable
                    accessibilityRole="button"
                    onPress={() => setOpen(false)}
                    style={[
                      styles.closeButton,
                      { backgroundColor: palette.actionFill },
                    ]}
                  >
                    <Text
                      style={[
                        styles.closeButtonText,
                        { color: palette.onActionFill },
                      ]}
                    >
                      {copy.settings.closeButton}
                    </Text>
                  </Pressable>
                </View>
              </View>
            </View>
          </SafeAreaView>
        </SafeAreaProvider>
      </Modal>
    </Fragment>
  );
}

const styles = StyleSheet.create({
  body: {
    fontSize: 17,
    lineHeight: 25,
  },
  closeButton: {
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 48,
    paddingHorizontal: 20,
  },
  closeButtonText: {
    fontSize: 17,
    fontWeight: '800',
  },
  heading: {
    fontSize: 30,
    fontWeight: '700',
    lineHeight: 37,
  },
  modalBackdrop: {
    backgroundColor: 'rgba(8, 20, 38, 0.72)',
    flex: 1,
    justifyContent: 'flex-end',
    padding: 16,
  },
  modalSafeArea: {
    flex: 1,
  },
  settingsButton: {
    alignItems: 'center',
    borderWidth: StyleSheet.hairlineWidth,
    justifyContent: 'center',
    minHeight: 48,
    minWidth: 72,
    paddingHorizontal: 10,
    position: 'absolute',
    right: 24,
    top: 12,
  },
  settingsButtonText: {
    fontSize: 11,
    fontWeight: '900',
  },
  settingsSheet: {
    flexGrow: 1,
    gap: 16,
    padding: 24,
  },
  sheet: { maxHeight: '100%' },
  footer: {
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 24,
    paddingVertical: 12,
  },
});

import { useState } from 'react';
import { Linking, Pressable, StyleSheet, Text, View } from 'react-native';
import { setStringAsync } from 'expo-clipboard';
import { australianEnglish } from '@daylight-saviour/copy';
import { displayTextMaxScale, type DaylightSaviourPalette } from '../../theme';

import { supportDiagnostic, type SupportFacts } from './support-diagnostic';
import links from './support-links.json';

const copy = australianEnglish.settings;
const destinations = Object.keys(links) as (keyof typeof links)[];

export default function SettingsSupport({
  facts,
  palette,
}: {
  readonly facts: SupportFacts;
  readonly palette: DaylightSaviourPalette;
}) {
  const [failedLink, setFailedLink] = useState<string | null>(null);
  const [result, setResult] = useState<string | null>(null);
  const ink = { color: palette.ink };

  async function open(url: string) {
    setFailedLink(null);
    try {
      const request: Promise<unknown> = Linking.openURL(url);
      await request;
    } catch {
      setFailedLink(url);
    }
  }

  async function copySummary() {
    setResult(null);
    const summary = await supportDiagnostic(facts);
    try {
      if (await setStringAsync(summary)) {
        setResult(copy.copied);
        return;
      }
    } catch {
      // The system or browser may deny access to the clipboard.
    }
    setResult(`${copy.copyFailed}\n\n${summary}`);
  }

  return (
    <View>
      <Text
        accessibilityRole="header"
        maxFontSizeMultiplier={displayTextMaxScale(styles.heading.fontSize)}
        style={[styles.heading, ink]}
      >
        {copy.helpHeading}
      </Text>
      {destinations.map((key) => (
        <View
          key={key}
          style={{
            borderBottomWidth: StyleSheet.hairlineWidth,
            borderColor: palette.rule,
          }}
        >
          <Pressable
            accessibilityRole="link"
            accessibilityLabel={copy.links[key]}
            accessibilityHint={copy.accessibility.external}
            onPress={() => void open(links[key])}
            style={({ pressed }) => [
              styles.row,
              { opacity: pressed ? 0.65 : 1 },
            ]}
          >
            <Text style={[styles.label, ink]}>{copy.links[key]}</Text>
            <Text
              aria-hidden
              style={[styles.arrow, { color: palette.secondaryInk }]}
            >
              ↗
            </Text>
          </Pressable>
          {failedLink === links[key] ? (
            <Text
              accessibilityRole="alert"
              selectable
              style={[styles.note, ink]}
            >
              {copy.linkFailed}
              {'\n'}
              {links[key]}
            </Text>
          ) : null}
        </View>
      ))}
      {result === null ? (
        <Text style={[styles.note, { color: palette.secondaryInk }]}>
          {copy.diagnosticHint}
        </Text>
      ) : (
        <Text
          accessibilityRole="alert"
          accessibilityLiveRegion="polite"
          selectable
          style={[styles.note, ink]}
        >
          {result}
        </Text>
      )}
      <Pressable
        accessibilityRole="button"
        onPress={() => void copySummary()}
        style={[styles.button, { borderColor: palette.controlBoundary }]}
      >
        <Text style={[styles.buttonText, ink]}>{copy.copy}</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  heading: { fontSize: 20, fontWeight: '700', marginBottom: 8 },
  row: {
    flexDirection: 'row',
    minHeight: 48,
    alignItems: 'center',
    gap: 12,
    paddingVertical: 10,
  },
  label: { fontSize: 17, lineHeight: 24, flex: 1, fontWeight: '500' },
  arrow: { fontSize: 17 },
  button: {
    minHeight: 48,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    padding: 10,
  },
  buttonText: { fontSize: 17, fontWeight: '700', textAlign: 'center' },
  note: { fontSize: 15, lineHeight: 22, marginVertical: 12 },
});

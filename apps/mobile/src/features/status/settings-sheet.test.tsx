import { fireEvent, render, screen } from '@testing-library/react-native';
import { Modal, ScrollView, StyleSheet, Text } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { daylightSaviourPalettes } from '../../theme';
import SettingsSheet from './settings-sheet';

const facts = {
  friendlyZoneLabel: 'Sydney, Canberra & most of NSW',
} as const;

describe('SettingsSheet', () => {
  it.each([
    [false, 'fade'],
    [true, 'none'],
    [null, 'none'],
  ] as const)(
    'owns bounded sheet state with %s reduced-motion preference',
    (reducedMotion, animationType) => {
      render(
        <SettingsSheet
          dataFreshness={<Text>Freshness details</Text>}
          facts={facts}
          palette={daylightSaviourPalettes.light}
          reducedMotion={reducedMotion}
        />,
      );

      expect(screen.UNSAFE_getByType(Modal).props.animationType).toBe(
        animationType,
      );
      const settings = screen.getByRole('button', { name: 'Settings' });
      expect(StyleSheet.flatten(settings.props.style).borderColor).toBe(
        daylightSaviourPalettes.light.controlBoundary,
      );
      fireEvent.press(settings);
      expect(screen.getByRole('header', { name: 'Settings' })).toBeTruthy();
      expect(
        screen.UNSAFE_getByType(ScrollView).props.contentContainerStyle,
      ).toMatchObject({ flexGrow: 1 });
      expect(screen.getByText(/Home Time Zone: Sydney/)).toBeTruthy();
      expect(screen.getByText('Freshness details')).toBeTruthy();
      expect(screen.queryByText(/not available|version|arrive/i)).toBeNull();
      // The modal needs its own provider, or iOS applies no insets in it.
      expect(
        screen
          .UNSAFE_getByType(Modal)
          .findByType(SafeAreaProvider)
          .findByProps({ testID: 'settings-modal-safe-area' }),
      ).toBeTruthy();
      expect(
        screen.getByTestId('settings-modal-safe-area').props.edges,
      ).toEqual({
        bottom: 'additive',
        left: 'additive',
        right: 'additive',
        top: 'additive',
      });

      fireEvent.press(screen.getByRole('button', { name: 'Close settings' }));
      expect(screen.queryByRole('header', { name: 'Settings' })).toBeNull();
    },
  );
});

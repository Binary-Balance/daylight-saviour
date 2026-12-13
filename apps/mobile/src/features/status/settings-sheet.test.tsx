import { fireEvent, render, screen } from '@testing-library/react-native';
import { Modal, ScrollView, StyleSheet, Text } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { daylightSaviourPalettes } from '../../theme';
import SettingsSheet from './settings-sheet';

jest.mock('expo-application', () => ({
  nativeApplicationVersion: '0.0.35',
  nativeBuildVersion: '42',
}));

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
      expect(
        screen
          .UNSAFE_getByType(ScrollView)
          .findAllByType(Text)
          .map((text) => text.props.children),
      ).toEqual([
        'Settings',
        'Home Time Zone: Sydney, Canberra & most of NSW',
        'App version: 0.0.35 (42)',
        'Freshness details',
        'Close settings',
      ]);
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

  it('omits the app version where there is no native app, as on web', () => {
    const application = jest.requireMock<{
      nativeApplicationVersion: string | null;
    }>('expo-application');
    application.nativeApplicationVersion = null;
    try {
      render(
        <SettingsSheet
          dataFreshness={<Text>Freshness details</Text>}
          facts={facts}
          palette={daylightSaviourPalettes.light}
          reducedMotion={null}
        />,
      );
      fireEvent.press(screen.getByRole('button', { name: 'Settings' }));

      expect(screen.getByText(/Home Time Zone: Sydney/)).toBeTruthy();
      expect(screen.queryByText(/App version/)).toBeNull();
    } finally {
      application.nativeApplicationVersion = '0.0.35';
    }
  });
});

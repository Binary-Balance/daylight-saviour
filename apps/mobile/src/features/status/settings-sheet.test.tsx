import { fireEvent, render, screen } from '@testing-library/react-native';
import { Linking, Modal, ScrollView, StyleSheet, Text } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { daylightSaviourPalettes } from '../../theme';
import { setStringAsync } from 'expo-clipboard';
import { getPermissionsAsync } from 'expo-notifications';
import SettingsSheet from './settings-sheet';

jest.mock('expo-application', () => ({
  nativeApplicationVersion: '0.0.35',
  nativeBuildVersion: '42',
}));

jest.mock('expo-clipboard', () => ({ setStringAsync: jest.fn() }));
jest.mock('expo-notifications', () => ({ getPermissionsAsync: jest.fn() }));

const facts = {
  zoneId: 'Australia/Sydney',
  packVersion: '2026f-1',
  schemaVersion: 2,
  freshness: 'current',
  reminders: {
    kind: 'enabled',
    preferences: { oneWeekEnabled: true, oneDayEnabled: false },
  },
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
        screen.getByText('Home Time Zone: Sydney, Canberra & most of NSW'),
      ).toBeTruthy();
      expect(screen.getByText('App version: 0.0.35 (42)')).toBeTruthy();
      expect(screen.getByText('Freshness details')).toBeTruthy();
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

function openSettings() {
  render(
    <SettingsSheet
      facts={facts}
      dataFreshness={null}
      palette={daylightSaviourPalettes.dark}
      reducedMotion
    />,
  );
  fireEvent.press(screen.getByRole('button', { name: 'Settings' }));
}

describe('Support', () => {
  afterEach(() => {
    jest.restoreAllMocks();
    jest.resetAllMocks();
  });

  it('opens each public destination without attaching diagnostics', () => {
    const open = jest.spyOn(Linking, 'openURL').mockResolvedValue(true);
    openSettings();
    const site = 'https://binary-balance.github.io/daylight-saviour';
    const repo = 'https://github.com/Binary-Balance/daylight-saviour';
    const links = {
      Help: site + '/help/',
      'Privacy policy': site + '/privacy/',
      'Report an issue': repo + '/issues/new/choose',
      'Report a security vulnerability': repo + '/security/policy',
      'Source code': repo,
      Acknowledgements: site + '/acknowledgements/',
    };
    for (const [name, url] of Object.entries(links)) {
      fireEvent.press(screen.getByRole('link', { name }));
      expect(open).toHaveBeenLastCalledWith(url);
    }
    expect(getPermissionsAsync).not.toHaveBeenCalled();
    expect(setStringAsync).not.toHaveBeenCalled();
  });

  it('offers a selectable address when the browser fails, then clears it on retry', async () => {
    jest
      .spyOn(Linking, 'openURL')
      .mockRejectedValueOnce(new Error('private error'))
      .mockResolvedValue(true);
    openSettings();
    const link = screen.getByRole('link', { name: 'Help' });
    fireEvent.press(link);
    const message = await screen.findByRole('alert');
    expect(message.props.selectable).toBe(true);
    expect(message).toHaveTextContent(
      /https:\/\/binary-balance\.github\.io\/daylight-saviour\/help\//,
    );
    expect(screen.queryByText(/private error/)).toBeNull();
    fireEvent.press(link);
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('keeps a selectable summary when the clipboard or permission check fails', async () => {
    jest
      .mocked(getPermissionsAsync)
      .mockRejectedValue(new Error('private log'));
    jest.mocked(setStringAsync).mockResolvedValue(false);
    openSettings();
    fireEvent.press(
      screen.getByRole('button', { name: 'Copy diagnostic summary' }),
    );
    const message = await screen.findByRole('alert');
    expect(message.props.selectable).toBe(true);
    expect(message).toHaveTextContent(/Notification permission: unknown/);
    expect(message).toHaveTextContent(/Change Reminders: one week/);
    expect(message).not.toHaveTextContent(/private log/);
  });
});

// Expo Router puts the whole app inside a SafeAreaProvider. Tests render single
// screens, and the real provider renders nothing until native reports insets.
jest.mock(
  'react-native-safe-area-context',
  () => jest.requireActual('react-native-safe-area-context/jest/mock').default,
);

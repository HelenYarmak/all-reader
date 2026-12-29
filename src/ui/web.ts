import { Platform } from 'react-native';

export const webPolicy = {
  originWhitelist: ['*'],
  onOpenWindow: () => {},
  allowFileAccess: false,
  allowFileAccessFromFileURLs: false,
  allowUniversalAccessFromFileURLs: false,
  thirdPartyCookiesEnabled: false,
  sharedCookiesEnabled: false,
  allowsLinkPreview: false,
  allowsBackForwardNavigationGestures: false,
  javaScriptCanOpenWindowsAutomatically: false,
  mediaPlaybackRequiresUserAction: true,
  geolocationEnabled: false,
};
export const isolatedWeb = {
  ...webPolicy,
  originWhitelist: ['*'],
  onShouldStartLoadWithRequest: ({ url }: { url: string }) => url === 'about:blank',
  domStorageEnabled: false,
  cacheEnabled: false,
  // Only iOS interprets data detectors. Android forwards the raw prop to
  // a native ReadableArray cast, so even the string "none" can close the app.
  ...(Platform.OS === 'ios' ? { dataDetectorTypes: ['none'] as 'none'[] } : {}),
};

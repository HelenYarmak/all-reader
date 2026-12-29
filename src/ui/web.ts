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
  dataDetectorTypes: 'none' as const,
};

import { render, screen } from '@testing-library/react-native';
import AndroidWebView from 'react-native-webview/lib/WebView.android';

// Exercise the dependency's actual Android wrapper. Replace only the native
// host and commands so we can inspect what reaches Android's generated delegate.
jest.mock('react-native-webview/lib/NativeRNCWebViewModule', () => ({}));
jest.mock('react-native-webview/lib/RNCWebViewNativeComponent', () => ({
  __esModule: true,
  default: 'RNCWebView',
  Commands: {},
}));

function policy(os: 'android' | 'ios') {
  let settings!: typeof import('@/ui/web');
  jest.isolateModules(() => {
    jest.doMock('react-native', () => ({ Platform: { OS: os } }));
    settings = jest.requireActual('@/ui/web');
  });
  jest.dontMock('react-native');
  return settings;
}
test('Android never forwards iOS data detectors to the native parser or reader', async () => {
  const { isolatedWeb } = policy('android');
  await render(
    <AndroidWebView {...isolatedWeb} testID="android-page" source={{ html: '<p>Preview</p>' }} />,
  );
  const host = screen.getByTestId('android-page');
  expect(host.props.newSource.html).toBe('<p>Preview</p>');
  // RNCWebViewManagerDelegate casts this prop to ReadableArray, even on Android.
  expect(host.props.dataDetectorTypes).toBeUndefined();
  expect(host.props.allowFileAccess).toBe(false);
  expect(host.props.javaScriptCanOpenWindowsAutomatically).toBe(false);
  expect(isolatedWeb.onShouldStartLoadWithRequest({ url: 'https://example.org' })).toBe(false);
});
test('iOS keeps automatic link detection disabled in the offline document', () => {
  expect(policy('ios').isolatedWeb.dataDetectorTypes).toEqual(['none']);
});

import { useEffect } from 'react';
import { AppState, Linking } from 'react-native';
import { clearSharedPayloads, getSharedPayloads } from 'expo-sharing';
import { sharedArticle, type Incoming } from '@/core/extractor/links';

export function useShares(accept: (input: Incoming) => void) {
  useEffect(() => {
    function receive() {
      // Resolved share metadata can make an HTTP request before URL checks.
      // Read only the original text supplied by the operating system.
      try {
        const payload = getSharedPayloads();
        if (!payload.length) return;
        const input = sharedArticle(payload);
        clearSharedPayloads();
        if (input) accept(input);
      } catch {
        // Self-signing may omit the iOS app group. Manual imports still work.
      }
    }
    const link = Linking.addEventListener('url', ({ url }) => {
      if (url.includes('://expo-sharing')) receive();
    });
    const focus = AppState.addEventListener('change', (state) => {
      if (state === 'active') receive();
    });
    receive();
    return () => {
      link.remove();
      focus.remove();
    };
  }, [accept]);
}

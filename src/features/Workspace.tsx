import { createContext, useCallback, useContext, useState, type PropsWithChildren } from 'react';
import { TranslationSettings } from './settings/TranslationSettings';
import { Modal } from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { useReader } from '@/ui/AppState';
import type { Incoming } from '@/core/extractor/links';
import { useShares } from './library/useShares';
import { AddArticle } from './library/AddArticle';
import { ReaderScreen } from './reader/ReaderScreen';

type Screen =
  | { type: 'add'; input: Incoming; replaceId?: string }
  | { type: 'read'; id: string; jump?: number };
const Workspace = createContext<{
  open: (id: string, jump?: number) => void;
  add: () => void;
  configure: () => void;
  replace: (id: string, url: string) => void;
} | null>(null);
export function useWorkspace() {
  const context = useContext(Workspace);
  if (!context) throw new Error('Missing workspace');
  return context;
}

export function WorkspaceProvider({ children }: PropsWithChildren) {
  const { colors, refresh } = useReader();
  const [screen, setScreen] = useState<Screen | null>(null);
  const [configuring, setConfiguring] = useState(false);
  const accept = useCallback((input: Incoming) => {
    setConfiguring(false);
    setScreen({ type: 'add', input });
  }, []);
  const configure = () => setConfiguring(true);
  const finishSettings = () => {
    setConfiguring(false);
    void refresh().catch(() => undefined);
  };
  useShares(accept);
  const close = () => {
    setScreen(null);
    void refresh().catch(() => undefined);
  };
  const open = (id: string, jump?: number) => setScreen({ type: 'read', id, jump });
  const add = () => accept({ mode: 'link', value: '', auto: false });
  const replace = (id: string, url: string) =>
    setScreen({ type: 'add', input: { mode: 'link', auto: true, value: url }, replaceId: id });
  return (
    <Workspace.Provider value={{ add, open, configure, replace }}>
      {children}
      {(screen || configuring) && (
        <Modal
          visible
          animationType="slide"
          onRequestClose={configuring ? finishSettings : close}
          statusBarTranslucent
          navigationBarTranslucent
        >
          <SafeAreaProvider>
            <SafeAreaView style={{ flex: 1, backgroundColor: colors.background }}>
              {screen &&
                (screen.type === 'add' ? (
                  <AddArticle
                    key={screen.input.value.slice(0, 4096)}
                    input={screen.input}
                    replaceId={screen.replaceId}
                    close={close}
                    open={open}
                  />
                ) : (
                  <ReaderScreen
                    key={screen.id}
                    id={screen.id}
                    jump={screen.jump}
                    close={close}
                    replace={replace}
                    configure={configure}
                  />
                ))}
              {configuring && <TranslationSettings close={finishSettings} />}
            </SafeAreaView>
          </SafeAreaProvider>
        </Modal>
      )}
    </Workspace.Provider>
  );
}

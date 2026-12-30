import { openDatabaseAsync, type SQLiteDatabase } from 'expo-sqlite';
import {
  createContext,
  useContext,
  useEffect,
  useRef,
  useState,
  type PropsWithChildren,
} from 'react';
import {
  ActivityIndicator,
  Alert,
  Appearance,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { migrate } from '@/core/db/migrations';
import { readSummary, saveTheme, type Summary, type Theme } from '@/core/db/queries';
import { t } from '@/i18n';
import { palettes, serif } from './theme';

type Session = { db: SQLiteDatabase; summary: Summary };
type State = Session & {
  colors: typeof palettes.dark;
  setTheme: (theme: Theme) => Promise<void>;
  saving: boolean;
  refresh: (fromDisk?: boolean) => Promise<void>;
  revision: number;
};

const AppContext = createContext<State | null>(null);

export function useReader() {
  const app = useContext(AppContext);
  if (!app) throw new Error('Missing app provider');
  return app;
}

async function startSession() {
  const db = await openDatabaseAsync('reader.db', { useNewConnection: true });
  try {
    await migrate(db);
    return { db, summary: await readSummary(db) };
  } catch (error) {
    await db.closeAsync();
    throw error;
  }
}

export function AppProvider({ children }: PropsWithChildren) {
  const [attempt, setAttempt] = useState(0);
  const [failed, setFailed] = useState(false);
  const [session, setSession] = useState<Session>();
  const [revision, setRevision] = useState(0);
  const [saving, setSaving] = useState(false);
  const writing = useRef(false);

  useEffect(() => {
    let closed = false;
    const pending = startSession();
    pending.then(
      (ready) => {
        if (!closed) setSession(ready);
      },
      () => {
        if (!closed) setFailed(true);
      },
    );
    return () => {
      closed = true;
      void pending.then(({ db }) => db.closeAsync()).catch(() => undefined);
    };
  }, [attempt]);

  const theme = session?.summary.theme ?? 'dark';
  useEffect(() => {
    Appearance.setColorScheme(theme);
  }, [theme]);

  async function setTheme(next: Theme) {
    if (!session || next === theme || writing.current) return;
    writing.current = true;
    setSaving(true);
    try {
      await saveTheme(session.db, next);
      setSession(
        (current) => current && { ...current, summary: { ...current.summary, theme: next } },
      );
    } catch {
      Alert.alert(t.saveError, t.saveHelp);
    } finally {
      writing.current = false;
      setSaving(false);
    }
  }

  async function refresh(fromDisk = false) {
    if (!session) return;
    const updated = await readSummary(session.db);
    setSession(
      (current) =>
        current && {
          ...current,
          summary: fromDisk ? updated : { ...updated, theme: current.summary.theme },
        },
    );
    setRevision((r) => r + 1);
  }

  if (!session) {
    return (
      <ScrollView contentContainerStyle={styles.center}>
        {failed ? (
          <>
            <Text accessibilityRole="alert" style={styles.heading}>
              {t.openError}
            </Text>
            <Text style={styles.text}>{t.openHelp}</Text>
            <Pressable
              accessibilityRole="button"
              style={styles.retry}
              onPress={() => {
                setFailed(false);
                setAttempt((n) => n + 1);
              }}
            >
              <Text style={styles.label}>{t.retry}</Text>
            </Pressable>
          </>
        ) : (
          <View style={styles.loading}>
            <ActivityIndicator color={palettes.dark.accent} />
            <Text style={styles.text}>{t.loading}</Text>
          </View>
        )}
      </ScrollView>
    );
  }
  return (
    <AppContext.Provider
      value={{ ...session, colors: palettes[theme], saving, setTheme, revision, refresh }}
    >
      {children}
    </AppContext.Provider>
  );
}

const styles = StyleSheet.create({
  center: {
    flexGrow: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: palettes.dark.background,
    padding: 28,
    gap: 16,
  },
  loading: { gap: 14 },
  heading: { fontFamily: serif, fontSize: 26, color: palettes.dark.title, textAlign: 'center' },
  text: {
    fontSize: 16,
    lineHeight: 24,
    color: palettes.dark.muted,
    textAlign: 'center',
    maxWidth: 360,
  },
  retry: {
    paddingVertical: 14,
    paddingHorizontal: 24,
    borderRadius: 24,
    backgroundColor: palettes.dark.accent,
  },
  label: { fontSize: 16, fontWeight: '600', color: palettes.dark.contrast },
});

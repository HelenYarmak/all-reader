import { useEffect, useState, type ReactNode } from 'react';
import { ActivityIndicator, Text, View } from 'react-native';
import type { SQLiteDatabase } from 'expo-sqlite';
import { t } from '@/i18n';
import { useReader } from './AppState';
import { Action } from './Action';

type Props<T> = {
  load: (db: SQLiteDatabase) => Promise<T[]>;
  empty: ReactNode;
  children: (row: T) => ReactNode;
};
export function Rows<T>({ load, empty, children }: Props<T>) {
  const { db, revision, colors } = useReader();
  const [rows, setRows] = useState<T[] | null>();
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let stopped = false;
    load(db).then(
      (items) => {
        if (!stopped) setRows(items);
      },
      () => {
        if (!stopped) setRows(null);
      },
    );
    return () => {
      stopped = true;
    };
  }, [db, load, revision, attempt]);
  if (rows === undefined) return <ActivityIndicator style={{ margin: 32 }} color={colors.accent} />;
  if (rows === null)
    return (
      <View style={{ margin: 28 }}>
        <Text style={{ color: colors.title }}>{t.loadError}</Text>
        <Action label={t.retry} onPress={() => setAttempt((n) => n + 1)} />
      </View>
    );
  return rows.length ? rows.map(children) : empty;
}

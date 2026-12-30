import type { PropsWithChildren, ReactNode } from 'react';
import { Image, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { expo as app } from '../../app.json';
import { useReader } from './AppState';
import { serif } from './theme';

type Props = PropsWithChildren<{ title: string; count?: number; action?: ReactNode }>;

export function PageHeader({ title, count, action }: Props) {
  const { colors } = useReader();
  return (
    <>
      <View style={styles.brand}>
        <Image accessible={false} source={require('../../assets/mark.png')} style={styles.mark} />
        <Text style={[styles.name, { color: colors.muted }]}>{app.name}</Text>
      </View>
      <View style={styles.row}>
        <Text accessibilityRole="header" style={[styles.title, { color: colors.title }]}>
          {title}
        </Text>
        {count !== undefined && (
          <View style={[styles.badge, { backgroundColor: colors.selected }]}>
            <Text style={[styles.count, { color: colors.accent }]}>{count.toLocaleString()}</Text>
          </View>
        )}
        {action && <View style={{ marginLeft: 'auto' }}>{action}</View>}
      </View>
    </>
  );
}

export function Page({ children, ...props }: Props) {
  const { colors } = useReader();
  return (
    <SafeAreaView
      style={[styles.root, { backgroundColor: colors.background }]}
      edges={['top', 'left', 'right']}
    >
      <ScrollView
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        contentContainerStyle={styles.content}
      >
        <PageHeader {...props} />
        {children}
      </ScrollView>
    </SafeAreaView>
  );
}

export function EmptyState({
  title,
  body,
  words = false,
}: {
  title: string;
  body: string;
  words?: boolean;
}) {
  const { colors } = useReader();
  return (
    <View style={styles.empty}>
      <Image
        accessible={false}
        resizeMode="contain"
        style={styles.art}
        source={words ? require('../../assets/cards.png') : require('../../assets/valley.png')}
      />
      <Text accessibilityRole="header" style={[styles.headline, { color: colors.title }]}>
        {title}
      </Text>
      <Text style={[styles.body, { color: colors.muted }]}>{body}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  content: {
    flexGrow: 1,
    paddingTop: 20,
    paddingHorizontal: 24,
    paddingBottom: 24,
    alignSelf: 'center',
    maxWidth: 720,
    width: '100%',
  },
  brand: { flexDirection: 'row', alignItems: 'center', gap: 7 },
  mark: { width: 26, height: 26 },
  name: { fontSize: 15, fontWeight: '600', letterSpacing: 0.3 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 13,
    marginTop: 16,
    marginBottom: 24,
    flexWrap: 'wrap',
  },
  title: { fontFamily: serif, fontSize: 40, letterSpacing: -1, flexShrink: 1 },
  badge: {
    borderRadius: 18,
    minWidth: 32,
    paddingHorizontal: 10,
    paddingVertical: 5,
    alignItems: 'center',
  },
  count: { fontSize: 15, fontWeight: '600', fontVariant: ['tabular-nums'] },
  empty: {
    flexGrow: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingTop: 32,
    paddingBottom: 62,
  },
  art: { width: '80%', maxWidth: 248, aspectRatio: 260 / 184, marginBottom: 22 },
  headline: { fontFamily: serif, fontSize: 25, letterSpacing: -0.4, textAlign: 'center' },
  body: { fontSize: 16, lineHeight: 24, textAlign: 'center', marginTop: 10, maxWidth: 285 },
});

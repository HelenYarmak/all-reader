import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { folders, type Folder } from '@/core/db/queries';
import { t } from '@/i18n';
import { useReader } from '@/ui/AppState';
import { EmptyState, Page } from '@/ui/Page';

export default function LibraryScreen() {
  const { summary, colors } = useReader();
  const [folder, setFolder] = useState<Folder>('inbox');
  return (
    <Page title={t.library} count={summary[folder]}>
      <View
        accessibilityRole="tablist"
        style={[styles.folders, { backgroundColor: colors.surface }]}
      >
        {folders.map((key) => {
          const active = key === folder;
          return (
            <Pressable
              key={key}
              accessibilityRole="tab"
              accessibilityState={{ selected: active }}
              onPress={() => setFolder(key)}
              style={({ pressed }) => [
                styles.tab,
                {
                  backgroundColor: active ? colors.selected : 'transparent',
                  opacity: pressed ? 0.65 : 1,
                },
              ]}
            >
              <Text style={[styles.label, { color: active ? colors.accent : colors.muted }]}>
                {t[key]}
              </Text>
            </Pressable>
          );
        })}
      </View>
      <EmptyState title={t[`${folder}Title`]} body={t[`${folder}Text`]} />
    </Page>
  );
}

const styles = StyleSheet.create({
  folders: { flexDirection: 'row', borderRadius: 16, padding: 4 },
  tab: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 46,
    borderRadius: 12,
    paddingVertical: 8,
  },
  label: { fontSize: 15, fontWeight: '600', textAlign: 'center' },
});

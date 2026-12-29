import { View, Text, StyleSheet, Linking, Alert } from 'react-native';
import type { Typography } from '@/core/db/articles';
import { articleUrl } from '@/core/extractor/links';
import { t } from '@/i18n';
import { Action } from '@/ui/Action';
import { useReader } from '@/ui/AppState';

export function browse(raw: string) {
  const url = articleUrl(raw, false);
  if (url) void Linking.openURL(url).catch(() => Alert.alert(t.linkError));
}
export function Options({
  style,
  update,
}: {
  style: Typography;
  update: (next: Typography) => void;
}) {
  const { colors, setTheme, summary } = useReader();
  return (
    <View style={{ gap: 6 }}>
      <View style={styles.row}>
        <Action
          label="A−"
          hint={t.smaller}
          disabled={style.font_size <= 15}
          onPress={() => update({ ...style, font_size: style.font_size - 2 })}
        />
        <Text style={{ color: colors.title }}>{style.font_size}</Text>
        <Action
          label="A+"
          hint={t.larger}
          disabled={style.font_size >= 33}
          onPress={() => update({ ...style, font_size: style.font_size + 2 })}
        />
        <Action
          label={t.serif}
          selected={style.font_family === 'serif'}
          onPress={() => update({ ...style, font_family: 'serif' })}
        />
        <Action
          label={t.sans}
          selected={style.font_family === 'sans-serif'}
          onPress={() => update({ ...style, font_family: 'sans-serif' })}
        />
      </View>
      <View style={styles.row}>
        <Text style={{ color: colors.muted }}>{t.spacing}</Text>
        {[1.4, 1.65, 1.9].map((line_spacing, i) => (
          <Action
            key={i}
            label={[t.compact, t.normal, t.wide][i]!}
            selected={line_spacing === style.line_spacing}
            onPress={() => update({ ...style, line_spacing })}
          />
        ))}
      </View>
      <View style={styles.row}>
        <Text style={{ color: colors.muted }}>{t.appearance}</Text>
        {(['light', 'dark'] as const).map((key) => (
          <Action
            key={key}
            label={t[key]}
            selected={key === summary.theme}
            onPress={() => setTheme(key)}
          />
        ))}
      </View>
    </View>
  );
}
const styles = StyleSheet.create({
  row: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 4 },
});

import { useEffect, useState } from 'react';
import { activeSettings, type Settings } from '@/core/ai/settings';
import { useWorkspace } from '@/features/Workspace';
import { DataSettings } from './DataSettings';
import { Alert, Linking, Image, Pressable, StyleSheet, Text, View } from 'react-native';
import { expo as app } from '../../../app.json';
import type { Theme } from '@/core/db/queries';
import { t } from '@/i18n';
import { useReader } from '@/ui/AppState';
import { Page } from '@/ui/Page';
import { palettes, serif } from '@/ui/theme';

function ThemeOption({ value }: { value: Theme }) {
  const { summary, colors, setTheme, saving } = useReader();
  const selected = summary.theme === value;
  const palette = palettes[value];
  const icon =
    value === 'light' ? require('../../../assets/sun.png') : require('../../../assets/moon.png');
  return (
    <Pressable
      accessibilityRole="radio"
      accessibilityLabel={t[value]}
      accessibilityState={{ checked: selected, disabled: saving }}
      disabled={saving}
      onPress={() => void setTheme(value)}
      style={({ pressed }) => [
        styles.option,
        {
          opacity: pressed ? 0.7 : 1,
          borderColor: selected ? colors.accent : colors.stroke,
          backgroundColor: colors.surface,
        },
      ]}
    >
      <View
        style={[styles.preview, { backgroundColor: palette.background }]}
        accessible={false}
        importantForAccessibility="no-hide-descendants"
      >
        <View style={styles.previewTitle}>
          <Text
            accessible={false}
            allowFontScaling={false}
            style={[styles.sample, { color: palette.title }]}
          >
            Aa
          </Text>
          <Image
            accessible={false}
            style={[styles.symbol, { tintColor: palette.accent }]}
            source={icon}
          />
        </View>
        {[1, 0.82, 0.52].map((width) => (
          <View
            key={width}
            style={[styles.line, { width: `${width * 100}%`, backgroundColor: palette.muted }]}
          />
        ))}
      </View>
      <View style={styles.optionRow}>
        <Text style={[styles.label, { color: colors.title }]}>{t[value]}</Text>
        <View
          style={[
            styles.circle,
            {
              borderColor: selected ? colors.accent : colors.muted,
              backgroundColor: selected ? colors.accent : 'transparent',
            },
          ]}
        >
          {selected && (
            <Image
              accessible={false}
              style={[styles.check, { tintColor: colors.contrast }]}
              source={require('../../../assets/check.png')}
            />
          )}
        </View>
      </View>
    </Pressable>
  );
}

export default function SettingsScreen() {
  const { colors, db, revision } = useReader();
  const { configure } = useWorkspace();
  const [profile, setProfile] = useState<Settings | null>(null);
  useEffect(() => {
    let stopped = false;
    activeSettings(db)
      .then((value) => {
        if (!stopped) setProfile(value);
      })
      .catch(() => undefined);
    return () => {
      stopped = true;
    };
  }, [db, revision]);
  const info = [
    [t.storage, t.storageValue],
    [t.version, app.version],
    [t.license, 'GPL-3.0'],
  ];
  return (
    <Page title={t.settings}>
      <Pressable
        onPress={configure}
        accessibilityRole="button"
        accessibilityLabel={t.configureAI}
        style={({ pressed }) => ({
          padding: 18,
          marginBottom: 20,
          backgroundColor: colors.surface,
          borderRadius: 18,
          opacity: pressed ? 0.65 : 1,
          flexDirection: 'row',
          alignItems: 'center',
          gap: 12,
        })}
      >
        <View style={{ flex: 1, gap: 6 }}>
          <Text style={{ fontWeight: '600', color: colors.title, fontSize: 19 }}>
            {t.translationTitle}
          </Text>
          <Text style={{ fontSize: 15, lineHeight: 21, color: colors.muted }}>
            {profile
              ? t.settingsReady
                  .replace('{provider}', t[profile.provider])
                  .replace('{target}', profile.target)
              : t.translationSetup}
          </Text>
        </View>
        <Text style={{ fontSize: 28, color: colors.accent }}>›</Text>
      </Pressable>
      <Text accessibilityRole="header" style={[styles.heading, { color: colors.title }]}>
        {t.appearance}
      </Text>
      <View style={styles.choices} accessibilityRole="radiogroup">
        <ThemeOption value="dark" />
        <ThemeOption value="light" />
      </View>
      <DataSettings />
      <Text accessibilityRole="header" style={[styles.heading, { color: colors.title }]}>
        {t.about}
      </Text>
      <View style={[styles.info, { backgroundColor: colors.surface }]}>
        {info.map(([label, value], i) => (
          <View
            key={label}
            style={[
              styles.detail,
              { borderTopWidth: i ? StyleSheet.hairlineWidth : 0, borderTopColor: colors.stroke },
            ]}
          >
            <Text style={[styles.label, { color: colors.title }]}>{label}</Text>
            <Text style={[styles.value, { color: colors.muted }]}>{value}</Text>
          </View>
        ))}
        <Pressable
          accessibilityRole="link"
          accessibilityLabel={t.repository}
          style={[
            styles.detail,
            { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.stroke },
          ]}
          onPress={() =>
            void Linking.openURL('https://github.com/HelenYarmak/all-reader').catch(() =>
              Alert.alert(t.linkError),
            )
          }
        >
          <Text style={[styles.label, { color: colors.accent }]}>{t.repository}</Text>
          <Text style={{ color: colors.accent, fontSize: 19 }}>↗</Text>
        </Pressable>
      </View>
    </Page>
  );
}
const styles = StyleSheet.create({
  heading: { fontSize: 19, fontWeight: '600', marginBottom: 16, marginTop: 8 },
  choices: { flexDirection: 'row', gap: 14, flexWrap: 'wrap', marginBottom: 28 },
  option: { borderRadius: 20, borderWidth: 2, padding: 6, flex: 1, minWidth: 122 },
  preview: { borderRadius: 13, gap: 7, padding: 15 },
  previewTitle: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 4,
  },
  sample: { fontFamily: serif, fontSize: 29 },
  symbol: { width: 20, height: 20 },
  line: { height: 4, borderRadius: 2, opacity: 0.65 },
  optionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 12,
    paddingHorizontal: 8,
    gap: 5,
  },
  circle: {
    width: 21,
    height: 21,
    borderRadius: 11,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  check: { width: 15, height: 15 },
  info: { borderRadius: 18, paddingHorizontal: 18 },
  detail: {
    minHeight: 56,
    paddingVertical: 12,
    alignItems: 'center',
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: 10,
    flexWrap: 'wrap',
  },
  label: { fontSize: 16, fontWeight: '500', flexShrink: 1 },
  value: { fontSize: 15, flexShrink: 1 },
});

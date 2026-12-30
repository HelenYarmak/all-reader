import { useRef, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, StyleSheet, Text, View } from 'react-native';
import { insecureAddress } from '@/core/ai/settings';
import {
  type Backup,
  exportBackup,
  exportVocabularyCsv,
  mergeBackup,
  parseBackup,
} from '@/core/backup/data';
import {
  BackupTooLarge,
  type ExportKind,
  pickBackup,
  saveExport,
  shareExport,
} from '@/core/backup/files';
import { eraseData } from '@/core/backup/reset';
import { t } from '@/i18n';
import { useReader } from '@/ui/AppState';

function confirmImport(data: Backup) {
  const counts = t.backupCounts
    .replace('{articles}', String(data.articles.length))
    .replace('{words}', String(data.words.length))
    .replace('{passages}', String(data.occurrences.length));
  const { provider, profiles } = data.settings;
  const server = provider === 'compatible' && profiles.find((p) => p.provider === 'compatible');
  const message = [counts, t.mergeHelp];
  if (server) {
    message.push(t.customPreview, server.endpoint);
    const http = insecureAddress(server.endpoint);
    if (http) message.push(http === 'local' ? t.aiLocal : t.aiPublic);
  }

  return new Promise<'cancel' | 'merge' | 'activate'>((resolve) => {
    const cancel = () => resolve('cancel');
    Alert.alert(
      t.backupPreview,
      message.join('\n\n'),
      [
        { text: t.cancel, style: 'cancel', onPress: cancel },
        { text: server ? t.importDisabled : t.mergeNow, onPress: () => resolve('merge') },
        ...(server ? [{ text: t.importEnabled, onPress: () => resolve('activate') }] : []),
      ],
      { cancelable: true, onDismiss: cancel },
    );
  });
}

const actions = [
  { id: 'json', title: t.exportJson, detail: t.backupDetails, icon: '↑' },
  { id: 'restore', title: t.importJson, detail: t.importDetails, icon: '↓' },
  { id: 'csv', title: t.exportCsv, detail: t.csvDetails, icon: '↑' },
  { id: 'erase', title: t.eraseAll, detail: null, icon: null },
] as const;
type Action = (typeof actions)[number]['id'];

export function DataSettings() {
  const { db, colors, refresh, saving } = useReader();
  const running = useRef(false);
  const [busy, setBusy] = useState<Action | null>(null);

  async function run(action: Action, work: () => Promise<void>) {
    if (running.current || saving) return;
    running.current = true;
    setBusy(action);
    try {
      await work();
    } catch {
      if (action === 'erase') Alert.alert(t.eraseFailed, t.eraseRetry);
      else if (action === 'restore') Alert.alert(t.importFailed, t.importStorage);
      else Alert.alert(t.exportFailed, t.exportHelp);
    } finally {
      running.current = false;
      setBusy(null);
    }
  }

  async function reload() {
    try {
      await refresh(true);
    } catch {
      Alert.alert(t.refreshingFailed);
      return false;
    }
    return true;
  }

  async function restore() {
    let data: Backup;
    try {
      const file = await pickBackup();
      if (file === null) return;
      data = parseBackup(file);
    } catch (error) {
      Alert.alert(
        t.importFailed,
        error instanceof BackupTooLarge ? t.largeBackup : t.invalidBackup,
      );
      return;
    }
    const choice = await confirmImport(data);
    if (choice === 'cancel') return;
    await mergeBackup(db, data, { activateCustom: choice === 'activate' });
    if (await reload()) Alert.alert(t.imported);
  }

  async function erase() {
    try {
      await eraseData(db);
    } catch (error) {
      await reload();
      throw error;
    }
    if (await reload()) Alert.alert(t.eraseDone);
  }

  function chooseDestination(kind: ExportKind) {
    const json = kind === 'json';
    const title = json ? t.exportJson : t.exportCsv;
    const generate = () => (json ? exportBackup(db) : exportVocabularyCsv(db));
    Alert.alert(
      title,
      json ? t.backupWarning : t.csvWarning,
      [
        { text: t.cancel, style: 'cancel' },
        {
          text: t.saveFolder,
          onPress: () =>
            void run(kind, async () => {
              const name = await saveExport(kind, await generate());
              if (name) Alert.alert(t.fileSaved, name);
            }),
        },
        {
          text: t.shareFile,
          onPress: () =>
            void run(kind, async () => {
              if (!(await shareExport(kind, await generate(), title)))
                Alert.alert(t.sharingUnavailable);
            }),
        },
      ],
      { cancelable: true },
    );
  }

  function select(action: Action) {
    if (action === 'restore') return void run(action, restore);
    if (action === 'erase') {
      Alert.alert(
        t.eraseTitle,
        t.eraseWarning,
        [
          { text: t.cancel, style: 'cancel' },
          { text: t.eraseAll, style: 'destructive', onPress: () => void run(action, erase) },
        ],
        { cancelable: true },
      );
      return;
    }
    chooseDestination(action);
  }

  const disabled = busy !== null || saving;
  return (
    <View style={styles.group}>
      <Text accessibilityRole="header" style={[styles.heading, { color: colors.title }]}>
        {t.dataTitle}
      </Text>
      <View style={[styles.panel, { backgroundColor: colors.surface }]}>
        {actions.map(({ id, title, detail, icon }, index) => (
          <Pressable
            key={id}
            accessibilityRole="button"
            accessibilityLabel={title}
            accessibilityHint={detail ?? undefined}
            disabled={disabled}
            accessibilityState={{ disabled, busy: busy === id }}
            onPress={() => select(id)}
            style={({ pressed }) => [
              styles.row,
              {
                borderTopColor: colors.stroke,
                borderTopWidth: index ? StyleSheet.hairlineWidth : 0,
                opacity: pressed || (disabled && busy !== id) ? 0.6 : 1,
              },
            ]}
          >
            <View style={styles.label}>
              <Text
                style={[styles.title, { color: id === 'erase' ? colors.danger : colors.title }]}
              >
                {title}
              </Text>
              {detail && <Text style={[styles.detail, { color: colors.muted }]}>{detail}</Text>}
            </View>
            {busy === id ? (
              <ActivityIndicator color={colors.accent} />
            ) : (
              icon && <Text style={[styles.icon, { color: colors.accent }]}>{icon}</Text>
            )}
          </Pressable>
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  group: { marginBottom: 22 },
  heading: { fontSize: 19, fontWeight: '600', marginBottom: 16, marginTop: 8 },
  panel: { borderRadius: 18, paddingHorizontal: 18 },
  row: { minHeight: 56, paddingVertical: 15, flexDirection: 'row', alignItems: 'center', gap: 12 },
  label: { flex: 1, gap: 4 },
  title: { fontSize: 16, fontWeight: '500' },
  detail: { fontSize: 14, lineHeight: 20 },
  icon: { fontSize: 23 },
});

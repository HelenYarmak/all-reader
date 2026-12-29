import { useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Animated,
  PanResponder,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { setStringAsync } from 'expo-clipboard';
import { errorText } from '@/core/ai/messages';
import { removeOccurrence, updateOccurrence, type Occurrence } from '@/core/db/articles';
import type { Tap } from '@/core/reader';
import { t } from '@/i18n';
import { Action } from '@/ui/Action';
import { useReader } from '@/ui/AppState';
import { serif } from '@/ui/theme';
import { browse } from './Options';
import { LanguagePicker } from '../settings/LanguagePicker';

export type WordPanel = {
  tap: Tap;
  entry?: Occurrence;
  failed?: boolean;
  target?: string;
  request: number;
};
type Props = {
  word: WordPanel;
  dismiss: () => void;
  retry: () => void;
  chooseLanguage: (target: string) => void;
  configure: () => void;
  changed: (updated: Occurrence) => void;
  removed: () => void;
  reveal: () => void;
};

export function WordCard({
  word,
  dismiss,
  retry,
  chooseLanguage,
  configure,
  changed,
  removed,
  reveal,
}: Props) {
  const { colors, db, refresh } = useReader();
  const { tap, entry, failed } = word;
  const [choosing, setChoosing] = useState(false);
  const [editing, setEditing] = useState(false);
  const [translation, setTranslation] = useState('');
  const [note, setNote] = useState('');
  const [writing, setWriting] = useState(false);
  const [copied, setCopied] = useState(false);
  const [position] = useState(() => new Animated.Value(0));
  const drag = useMemo(() => {
    function restore() {
      Animated.spring(position, {
        toValue: 0,
        useNativeDriver: true,
        overshootClamping: true,
      }).start();
    }
    return PanResponder.create({
      onMoveShouldSetPanResponder: (_, g) => g.dy > 8 && g.dy > Math.abs(g.dx),
      onPanResponderMove: (_, g) => position.setValue(Math.max(0, g.dy)),
      onPanResponderRelease: (_, g) => {
        if (g.dy > 56 || (g.dy > 20 && g.vy > 0.6)) dismiss();
        else restore();
      },
      onPanResponderTerminate: restore,
    });
  }, [position, dismiss]);
  const problem = failed
    ? 'storage'
    : (entry?.error_code ?? (entry && !entry.translation ? 'service' : null));
  const target = word.target ?? entry?.target_language ?? t.defaultTarget;
  const previous = !!entry?.translation && !!problem;
  const needsSettings = problem === 'key' || problem === 'config' || problem === 'credit';
  const body = [styles.body, { color: colors.title }];
  const caption = [styles.caption, { color: colors.muted }];
  const input = [
    styles.input,
    { backgroundColor: colors.background, color: colors.title, borderColor: colors.stroke },
  ];

  async function copy() {
    if (!entry?.translation) return;
    try {
      if (await setStringAsync(entry.translation)) setCopied(true);
      else Alert.alert(t.copyFailed);
    } catch {
      Alert.alert(t.copyFailed);
    }
  }
  function edit() {
    setTranslation(entry?.translation ?? '');
    setNote(entry?.user_note ?? '');
    setEditing(true);
  }
  async function save(changes: Parameters<typeof updateOccurrence>[2]) {
    if (!entry || writing) return;
    setWriting(true);
    try {
      changed(await updateOccurrence(db, entry.id, changes));
      setEditing(false);
      setCopied(false);
      void refresh().catch(() => undefined);
    } catch {
      Alert.alert(t.tapError);
    } finally {
      setWriting(false);
    }
  }
  async function remove() {
    if (!entry || writing) return;
    setWriting(true);
    try {
      await removeOccurrence(db, entry.id);
      removed();
      void refresh().catch(() => undefined);
    } catch {
      Alert.alert(t.tapError);
      setWriting(false);
    }
  }
  function confirmRemove() {
    Alert.alert(t.removeWordTitle, t.removeWordHelp, [
      { text: t.cancel, style: 'cancel' },
      { text: t.removeWord, style: 'destructive', onPress: () => void remove() },
    ]);
  }
  const canSave =
    !!translation.trim() || (!entry?.translation && note.trim() !== (entry?.user_note ?? ''));
  if (choosing)
    return (
      <View
        onLayout={reveal}
        style={[
          styles.sheet,
          { height: '66%', backgroundColor: colors.surface, borderColor: colors.stroke },
        ]}
      >
        <LanguagePicker
          value={target}
          onClose={() => setChoosing(false)}
          onChange={(value) => {
            setChoosing(false);
            if (value !== target) chooseLanguage(value);
          }}
        />
        <Text style={[caption, { marginHorizontal: 20, marginBottom: 12 }]}>
          {t.switchLanguageHint}
        </Text>
      </View>
    );
  return (
    <Animated.View
      onLayout={reveal}
      style={[
        styles.sheet,
        {
          backgroundColor: colors.surface,
          borderColor: colors.stroke,
          maxHeight: editing ? '82%' : '55%',
          transform: [{ translateY: position }],
        },
      ]}
    >
      <View {...drag.panHandlers} style={styles.header}>
        <View style={[styles.handle, { backgroundColor: colors.inactive }]} />
        <View style={styles.row}>
          <Text
            numberOfLines={2}
            accessibilityRole="header"
            style={[styles.title, { color: colors.title }]}
          >
            {tap.surface}
          </Text>
          <Action label="✕" hint={t.closeWord} onPress={dismiss} />
        </View>
      </View>
      <ScrollView
        key={editing ? 'edit' : 'view'}
        keyboardShouldPersistTaps="handled"
        style={styles.scroll}
        contentContainerStyle={styles.content}
      >
        {editing ? (
          <>
            <Text style={caption}>{t.wordTranslation}</Text>
            <TextInput
              autoFocus
              accessibilityLabel={t.wordTranslation}
              style={input}
              value={translation}
              onChangeText={setTranslation}
              maxLength={500}
              multiline
            />
            <Text style={caption}>{t.wordNote}</Text>
            <TextInput
              accessibilityLabel={t.wordNote}
              style={input}
              value={note}
              onChangeText={setNote}
              maxLength={1000}
              multiline
            />
            <View style={[styles.row, { justifyContent: 'flex-end' }]}>
              <Action label={t.cancel} disabled={writing} onPress={() => setEditing(false)} />
              <Action
                primary
                label={t.save}
                disabled={writing || !canSave}
                onPress={() =>
                  save({
                    ...(translation.trim() && translation.trim() !== entry?.translation
                      ? { translation: translation.trim() }
                      : {}),
                    user_note: note.trim(),
                  })
                }
              />
            </View>
          </>
        ) : (
          <>
            {!!problem && (
              <>
                <Text style={body} accessibilityRole="alert">
                  {errorText(problem)}
                </Text>
                <View style={styles.row}>
                  {needsSettings && <Action label={t.configureAI} primary onPress={configure} />}
                  <Action
                    label={t.retry}
                    primary={!needsSettings}
                    onPress={retry}
                    disabled={writing}
                  />
                </View>
              </>
            )}
            {entry?.translation ? (
              <>
                {previous && (
                  <Text style={caption}>
                    {t.previousTranslation.replace(
                      '{language}',
                      entry.target_language ?? t.defaultTarget,
                    )}
                  </Text>
                )}
                <Text
                  selectable
                  accessibilityLiveRegion="polite"
                  style={[styles.translation, { color: colors.accent }]}
                >
                  {entry.translation}
                </Text>
                {!!entry.lemma && (
                  <Text selectable style={caption}>
                    {t.baseForm} · {entry.lemma}
                  </Text>
                )}
                {!!entry.note && (
                  <Text selectable style={body}>
                    {entry.note}
                  </Text>
                )}
              </>
            ) : (
              !problem && (
                <View style={[styles.row, { gap: 10 }]}>
                  <ActivityIndicator color={colors.accent} />
                  <Text style={caption}>{t.translating}</Text>
                </View>
              )
            )}
            <View style={[styles.quote, { borderLeftColor: colors.stroke }]}>
              <Text selectable style={caption}>
                {entry?.sentence ?? tap.sentence}
              </Text>
            </View>
            {!!entry?.user_note && (
              <Text selectable style={body}>
                {entry.user_note}
              </Text>
            )}
            {!!entry?.status && !previous && (
              <View style={styles.row}>
                {(['new', 'learning', 'known'] as const).map((status) => (
                  <Action
                    key={status}
                    selected={entry.status === status}
                    disabled={writing}
                    label={t[status]}
                    onPress={() => {
                      if (status !== entry.status) void save({ status });
                    }}
                  />
                ))}
              </View>
            )}
            <View style={styles.row}>
              {entry && !previous && (
                <Action label={t.editWord} onPress={edit} disabled={writing} />
              )}
              {tap.link && <Action label={t.openLink} onPress={() => browse(tap.link!)} />}
              {entry && <Action label={t.removeWord} onPress={confirmRemove} disabled={writing} />}
            </View>
          </>
        )}
      </ScrollView>
      {!editing && !!entry && (
        <View style={[styles.footer, { borderColor: colors.stroke }]}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t.translateTo + ' ' + target}
            accessibilityHint={t.switchLanguageHint}
            accessibilityState={{ disabled: writing }}
            disabled={writing}
            onPress={() => setChoosing(true)}
            style={({ pressed }) => [styles.language, { opacity: pressed || writing ? 0.65 : 1 }]}
          >
            <Text style={caption}>{t.translateTo}</Text>
            <View style={[styles.pill, { backgroundColor: colors.selected }]}>
              <Text
                numberOfLines={1}
                style={{ color: colors.title, fontSize: 15, fontWeight: '600', flexShrink: 1 }}
              >
                {target}
              </Text>
              <View style={[styles.chevron, { borderColor: colors.accent }]} />
            </View>
          </Pressable>
          {!!entry.translation && (
            <Action label={copied ? t.copiedTranslation : t.copyTranslation} onPress={copy} />
          )}
        </View>
      )}
    </Animated.View>
  );
}
const styles = StyleSheet.create({
  sheet: { borderTopWidth: 1, borderTopLeftRadius: 22, borderTopRightRadius: 22 },
  scroll: { flexGrow: 0 },
  footer: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingLeft: 20,
    paddingRight: 8,
    paddingVertical: 6,
    borderTopWidth: StyleSheet.hairlineWidth,
    gap: 6,
  },
  language: {
    flex: 1,
    minHeight: 44,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 9,
    flexWrap: 'wrap',
  },
  pill: {
    flexDirection: 'row',
    flexShrink: 1,
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 24,
  },
  chevron: {
    height: 7,
    width: 7,
    marginBottom: 3,
    borderRightWidth: 1.6,
    borderBottomWidth: 1.6,
    transform: [{ rotate: '45deg' }],
  },
  header: { paddingTop: 9, paddingBottom: 4, paddingLeft: 20, paddingRight: 10 },
  handle: { width: 38, height: 4, borderRadius: 2, alignSelf: 'center', opacity: 0.65 },
  content: { paddingHorizontal: 20, paddingTop: 2, paddingBottom: 14, gap: 8 },
  row: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap' },
  title: { fontFamily: serif, fontSize: 25, flex: 1 },
  translation: { fontSize: 21, fontWeight: '600', lineHeight: 27 },
  body: { fontSize: 16, lineHeight: 22 },
  caption: { fontSize: 15, lineHeight: 21 },
  quote: { borderLeftWidth: 2, paddingLeft: 12 },
  input: {
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 17,
    minHeight: 48,
    maxHeight: 110,
    textAlignVertical: 'top',
  },
});

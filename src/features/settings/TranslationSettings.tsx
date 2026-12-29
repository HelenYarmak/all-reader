import { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Keyboard,
  KeyboardAvoidingView,
  Linking,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { getStringAsync } from 'expo-clipboard';
import { createProvider, defaults, TranslationError, type ProviderId } from '@/core/ai/providers';
import {
  activeSettings,
  baseAddress,
  clearMatchingClipboard,
  clearSavedClipboard,
  credentials,
  forgetKey,
  insecureAddress,
  keyHint,
  normalizeSettings,
  preferredTarget,
  savedProfile,
  saveSettings,
  type Profile,
} from '@/core/ai/settings';
import { errorText } from '@/core/ai/messages';
import { useReader } from '@/ui/AppState';
import { Action } from '@/ui/Action';
import { serif } from '@/ui/theme';
import { t } from '@/i18n';
import { LanguagePicker } from './LanguagePicker';

const keyPages = {
  openai: 'https://platform.openai.com/api-keys',
  anthropic: 'https://platform.claude.com/keys/api-keys',
};
const clipboardResult = {
  changed: t.clipboardChanged,
  cleared: t.clipboardCleared,
  failed: t.clipboardFailed,
};
const providers: ProviderId[] = ['openai', 'anthropic', 'compatible'];
type Editor = Profile & { hint: string; original: string };

export function TranslationSettings({ close }: { close: () => void }) {
  const { db, colors } = useReader();
  const [editor, setEditor] = useState<Editor>();
  const [choosing, setChoosing] = useState(false);
  const [target, setTarget] = useState(t.defaultTarget);
  const [input, setInput] = useState('');
  const pasted = useRef<string | null>(null);
  const [offerClear, setOfferClear] = useState(false);
  const [status, setStatus] = useState('');
  const [busy, setBusy] = useState<'load' | 'save' | 'test' | null>('load');
  const [generation, reload] = useState(0);
  const [provider, select] = useState<ProviderId>();
  const waiting = useRef(false);

  useEffect(() => {
    let stopped = false;
    async function load() {
      const active = await activeSettings(db);
      const profile = await savedProfile(db, provider ?? active?.provider ?? 'openai');
      const language = active?.target ?? (await preferredTarget(db));
      const hint = await keyHint(profile);
      if (stopped) return;
      setEditor({ ...profile, original: profile.endpoint, hint });
      if (!provider) setTarget(language);
      setBusy(null);
    }
    load().catch(() => {
      if (!stopped) {
        setStatus(t.aiStorage);
        setBusy(null);
      }
    });
    return () => {
      stopped = true;
    };
  }, [db, provider, generation]);

  const text = [styles.text, { color: colors.muted }];
  const label = [styles.label, { color: colors.title }];
  const field = [
    styles.input,
    { backgroundColor: colors.surface, borderColor: colors.stroke, color: colors.title },
  ];
  const disabled = busy !== null;
  const heading = (
    <View style={styles.bar}>
      <Action label={t.close} onPress={close} disabled={busy === 'save'} />
    </View>
  );
  if (!editor)
    return (
      <SafeAreaView style={[StyleSheet.absoluteFill, { backgroundColor: colors.background }]}>
        {heading}
        <View style={styles.center}>
          {busy ? (
            <ActivityIndicator color={colors.accent} />
          ) : (
            <>
              <Text style={text}>{status}</Text>
              <Action
                label={t.retry}
                onPress={() => {
                  setBusy('load');
                  reload((n) => n + 1);
                }}
              />
            </>
          )}
        </View>
      </SafeAreaView>
    );

  const form = editor;
  const current = form.provider;
  const custom = current === 'compatible';
  const { endpoint, model } = form;
  const sameAddress = endpoint === form.original;
  const hint = sameAddress ? form.hint : '';
  const warning = custom ? insecureAddress(endpoint) : null;
  function resetKey(value = '', viaButton: string | null = null) {
    setInput(value);
    pasted.current = viaButton;
    setOfferClear(false);
    setStatus('');
  }
  function switchTo(value: ProviderId) {
    if (current === value || disabled) return;
    resetKey();
    setEditor(undefined);
    setBusy('load');
    select(value);
  }
  async function pasteKey() {
    setBusy('load');
    try {
      const original = await getStringAsync();
      const value = original.trim();
      if (!value || value.length > 1400 || /\s/.test(value)) {
        setStatus(t.aiKeyFormat);
        return;
      }
      resetKey(value, original);
    } catch {
      setStatus(t.noPaste);
    } finally {
      setBusy(null);
    }
  }
  async function remove() {
    setBusy('save');
    try {
      await forgetKey(current);
      resetKey();
      setEditor({ ...form, hint: '' });
      setStatus(t.keyRemoved);
    } catch {
      setStatus(t.aiStorage);
    } finally {
      setBusy(null);
    }
  }
  function confirmRemove() {
    Alert.alert(t.deleteKeyQuestion, t.deleteKeyHelp, [
      { text: t.cancel, style: 'cancel' },
      { text: t.deleteKey, style: 'destructive', onPress: () => void remove() },
    ]);
  }
  async function run(test: boolean) {
    if (waiting.current) return;
    waiting.current = true;
    Keyboard.dismiss();
    setBusy(test ? 'test' : 'save');
    setStatus('');
    try {
      const settings = normalizeSettings({ provider: current, endpoint, model, target });
      if (test) {
        const config = await credentials(settings, input);
        const check = await createProvider(config).validate(config);
        setStatus(check.valid ? t.testSuccess : errorText(check.error ?? 'service'));
        return;
      }
      const saved = await saveSettings(db, settings, input);
      const manual = !!input.trim() && !pasted.current;
      const automatic = pasted.current;
      setInput('');
      pasted.current = null;
      setOfferClear(manual);
      let message = t.aiSaved;
      if (automatic) {
        const outcome = await clearMatchingClipboard(automatic);
        message += ' ' + clipboardResult[outcome];
        if (outcome === 'failed') setOfferClear(true);
      }
      setEditor({ ...saved, original: saved.endpoint, hint: await keyHint(saved) });
      setTarget(saved.target);
      setStatus(message);
    } catch (error) {
      setStatus(errorText(error instanceof TranslationError ? error.code : 'storage'));
    } finally {
      waiting.current = false;
      setBusy(null);
    }
  }
  function submit(test: boolean) {
    if (disabled) return;
    if (!target.trim() || !model.trim()) return setStatus(t.aiTargetMissing);
    if (custom) {
      try {
        baseAddress(endpoint);
      } catch {
        return setStatus(t.badEndpoint);
      }
    }
    if (warning === 'public') {
      Alert.alert(t.aiConfirm, t.aiPublic, [
        { text: t.cancel, style: 'cancel' },
        { text: t.aiProceed, onPress: () => void run(test) },
      ]);
    } else void run(test);
  }
  async function clear() {
    try {
      const outcome = await clearSavedClipboard(form);
      setStatus(clipboardResult[outcome]);
      setOfferClear(outcome === 'failed');
    } catch {
      setStatus(t.aiStorage);
    }
  }
  const inputProps = {
    editable: !disabled,
    autoCapitalize: 'none' as const,
    autoCorrect: false,
    spellCheck: false,
    placeholderTextColor: colors.muted,
    style: field,
  };
  return (
    <SafeAreaView
      accessibilityViewIsModal
      style={[StyleSheet.absoluteFill, { backgroundColor: colors.background }]}
    >
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        {choosing ? (
          <LanguagePicker
            value={target}
            onClose={() => setChoosing(false)}
            onChange={(value) => {
              setTarget(value);
              setStatus('');
              setChoosing(false);
            }}
          />
        ) : (
          <>
            {heading}
            <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.content}>
              <Text
                accessibilityRole="header"
                style={{ fontFamily: serif, fontSize: 32, color: colors.title }}
              >
                {t.translationTitle}
              </Text>
              <Text style={text}>{t.translationIntro}</Text>

              <Text style={label}>{t.targetLanguage}</Text>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={t.targetLanguage}
                accessibilityValue={{ text: target }}
                disabled={disabled}
                onPress={() => {
                  Keyboard.dismiss();
                  setChoosing(true);
                }}
                style={({ pressed }) => [
                  ...field,
                  {
                    flexDirection: 'row',
                    alignItems: 'center',
                    gap: 8,
                    opacity: pressed ? 0.7 : 1,
                  },
                ]}
              >
                <Text style={{ color: colors.title, fontSize: 16, flex: 1 }}>{target}</Text>
                <Text style={{ color: colors.accent, fontSize: 21 }}>›</Text>
              </Pressable>

              <Text style={label}>{t.translationProvider}</Text>
              <View style={styles.row}>
                {providers.map((id) => (
                  <Action
                    key={id}
                    disabled={disabled}
                    label={t[id]}
                    selected={id === current}
                    onPress={() => switchTo(id)}
                  />
                ))}
              </View>
              {custom ? (
                <>
                  <Text style={text}>{t.compatibleHelp}</Text>
                  <Text style={label}>{t.aiEndpoint}</Text>
                  <TextInput
                    {...inputProps}
                    keyboardType="url"
                    maxLength={400}
                    value={endpoint}
                    accessibilityLabel={t.aiEndpoint}
                    placeholder={t.endpointHint}
                    onChangeText={(value) => {
                      resetKey();
                      setEditor({ ...form, endpoint: value });
                    }}
                  />
                  {!sameAddress && !!form.hint && <Text style={text}>{t.keyAddressChange}</Text>}
                  {warning && (
                    <Text accessibilityRole="alert" style={[text, { color: colors.title }]}>
                      {warning === 'public' ? t.aiPublic : t.aiLocal}
                    </Text>
                  )}
                </>
              ) : (
                <Text style={text}>{endpoint}</Text>
              )}

              <Text style={label}>{t.aiModel}</Text>
              <TextInput
                {...inputProps}
                maxLength={150}
                value={model}
                placeholder={defaults[current].model}
                accessibilityLabel={t.aiModel}
                onChangeText={(value) => {
                  setEditor({ ...form, model: value });
                  setStatus('');
                }}
              />

              <View style={[styles.row, { justifyContent: 'space-between' }]}>
                <Text style={label}>{custom ? t.optionalKey : t.keyField}</Text>
                {!custom && (
                  <Action
                    label={t.getKey}
                    onPress={() =>
                      void Linking.openURL(keyPages[current]).catch(() => setStatus(t.linkError))
                    }
                  />
                )}
              </View>
              {hint !== '' && <Text style={text}>{t.keyHint.replace('{last}', hint)}</Text>}
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                <TextInput
                  {...inputProps}
                  style={[...field, { flex: 1 }]}
                  maxLength={1400}
                  accessibilityLabel={t.keyField}
                  value={input}
                  secureTextEntry
                  autoComplete="off"
                  textContentType="none"
                  importantForAutofill="noExcludeDescendants"
                  keyboardType={Platform.OS === 'ios' ? 'ascii-capable' : 'default'}
                  placeholder={hint ? t.replaceKey : t.keyPlaceholder}
                  onChangeText={(value) => resetKey(value)}
                />
                <Action label={t.paste} onPress={pasteKey} disabled={disabled} />
              </View>
              <Text style={text}>
                {t.keyPrivate} {t.keyboardWarning}
              </Text>
              <View style={styles.row}>
                {offerClear && (
                  <Action label={t.clipboardPrompt} onPress={clear} disabled={disabled} />
                )}
                {!!hint && (
                  <Action label={t.deleteKey} onPress={confirmRemove} disabled={disabled} />
                )}
              </View>
              <Text style={text}>
                {!custom && t.aiBilling} {t.aiTestHint}
              </Text>
              {!!status && (
                <Text
                  accessibilityRole="alert"
                  accessibilityLiveRegion="polite"
                  style={{ fontSize: 16, lineHeight: 22, color: colors.accent }}
                >
                  {status}
                </Text>
              )}
              <View style={[styles.row, { justifyContent: 'space-between', marginTop: 4 }]}>
                <Action
                  label={busy === 'test' ? t.testing : t.testProvider}
                  disabled={disabled}
                  selected
                  onPress={() => submit(true)}
                />
                <Action
                  label={busy === 'save' ? t.settingsBusy : t.saveAI}
                  disabled={disabled}
                  primary
                  onPress={() => submit(false)}
                />
              </View>
            </ScrollView>
          </>
        )}
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}
const styles = StyleSheet.create({
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 22 },
  bar: { flexDirection: 'row', padding: 8 },
  content: {
    width: '100%',
    maxWidth: 650,
    alignSelf: 'center',
    paddingHorizontal: 22,
    paddingBottom: 36,
    gap: 10,
  },
  text: { fontSize: 15, lineHeight: 22 },
  label: { fontSize: 16, fontWeight: '600', marginTop: 8 },
  input: {
    minHeight: 50,
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderRadius: 14,
    borderWidth: 1,
    fontSize: 16,
  },
  row: { flexDirection: 'row', gap: 3, alignItems: 'center', flexWrap: 'wrap' },
});

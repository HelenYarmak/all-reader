import { useEffect, useRef, useState, useMemo, useEffectEvent } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { WebView } from 'react-native-webview';
import { randomUUID } from 'expo-crypto';
import { getStringAsync } from 'expo-clipboard';
import { expo as app } from '../../../app.json';
import { articleImages, findByLink, saveArticle, type SavedImage } from '@/core/db/articles';
import { articleUrl, type Incoming } from '@/core/extractor/links';
import { cacheImages, removeImages } from '@/core/extractor/images';
import {
  extractedMessage,
  pastedArticle,
  snapshotMessage,
  type ArticleBody,
} from '@/core/extractor/content';
import { captureScript, parserDocument } from '@/core/extractor/offline';
import { t } from '@/i18n';
import { useReader } from '@/ui/AppState';
import { serif } from '@/ui/theme';
import { Action } from '@/ui/Action';
import { isolatedWeb, webPolicy } from '@/ui/web';

const automatic = captureScript();
type Phase = 'form' | 'check' | 'load' | 'page' | 'capture' | 'parse' | 'save';
type Props = { input: Incoming; replaceId?: string; close: () => void; open: (id: string) => void };
export function AddArticle({ input, replaceId, close, open }: Props) {
  const { db, colors } = useReader();
  const [mode, setMode] = useState(input.mode);
  const [link, setLink] = useState(input.mode === 'link' ? input.value : '');
  const [text, setText] = useState(input.mode === 'text' ? input.value : '');
  const [title, setTitle] = useState('');
  const [error, setError] = useState('');
  const [phase, setPhase] = useState<Phase>('form');
  const current = useRef<Phase>('form');
  const [originLabel, setOriginLabel] = useState('');
  const [request, setRequest] = useState<{ uri: string } | null>(null);
  const [snapshot, setSnapshot] = useState<{ html: string; url: string } | null>(null);
  const parser = useMemo(
    () => (snapshot ? { html: parserDocument(snapshot.html, snapshot.url) } : null),
    [snapshot],
  );
  const browser = useRef<WebView<object>>(null);
  const job = useRef<AbortController | null>(null);
  function change(next: Phase) {
    current.current = next;
    setPhase(next);
    if (next !== 'parse') setSnapshot(null);
    if (next === 'form' || next === 'save') setRequest(null);
  }
  function reset(message = '') {
    job.current?.abort();
    setError(message);
    change('form');
  }
  function showPage() {
    if (['load', 'capture', 'parse'].includes(current.current)) change('page');
  }
  const timeout = useEffectEvent(showPage);
  useEffect(() => {
    if (!['load', 'capture', 'parse'].includes(phase)) return;
    const timer = setTimeout(
      () => {
        if (current.current === phase) timeout();
      },
      phase === 'load' ? 18000 : 9000,
    );
    return () => clearTimeout(timer);
  }, [phase]);

  async function store(body: ArticleBody, url: string | null, signal: AbortSignal) {
    change('save');
    let pictures: SavedImage[] = [];
    try {
      const replace = !!replaceId && !!url && articleUrl(input.value) === url;
      const id = replace ? replaceId : randomUUID();
      const old = replace ? await articleImages(db, id) : [];
      pictures = await cacheImages(body.images, signal);
      if (signal.aborted) {
        removeImages(pictures);
        return;
      }
      await saveArticle(db, id, url, body, pictures, replace);
      removeImages(old);
      if (!signal.aborted) open(id);
    } catch {
      removeImages(pictures);
      if (!signal.aborted) reset(t.saveFailed);
    }
  }
  async function start() {
    if (current.current !== 'form') return;
    const task = new AbortController();
    job.current = task;
    setError('');
    if (mode === 'text') {
      const body = pastedArticle(text, title);
      if (!body) return setError(t.noText);
      return store(body, null, task.signal);
    }
    const uri = articleUrl(link);
    if (!uri) return setError(t.invalid);
    change('check');
    try {
      const copy = await findByLink(db, uri);
      if (task.signal.aborted) return;
      if (copy && copy.id !== replaceId) return open(copy.id);
      setOriginLabel(new URL(uri).origin);
      setRequest({ uri });
      change('load');
    } catch {
      if (!task.signal.aborted) reset(t.loadError);
    }
  }
  const autoStart = useEffectEvent(() => {
    if (input.auto) void start();
  });
  useEffect(() => {
    const timer = setTimeout(() => autoStart(), 0);
    return () => {
      clearTimeout(timer);
      job.current?.abort();
      current.current = 'form';
    };
  }, []);
  async function paste() {
    try {
      const value = await getStringAsync();
      if (!value.trim()) return setError(t.noPaste);
      setError('');
      if (mode === 'link') setLink(value.trim());
      else setText(value);
    } catch {
      setError(t.noPaste);
    }
  }
  const field = [
    styles.input,
    { borderColor: colors.stroke, color: colors.title, backgroundColor: colors.surface },
  ];
  const caption = [styles.caption, { color: colors.muted }];
  const visible = phase === 'page';
  function failed() {
    if (['load', 'page', 'capture'].includes(current.current)) reset(t.loadFailed);
  }
  return (
    <KeyboardAvoidingView
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      style={styles.flex}
    >
      <View style={styles.bar}>
        <Action label={t.close} onPress={close} />
        {visible ? (
          <>
            <Action
              label={t.manual}
              onPress={() => {
                reset();
                setMode('text');
              }}
            />
            <Action
              primary
              label={t.save}
              onPress={() => {
                change('capture');
                browser.current?.injectJavaScript(captureScript(true));
              }}
            />
          </>
        ) : (
          phase !== 'form' &&
          phase !== 'save' &&
          request && <Action label={t.showPage} onPress={showPage} />
        )}
      </View>
      {phase === 'form' ? (
        <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.form}>
          <Text
            accessibilityRole="header"
            style={{ fontFamily: serif, fontSize: 34, color: colors.title }}
          >
            {t.addTitle}
          </Text>
          <View style={{ flexDirection: 'row', gap: 6 }}>
            {(['link', 'text'] as const).map((item) => (
              <Action
                key={item}
                label={t[item]}
                selected={mode === item}
                onPress={() => {
                  setMode(item);
                  setError('');
                }}
              />
            ))}
          </View>
          {mode === 'text' && (
            <TextInput
              accessibilityLabel={t.optionalTitle}
              style={field}
              placeholderTextColor={colors.muted}
              placeholder={t.optionalTitle}
              maxLength={500}
              value={title}
              onChangeText={setTitle}
            />
          )}
          <View>
            <TextInput
              key={mode}
              accessibilityLabel={mode === 'link' ? t.address : t.textField}
              placeholder={mode === 'link' ? 'https://…' : t.textField}
              placeholderTextColor={colors.muted}
              multiline={mode === 'text'}
              maxLength={mode === 'link' ? 4096 : 600000}
              keyboardType={mode === 'link' ? 'url' : 'default'}
              autoCapitalize="none"
              autoCorrect={false}
              style={[...field, mode === 'text' && { minHeight: 180, textAlignVertical: 'top' }]}
              onSubmitEditing={mode === 'link' ? start : undefined}
              value={mode === 'link' ? link : text}
              onChangeText={(value) => {
                setError('');
                if (mode === 'link') setLink(value);
                else setText(value);
              }}
            />
            <View style={{ alignSelf: 'flex-end' }}>
              <Action label={t.paste} onPress={paste} />
            </View>
          </View>
          {!!error && (
            <Text accessibilityRole="alert" style={caption}>
              {error}
            </Text>
          )}
          <Action label={t.saveRead} primary onPress={start} />
          <Text style={caption}>{t.shareTip.replace('{app}', app.name)}</Text>
          {error === t.loadFailed && (
            <Action
              label={t.manual}
              onPress={() => {
                setMode('text');
                setError('');
              }}
            />
          )}
        </ScrollView>
      ) : (
        <View style={styles.flex}>
          {visible && (
            <View style={{ padding: 12 }}>
              <Text style={caption} numberOfLines={1}>
                {originLabel}
              </Text>
              <Text style={caption}>{t.pageHelp}</Text>
            </View>
          )}
          {request && (
            <View
              style={styles.flex}
              pointerEvents={visible ? 'auto' : 'none'}
              accessibilityElementsHidden={!visible}
              importantForAccessibility={visible ? 'auto' : 'no-hide-descendants'}
            >
              <WebView<object>
                {...webPolicy}
                testID="site"
                ref={browser}
                source={request}
                incognito={true}
                onNavigationStateChange={({ url }) => {
                  if (articleUrl(url, false)) setOriginLabel(new URL(url).origin);
                }}
                onShouldStartLoadWithRequest={({ url }) => !!articleUrl(url, false)}
                onError={failed}
                onRenderProcessGone={failed}
                onContentProcessDidTerminate={failed}
                onHttpError={(event) => {
                  if (event.nativeEvent.statusCode >= 400) showPage();
                }}
                injectedJavaScript={automatic}
                onMessage={({ nativeEvent }) => {
                  if (!['capture', 'load'].includes(current.current)) return;
                  const message = snapshotMessage(nativeEvent.data);
                  if (!message) return;
                  if (message.kind === 'blocked') return showPage();
                  // Android can provide just the origin. Resolve relative paths
                  // against the final document URL only if the origins agree.
                  const origin = articleUrl(nativeEvent.url, false);
                  const url = articleUrl(message.url, false);
                  if (!url || !origin || new URL(url).origin !== new URL(origin).origin)
                    return showPage();
                  change('parse');
                  setSnapshot({ html: message.html, url });
                }}
              />
            </View>
          )}
          {parser && request && (
            <View
              style={StyleSheet.absoluteFill}
              pointerEvents="none"
              accessibilityElementsHidden
              importantForAccessibility="no-hide-descendants"
            >
              <WebView<object>
                {...isolatedWeb}
                testID="parser"
                source={parser}
                onError={showPage}
                onRenderProcessGone={showPage}
                onContentProcessDidTerminate={showPage}
                onMessage={({ nativeEvent }) => {
                  if (current.current !== 'parse' || !job.current) return;
                  const body = extractedMessage(nativeEvent.data);
                  if (!body) return showPage();
                  void store(body, request.uri, job.current.signal);
                }}
              />
            </View>
          )}
          {!visible && (
            <View
              style={[StyleSheet.absoluteFill, styles.busy, { backgroundColor: colors.background }]}
            >
              <ActivityIndicator size="large" color={colors.accent} />
              <Text style={caption}>
                {phase === 'save' ? t.pictures : phase === 'parse' ? t.parsing : t.opening}
              </Text>
              {request && (
                <Text style={caption} numberOfLines={1}>
                  {new URL(request.uri).hostname}
                </Text>
              )}
            </View>
          )}
        </View>
      )}
    </KeyboardAvoidingView>
  );
}
const styles = StyleSheet.create({
  flex: { flex: 1 },
  bar: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: 10,
  },
  form: {
    width: '100%',
    maxWidth: 650,
    alignSelf: 'center',
    paddingHorizontal: 24,
    paddingBottom: 36,
    gap: 20,
  },
  input: { borderWidth: 1, borderRadius: 14, fontSize: 17, padding: 16 },
  caption: { fontSize: 15, lineHeight: 22 },
  busy: { alignItems: 'center', justifyContent: 'center', padding: 16, gap: 14 },
});

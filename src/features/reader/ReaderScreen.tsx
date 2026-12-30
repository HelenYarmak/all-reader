import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { setStringAsync } from 'expo-clipboard';
import { WebView } from 'react-native-webview';
import { translateTap } from '@/core/ai/translate';
import { readArticle, savePosition, setTypography, type Typography } from '@/core/db/articles';
import { deleteArticle } from '@/core/db/library';
import { pictureData, removeImages } from '@/core/extractor/images';
import { literal } from '@/core/extractor/offline';
import { domain, readerDocument, readerMessage, type Saved, type Tap } from '@/core/reader';
import { Action } from '@/ui/Action';
import { useReader } from '@/ui/AppState';
import { serif } from '@/ui/theme';
import { isolatedWeb } from '@/ui/web';
import { t } from '@/i18n';
import { browse, Options } from './Options';
import { WordCard, type WordPanel } from './WordCard';

// Both mobile WebViews replace the standard selection menu when custom
// items are supplied. Keep copying available alongside Translate.
const selectionMenu = [
  { key: 'translate', label: t.translate },
  { key: 'copy', label: t.copy },
];

type Props = {
  id: string;
  jump?: number;
  close: () => void;
  configure: () => void;
  replace: (id: string, url: string) => void;
};
type Panel = 'font' | 'more' | WordPanel | null;
export function ReaderScreen(props: Props) {
  const { db, colors } = useReader();
  const [item, setItem] = useState<Saved>();
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let stopped = false;
    readArticle(db, props.id).then(
      (result) => {
        if (!stopped) setItem(result);
      },
      () => {
        if (!stopped) setFailed(true);
      },
    );
    return () => {
      stopped = true;
    };
  }, [db, props.id, attempt]);
  if (item && !failed) return <ArticleView {...props} item={item} failed={() => setFailed(true)} />;
  return (
    <View style={styles.center}>
      {failed ? (
        <>
          <Text style={{ color: colors.title }}>{t.loadError}</Text>
          <Action
            label={t.retry}
            primary
            onPress={() => {
              setItem(undefined);
              setFailed(false);
              setAttempt((x) => x + 1);
            }}
          />
        </>
      ) : (
        <ActivityIndicator color={colors.accent} />
      )}
      <Action label={t.close} onPress={props.close} />
    </View>
  );
}
function ArticleView({
  item,
  id,
  jump,
  close,
  configure,
  replace,
  failed,
}: Props & { item: Saved; failed: () => void }) {
  const { article, images } = item;
  const { db, colors, refresh } = useReader();
  const [source] = useState(() => ({ html: readerDocument(item, colors, jump) }));
  const [style, setStyle] = useState(item.typography);
  const [panel, setPanel] = useState<Panel>(null);
  const [show, setShow] = useState(true);
  const [progress, setProgress] = useState(article.progress);
  const [warning, setWarning] = useState('');
  const [ready, setReady] = useState(false);
  const web = useRef<WebView<object>>(null);
  const ticket = useRef(0);
  const url = article.canonical_url;
  const word = panel && typeof panel === 'object' ? panel : null;
  useEffect(() => {
    if (!ready) {
      const timer = setTimeout(failed, 15000);
      return () => clearTimeout(timer);
    }
  }, [ready, failed]);
  useEffect(() => {
    if (!ready) return;
    let stopped = false;
    async function loadPictures() {
      for (const image of images) {
        if (stopped) return;
        if (!image.filename) continue;
        const value = await pictureData(image.filename).catch(() => null);
        if (value && !stopped)
          web.current?.injectJavaScript(
            'window.readerImage(' + image.position + ',' + literal(value) + ');true;',
          );
      }
    }
    void loadPictures();
    return () => {
      stopped = true;
    };
  }, [images, ready]);
  useEffect(() => {
    if (ready)
      web.current?.injectJavaScript(
        'window.readerStyle(' + literal(style) + ',' + literal(colors) + ');true;',
      );
  }, [ready, style, colors]);
  function update(next: Typography) {
    setStyle(next);
    setTypography(db, next).catch(() => setWarning(t.saveHelp));
  }
  const dismiss = useCallback(() => {
    ticket.current++;
    web.current?.injectJavaScript('window.clearReaderSelection();true;');
    setPanel(null);
    setShow(true);
  }, []);
  function lookup(tap: Tap, retry = false, target?: string) {
    const n = ++ticket.current;
    setPanel({ tap, request: n, target });
    setShow(true);
    translateTap(db, article, tap, retry, target)
      .then(
        (entry) => {
          if (n === ticket.current) setPanel({ tap, entry, request: n, target });
        },
        () => {
          if (n === ticket.current) setPanel({ tap, failed: true, request: n });
        },
      )
      .finally(() => refresh().catch(() => undefined));
  }
  function confirmDelete() {
    Alert.alert(t.delete, article.title + '\n\n' + t.deleteHelp, [
      { text: t.cancel, style: 'cancel' },
      {
        text: t.delete,
        style: 'destructive',
        onPress: async () => {
          try {
            removeImages(await deleteArticle(db, id));
            close();
          } catch {
            Alert.alert(t.articleChangeFailed, t.saveHelp);
          }
        },
      },
    ]);
  }
  function toggle(action: 'font' | 'more') {
    ticket.current++;
    setPanel(panel === action ? null : action);
  }
  const message = [styles.message, { color: colors.muted }];
  return (
    <KeyboardAvoidingView
      style={{ flex: 1 }}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <View style={{ height: 3, backgroundColor: colors.stroke }}>
        <View
          style={{
            height: 3,
            width: (progress * 100 + '%') as `${number}%`,
            backgroundColor: colors.accent,
          }}
        />
      </View>
      {/* Keep the WebView's origin and height fixed as the controls change. */}
      <View testID="reader-viewport" style={styles.viewport}>
        <WebView<object>
          {...isolatedWeb}
          testID="reader"
          style={{ backgroundColor: colors.background }}
          source={source}
          ref={web}
          menuItems={selectionMenu}
          onCustomMenuSelection={async ({ nativeEvent }) => {
            const { selectedText, key } = nativeEvent;
            if (typeof selectedText !== 'string') return;
            if (key === 'copy' && selectedText) {
              if (!(await setStringAsync(selectedText).catch(() => false)))
                Alert.alert(t.copyFailed);
            } else if (key === 'translate') {
              if (selectedText.trim().length > 160) return Alert.alert(t.selectionHelp);
              web.current?.injectJavaScript(
                'window.translateSelection(' + literal(selectedText) + ');true;',
              );
            }
          }}
          onError={failed}
          onRenderProcessGone={failed}
          onContentProcessDidTerminate={failed}
          onMessage={({ nativeEvent }) => {
            const event = readerMessage(nativeEvent.data, article);
            if (!event) return;
            if (event.kind === 'ready') {
              if (!ready)
                db.runAsync('UPDATE articles SET last_read_at=? WHERE id=?', Date.now(), id).catch(
                  () => setWarning(t.positionError),
                );
              setReady(true);
              return;
            }
            if (event.kind === 'invalidSelection') {
              Alert.alert(t.selectionHelp);
              return;
            }
            if (event.kind === 'tap') {
              lookup(event);
              return;
            }
            setProgress(event.progress);
            if (event.kind === 'bar') {
              setShow(event.show);
              return;
            }
            savePosition(db, id, event.offset, event.progress).catch(() =>
              setWarning(t.positionError),
            );
          }}
        />
        {!ready && (
          <View
            style={[StyleSheet.absoluteFill, styles.center, { backgroundColor: colors.background }]}
          >
            <ActivityIndicator color={colors.accent} />
          </View>
        )}
        {(show || panel || !!warning) && (
          <View
            testID="reader-toolbar"
            style={[styles.toolbar, { backgroundColor: colors.background }]}
          >
            {(show || panel) && (
              <View style={styles.row}>
                <Action label={t.close} onPress={close} />
                <Text
                  numberOfLines={1}
                  style={{ flex: 1, color: colors.muted, textAlign: 'center' }}
                >
                  {domain(url)}
                </Text>
                <Action
                  label={t.fontLabel}
                  hint={t.font}
                  selected={panel === 'font'}
                  onPress={() => toggle('font')}
                />
                <Action
                  label="•••"
                  hint={t.more}
                  selected={panel === 'more'}
                  onPress={() => toggle('more')}
                />
              </View>
            )}
            {!!warning && <Text style={message}>{warning}</Text>}
          </View>
        )}
        {!panel && show && !item.marks.length && (
          <View
            pointerEvents="none"
            testID="reader-hint"
            style={[styles.hint, { backgroundColor: colors.background }]}
          >
            <Text style={[message, { textAlign: 'center' }]}>{t.hint}</Text>
          </View>
        )}
      </View>
      {word && (
        <WordCard
          key={word.request}
          word={word}
          dismiss={dismiss}
          configure={configure}
          retry={() => lookup(word.tap, true, word.entry?.translation ? word.target : undefined)}
          chooseLanguage={(target) => lookup(word.tap, true, target)}
          reveal={() =>
            web.current?.injectJavaScript(
              'requestAnimationFrame(()=>window.revealWord(' + word.tap.start + '));true;',
            )
          }
          changed={(entry) => {
            if (ticket.current === word.request) setPanel({ ...word, entry });
          }}
          removed={() => {
            web.current?.injectJavaScript(
              'window.removeMark(' + word.tap.start + ',' + literal(word.tap.surface) + ');true;',
            );
            if (ticket.current === word.request) dismiss();
          }}
        />
      )}
      {(panel === 'font' || panel === 'more') && (
        <ScrollView
          style={[styles.sheet, { backgroundColor: colors.surface, borderColor: colors.stroke }]}
          contentContainerStyle={{ paddingHorizontal: 18, paddingVertical: 10, gap: 8 }}
        >
          <View style={styles.row}>
            <Text
              selectable
              style={{ fontFamily: serif, fontSize: 25, color: colors.title, flex: 1 }}
            >
              {panel === 'font' ? t.font : t.more}
            </Text>
            <Action label="✕" hint={t.close} onPress={dismiss} />
          </View>
          {panel === 'font' && <Options style={style} update={update} />}
          {panel === 'more' && (
            <>
              {url && (
                <>
                  <Action label={t.original} onPress={() => browse(url)} />
                  <Action label={t.again} onPress={() => replace(id, url)} />
                </>
              )}
              <Action label={t.delete} onPress={confirmDelete} />
            </>
          )}
        </ScrollView>
      )}
    </KeyboardAvoidingView>
  );
}
const styles = StyleSheet.create({
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 12 },
  row: { flexDirection: 'row', alignItems: 'center' },
  viewport: { flex: 1 },
  toolbar: { position: 'absolute', top: 0, left: 0, right: 0, paddingHorizontal: 6 },
  hint: { position: 'absolute', bottom: 0, left: 0, right: 0, padding: 10 },
  sheet: {
    maxHeight: '46%',
    flexGrow: 0,
    borderTopWidth: 1,
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
  },
  message: { fontSize: 15, lineHeight: 22 },
});

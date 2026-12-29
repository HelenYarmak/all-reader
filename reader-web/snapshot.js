/* exported captureArticle */
// Runs in the untrusted article tab. Only a snapshot crosses to the local parser.
function captureArticle(manual) {
  const post = (value) => window.ReactNativeWebView.postMessage(JSON.stringify(value));
  function capture() {
    try {
      const wall = document.querySelectorAll(
        '[aria-modal="true"],dialog[open],iframe[src*="captcha"],[id*="consent"][role="dialog"],[class*="paywall"]',
      );
      const blocked =
        Array.from(wall).some((el) => {
          const rect = el.getBoundingClientRect();
          const style = getComputedStyle(el);
          return (
            style.visibility !== 'hidden' &&
            style.opacity !== '0' &&
            rect.width > 100 &&
            rect.height > 48 &&
            rect.top < innerHeight &&
            rect.bottom > 0
          );
        }) ||
        /captcha|just a moment|verify you are human|sign in to continue/i.test(document.title);
      if (blocked) return post({ kind: 'blocked' });
      const doc = document.documentElement.cloneNode(true);
      doc
        .querySelectorAll(
          'script:not([type="application/ld+json"]),style,iframe,svg,template,object,embed,form',
        )
        .forEach((el) => el.remove());
      doc.querySelectorAll('img[src^="data:"]').forEach((el) => el.removeAttribute('src'));
      const html = doc.outerHTML;
      if (html.length > 3500000) return post({ kind: 'blocked' });
      post({ kind: 'snapshot', html, url: location.href });
    } catch {
      post({ kind: 'blocked' });
    }
  }
  if (manual) return capture();
  let timer;
  const observer = new MutationObserver(schedule);
  function finish() {
    clearTimeout(timer);
    clearTimeout(limit);
    observer.disconnect();
    capture();
  }
  function schedule() {
    clearTimeout(timer);
    timer = setTimeout(finish, 700);
  }
  const limit = setTimeout(finish, 4000);
  observer.observe(document.documentElement, {
    childList: true,
    subtree: true,
    characterData: true,
  });
  schedule();
}

// Runs in the extension's ISOLATED world so it can talk to the background service worker.
// content.js (MAIN world) posts messages here; we relay them to background.js.
const expectedOrigin = `chrome-extension://${chrome.runtime.id}`;
const isInBetterMessages =
  window !== window.top &&
  Array.from(window.location.ancestorOrigins || []).includes(expectedOrigin);

if (isInBetterMessages) {
  window.addEventListener('message', (event) => {
    if (event.source !== window) return;
    const data = event.data;
    if (!data || data.source !== 'bettermessages') return;
    if (data.type === 'copy-code' && data.text) {
      chrome.runtime.sendMessage({ type: 'copy-to-clipboard', text: String(data.text) });
    } else if (data.type === 'pairing-required') {
      chrome.runtime.sendMessage({ type: 'pairing-required' });
    }
  });
} else if (window === window.top) {
  // In a regular tab, only watch for pairing completion if BetterMessages opened this tab for pairing
  chrome.runtime.sendMessage({ type: 'is-pairing-tab' }, (resp) => {
    if (chrome.runtime.lastError || !resp?.isPairingTab) return;

    let completeTimer = null;
    let notified = false;

    function isPairedViewReady() {
      if (!/\/conversations(\/|$)/.test(location.pathname)) return false;
      return Boolean(
        document.querySelector('.main-container') &&
          document.querySelector('mws-conversations-list, mw-main-nav')
      );
    }

    function checkPairingComplete() {
      if (notified) return;
      if (isPairedViewReady()) {
        if (!completeTimer) {
          // Give Google Messages a moment to finish persisting pairing cookies/storage
          completeTimer = setTimeout(() => {
            completeTimer = null;
            if (!notified && isPairedViewReady()) {
              notified = true;
              observer.disconnect();
              chrome.runtime.sendMessage({ type: 'pairing-complete' });
            }
          }, 1500);
        }
      } else if (completeTimer) {
        clearTimeout(completeTimer);
        completeTimer = null;
      }
    }

    const observer = new MutationObserver(checkPairingComplete);
    observer.observe(document.documentElement, { childList: true, subtree: true });
    checkPairingComplete();
  });
}

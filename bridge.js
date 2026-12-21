// Runs in the extension's ISOLATED world so it can talk to the background service worker.
// content.js (MAIN world) posts messages here; we relay them to background.js.
const expectedOrigin = `chrome-extension://${chrome.runtime.id}`;
const isInBetterMessages =
  window !== window.top &&
  Array.from(window.location.ancestorOrigins || []).includes(expectedOrigin);

if (isInBetterMessages) {
  const DEFAULT_SETTINGS = {
    hidePhoneOnly: false,
    singleInstance: false,
    returnToLastConversation: true,
    copySecurityCodes: true,
    activeWindow: 'yesterday',
    showNewChatsInMyTurnOnce: false,
  };

  function pushSettingsToMain(raw) {
    const settings = { ...DEFAULT_SETTINGS, ...(raw || {}) };
    window.postMessage(
      { source: 'bettermessages-bridge', type: 'settings-updated', settings },
      '*'
    );
  }

  function loadAndPushSettings() {
    chrome.storage.local.get('userSettings', (res) => {
      if (chrome.runtime.lastError) return;
      pushSettingsToMain(res?.userSettings);
    });
  }

  const MAX_PARTICIPATION_ENTRIES = 200;

  function pushParticipationToMain(raw) {
    const map = raw && typeof raw === 'object' ? raw : {};
    window.postMessage(
      { source: 'bettermessages-bridge', type: 'participation-updated', map },
      '*'
    );
  }

  function loadAndPushParticipation() {
    chrome.storage.sync.get('participationMap', (res) => {
      if (chrome.runtime.lastError) return;
      pushParticipationToMain(res?.participationMap);
    });
  }

  loadAndPushSettings();
  loadAndPushParticipation();

  chrome.storage.onChanged.addListener((changes, areaName) => {
    if (areaName === 'local' && changes.userSettings) {
      pushSettingsToMain(changes.userSettings.newValue);
    } else if (areaName === 'sync' && changes.participationMap) {
      pushParticipationToMain(changes.participationMap.newValue);
    }
  });

  window.addEventListener('message', (event) => {
    if (event.source !== window) return;
    const data = event.data;
    if (!data || data.source !== 'bettermessages') return;
    if (data.type === 'copy-code' && data.text) {
      chrome.runtime.sendMessage({ type: 'copy-to-clipboard', text: String(data.text) });
    } else if (data.type === 'pairing-required') {
      chrome.runtime.sendMessage({ type: 'pairing-required' });
    } else if (data.type === 'request-settings') {
      loadAndPushSettings();
    } else if (data.type === 'request-participation') {
      loadAndPushParticipation();
    } else if (data.type === 'update-settings' && data.patch && typeof data.patch === 'object') {
      chrome.storage.local.get('userSettings', (res) => {
        if (chrome.runtime.lastError) return;
        const merged = { ...DEFAULT_SETTINGS, ...(res?.userSettings || {}), ...data.patch };
        chrome.storage.local.set({ userSettings: merged });
      });
    } else if (data.type === 'update-participation' && data.patch && typeof data.patch === 'object') {
      chrome.storage.sync.get('participationMap', (res) => {
        if (chrome.runtime.lastError) return;
        const next = { ...(res?.participationMap || {}) };
        for (const [slug, status] of Object.entries(data.patch)) {
          const isAck = typeof status === 'string' && status.startsWith('a:') && status.length <= 48;
          if (status !== 'p' && status !== 'o' && status !== 's' && !isAck) continue;
          // Refresh key order so most recently updated threads stay newest
          delete next[slug];
          next[slug] = status;
        }
        const keys = Object.keys(next);
        if (keys.length > MAX_PARTICIPATION_ENTRIES) {
          for (const oldKey of keys.slice(0, keys.length - MAX_PARTICIPATION_ENTRIES)) {
            delete next[oldKey];
          }
        }
        chrome.storage.sync.set({ participationMap: next });
      });
    }
  });
} else if (window === window.top) {
  // In a regular tab, only watch for pairing completion if BetterMessages opened this tab for pairing
  chrome.runtime.sendMessage({ type: 'is-pairing-tab' }, (resp) => {
    if (chrome.runtime.lastError || !resp?.isPairingTab) return;

    let notified = false;

    function isPairedViewReady() {
      if (!/\/conversations(\/|$)/.test(location.pathname)) return false;
      return Boolean(
        document.querySelector('.main-container') &&
          document.querySelector('mws-conversations-list, mw-main-nav')
      );
    }

    function checkPairingComplete() {
      if (notified || !isPairedViewReady()) return;
      notified = true;
      observer.disconnect();
      chrome.runtime.sendMessage({ type: 'pairing-complete' });
    }

    const observer = new MutationObserver(checkPairingComplete);
    observer.observe(document.documentElement, { childList: true, subtree: true });
    checkPairingComplete();
  });
}

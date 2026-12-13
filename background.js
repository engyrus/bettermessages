chrome.sidePanel
  .setPanelBehavior({ openPanelOnActionClick: true })
  .catch((error) => console.error(error));

function clearCachedFramingHeaders() {
  chrome.browsingData.remove(
    { origins: ["https://messages.google.com"] },
    { serviceWorkers: true, cacheStorage: true, cache: true }
  );
}

// Copy verification codes to the clipboard via an offscreen document
// (works even when the side panel doesn't have focus)
async function ensureOffscreenDocument() {
  const existing = await chrome.runtime.getContexts({ contextTypes: ['OFFSCREEN_DOCUMENT'] });
  if (existing.length > 0) return;
  await chrome.offscreen.createDocument({
    url: 'offscreen.html',
    reasons: ['CLIPBOARD'],
    justification: 'Copy verification codes from incoming messages to the clipboard',
  });
}

const MESSAGES_URL = 'https://messages.google.com/web/';
const AUTO_PAIR_COOLDOWN_MS = 15000;

let pairingTabId = null;
let lastAutoPairCompletedAt = 0;

async function openOrFocusPairingTab() {
  if (pairingTabId !== null) {
    try {
      await chrome.tabs.update(pairingTabId, { active: true });
      return;
    } catch (_) {
      pairingTabId = null;
    }
  }
  const tab = await chrome.tabs.create({ url: MESSAGES_URL, active: true });
  pairingTabId = tab.id ?? null;
}

function notifySidePanel(message) {
  chrome.runtime.sendMessage(message).catch(() => {});
}

chrome.tabs.onRemoved.addListener((tabId) => {
  if (tabId === pairingTabId) {
    pairingTabId = null;
  }
});

// Keep service worker alive while sidepanel is waiting for pairing to finish
chrome.runtime.onConnect.addListener((port) => {
  if (port.name !== 'pairing-wait') return;
});

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (msg?.type === 'copy-to-clipboard' && msg.text) {
    ensureOffscreenDocument()
      .then(() =>
        chrome.runtime.sendMessage({ target: 'offscreen', type: 'write-clipboard', text: msg.text })
      )
      .catch((error) => console.error(error));
    return;
  }

  if (msg?.type === 'pairing-required') {
    notifySidePanel({ type: 'show-pairing-prompt' });
    // Avoid an infinite tab-opening loop if pairing just completed moments ago
    if (Date.now() - lastAutoPairCompletedAt > AUTO_PAIR_COOLDOWN_MS) {
      openOrFocusPairingTab().catch((error) => console.error(error));
    }
    return;
  }

  if (msg?.type === 'open-pairing-tab') {
    openOrFocusPairingTab().catch((error) => console.error(error));
    return;
  }

  if (msg?.type === 'cancel-pairing') {
    pairingTabId = null;
    return;
  }

  if (msg?.type === 'get-pairing-state') {
    sendResponse({ pairingActive: pairingTabId !== null });
    return;
  }

  if (msg?.type === 'is-pairing-tab') {
    sendResponse({ isPairingTab: Boolean(sender.tab?.id && sender.tab.id === pairingTabId) });
    return;
  }

  if (msg?.type === 'pairing-complete') {
    if (!sender.tab?.id || sender.tab.id !== pairingTabId) return;
    const completedTabId = pairingTabId;
    pairingTabId = null;
    lastAutoPairCompletedAt = Date.now();
    chrome.tabs.remove(completedTabId).catch(() => {});
    notifySidePanel({ type: 'pairing-complete' });
  }
});

chrome.runtime.onInstalled.addListener(clearCachedFramingHeaders);
chrome.runtime.onStartup.addListener(clearCachedFramingHeaders);

const openPanelPorts = new Map();
let cachedSingleInstance = false;

async function configureSidePanelBehavior(singleInstanceOverride) {
  let singleInstance = singleInstanceOverride;
  if (typeof singleInstance !== 'boolean') {
    const { userSettings } = await chrome.storage.local.get('userSettings');
    singleInstance = Boolean(userSettings?.singleInstance);
  }
  cachedSingleInstance = Boolean(singleInstance);
  await chrome.sidePanel
    .setPanelBehavior({ openPanelOnActionClick: !singleInstance })
    .catch((error) => console.error(error));
}

configureSidePanelBehavior();

chrome.storage.onChanged.addListener((changes, areaName) => {
  if (areaName !== 'local' || !changes.userSettings) return;
  const next = Boolean(changes.userSettings.newValue?.singleInstance);
  configureSidePanelBehavior(next);
});

// MUST remain synchronous before chrome.sidePanel.open() to preserve the user gesture.
function handleOpenOrFocusPanel(tab, enforceSingleInstance) {
  const currentWindowId = tab?.windowId;
  let existingOtherWindowId = null;
  let openInCurrentWindow = false;

  for (const winId of openPanelPorts.keys()) {
    if (winId === currentWindowId) openInCurrentWindow = true;
    else if (existingOtherWindowId === null) existingOtherWindowId = winId;
  }

  if (enforceSingleInstance && existingOtherWindowId !== null) {
    chrome.windows.update(existingOtherWindowId, { focused: true }).catch(() => {
      openPanelPorts.delete(existingOtherWindowId);
    });
    return;
  }

  if (openInCurrentWindow) {
    if (typeof chrome.sidePanel.close === 'function' && typeof currentWindowId === 'number') {
      chrome.sidePanel.close({ windowId: currentWindowId }).catch(() => {});
    }
    return;
  }

  if (typeof currentWindowId === 'number') {
    chrome.sidePanel.open({ windowId: currentWindowId }).catch(console.error);
  }
}

// Fires when singleInstance is enabled (openPanelOnActionClick: false)
chrome.action.onClicked.addListener((tab) => {
  handleOpenOrFocusPanel(tab, true);
});

// Handles the named open hotkey in both single- and multi-instance modes
chrome.commands.onCommand.addListener((command, tab) => {
  if (command === 'open-sidebar') {
    handleOpenOrFocusPanel(tab, cachedSingleInstance);
  }
});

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
const BUSINESS_REPORT_URL = 'https://example.com/report-business';
const AUTO_PAIR_COOLDOWN_MS = 15000;
const AUTH_URL_RE = /^https:\/\/(accounts\.google\.com\/|messages\.google\.com\/web\/(?:u\/\d+\/)?(?:authentication|welcome)(?:[/?#]|$))/i;
const CONVERSATIONS_URL_RE = /^https:\/\/messages\.google\.com\/web\/(?:u\/\d+\/)?conversations(?:[/?#]|$)/i;

let pairingTabId = null;
let pairingTabSawAuth = false;
let lastAutoPairCompletedAt = 0;

function completePairingTab(tabId) {
  if (tabId === null || tabId !== pairingTabId) return;
  pairingTabId = null;
  pairingTabSawAuth = false;
  lastAutoPairCompletedAt = Date.now();
  chrome.tabs.remove(tabId).catch(() => {});
  notifySidePanel({ type: 'pairing-complete' });
}

async function openOrFocusPairingTab() {
  if (pairingTabId !== null) {
    try {
      await chrome.tabs.update(pairingTabId, { active: true });
      return;
    } catch (_) {
      pairingTabId = null;
      pairingTabSawAuth = false;
    }
  }
  pairingTabSawAuth = false;
  const tab = await chrome.tabs.create({ url: MESSAGES_URL, active: true });
  pairingTabId = tab.id ?? null;
}

function notifySidePanel(message) {
  chrome.runtime.sendMessage(message).catch(() => {});
}

chrome.tabs.onRemoved.addListener((tabId) => {
  if (tabId === pairingTabId) {
    pairingTabId = null;
    pairingTabSawAuth = false;
  }
});

chrome.tabs.onUpdated.addListener((tabId, changeInfo) => {
  if (tabId !== pairingTabId || !changeInfo.url) return;
  if (AUTH_URL_RE.test(changeInfo.url)) {
    pairingTabSawAuth = true;
    return;
  }
  if (pairingTabSawAuth && CONVERSATIONS_URL_RE.test(changeInfo.url)) {
    completePairingTab(tabId);
  }
});

// Track live side panel windows and keep service worker alive while waiting for pairing
chrome.runtime.onConnect.addListener((port) => {
  const match = port.name.match(/^panel-window:(\d+)$/);
  if (match) {
    const windowId = Number.parseInt(match[1], 10);
    openPanelPorts.set(windowId, port);
    configureSidePanelBehavior(); // refresh cachedSingleInstance
    port.onDisconnect.addListener(() => {
      if (openPanelPorts.get(windowId) === port) openPanelPorts.delete(windowId);
    });
    return;
  }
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
    pairingTabSawAuth = false;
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
    completePairingTab(sender.tab.id);
    return;
  }

  if (msg?.type === 'report-business' && msg.number) {
    const action = msg.action === 'not-business' ? 'not-business' : 'business';
    const params = new URLSearchParams({
      number: String(msg.number),
      action,
    });
    const url = `${BUSINESS_REPORT_URL}?${params.toString()}`;
    chrome.tabs.create({ url, active: true }).catch((error) => console.error(error));
  }
});

chrome.runtime.onInstalled.addListener(() => {
  clearCachedFramingHeaders();
  configureSidePanelBehavior();
});
chrome.runtime.onStartup.addListener(() => {
  clearCachedFramingHeaders();
  configureSidePanelBehavior();
});

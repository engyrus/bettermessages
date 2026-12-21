const MESSAGES_ORIGIN = 'https://messages.google.com';
const MESSAGES_URL = `${MESSAGES_ORIGIN}/web/`;
const VALID_CONV_HREF_RE = /^\/web\/(?:u\/\d+\/)?conversations\/(?!new$|archived$|spam$)[^/?#]+$/i;

async function getInitialMessagesUrl() {
  try {
    const { userSettings, lastConversationHref } = await chrome.storage.local.get([
      'userSettings',
      'lastConversationHref',
    ]);
    const shouldRestore = userSettings?.returnToLastConversation !== false;
    if (
      shouldRestore &&
      typeof lastConversationHref === 'string' &&
      VALID_CONV_HREF_RE.test(lastConversationHref)
    ) {
      return `${MESSAGES_ORIGIN}${lastConversationHref}`;
    }
  } catch (_) {}
  return MESSAGES_URL;
}

const frame = document.getElementById('messages-frame');
const pairingView = document.getElementById('pairing-view');
const openTabBtn = document.getElementById('open-pairing-tab-btn');
const retryBtn = document.getElementById('retry-sidebar-btn');

let keepAlivePort = null;

// Register this side panel's window with the service worker for single-instance support
chrome.windows.getCurrent().then((win) => {
  if (typeof win?.id === 'number') {
    chrome.runtime.connect({ name: `panel-window:${win.id}` });
  }
}).catch(() => {});

function startKeepAlive() {
  if (keepAlivePort) return;
  try {
    keepAlivePort = chrome.runtime.connect({ name: 'pairing-wait' });
    keepAlivePort.onDisconnect.addListener(() => {
      keepAlivePort = null;
    });
  } catch (_) {}
}

function stopKeepAlive() {
  if (!keepAlivePort) return;
  try {
    keepAlivePort.disconnect();
  } catch (_) {}
  keepAlivePort = null;
}

function showPairingPrompt() {
  frame.hidden = true;
  if (frame.src !== 'about:blank') {
    frame.src = 'about:blank';
  }
  pairingView.hidden = false;
  startKeepAlive();
}

async function loadMessagesInSidebar() {
  stopKeepAlive();
  pairingView.hidden = true;
  frame.hidden = false;
  frame.src = await getInitialMessagesUrl();
}

openTabBtn.addEventListener('click', () => {
  chrome.runtime.sendMessage({ type: 'open-pairing-tab' });
});

retryBtn.addEventListener('click', () => {
  chrome.runtime.sendMessage({ type: 'cancel-pairing' });
  loadMessagesInSidebar();
});

chrome.runtime.onMessage.addListener((msg) => {
  if (msg?.type === 'show-pairing-prompt') {
    showPairingPrompt();
  } else if (msg?.type === 'pairing-complete') {
    loadMessagesInSidebar();
  }
});

// Check if a pairing tab is already in progress; otherwise load Messages (deep-linking last chat if enabled)
chrome.runtime.sendMessage({ type: 'get-pairing-state' }, (resp) => {
  if (!chrome.runtime.lastError && resp?.pairingActive) {
    showPairingPrompt();
  } else {
    loadMessagesInSidebar();
  }
});

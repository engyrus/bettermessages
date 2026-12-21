const MESSAGES_URL = 'https://messages.google.com/web/';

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

function loadMessagesInSidebar() {
  stopKeepAlive();
  pairingView.hidden = true;
  frame.hidden = false;
  frame.src = MESSAGES_URL;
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

// If a pairing tab is already in progress when the side panel opens, show the prompt
chrome.runtime.sendMessage({ type: 'get-pairing-state' }, (resp) => {
  if (chrome.runtime.lastError) return;
  if (resp?.pairingActive) {
    showPairingPrompt();
  }
});

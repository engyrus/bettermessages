(() => {
const isInBetterMessages =
  window !== window.top &&
  Array.from(window.location.ancestorOrigins || []).some((origin) =>
    origin.startsWith('chrome-extension://')
  );
if (!isInBetterMessages) return;

document.documentElement.classList.add('bettermessages-active');

const LAST_CONV_STORAGE_KEY = 'bettermessages_last_conv';

const CLIPBOARD_SVG = `
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 -960 960 960" width="18" height="18" fill="currentColor">
  <path d="M200-120q-33 0-56.5-23.5T120-200v-560q0-33 23.5-56.5T200-840h167q11-35 43-57.5t70-22.5q40 0 71.5 22.5T594-840h166q33 0 56.5 23.5T840-760v560q0 33-23.5 56.5T760-120H200Zm0-80h560v-560h-80v120H280v-120h-80v560Zm280-560q17 0 28.5-11.5T520-800q0-17-11.5-28.5T480-840q-17 0-28.5 11.5T440-800q0 17 11.5 28.5T480-760Z"/>
</svg>`;

const CHECK_SVG = `
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 -960 960 960" width="18" height="18" fill="currentColor">
  <path d="M382-240 154-468l57-57 171 171 367-367 57 57-424 424Z"/>
</svg>`;

const TRASH_SVG = `
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 -960 960 960" width="18" height="18" fill="currentColor">
  <path d="M280-120q-33 0-56.5-23.5T200-200v-520h-40v-80h200v-40h240v40h200v80h-40v520q0 33-23.5 56.5T680-120H280Zm400-600H280v520h400v-520ZM360-280h80v-360h-80v360Zm160 0h80v-360h-80v360ZM280-720v520-520Z"/>
</svg>`;

const BACK_ARROW_SVG = `
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 -960 960 960" width="20" height="20" fill="currentColor">
  <path d="m313-440 224 224-57 56-320-320 320-320 57 56-224 224h487v80H313Z"/>
</svg>`;

const BACK_BUTTON_SELECTOR = [
  'mw-conversation-header [data-e2e-header-back-button]',
  'mw-conversation-header [data-e2e-back-button]',
  'mw-conversation-header a[href$="/conversations"]',
  'mw-conversation-header .back-button',
  'mw-conversation-header a[aria-label*="Back" i]',
  'mw-conversation-header button[aria-label*="Back" i]',
  'mws-header [data-e2e-header-back-button]',
  'mws-header [data-e2e-back-button]',
  'mws-header a[href$="/conversations"]',
  'mws-header .back-button',
  'mws-header a[aria-label*="Back" i]',
  'mws-header button[aria-label*="Back" i]',
].join(', ');

let pendingRestore = null;
let restoreTimer = null;
try {
  const raw = localStorage.getItem(LAST_CONV_STORAGE_KEY);
  if (raw) {
    pendingRestore = JSON.parse(raw);
  }
} catch (_) {}

function getConvListItemComponent(itemEl) {
  return findAngularComponent(
    itemEl,
    (item) => item.Ha && typeof item.getConversationId === 'function'
  );
}

function saveActiveConversation(slug) {
  const selectedLink = document.querySelector(
    'mws-conversation-list-item a.list-item.selected, mws-conversation-list-item a.list-item[aria-selected="true"]'
  );
  const itemEl = selectedLink?.closest('mws-conversation-list-item');
  const comp = itemEl ? getConvListItemComponent(itemEl) : null;
  const href = selectedLink?.getAttribute('href') || `/web/conversations/${slug}`;
  const data = {
    slug,
    href,
    id: comp?.Ha?.id || null,
  };
  try {
    localStorage.setItem(LAST_CONV_STORAGE_KEY, JSON.stringify(data));
  } catch (_) {}
  window.postMessage({ source: 'bettermessages', type: 'update-last-conv', href }, '*');
}

function findMatchingConversationLink(target) {
  const items = document.querySelectorAll('mws-conversation-list-item');
  for (const itemEl of items) {
    const link = itemEl.querySelector('a.list-item');
    if (!link) continue;
    const href = link.getAttribute('href') || '';
    const comp = getConvListItemComponent(itemEl);
    const compId = comp?.Ha?.id;
    const compSlug = comp?.getConversationId?.();

    if (
      (target.id && compId && String(compId) === String(target.id)) ||
      (target.slug && compSlug && String(compSlug) === String(target.slug)) ||
      (target.href && href === target.href) ||
      (target.slug && href.endsWith(`/conversations/${target.slug}`))
    ) {
      return link;
    }
  }
  return null;
}

function isBlockingDialogOpen() {
  return Boolean(document.querySelector('mat-dialog-container, .cdk-overlay-pane mat-dialog-container'));
}

function trackAndRestoreConversation() {
  if (!bmSettings.returnToLastConversation) {
    pendingRestore = null;
    if (restoreTimer) {
      clearTimeout(restoreTimer);
      restoreTimer = null;
    }
    return;
  }

  const match = location.pathname.match(/\/conversations\/([^/?#]+)$/);
  const activeSlug = match && match[1] !== 'new' ? match[1] : null;

  if (activeSlug) {
    pendingRestore = null;
    if (restoreTimer) {
      clearTimeout(restoreTimer);
      restoreTimer = null;
    }
    saveActiveConversation(activeSlug);
    return;
  }

  // Wait if a modal dialog (like "Use Google Messages here?") is currently on screen
  if (isBlockingDialogOpen()) {
    if (!pendingRestore) {
      try {
        const raw = localStorage.getItem(LAST_CONV_STORAGE_KEY);
        if (raw) pendingRestore = JSON.parse(raw);
      } catch (_) {}
    }
    return;
  }

  if (!pendingRestore || restoreTimer) return;

  // Wait until the conversation list has rendered its items in the DOM
  const link = findMatchingConversationLink(pendingRestore);
  if (!link) return;

  // If the remembered conversation is pinned, open it immediately with no delay
  const itemEl = link.closest('mws-conversation-list-item');
  if (itemEl && isConversationPinned(itemEl)) {
    pendingRestore = null;
    link.click();
    return;
  }

  restoreTimer = setTimeout(() => {
    restoreTimer = null;
    if (!pendingRestore || isBlockingDialogOpen()) return;
    const targetLink = findMatchingConversationLink(pendingRestore);
    pendingRestore = null;
    if (targetLink) {
      targetLink.click();
    }
  }, 50);
}

function decorateStartChatIcon(btn) {
  const link = btn.querySelector('a.fab, button.fab');
  if (link && !link.getAttribute('title')) {
    link.setAttribute('title', 'Start chat');
    link.setAttribute('aria-label', 'Start chat');
  }

  const svg = btn.querySelector('.fab-icon svg');
  if (svg && !svg.querySelector('.bettermessages-plus')) {
    const ns = 'http://www.w3.org/2000/svg';
    const plus = document.createElementNS(ns, 'path');
    plus.setAttribute('class', 'bettermessages-plus');
    plus.setAttribute('d', 'M12 7.1v5M9.5 9.6h5');
    plus.setAttribute('stroke', 'currentColor');
    plus.setAttribute('stroke-width', '2');
    plus.setAttribute('stroke-linecap', 'round');
    svg.appendChild(plus);
  }
}

function relocateStartChatButton() {
  const existingBtn = document.querySelector('mw-fab-link.start-chat');
  if (existingBtn) {
    decorateStartChatIcon(existingBtn);
  }

  // Look for a newly rendered Start Chat button inside mw-main-nav
  const navStartBtn = document.querySelector('mw-main-nav .main-nav-header > mw-fab-link.start-chat');
  if (!navStartBtn) return;

  decorateStartChatIcon(navStartBtn);

  // Target 1: Google Account mode header (next to the Google account icon)
  const rightAligned = document.querySelector('mw-branded-header .right-aligned');
  const accountSwitcher = rightAligned?.querySelector('mw-accountswitcher');
  if (rightAligned && accountSwitcher) {
    rightAligned.querySelectorAll('mw-fab-link.start-chat').forEach((el) => {
      if (el !== navStartBtn) el.remove();
    });
    rightAligned.insertBefore(navStartBtn, accountSwitcher);
    return;
  }

  // Target 2: QR-code mode header (next to the 3-dot menu icon)
  const qrHeader = document.querySelector('mw-main-nav .new-chat-header');
  const navMenu = qrHeader?.querySelector('mw-main-nav-menu');
  if (qrHeader && navMenu) {
    qrHeader.querySelectorAll('mw-fab-link.start-chat').forEach((el) => {
      if (el !== navStartBtn) el.remove();
    });
    qrHeader.insertBefore(navStartBtn, navMenu);
  }
}

function clearRememberedConversation() {
  explicitBackUntil = Date.now() + 2000;
  lastActiveConvState = null;
  document.documentElement.classList.remove('bettermessages-advancing');
  pendingRestore = null;
  if (restoreTimer) {
    clearTimeout(restoreTimer);
    restoreTimer = null;
  }
  try {
    localStorage.removeItem(LAST_CONV_STORAGE_KEY);
  } catch (_) {}
  window.postMessage({ source: 'bettermessages', type: 'update-last-conv', href: null }, '*');
}

function findOriginalBackButton() {
  return document.querySelector(BACK_BUTTON_SELECTOR);
}

function isInConversationView() {
  if (!document.querySelector('.main-container:not(.main-page)')) return false;
  const match = location.pathname.match(/\/conversations\/([^/?#]+)$/);
  if (match && !['archived', 'spam'].includes(match[1])) return true;
  return Boolean(findOriginalBackButton());
}

function syncHeaderBackButton() {
  const rightAligned = document.querySelector('mw-branded-header .right-aligned');
  if (!rightAligned) {
    document.documentElement.classList.remove('bettermessages-has-header-back');
    return;
  }

  let backBtn = document.getElementById('bettermessages-back-btn');
  if (!backBtn) {
    backBtn = document.createElement('button');
    backBtn.type = 'button';
    backBtn.id = 'bettermessages-back-btn';
    backBtn.title = 'Back to conversations';
    backBtn.setAttribute('aria-label', 'Back to conversations');
    backBtn.innerHTML = BACK_ARROW_SVG;
    backBtn.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      clearRememberedConversation();
      const origBack = findOriginalBackButton();
      if (origBack) {
        origBack.click();
      } else {
        history.back();
      }
    });
  }

  const anchor =
    rightAligned.querySelector('mw-fab-link.start-chat') ||
    rightAligned.querySelector('mw-accountswitcher');
  if (anchor && (backBtn.parentElement !== rightAligned || backBtn.nextElementSibling !== anchor)) {
    rightAligned.insertBefore(backBtn, anchor);
  }

  const show = isInConversationView();
  backBtn.hidden = !show;
  document.documentElement.classList.toggle('bettermessages-has-header-back', show);
}

// Shorten URLs to scheme + hostname, with "..." if anything follows (path, query, hash)
function shortenUrls(text) {
  return text.replace(/\bhttps?:\/\/[^\s/?#]+[^\s]*/gi, (url) => {
    const m = url.match(/^(https?:\/\/[^\s/?#]+)(.*)$/i);
    if (!m) return url;
    const [, origin, rest] = m;
    // Keep trailing sentence punctuation (e.g. "see https://x.com.") outside the URL
    const trailing = rest.match(/[.,!?;:)\]]*$/)[0];
    const path = rest.slice(0, rest.length - trailing.length);
    return (path && path !== '/' ? `${origin}/...` : `${origin}/`) + trailing;
  });
}

function syncConversationRailTooltips() {
  const items = document.querySelectorAll('mws-conversation-list-item .list-item');
  items.forEach((link) => {
    const nameEl = link.querySelector('[data-e2e-conversation-name], .conversation-name, .name');
    const name = nameEl?.textContent?.trim();
    if (!name) return;
    // The last-message preview is already rendered (just hidden in the rail), so reuse it
    const snippetEl = link.querySelector('mws-conversation-snippet, .snippet-text');
    const rawSnippet = snippetEl?.textContent?.replace(/\s+/g, ' ').trim();
    const snippet = rawSnippet ? shortenUrls(rawSnippet) : '';
    const title = snippet ? `${name}\n${snippet}` : name;
    if (link.getAttribute('title') !== title) {
      link.setAttribute('title', title);
    }
  });
}

function findAngularComponent(hostEl, predicate) {
  const ctx = hostEl?.__ngContext__;
  if (!ctx) return null;
  if (ctx.component && predicate(ctx.component)) {
    return ctx.component;
  }
  const lView = Array.isArray(ctx) ? ctx : ctx.lView;
  if (!Array.isArray(lView)) return null;
  for (let i = 0; i < lView.length; i++) {
    const item = lView[i];
    if (item && typeof item === 'object' && predicate(item)) {
      return item;
    }
  }
  return null;
}

function getMessageActionsComponent(actionsEl) {
  return findAngularComponent(
    actionsEl,
    (item) => typeof item.tA === 'function' && item.nka && item.Ya
  );
}

function getImagePartComponent(imagePartEl) {
  return findAngularComponent(
    imagePartEl,
    (item) => item.rc && item.Ya && typeof item.JX === 'function'
  );
}

function createImageViewerBlobUrl(imgUrl) {
  const safeUrl = String(imgUrl).replace(/&/g, '&amp;').replace(/"/g, '&quot;');
  const html = `<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <title>BetterMessages Image</title>
  <style>
    html, body {
      margin: 0;
      padding: 0;
      width: 100%;
      height: 100%;
      background: #0e0e0e;
      display: flex;
      align-items: center;
      justify-content: center;
      overflow: auto;
      user-select: none;
    }
    img {
      max-width: 100vw;
      max-height: 100vh;
      object-fit: contain;
      cursor: zoom-in;
      display: block;
      margin: auto;
    }
    body.zoomed {
      display: block;
    }
    body.zoomed img {
      max-width: none;
      max-height: none;
      cursor: zoom-out;
    }
    .esc-hint {
      position: fixed;
      bottom: 18px;
      left: 50%;
      transform: translateX(-50%);
      background: rgba(32, 33, 36, 0.85);
      color: #e8eaed;
      font-family: system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
      font-size: 13px;
      padding: 6px 14px;
      border-radius: 999px;
      border: 1px solid rgba(255, 255, 255, 0.15);
      box-shadow: 0 2px 8px rgba(0, 0, 0, 0.45);
      pointer-events: auto;
      cursor: pointer;
      z-index: 10;
    }
  </style>
</head>
<body>
  <div class="esc-hint" onclick="window.close()">Escape to close</div>
  <img id="viewer-img" src="${safeUrl}" alt="Image">
  <script>
    window.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        window.close();
      }
    });
    const img = document.getElementById('viewer-img');
    img.addEventListener('click', () => {
      document.body.classList.toggle('zoomed');
    });
  </script>
</body>
</html>`;
  const blob = new Blob([html], { type: 'text/html' });
  return URL.createObjectURL(blob);
}

function triggerMenuFallback(actionsEl, selector) {
  const trigger = actionsEl.querySelector('button.menu-trigger, button[data-e2e-message-action-menu]');
  if (!trigger) return;
  trigger.click();
  requestAnimationFrame(() => {
    const menuItem = document.querySelector(selector);
    if (menuItem) {
      menuItem.click();
    }
  });
}

function expandMessageActionMenus() {
  const actionBars = document.querySelectorAll('mws-message-actions');
  actionBars.forEach((actionsEl) => {
    const menuTrigger = actionsEl.querySelector('button.menu-trigger, button[data-e2e-message-action-menu]');
    if (!menuTrigger) return;

    // Avoid duplicating buttons if already injected alongside the current menuTrigger
    if (actionsEl.querySelector('.bettermessages-action-btn')) return;

    const comp = getMessageActionsComponent(actionsEl);
    const wrapperPart = actionsEl.closest('.msg-focus-element, mws-message-wrapper');
    const textEl = wrapperPart?.querySelector('[data-e2e-text-message-content] .text-msg, .text-msg');
    const canCopy = comp ? Boolean(comp.yoa) : Boolean(textEl && textEl.textContent);

    if (canCopy) {
      const copyBtn = document.createElement('button');
      copyBtn.type = 'button';
      copyBtn.className = 'bettermessages-action-btn bettermessages-copy-btn';
      copyBtn.title = 'Copy text';
      copyBtn.setAttribute('aria-label', 'Copy text');
      copyBtn.innerHTML = CLIPBOARD_SVG;
      copyBtn.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        const instance = getMessageActionsComponent(actionsEl);
        if (instance && instance.nka && typeof instance.nka.emit === 'function') {
          instance.nka.emit();
        } else if (textEl?.textContent) {
          navigator.clipboard.writeText(textEl.textContent);
        } else {
          triggerMenuFallback(actionsEl, '[data-e2e-message-action-copy]');
        }
        copyBtn.innerHTML = CHECK_SVG;
        setTimeout(() => {
          if (copyBtn.isConnected) copyBtn.innerHTML = CLIPBOARD_SVG;
        }, 1200);
      });
      actionsEl.insertBefore(copyBtn, menuTrigger);
    }

    const deleteBtn = document.createElement('button');
    deleteBtn.type = 'button';
    deleteBtn.className = 'bettermessages-action-btn bettermessages-delete-btn';
    deleteBtn.title = 'Delete message';
    deleteBtn.setAttribute('aria-label', 'Delete message');
    deleteBtn.innerHTML = TRASH_SVG;
    deleteBtn.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      const instance = getMessageActionsComponent(actionsEl);
      if (instance && typeof instance.tA === 'function' && instance.Ya) {
        instance.tA({
          conversationId: instance.Ya.conversationId,
          Ab: instance.Ya.id,
        });
      } else {
        triggerMenuFallback(actionsEl, '[data-e2e-message-action-delete]');
      }
    });
    actionsEl.insertBefore(deleteBtn, menuTrigger);
  });
}

document.addEventListener(
  'click',
  (e) => {
    const target = e.target instanceof Element ? e.target : null;
    if (!target) return;

    // If the user explicitly clicks the Back button in the conversation header to return
    // to the index list, clear the remembered conversation until they open another one
    if (target.closest(BACK_BUTTON_SELECTOR)) {
      clearRememberedConversation();
      return;
    }

    // Ignore clicks on our floating action buttons
    if (target.closest('mws-message-actions')) return;

    // Intercept clicks on message images to open the full-resolution image in a new browser tab
    const imagePartEl = target.closest('mws-image-message-part');
    if (!imagePartEl || !target.closest('.image-wrapper, .image-msg, mws-image')) return;

    const comp = getImagePartComponent(imagePartEl);
    const imgEl = imagePartEl.querySelector('img.image-msg, mws-image img, img');
    const initialUrl =
      comp?.rc?.vO?.url ||
      comp?.rc?.file?.url ||
      imgEl?.currentSrc ||
      imgEl?.src;

    if (!initialUrl) return;

    // Prevent the in-sidebar lightbox from opening
    e.preventDefault();
    e.stopPropagation();
    e.stopImmediatePropagation();

    const viewerUrl = createImageViewerBlobUrl(initialUrl);
    const newTab = window.open(viewerUrl, '_blank');
    if (newTab) {
      newTab.addEventListener('keydown', (ev) => {
        if (ev.key === 'Escape') newTab.close();
      });
    }

    // If full-resolution image (vO) hasn't been fetched from the phone yet, request it
    // and upgrade the new tab's image as soon as it arrives
    if (comp && !comp.rc?.vO?.url && typeof comp.JX === 'function') {
      try {
        comp.JX({
          conversationId: comp.Ya.conversationId,
          Ab: comp.Ya.id,
          Qna: comp.rc,
          Xk: true,
        });
      } catch (_) {}

      if (newTab) {
        let checks = 0;
        const timer = setInterval(() => {
          checks++;
          const fullResUrl = comp.rc?.vO?.url;
          if (newTab.closed || checks > 40) {
            clearInterval(timer);
          } else if (fullResUrl && fullResUrl !== initialUrl) {
            clearInterval(timer);
            try {
              const viewerImg = newTab.document?.getElementById('viewer-img');
              if (viewerImg) {
                viewerImg.src = fullResUrl;
              } else {
                newTab.location.replace(createImageViewerBlobUrl(fullResUrl));
              }
            } catch (_) {}
          }
        }, 200);
      }
    }
  },
  true
);

// ==========================================================================
// Auto-copy verification codes from newly arriving messages
// ==========================================================================

const OTP_KEYWORDS = /code|verif|auth/i;
// 4-8 digits, or two digit groups joined by a hyphen (e.g. 123-456).
// Allows a letter prefix like "G-123456" but rejects pieces of phone numbers.
const OTP_PATTERN = /(?<!\d|\d-)(\d{3,4}-\d{3,4}|\d{4,8})(?!\d|-\d)/;
const OTP_STARTUP_GRACE_MS = 5000;

const seenSnippets = new WeakMap();
const copiedCodes = new Set();
let otpWatchStart = null;

function extractVerificationCode(text) {
  if (!text || !OTP_KEYWORDS.test(text)) return null;
  const match = text.match(OTP_PATTERN);
  return match ? match[1] : null;
}

function showToast(message, durationMs = 3000) {
  let toast = document.getElementById('bettermessages-toast');
  if (!toast) {
    toast = document.createElement('div');
    toast.id = 'bettermessages-toast';
    document.body.appendChild(toast);
  }
  toast.textContent = message;
  toast.classList.add('visible');
  clearTimeout(toast._hideTimer);
  toast._hideTimer = setTimeout(() => toast.classList.remove('visible'), durationMs);
}

function showCodeToast(code) {
  showToast(`Copied code ${code}`, 3000);
}

function copyVerificationCode(code) {
  if (copiedCodes.has(code)) return;
  copiedCodes.add(code);
  window.postMessage({ source: 'bettermessages', type: 'copy-code', text: code }, '*');
  showCodeToast(code);
}

function watchForVerificationCodes() {
  const items = document.querySelectorAll('mws-conversation-list-item');
  if (items.length === 0) return;
  if (otpWatchStart === null) otpWatchStart = Date.now();
  const pastGrace = Date.now() - otpWatchStart > OTP_STARTUP_GRACE_MS;

  items.forEach((itemEl) => {
    const snippetEl = itemEl.querySelector('mws-conversation-snippet, .snippet-text');
    const text = snippetEl?.textContent?.trim();
    if (!text) return;

    const previous = seenSnippets.get(itemEl);
    if (previous === text) return;
    seenSnippets.set(itemEl, text);

    // Messages already present at startup are history, not new arrivals
    if (!pastGrace) return;

    // Skip messages you sent yourself
    if (/^you:/i.test(text)) return;

    // A brand-new list item only counts if it's unread (avoids re-rendered old items)
    if (previous === undefined) {
      const link = itemEl.querySelector('a.list-item');
      const unread =
        link?.classList.contains('unread') ||
        itemEl.querySelector('[data-e2e-is-unread="true"], .unread');
      if (!unread) return;
    }

    if (!bmSettings.copySecurityCodes) return;

    const code = extractVerificationCode(text);
    if (code) copyVerificationCode(code);
  });
}

let pairingDetectTimer = null;
let pairingNotified = false;

function isPairingScreen() {
  if (document.querySelector('.main-container, mws-conversations-list, mw-main-nav')) {
    return false;
  }
  if (/\/(authentication|welcome)(\/|$)/i.test(location.pathname)) {
    return true;
  }
  return Boolean(document.querySelector('mw-qr-code, mws-qr-code, [data-e2e-qr-code]'));
}

function checkPairingRequired() {
  if (pairingNotified) return;
  if (isPairingScreen()) {
    if (!pairingDetectTimer) {
      pairingDetectTimer = setTimeout(() => {
        pairingDetectTimer = null;
        if (!pairingNotified && isPairingScreen()) {
          pairingNotified = true;
          window.postMessage({ source: 'bettermessages', type: 'pairing-required' }, '*');
        }
      }, 1500);
    }
  } else if (pairingDetectTimer) {
    clearTimeout(pairingDetectTimer);
    pairingDetectTimer = null;
  }
}

function getMenuItemLabel(item) {
  const source =
    item.querySelector('.mdc-list-item__primary-text, .mat-mdc-menu-item-text') || item;
  const clone = source.cloneNode(true);
  clone.querySelectorAll('mat-icon, mws-icon, svg').forEach((el) => el.remove());
  return (clone.textContent || '').replace(/\s+/g, ' ').trim();
}

function hideUnpairMenuItem() {
  const containers = document.querySelectorAll(
    '.cdk-overlay-pane, [role="menu"], mat-nav-list, mat-action-list, mat-sidenav, mw-main-nav-menu'
  );
  containers.forEach((container) => {
    const items = container.querySelectorAll(
      'button, a, li, [role="menuitem"], mat-list-item, [mat-menu-item], [mat-list-item]'
    );
    items.forEach((item) => {
      if (item.closest('mws-conversation-list-item, mws-message-wrapper')) return;
      const label = getMenuItemLabel(item);
      const aria = (item.getAttribute('aria-label') || '').trim();
      if (
        item.hasAttribute('data-e2e-unpair') ||
        item.hasAttribute('data-e2e-menu-unpair') ||
        /^unpair\b/i.test(label) ||
        /^unpair\b/i.test(aria)
      ) {
        item.style.display = 'none';
      }
    });
  });
}

// ==========================================================================
// BetterMessages Settings (integrated into Google Messages /web/settings)
// ==========================================================================

const SETTINGS_CACHE_KEY = 'bettermessages_settings_cache';
const DEFAULT_BM_SETTINGS = {
  hidePhoneOnly: false,
  singleInstance: false,
  returnToLastConversation: true,
  copySecurityCodes: true,
  activeWindow: 'yesterday',
  showNewChatsInMyTurnOnce: false,
  helpDetectBusinesses: false,
  sortPinnedAlphabetically: false,
  pinnedLimit: 'all',
};

const ACTIVE_WINDOW_OPTIONS = [
  { value: 'today', label: 'Today' },
  { value: 'yesterday', label: 'Since yesterday' },
  { value: 'last_workday', label: 'Since last workday' },
  { value: 'last_3_days', label: 'Last 3 days' },
  { value: 'last_7_days', label: 'Last 7 days' },
];

const PINNED_LIMIT_OPTIONS = [
  { value: '5', label: '5' },
  { value: '10', label: '10' },
  { value: 'all', label: 'All' },
];

let bmSettings = { ...DEFAULT_BM_SETTINGS };
try {
  const cached = localStorage.getItem(SETTINGS_CACHE_KEY);
  if (cached) {
    bmSettings = { ...DEFAULT_BM_SETTINGS, ...JSON.parse(cached) };
  }
} catch (_) {}

function saveSettingsCache() {
  try {
    localStorage.setItem(SETTINGS_CACHE_KEY, JSON.stringify(bmSettings));
  } catch (_) {}
}

function updateBetterMessagesSetting(key, value) {
  const normalized = typeof DEFAULT_BM_SETTINGS[key] === 'boolean' ? Boolean(value) : value;
  const patch = { [key]: normalized };
  // Sort pinned alphabetically and pinned count limit are mutually exclusive
  if (key === 'sortPinnedAlphabetically' && normalized === true) {
    patch.pinnedLimit = 'all';
  } else if (key === 'pinnedLimit' && normalized !== 'all') {
    patch.sortPinnedAlphabetically = false;
  }
  bmSettings = { ...bmSettings, ...patch };
  saveSettingsCache();
  window.postMessage(
    { source: 'bettermessages', type: 'update-settings', patch },
    '*'
  );
  if (key === 'activeWindow' || key === 'hidePhoneOnly') {
    resetBackfillState();
  }
  if (key === 'pinnedLimit' || key === 'sortPinnedAlphabetically') {
    pinnedExpanded = false;
  }
  syncSettingsToggleStates();
  syncConversationFilter();
}

window.addEventListener('message', (event) => {
  if (event.source !== window) return;
  const data = event.data;
  if (!data || data.source !== 'bettermessages-bridge' || data.type !== 'settings-updated') return;
  bmSettings = { ...DEFAULT_BM_SETTINGS, ...(data.settings || {}) };
  saveSettingsCache();
  syncSettingsToggleStates();
  syncConversationFilter();
});

// Request authoritative settings from bridge.js (chrome.storage.local) on startup
window.postMessage({ source: 'bettermessages', type: 'request-settings' }, '*');

function isPhoneOnlyConversation(itemEl) {
  const snippetEl = itemEl.querySelector('mws-conversation-snippet, .snippet-text');
  const text = (snippetEl?.textContent || '').replace(/\s+/g, ' ').trim();
  if (!text || /^you:/i.test(text)) return false;
  return /^(view|open|available)\s+on\s+(your\s+)?phone\b|not\s+available\s+on(\s+the)?\s+web|isn['’]t\s+available\s+on(\s+the)?\s+web/i.test(
    text
  );
}

const BM_SETTING_ITEMS = [
  {
    type: 'toggle',
    key: 'returnToLastConversation',
    label: 'Return to last conversation when opening',
    subtitle: '',
  },
  {
    type: 'toggle',
    key: 'hidePhoneOnly',
    label: 'Hide phone-only chats',
    subtitle: '',
  },
  {
    type: 'toggle',
    key: 'sortPinnedAlphabetically',
    label: 'Keep pinned chat order stable',
    subtitle: 'Shows all pinned chats alphabetically',
  },
  {
    type: 'select',
    key: 'pinnedLimit',
    label: 'Show this many pinned chats',
    subtitle: '',
    options: PINNED_LIMIT_OPTIONS,
  },
  {
    type: 'select',
    key: 'activeWindow',
    label: 'Active filter range',
    subtitle: 'How far back the Active filter shows unpinned chats',
    options: ACTIVE_WINDOW_OPTIONS,
  },
  {
    type: 'toggle',
    key: 'showNewChatsInMyTurnOnce',
    label: 'Show new chats in My Turn once',
    subtitle: "Hide again if you don't reply or save as a contact",
  },
  {
    type: 'toggle',
    key: 'helpDetectBusinesses',
    label: 'Help us detect businesses',
    subtitle: 'Open a reporting page when marking or unmarking a business',
  },
  {
    type: 'toggle',
    key: 'copySecurityCodes',
    label: 'Auto-copy security codes',
    subtitle: 'Codes self-destruct in 15 seconds',
  },
  {
    type: 'toggle',
    key: 'singleInstance',
    label: 'Allow only one instance of BetterMessages',
    subtitle: "Bring window where it's open to the front instead",
  },
];

function syncSettingsToggleStates() {
  const section = document.getElementById('bettermessages-settings-section');
  if (!section) return;
  BM_SETTING_ITEMS.forEach(({ type, key }) => {
    if (type === 'select') {
      const select = section.querySelector(`select[data-bm-setting="${key}"]`);
      const targetVal = bmSettings[key] || DEFAULT_BM_SETTINGS[key];
      if (select && select.value !== targetVal) {
        select.value = targetVal;
      }
    } else {
      const input = section.querySelector(`input[data-bm-setting="${key}"]`);
      if (input && input.checked !== Boolean(bmSettings[key])) {
        input.checked = Boolean(bmSettings[key]);
      }
    }
  });
}

function createBetterMessagesSettingsSection() {
  const section = document.createElement('section');
  section.id = 'bettermessages-settings-section';

  const heading = document.createElement('h2');
  heading.className = 'bettermessages-settings-heading';
  heading.textContent = 'BetterMessages';
  section.appendChild(heading);

  const list = document.createElement('div');
  list.className = 'bettermessages-settings-list';

  BM_SETTING_ITEMS.forEach((item) => {
    const { type, key, label, subtitle, options } = item;
    const row = document.createElement(type === 'select' ? 'div' : 'label');
    row.className =
      type === 'select'
        ? 'bettermessages-setting-row bettermessages-setting-select-row'
        : 'bettermessages-setting-row';

    const textCol = document.createElement('div');
    textCol.className = 'bettermessages-setting-text';

    const titleEl = document.createElement('div');
    titleEl.className = 'bettermessages-setting-title';
    titleEl.textContent = label;
    textCol.appendChild(titleEl);

    if (subtitle) {
      const subEl = document.createElement('div');
      subEl.className = 'bettermessages-setting-subtitle';
      subEl.textContent = subtitle;
      textCol.appendChild(subEl);
    }

    row.appendChild(textCol);

    if (type === 'select') {
      const select = document.createElement('select');
      select.className = 'bettermessages-setting-select';
      select.dataset.bmSetting = key;
      select.setAttribute('aria-label', label);

      options.forEach((optDef) => {
        const opt = document.createElement('option');
        opt.value = optDef.value;
        opt.textContent = optDef.label;
        select.appendChild(opt);
      });
      select.value = bmSettings[key] || DEFAULT_BM_SETTINGS[key];
      select.addEventListener('change', () => {
        updateBetterMessagesSetting(key, select.value);
      });
      row.appendChild(select);
    } else {
      const switchWrap = document.createElement('span');
      switchWrap.className = 'bettermessages-switch';

      const input = document.createElement('input');
      input.type = 'checkbox';
      input.dataset.bmSetting = key;
      input.checked = Boolean(bmSettings[key]);
      input.addEventListener('change', () => {
        updateBetterMessagesSetting(key, input.checked);
      });

      const slider = document.createElement('span');
      slider.className = 'bettermessages-switch-track';

      switchWrap.appendChild(input);
      switchWrap.appendChild(slider);
      row.appendChild(switchWrap);
    }

    list.appendChild(row);
  });

  section.appendChild(list);
  return section;
}

function findGoogleSettingsContainer() {
  const direct = document.querySelector(
    'mw-settings-page .settings-container, mw-settings-page .settings-list, mws-settings .settings-container, mws-settings .settings-list, .settings-container .settings-list'
  );
  if (direct) return direct;

  const root = document.querySelector('mw-settings-page, mws-settings, main, mw-g-ui-container');
  if (!root) return null;

  const firstControl = root.querySelector(
    'mat-slide-toggle, mw-settings-item, .setting-item, [role="switch"]'
  );
  if (!firstControl) return null;

  // Walk up to the nearest container that holds multiple setting rows (or stops at root)
  let el = firstControl.parentElement;
  let candidate = el;
  while (el && el !== root && el !== document.body) {
    if (el.children.length > 1) {
      candidate = el;
      // Stop once we reach a container that holds multiple settings/toggles
      if (el.querySelectorAll('mat-slide-toggle, [role="switch"]').length > 1) {
        return el;
      }
    }
    el = el.parentElement;
  }
  return candidate;
}

function syncBetterMessagesSettingsSection() {
  if (!/\/settings(\/|$)/i.test(location.pathname)) {
    const existing = document.getElementById('bettermessages-settings-section');
    if (existing) existing.remove();
    return;
  }

  const container = findGoogleSettingsContainer();
  if (!container) return;

  let section = document.getElementById('bettermessages-settings-section');
  if (!section) {
    section = createBetterMessagesSettingsSection();
  }

  if (section.parentElement !== container || container.firstElementChild !== section) {
    container.insertBefore(section, container.firstElementChild);
  }
  syncSettingsToggleStates();
}

// ==========================================================================
// Filter Unpinned Conversations ("All" / "Active" / "Contacts" / "My Turn" / "Their Turn" / "Groups" / "Business" / "Links")
// ==========================================================================

const CONV_FILTER_STORAGE_KEY = 'bettermessages_conv_filter';
const VALID_CONV_FILTERS = new Set([
  'all',
  'active',
  'contacts',
  'my_turn',
  'their_turn',
  'groups',
  'business',
  'links',
]);
const ONE_DAY_MS = 24 * 60 * 60 * 1000;
const THIRTY_DAYS = 30;

let convFilterMode = 'active';
try {
  const saved = localStorage.getItem(CONV_FILTER_STORAGE_KEY);
  if (VALID_CONV_FILTERS.has(saved)) {
    convFilterMode = saved;
  } else if (saved === 'recent') {
    convFilterMode = 'active';
  } else if (saved === 'waiting') {
    convFilterMode = 'their_turn';
  } else if (saved === 'shortcodes') {
    convFilterMode = 'business';
  }
} catch (_) {}

function isConversationPinned(itemEl) {
  if (
    itemEl.classList.contains('pinned') ||
    (itemEl.hasAttribute('data-e2e-is-pinned') &&
      itemEl.getAttribute('data-e2e-is-pinned') !== 'false')
  ) {
    return true;
  }
  if (
    itemEl.querySelector(
      '.pinned, .pinned-icon, .pin-icon, [data-e2e-pinned-icon], [data-e2e-is-pinned="true"], [data-e2e-conversation-pinned="true"], [aria-label*="pinned" i], [title*="pinned" i]'
    )
  ) {
    return true;
  }
  const icons = itemEl.querySelectorAll('mws-icon, mat-icon');
  for (const icon of icons) {
    if (icon.closest('mws-conversation-snippet, .snippet-text')) continue;
    const text = (icon.textContent || '').trim().toLowerCase();
    const attrs = [
      icon.getAttribute('icon'),
      icon.getAttribute('svgicon'),
      icon.getAttribute('data-e2e-icon'),
      icon.getAttribute('aria-label'),
      icon.getAttribute('title'),
      icon.className,
    ]
      .filter(Boolean)
      .join(' ')
      .toLowerCase();
    if (text === 'push_pin' || text === 'keep' || /\bpin(ned)?\b|push_pin/.test(attrs)) {
      return true;
    }
  }
  return false;
}

function extractTimestampMsFromValue(val) {
  if (val instanceof Date) {
    const ms = val.getTime();
    return Number.isFinite(ms) ? ms : null;
  }
  if (typeof val === 'number' && Number.isFinite(val)) {
    if (val > 1e12 && val < 1e14) return val; // milliseconds
    if (val > 1e15 && val < 1e17) return Math.floor(val / 1000); // microseconds
    if (val > 1e9 && val < 1e11) return val * 1000; // seconds
  }
  if (typeof val === 'string' && /^\d{10,16}$/.test(val.trim())) {
    return extractTimestampMsFromValue(Number(val.trim()));
  }
  if (val && typeof val === 'object') {
    if (typeof val.toNumber === 'function') {
      return extractTimestampMsFromValue(val.toNumber());
    }
    if (typeof val.getTime === 'function') {
      return extractTimestampMsFromValue(val.getTime());
    }
  }
  return null;
}

function getConversationTimestampMs(itemEl) {
  const tsEl = itemEl.querySelector(
    'mws-relative-timestamp, [data-e2e-conversation-timestamp], .timestamp'
  );
  if (!tsEl) return null;

  const datetime =
    tsEl.getAttribute('datetime') || tsEl.querySelector('time')?.getAttribute('datetime');
  if (datetime) {
    const parsed = Date.parse(datetime);
    if (Number.isFinite(parsed)) return parsed;
  }

  // Inspect mws-relative-timestamp's Angular component for an exact epoch/Date value
  const ctx = tsEl.__ngContext__;
  if (ctx) {
    const lView = Array.isArray(ctx) ? ctx : ctx.lView;
    const candidates = [];
    if (ctx.component && typeof ctx.component === 'object') candidates.push(ctx.component);
    if (Array.isArray(lView)) {
      for (let i = 0; i < lView.length; i++) {
        const entry = lView[i];
        if (entry && typeof entry === 'object' && !(entry instanceof Node)) {
          candidates.push(entry);
        }
      }
    }
    for (const obj of candidates) {
      const direct = extractTimestampMsFromValue(obj);
      if (direct !== null) return direct;
      for (const key of Object.keys(obj)) {
        const ms = extractTimestampMsFromValue(obj[key]);
        if (ms !== null) return ms;
      }
    }
  }

  return null;
}

function startOfLocalDay(now, daysBack) {
  return new Date(now.getFullYear(), now.getMonth(), now.getDate() - daysBack).getTime();
}

function getActiveWindowCutoffMs(mode) {
  const now = new Date();
  switch (mode) {
    case 'today':
      return startOfLocalDay(now, 0);
    case 'last_workday': {
      const dow = now.getDay(); // 0=Sun, 1=Mon, ..., 6=Sat
      const daysBack = dow === 1 ? 3 : dow === 0 ? 2 : 1;
      return startOfLocalDay(now, daysBack);
    }
    case 'last_3_days':
      return startOfLocalDay(now, 3);
    case 'last_7_days':
      return startOfLocalDay(now, 7);
    case 'yesterday':
    default:
      return startOfLocalDay(now, 1);
  }
}

const WEEKDAY_MAP = {
  sun: 0, sunday: 0,
  mon: 1, monday: 1,
  tue: 2, tues: 2, tuesday: 2,
  wed: 3, wednesday: 3,
  thu: 4, thur: 4, thurs: 4, thursday: 4,
  fri: 5, friday: 5,
  sat: 6, saturday: 6,
};

function parseRelativeTimestampFallbackMs(text) {
  const now = new Date();
  const todayStart = startOfLocalDay(now, 0);

  if (/^(just\s+)?now$/i.test(text)) return now.getTime();
  if (/^<\s*1\s*(m|min|mins|minute|minutes)$/i.test(text)) return now.getTime();
  if (/^\d+\s*(s|sec|secs|second|seconds|m|min|mins|minute|minutes|h|hr|hrs|hour|hours)(\s+ago)?$/i.test(text)) {
    return now.getTime();
  }
  // Time of day (e.g. "10:45 AM", "2:05 PM", "14:30") means today
  if (/^\d{1,2}:\d{2}(\s*[AP]M)?$/i.test(text)) return todayStart;

  if (/^yesterday$/i.test(text)) {
    return startOfLocalDay(now, 1);
  }

  const lower = text.toLowerCase();
  if (Object.prototype.hasOwnProperty.call(WEEKDAY_MAP, lower)) {
    const targetDow = WEEKDAY_MAP[lower];
    const diff = (now.getDay() - targetDow + 7) % 7 || 7;
    return startOfLocalDay(now, diff);
  }

  // Month + Day without year (e.g. "Dec 18" or "18 Dec")
  const withYear = Date.parse(`${text}, ${now.getFullYear()}`);
  if (Number.isFinite(withYear)) {
    let d = new Date(withYear);
    if (d.getTime() > now.getTime() + ONE_DAY_MS) {
      d = new Date(d.getFullYear() - 1, d.getMonth(), d.getDate());
    }
    return startOfLocalDay(d, 0);
  }

  const parsed = Date.parse(text);
  if (Number.isFinite(parsed)) {
    const d = new Date(parsed);
    return startOfLocalDay(d, 0);
  }

  return null;
}

function getConversationEffectiveTimestampMs(itemEl) {
  const tsMs = getConversationTimestampMs(itemEl);
  if (tsMs !== null) return tsMs;
  const tsEl = itemEl.querySelector(
    'mws-relative-timestamp, [data-e2e-conversation-timestamp], .timestamp'
  );
  const text = (tsEl?.textContent || '').replace(/\s+/g, ' ').trim();
  if (!text) return null;
  return parseRelativeTimestampFallbackMs(text);
}

function isConversationWithinCutoff(itemEl, cutoffMs) {
  const tsMs = getConversationEffectiveTimestampMs(itemEl);
  if (tsMs === null) {
    // Don't hide if timestamp hasn't rendered yet
    const tsEl = itemEl.querySelector(
      'mws-relative-timestamp, [data-e2e-conversation-timestamp], .timestamp'
    );
    return !(tsEl?.textContent || '').trim();
  }
  return tsMs >= cutoffMs;
}

function isConversationActiveWithinWindow(itemEl) {
  return isConversationWithinCutoff(itemEl, getActiveWindowCutoffMs(bmSettings.activeWindow));
}

function isConversationWithinDays(itemEl, days) {
  return isConversationWithinCutoff(itemEl, startOfLocalDay(new Date(), days));
}

const OPT_OUT_REPLY_RE =
  /^(stop|stopall|end|quit|cancel|unsubscribe|opt[\s-]?out)[.!?\s]*$/i;
const BOT_CONFIRM_REPLY_RE = /^(confirm|confirmed)[.!?\s]*$/i;

const PARTICIPATION_CACHE_KEY = 'bettermessages_participation_cache';
let participationMap = {};
try {
  const cachedPart = localStorage.getItem(PARTICIPATION_CACHE_KEY);
  if (cachedPart) {
    const parsed = JSON.parse(cachedPart);
    if (parsed && typeof parsed === 'object') participationMap = parsed;
  }
} catch (_) {}

function saveParticipationCache() {
  try {
    localStorage.setItem(PARTICIPATION_CACHE_KEY, JSON.stringify(participationMap));
  } catch (_) {}
}

function isValidParticipationStatus(status) {
  return (
    status === 'p' ||
    status === 'o' ||
    status === 's' ||
    (typeof status === 'string' && status.startsWith('a:') && status.length <= 48)
  );
}

function recordParticipationBatch(patch) {
  const changed = {};
  let hasChanges = false;
  for (const [slug, status] of Object.entries(patch)) {
    if (!slug || !isValidParticipationStatus(status)) continue;
    if (participationMap[slug] === status) continue;
    participationMap[slug] = status;
    changed[slug] = status;
    hasChanges = true;
  }
  if (!hasChanges) return;
  saveParticipationCache();
  window.postMessage(
    { source: 'bettermessages', type: 'update-participation', patch: changed },
    '*'
  );
}

function getConversationLatestToken(itemEl) {
  const tsMs = getConversationEffectiveTimestampMs(itemEl);
  const snippetEl = itemEl.querySelector('mws-conversation-snippet, .snippet-text');
  const snippet = (snippetEl?.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 24);
  return tsMs !== null ? String(tsMs) : snippet;
}

window.addEventListener('message', (event) => {
  if (event.source !== window) return;
  const data = event.data;
  if (!data || data.source !== 'bettermessages-bridge' || data.type !== 'participation-updated') {
    return;
  }
  if (data.map && typeof data.map === 'object') {
    participationMap = { ...data.map };
    saveParticipationCache();
    syncConversationFilter();
  }
});

// Request synced participation map from bridge.js (chrome.storage.sync) on startup
window.postMessage({ source: 'bettermessages', type: 'request-participation' }, '*');

function isOptOutReply(body) {
  return OPT_OUT_REPLY_RE.test(body.trim());
}

function isTrivialOrBotReply(body) {
  const trimmed = body.trim();
  const stripped = trimmed.replace(/[.!?\s]+$/g, '');
  return [...stripped].length <= 1 || OPT_OUT_REPLY_RE.test(trimmed) || BOT_CONFIRM_REPLY_RE.test(trimmed);
}

function getConversationSlugFromItem(itemEl) {
  const href = itemEl.querySelector('a.list-item')?.getAttribute('href') || '';
  const match = href.match(/\/conversations\/([^/?#]+)$/);
  return match && match[1] !== 'new' ? match[1] : null;
}

function syncParticipationFromList(items) {
  const patch = {};
  for (const itemEl of items) {
    const slug = getConversationSlugFromItem(itemEl);
    if (!slug) continue;
    const snippetEl = itemEl.querySelector('mws-conversation-snippet, .snippet-text');
    const text = (snippetEl?.textContent || '').replace(/\s+/g, ' ').trim();
    const match = text.match(/^you:\s*(.*)$/i);
    if (!match) continue;
    const body = match[1].trim();
    if (isOptOutReply(body)) {
      patch[slug] = 'o';
    } else if (!isTrivialOrBotReply(body)) {
      patch[slug] = 'p';
    }
  }
  recordParticipationBatch(patch);
}

let lastViewedConvSlug = null;
let lastViewedHadDraft = false;

function hasComposeDraftText() {
  const input = document.querySelector(
    'mws-message-compose textarea, mws-message-compose [contenteditable="true"], mws-message-compose input[type="text"]'
  );
  if (!input) return false;
  const val = 'value' in input ? input.value : input.textContent;
  return Boolean((val || '').trim());
}

document.addEventListener(
  'input',
  (e) => {
    const target = e.target instanceof Element ? e.target : null;
    if (target?.closest('mws-message-compose')) {
      lastViewedHadDraft = hasComposeDraftText();
    }
  },
  true
);

function syncParticipationFromOpenChat() {
  const match = location.pathname.match(/\/conversations\/([^/?#]+)$/);
  const slug = match && !['new', 'archived', 'spam'].includes(match[1]) ? match[1] : null;

  // When clicking out of a conversation we never participated in, mark it as seen ('s')
  // unless the user started typing an unsent draft reply
  if (lastViewedConvSlug && lastViewedConvSlug !== slug) {
    if (!participationMap[lastViewedConvSlug] && !lastViewedHadDraft) {
      recordParticipationBatch({ [lastViewedConvSlug]: 's' });
      syncConversationFilter();
    }
    lastViewedHadDraft = false;
  }
  lastViewedConvSlug = slug;

  if (!slug) return;
  lastViewedHadDraft = hasComposeDraftText();

  // Preserve explicit acknowledgement ('a:<token>') while viewing the thread
  if (typeof participationMap[slug] === 'string' && participationMap[slug].startsWith('a:')) {
    return;
  }

  const outgoing = document.querySelectorAll('mws-message-wrapper.outgoing');
  if (outgoing.length === 0) return;

  let status = null;
  outgoing.forEach((wrapper) => {
    const textEl = wrapper.querySelector('[data-e2e-text-message-content] .text-msg, .text-msg');
    const text = (textEl?.textContent || '').replace(/\s+/g, ' ').trim();
    if (text) {
      if (isOptOutReply(text)) {
        status = 'o';
      } else if (!isTrivialOrBotReply(text)) {
        status = 'p';
      }
    } else if (wrapper.querySelector('mws-image-message-part, img, video, audio')) {
      status = 'p';
    }
  });

  if (status) {
    recordParticipationBatch({ [slug]: status });
  }
}

const BUSINESS_CACHE_KEY = 'bettermessages_business_cache';
let businessOverrides = {};
try {
  const cachedBiz = localStorage.getItem(BUSINESS_CACHE_KEY);
  if (cachedBiz) {
    const parsed = JSON.parse(cachedBiz);
    if (parsed && typeof parsed === 'object') businessOverrides = parsed;
  }
} catch (_) {}

function saveBusinessOverridesCache() {
  try {
    localStorage.setItem(BUSINESS_CACHE_KEY, JSON.stringify(businessOverrides));
  } catch (_) {}
}

function setBusinessOverride(slug, status) {
  if (!slug || (status !== 'b' && status !== 'n')) return;
  if (businessOverrides[slug] === status) return;
  businessOverrides[slug] = status;
  saveBusinessOverridesCache();
  window.postMessage(
    { source: 'bettermessages', type: 'update-business-overrides', patch: { [slug]: status } },
    '*'
  );
  syncConversationFilter();
}

window.addEventListener('message', (event) => {
  if (event.source !== window) return;
  const data = event.data;
  if (!data || data.source !== 'bettermessages-bridge' || data.type !== 'business-overrides-updated') {
    return;
  }
  if (data.map && typeof data.map === 'object') {
    businessOverrides = { ...data.map };
    saveBusinessOverridesCache();
    syncConversationFilter();
  }
});

// Request synced business overrides from bridge.js (chrome.storage.sync) on startup
window.postMessage({ source: 'bettermessages', type: 'request-business-overrides' }, '*');

function normalizePhoneNumber(raw) {
  const digits = String(raw || '').replace(/\D/g, '');
  if (!digits) return null;
  // Strip leading US/Canada country code '1' from 11-digit NANP numbers
  if (digits.length === 11 && digits.startsWith('1')) {
    return digits.slice(1);
  }
  return digits;
}

function extractPhoneNumberForReport(itemEl) {
  const nameEl = itemEl.querySelector('[data-e2e-conversation-name], .conversation-name, .name');
  const rawName = (nameEl?.textContent || '')
    .replace(/[\u200e\u200f\u202a-\u202e\u2066-\u2069]/g, '')
    .trim();
  if (rawName && isPhoneNumberOrShortCode(rawName)) {
    return normalizePhoneNumber(rawName);
  }
  return null;
}

function isShortCodeOrBusiness(itemEl) {
  const slug = getConversationSlugFromItem(itemEl);
  if (slug) {
    if (businessOverrides[slug] === 'b') return true;
    if (businessOverrides[slug] === 'n') return false;
  }
  if (
    itemEl.querySelector(
      '[data-e2e-verified-badge], .verified-badge, mws-verified-badge, mw-verified-badge, [aria-label*="verified" i], [title*="verified" i]'
    )
  ) {
    return true;
  }
  const nameEl = itemEl.querySelector('[data-e2e-conversation-name], .conversation-name, .name');
  const rawName = (nameEl?.textContent || '')
    .replace(/[\u200e\u200f\u202a-\u202e\u2066-\u2069]/g, '')
    .trim();
  if (!rawName) return false;
  // Short codes are all-digit (or digit/hyphen) senders with 3–6 digits (e.g. 22395, 729725)
  if (/^[\d\s-]+$/.test(rawName)) {
    const digits = (rawName.match(/\d/g) || []).length;
    if (digits >= 3 && digits <= 6) return true;
  }
  return false;
}

function isConversationTheirTurn(itemEl) {
  if (isShortCodeOrBusiness(itemEl)) return false;
  const snippetEl = itemEl.querySelector('mws-conversation-snippet, .snippet-text');
  const text = (snippetEl?.textContent || '').replace(/\s+/g, ' ').trim();
  const match = text.match(/^you:\s*(.*)$/i);
  if (!match) return false;
  if (isTrivialOrBotReply(match[1])) return false;
  return isConversationWithinDays(itemEl, THIRTY_DAYS);
}

function isConversationMyTurn(itemEl) {
  if (isShortCodeOrBusiness(itemEl) || isPhoneOnlyConversation(itemEl)) return false;
  const snippetEl = itemEl.querySelector('mws-conversation-snippet, .snippet-text');
  const text = (snippetEl?.textContent || '').replace(/\s+/g, ' ').trim();
  if (!text || /^you:\s*/i.test(text)) return false;
  if (!isConversationWithinDays(itemEl, THIRTY_DAYS)) return false;

  // Always keep conversations with an unsent draft in My Turn
  if (/^draft:\s*/i.test(text)) return true;

  const slug = getConversationSlugFromItem(itemEl);
  const status = slug ? participationMap[slug] : null;
  if (status === 'o') return false;
  if (typeof status === 'string' && status.startsWith('a:')) {
    const ackToken = status.slice(2);
    const currentToken = getConversationLatestToken(itemEl);
    if (currentToken && currentToken === ackToken) {
      return false;
    }
    // A new message arrived after acknowledgement: restore to participated ('p')
    if (slug) recordParticipationBatch({ [slug]: 'p' });
    return true;
  }
  if (status === 'p') return true;
  if (isConversationContact(itemEl)) return true;
  if (status === 's') return false;
  return Boolean(bmSettings.showNewChatsInMyTurnOnce);
}

function syncComposeAcknowledgeButton() {
  const pickerBar = document.querySelector('mws-message-compose-picker-buttons');
  const existingBtn = document.getElementById('bettermessages-ack-btn');

  if (!pickerBar || convFilterMode !== 'my_turn' || !isInConversationView()) {
    if (existingBtn) existingBtn.remove();
    return;
  }

  const selectedItem = getSelectedConversationItem();
  const slug = selectedItem ? getConversationSlugFromItem(selectedItem) : null;
  const status = slug ? participationMap[slug] : null;
  const canAck = Boolean(
    selectedItem &&
      slug &&
      !isConversationPinned(selectedItem) &&
      isConversationMyTurn(selectedItem) &&
      (status === 'p' || isConversationContact(selectedItem))
  );

  if (!canAck) {
    if (existingBtn) existingBtn.remove();
    return;
  }

  let btn = existingBtn;
  if (!btn) {
    btn = document.createElement('button');
    btn.type = 'button';
    btn.id = 'bettermessages-ack-btn';
    btn.className = 'bettermessages-ack-btn';
    btn.title = 'Acknowledge (dismiss from My Turn until next message)';
    btn.setAttribute('aria-label', 'Acknowledge conversation');
    btn.innerHTML = CHECK_SVG;
    btn.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      const item = getSelectedConversationItem();
      const activeSlug = item ? getConversationSlugFromItem(item) : null;
      if (!item || !activeSlug) return;
      const token = getConversationLatestToken(item);
      if (!token) return;
      recordParticipationBatch({ [activeSlug]: `a:${token}` });
      syncComposeAcknowledgeButton();
      syncConversationFilter();
      showToast('Dismissed from My Turn', 2000);
    });
  }

  if (btn.parentElement !== pickerBar || pickerBar.lastElementChild !== btn) {
    pickerBar.appendChild(btn);
  }
}

const SNIPPET_URL_RE =
  /(?:\bhttps?:\/\/|\bwww\.)[^\s]+|\b[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.(?:com|org|net|edu|gov|io|ai|co|me|app|dev|tv|gg|ly|be|us|uk|ca|info|biz|xyz|link|page|site|shop|store|news|live|tech|cloud)\b(?:\/[^\s]*)?/i;

function isConversationUnreadWithLink(itemEl) {
  if (!isConversationUnread(itemEl)) return false;
  if (!isConversationWithinDays(itemEl, THIRTY_DAYS)) return false;
  const snippetEl = itemEl.querySelector('mws-conversation-snippet, .snippet-text');
  const text = (snippetEl?.textContent || '').replace(/\s+/g, ' ').trim();
  return SNIPPET_URL_RE.test(text);
}

function isConversationGroup(itemEl) {
  if (itemEl.querySelectorAll('mws-conversation-avatar mws-avatar').length > 1) {
    return true;
  }
  if (
    itemEl.querySelector(
      'mws-conversation-avatar .group-avatar, mws-conversation-avatar [class*="group" i], [data-e2e-is-group="true"]'
    )
  ) {
    return true;
  }
  const nameEl = itemEl.querySelector('[data-e2e-conversation-name], .conversation-name, .name');
  const rawName = (nameEl?.textContent || '').replace(/\s+/g, ' ').trim();
  if (/\b(&|and)\s+\d+\s+other/i.test(rawName)) {
    return true;
  }
  const parts = rawName.split(',').map((p) => p.trim()).filter(Boolean);
  if (parts.length >= 3) return true;
  if (parts.length === 2 && parts.some((p) => isPhoneNumberOrShortCode(p))) return true;
  return false;
}

function isConversationUnread(itemEl) {
  const link = itemEl.querySelector('a.list-item');
  return Boolean(
    link?.classList.contains('unread') ||
      link?.getAttribute('data-e2e-is-unread') === 'true' ||
      itemEl.querySelector('[data-e2e-is-unread="true"], .unread')
  );
}

function isPhoneNumberOrShortCode(part) {
  // Strip invisible bidi control characters and whitespace
  const cleaned = part.replace(/[\u200e\u200f\u202a-\u202e\u2066-\u2069]/g, '').trim();
  if (!cleaned) return true;
  if (/^(unknown|anonymous|private(\s+number)?|no\s+caller\s+id)$/i.test(cleaned)) {
    return true;
  }
  // Only digits and phone-number punctuation (with at least 3 digits)
  return /^[\d\s+\-().\u00a0]+$/.test(cleaned) && (cleaned.match(/\d/g) || []).length >= 3;
}

function isConversationContact(itemEl) {
  // Exclude verified RCS business senders (not personal address book contacts)
  if (
    itemEl.querySelector(
      '[data-e2e-verified-badge], .verified-badge, mws-verified-badge, mw-verified-badge, [aria-label*="verified" i], [title*="verified" i]'
    )
  ) {
    return false;
  }

  const nameEl = itemEl.querySelector('[data-e2e-conversation-name], .conversation-name, .name');
  const rawName = (nameEl?.textContent || '').replace(/\s+/g, ' ').trim();
  if (!rawName) return true; // Don't hide before name renders

  // For group chats (comma-separated participants), treat as contact if any participant is a saved contact
  const parts = rawName.split(',').map((p) => p.trim()).filter(Boolean);
  if (parts.length === 0) return true;
  return parts.some((part) => !isPhoneNumberOrShortCode(part));
}

function getOrCreateConvFilterBar() {
  let bar = document.getElementById('bettermessages-conv-filter-bar');
  if (bar) {
    const select = bar.querySelector('#bettermessages-conv-filter');
    if (select && select.value !== convFilterMode) {
      select.value = convFilterMode;
    }
    return bar;
  }

  bar = document.createElement('div');
  bar.id = 'bettermessages-conv-filter-bar';

  const select = document.createElement('select');
  select.id = 'bettermessages-conv-filter';
  select.setAttribute('aria-label', 'Filter unpinned conversations');
  select.title = 'Filter unpinned conversations';

  const filterOptions = [
    { value: 'all', label: 'All' },
    { value: 'active', label: 'Active' },
    { value: 'contacts', label: 'Contacts' },
    { value: 'my_turn', label: 'My Turn' },
    { value: 'their_turn', label: 'Their Turn' },
    { value: 'groups', label: 'Groups' },
    { value: 'business', label: 'Business' },
    { value: 'links', label: 'Links' },
  ];
  filterOptions.forEach(({ value, label }) => {
    const opt = document.createElement('option');
    opt.value = value;
    opt.textContent = label;
    select.appendChild(opt);
  });
  select.value = convFilterMode;

  select.addEventListener('change', () => {
    convFilterMode = VALID_CONV_FILTERS.has(select.value) ? select.value : 'active';
    try {
      localStorage.setItem(CONV_FILTER_STORAGE_KEY, convFilterMode);
    } catch (_) {}
    resetBackfillState();
    syncConversationFilter();
  });

  bar.appendChild(select);
  return bar;
}

let pinnedExpanded = false;

function getOrCreatePinnedHeaderBar() {
  let bar = document.getElementById('bettermessages-pinned-header-bar');
  if (bar) return bar;

  bar = document.createElement('div');
  bar.id = 'bettermessages-pinned-header-bar';

  const label = document.createElement('button');
  label.type = 'button';
  label.id = 'bettermessages-pinned-label';
  label.textContent = 'Pinned';
  label.addEventListener('click', (e) => {
    if (!label.classList.contains('expandable')) return;
    e.preventDefault();
    e.stopPropagation();
    pinnedExpanded = !pinnedExpanded;
    syncConversationFilter();
  });

  bar.appendChild(label);
  return bar;
}

let isPointerDownInConvList = false;
let pointerReleaseTimer = null;

function releaseConvListPointerFreeze() {
  if (!isPointerDownInConvList) return;
  if (pointerReleaseTimer) clearTimeout(pointerReleaseTimer);
  pointerReleaseTimer = setTimeout(() => {
    pointerReleaseTimer = null;
    isPointerDownInConvList = false;
    syncConversationFilter();
  }, 50);
}

document.addEventListener(
  'pointerdown',
  (e) => {
    const target = e.target instanceof Element ? e.target : null;
    if (target?.closest('mws-conversations-list')) {
      isPointerDownInConvList = true;
      if (pointerReleaseTimer) {
        clearTimeout(pointerReleaseTimer);
        pointerReleaseTimer = null;
      }
    }
  },
  true
);

window.addEventListener('pointerup', releaseConvListPointerFreeze, true);
window.addEventListener('pointercancel', releaseConvListPointerFreeze, true);
window.addEventListener('blur', releaseConvListPointerFreeze);

function syncFullScreenDialogs() {
  const panes = document.querySelectorAll('.cdk-overlay-pane.mat-mdc-dialog-panel, .cdk-overlay-pane');
  panes.forEach((pane) => {
    const dialog = pane.querySelector('mat-dialog-container');
    if (!dialog) {
      pane.classList.remove('bettermessages-full-dialog-pane');
      return;
    }

    const titleEl = dialog.querySelector(
      '[mat-dialog-title], .mat-mdc-dialog-title, .mdc-dialog__title, h1, h2, h3'
    );
    const title = (titleEl?.textContent || '').replace(/\s+/g, ' ').trim();
    const isArchivedOrSpamDialog =
      /^(archived|spam(\s*(&|and)\s*blocked)?)$/i.test(title) ||
      Boolean(dialog.querySelector('mws-conversations-list, mws-conversation-list-item'));

    pane.classList.toggle('bettermessages-full-dialog-pane', isArchivedOrSpamDialog);
  });
}

const BACKFILL_SPINNER_SELECTOR =
  'mw-main-nav mws-conversations-list mat-spinner, mw-main-nav mws-conversations-list mat-progress-spinner, mw-main-nav mws-conversations-list .loading-spinner, mw-main-nav mws-conversations-list .spinner-container, mw-main-nav mws-conversations-list mws-loading-spinner';
const MAX_BACKFILL_STEPS = 15;

let backfillActive = false;
let backfillSteps = 0;
let backfillLastCount = 0;
let backfillExhaustedAtCount = null;
let backfillCheckTimer = null;
let backfillStallTimer = null;

function stopBackfill(markExhausted = false, itemCount = null) {
  backfillActive = false;
  backfillSteps = 0;
  if (backfillCheckTimer) {
    clearTimeout(backfillCheckTimer);
    backfillCheckTimer = null;
  }
  if (backfillStallTimer) {
    clearTimeout(backfillStallTimer);
    backfillStallTimer = null;
  }
  if (markExhausted && typeof itemCount === 'number') {
    backfillExhaustedAtCount = itemCount;
  }
  document.documentElement.classList.remove('bettermessages-backfilling');
}

function resetBackfillState() {
  backfillExhaustedAtCount = null;
  stopBackfill(false);
}

function isNearBottomOfList(listEl) {
  return listEl.scrollTop + listEl.clientHeight >= listEl.scrollHeight - 100;
}

function getOldestUnpinnedTimestampMs(items) {
  for (let i = items.length - 1; i >= 0; i--) {
    if (!isConversationPinned(items[i])) {
      return getConversationEffectiveTimestampMs(items[i]);
    }
  }
  return null;
}

function oldestUnpinnedStillInActiveWindow(items) {
  for (let i = items.length - 1; i >= 0; i--) {
    if (!isConversationPinned(items[i])) {
      return isConversationActiveWithinWindow(items[i]);
    }
  }
  return true;
}

function isOldestUnpinnedPastDays(items, days) {
  const oldestMs = getOldestUnpinnedTimestampMs(items);
  if (oldestMs === null) return false;
  return oldestMs < startOfLocalDay(new Date(), days);
}

function needsMoreFilteredItems(items, allowWhenScrolledToBottom = false) {
  if (convFilterMode === 'all') return false;
  if (restoreTimer) return false;
  if (/\/(archived|spam|settings)(\/|$)/i.test(location.pathname)) return false;
  if (items.length === 0) return false;
  if (backfillExhaustedAtCount !== null && items.length <= backfillExhaustedAtCount) {
    return false;
  }

  const listEl = document.querySelector(
    'mw-main-nav .conversation-list, mw-main-nav mws-conversations-list'
  );
  if (!listEl || listEl.clientHeight === 0) return false;

  // In Active mode, stop as soon as the oldest loaded unpinned chat is outside our timeframe
  if (convFilterMode === 'active' && !oldestUnpinnedStillInActiveWindow(items)) {
    return false;
  }

  // In 30-day filter modes, stop as soon as the oldest loaded unpinned chat is older than 30 days
  if (
    (convFilterMode === 'contacts' ||
      convFilterMode === 'my_turn' ||
      convFilterMode === 'their_turn' ||
      convFilterMode === 'groups' ||
      convFilterMode === 'business' ||
      convFilterMode === 'links') &&
    isOldestUnpinnedPastDays(items, THIRTY_DAYS)
  ) {
    return false;
  }

  // Stop as soon as the visible conversation list/rail is filled (unless the user scrolled to the bottom)
  if (listEl.scrollHeight > listEl.clientHeight + 8) {
    if (!allowWhenScrolledToBottom || !isNearBottomOfList(listEl)) {
      return false;
    }
  }

  return true;
}

function triggerBackfillStep(items) {
  const listEl = document.querySelector(
    'mw-main-nav .conversation-list, mw-main-nav mws-conversations-list'
  );
  if (!listEl) {
    stopBackfill(false);
    return;
  }

  backfillActive = true;
  backfillLastCount = items.length;
  backfillSteps++;
  document.documentElement.classList.add('bettermessages-backfilling');

  // Nudge scroll/observer without visibly jumping when the list isn't full yet
  listEl.scrollTop = listEl.scrollHeight;
  listEl.dispatchEvent(new Event('scroll', { bubbles: true }));

  if (backfillCheckTimer) clearTimeout(backfillCheckTimer);
  if (backfillStallTimer) clearTimeout(backfillStallTimer);

  // If no spinner is present after a short beat and no new items arrived, we've hit end of history
  backfillCheckTimer = setTimeout(() => {
    backfillCheckTimer = null;
    if (!backfillActive) return;
    const currentItems = Array.from(
      document.querySelectorAll('mw-main-nav mws-conversation-list-item')
    );
    if (currentItems.length > backfillLastCount) {
      maybeBackfillFilteredList(currentItems);
      return;
    }
    if (!document.querySelector(BACKFILL_SPINNER_SELECTOR)) {
      stopBackfill(true, currentItems.length);
    }
  }, 600);

  // Safety valve in case the phone is offline or a fetch stalls
  backfillStallTimer = setTimeout(() => {
    backfillStallTimer = null;
    if (!backfillActive) return;
    const currentItems = Array.from(
      document.querySelectorAll('mw-main-nav mws-conversation-list-item')
    );
    if (currentItems.length > backfillLastCount) {
      maybeBackfillFilteredList(currentItems);
    } else {
      stopBackfill(true, currentItems.length);
    }
  }, 3500);
}

function maybeBackfillFilteredList(items, allowWhenScrolledToBottom = false) {
  if (!needsMoreFilteredItems(items, allowWhenScrolledToBottom)) {
    if (backfillActive) stopBackfill(false);
    return;
  }

  if (backfillActive) {
    // Only advance to the next step once new items actually arrived
    if (items.length <= backfillLastCount) return;
    if (backfillSteps >= MAX_BACKFILL_STEPS) {
      stopBackfill(true, items.length);
      return;
    }
  }

  triggerBackfillStep(items);
}

// Restart backfill when the user scrolls near the bottom of a filtered list
document.addEventListener(
  'scroll',
  (e) => {
    if (backfillActive) return;
    if (convFilterMode === 'all') return;
    const target = e.target instanceof Element ? e.target : null;
    if (!target || !target.matches('mw-main-nav .conversation-list, mw-main-nav mws-conversations-list')) {
      return;
    }
    if (!isNearBottomOfList(target)) return;
    const items = Array.from(document.querySelectorAll('mw-main-nav mws-conversation-list-item'));
    if (needsMoreFilteredItems(items, true)) {
      backfillSteps = 0;
      triggerBackfillStep(items);
    }
  },
  true
);

function syncConversationFilter() {
  const isArchivedOrSpam = /\/(archived|spam)(\/|$)/i.test(location.pathname);

  const items = Array.from(document.querySelectorAll('mw-main-nav mws-conversation-list-item'));
  if (items.length === 0) return;

  // Never hide conversations in Archived or Spam views
  if (isArchivedOrSpam) {
    document.documentElement.classList.remove('bettermessages-filtered');
    const existingPinnedBar = document.getElementById('bettermessages-pinned-header-bar');
    if (existingPinnedBar) existingPinnedBar.remove();
    const existingBar = document.getElementById('bettermessages-conv-filter-bar');
    if (existingBar) existingBar.remove();
    items.forEach((item) => item.classList.remove('bettermessages-conv-hidden'));
    return;
  }

  document.documentElement.classList.toggle('bettermessages-filtered', convFilterMode !== 'all');
  syncParticipationFromList(items);

  const listParent = items[0].parentElement;
  if (!listParent) return;

  const pinnedItems = [];
  const unpinnedItems = [];
  let firstPinned = null;
  let firstUnpinned = null;
  const maxPinned =
    !bmSettings.sortPinnedAlphabetically &&
    (bmSettings.pinnedLimit === '5' || bmSettings.pinnedLimit === '10')
      ? Number(bmSettings.pinnedLimit)
      : Infinity;

  for (const item of items) {
    const pinned = isConversationPinned(item);
    if (pinned) {
      pinnedItems.push(item);
      if (!firstPinned) firstPinned = item;
    } else {
      unpinnedItems.push(item);
      if (!firstUnpinned) firstUnpinned = item;
    }

    const isSelected = Boolean(
      item.querySelector('a.list-item.selected, a.list-item[aria-selected="true"]')
    );
    let shouldHide = false;
    if (!isSelected && bmSettings.hidePhoneOnly && isPhoneOnlyConversation(item)) {
      shouldHide = true;
    } else if (pinned && !isSelected) {
      if (!pinnedExpanded && pinnedItems.length > maxPinned) {
        shouldHide = true;
      }
    } else if (!pinned && !isSelected) {
      if (convFilterMode === 'active') {
        shouldHide = !isConversationUnread(item) && !isConversationActiveWithinWindow(item);
      } else if (convFilterMode === 'contacts') {
        shouldHide = !isConversationContact(item) || !isConversationWithinDays(item, THIRTY_DAYS);
      } else if (convFilterMode === 'my_turn') {
        shouldHide = !isConversationMyTurn(item);
      } else if (convFilterMode === 'their_turn') {
        shouldHide = !isConversationTheirTurn(item);
      } else if (convFilterMode === 'groups') {
        shouldHide = !isConversationGroup(item) || !isConversationWithinDays(item, THIRTY_DAYS);
      } else if (convFilterMode === 'business') {
        shouldHide = !isShortCodeOrBusiness(item) || !isConversationWithinDays(item, THIRTY_DAYS);
      } else if (convFilterMode === 'links') {
        shouldHide = !isConversationUnreadWithLink(item);
      }
    }

    // Don't hide a currently-visible item while the pointer is down in the list
    // (prevents layout shift between pointerdown and click from swallowing clicks)
    if (shouldHide && isPointerDownInConvList && !item.classList.contains('bettermessages-conv-hidden')) {
      shouldHide = false;
    }

    item.classList.toggle('bettermessages-conv-hidden', shouldHide);
  }

  let pinnedBar = null;
  if (firstPinned) {
    pinnedBar = getOrCreatePinnedHeaderBar();
    const pinnedLabel = pinnedBar.querySelector('#bettermessages-pinned-label');
    if (pinnedLabel) {
      const canExpand = Number.isFinite(maxPinned) && pinnedItems.length > maxPinned;
      pinnedLabel.classList.toggle('expandable', canExpand);
      if (canExpand) {
        const nextText = pinnedExpanded ? 'Pinned ▴' : 'Pinned ▾';
        if (pinnedLabel.textContent !== nextText) pinnedLabel.textContent = nextText;
        const nextTitle = pinnedExpanded
          ? `Show top ${maxPinned} pinned chats`
          : `Show all ${pinnedItems.length} pinned chats`;
        if (pinnedLabel.title !== nextTitle) pinnedLabel.title = nextTitle;
        pinnedLabel.setAttribute('aria-expanded', String(pinnedExpanded));
      } else {
        if (pinnedLabel.textContent !== 'Pinned') pinnedLabel.textContent = 'Pinned';
        if (pinnedLabel.title) pinnedLabel.removeAttribute('title');
        pinnedLabel.removeAttribute('aria-expanded');
      }
    }
    if (pinnedBar.parentElement !== listParent || pinnedBar.nextElementSibling !== firstPinned) {
      listParent.insertBefore(pinnedBar, firstPinned);
    }
  } else {
    const existingPinnedBar = document.getElementById('bettermessages-pinned-header-bar');
    if (existingPinnedBar) existingPinnedBar.remove();
  }

  const bar = getOrCreateConvFilterBar();
  if (firstUnpinned) {
    if (bar.parentElement !== listParent || bar.nextElementSibling !== firstUnpinned) {
      listParent.insertBefore(bar, firstUnpinned);
    }
  } else if (bar.parentElement !== listParent || listParent.lastElementChild !== bar) {
    listParent.appendChild(bar);
  }

  // Apply alphabetical CSS flex order to pinned chats (without moving DOM nodes)
  const sortAlpha = Boolean(bmSettings.sortPinnedAlphabetically);
  listParent.classList.toggle('bettermessages-pinned-alpha', sortAlpha);
  if (sortAlpha) {
    if (pinnedBar) pinnedBar.style.order = '0';
    const sortedPinned = pinnedItems
      .map((el) => {
        const nameEl = el.querySelector('[data-e2e-conversation-name], .conversation-name, .name');
        const name = (nameEl?.textContent || '').replace(/\s+/g, ' ').trim();
        return { el, name };
      })
      .sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }));
    sortedPinned.forEach(({ el }, idx) => {
      el.style.order = String(idx + 1);
    });
    bar.style.order = '10000';
    unpinnedItems.forEach((el) => {
      el.style.order = '10001';
    });
  } else {
    if (pinnedBar && pinnedBar.style.order) pinnedBar.style.order = '';
    if (bar.style.order) bar.style.order = '';
    items.forEach((el) => {
      if (el.style.order) el.style.order = '';
    });
  }

  maybeBackfillFilteredList(items);
}

function getSelectedConversationItem() {
  const selectedLink = document.querySelector(
    'mw-main-nav mws-conversation-list-item a.list-item.selected, mw-main-nav mws-conversation-list-item a.list-item[aria-selected="true"]'
  );
  return selectedLink?.closest('mws-conversation-list-item') || null;
}

function triggerRowMenuActionForActiveConversation(matcher) {
  const itemEl = getSelectedConversationItem();
  const rowMenuBtn = itemEl?.querySelector(
    'mws-conversation-list-item-menu button, button[data-e2e-conversation-list-item-menu], .list-item-menu button'
  );
  if (!rowMenuBtn) return;

  // Let the current header menu close first, then silently relay through the row menu
  setTimeout(() => {
    document.documentElement.classList.add('bettermessages-silent-menu');
    rowMenuBtn.click();

    let attempts = 0;
    const poll = () => {
      attempts++;
      const overlays = document.querySelectorAll('.cdk-overlay-pane, [role="menu"]');
      for (const container of overlays) {
        const items = container.querySelectorAll('button, a, [role="menuitem"], [mat-menu-item]');
        for (const item of items) {
          if (item.classList.contains('bettermessages-injected-menu-item')) continue;
          const label = getMenuItemLabel(item);
          if (matcher(item, label)) {
            item.click();
            // Keep silent-menu briefly while the menu panel finishes closing
            setTimeout(() => {
              document.documentElement.classList.remove('bettermessages-silent-menu');
            }, 120);
            return;
          }
        }
      }
      if (attempts >= 15) {
        const backdrop = document.querySelector('.cdk-overlay-backdrop');
        if (backdrop) backdrop.click();
        document.documentElement.classList.remove('bettermessages-silent-menu');
        return;
      }
      setTimeout(poll, 30);
    };
    requestAnimationFrame(poll);
  }, 60);
}

function createInjectedMenuItem(text, onClick) {
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.setAttribute('role', 'menuitem');
  btn.className = 'mat-mdc-menu-item mat-focus-indicator mdc-list-item bettermessages-injected-menu-item';

  const labelSpan = document.createElement('span');
  labelSpan.className = 'mat-mdc-menu-item-text mdc-list-item__primary-text';
  labelSpan.textContent = text;
  btn.appendChild(labelSpan);

  btn.addEventListener('click', (e) => {
    e.preventDefault();
    e.stopPropagation();
    const backdrop = document.querySelector('.cdk-overlay-backdrop');
    if (backdrop) backdrop.click();
    onClick();
  });

  return btn;
}

function injectConversationHeaderMenuItems() {
  if (!isInConversationView()) return;

  const selectedItem = getSelectedConversationItem();
  if (!selectedItem) return;

  const menuContents = document.querySelectorAll('.mat-mdc-menu-content, .mat-menu-content');
  menuContents.forEach((content) => {
    if (content.querySelector('.bettermessages-injected-menu-item')) return;

    const items = Array.from(content.querySelectorAll('button, a, [role="menuitem"], [mat-menu-item]'));
    if (items.length === 0) return;

    const labels = items.map((el) => getMenuItemLabel(el));
    // Only inject into the in-conversation header menu (identified by "Details" / "People & options")
    const isHeaderMenu = labels.some((l) => /^(details|people\s*(&|and)\s*options)$/i.test(l));
    if (!isHeaderMenu) return;

    const archiveItem = items.find((el) => /^archive$/i.test(getMenuItemLabel(el)));
    const deleteItem = items.find((el) => /^(delete|move\s+to\s+trash)$/i.test(getMenuItemLabel(el)));

    // Block & report spam (placed directly under Archive if present)
    let lastInserted = null;
    if (!labels.some((l) => /block\s*(&|and)\s*report\s*spam|report\s*spam/i.test(l))) {
      const spamBtn = createInjectedMenuItem('Block & report spam', () => {
        triggerRowMenuActionForActiveConversation(
          (item, label) =>
            item.hasAttribute('data-e2e-conversation-action-block') ||
            /block\s*(&|and)\s*report\s*spam|report\s*spam/i.test(label)
        );
      });
      if (archiveItem && archiveItem.parentElement === content) {
        content.insertBefore(spamBtn, archiveItem.nextSibling);
      } else if (deleteItem && deleteItem.parentElement === content) {
        content.insertBefore(spamBtn, deleteItem);
      } else {
        content.appendChild(spamBtn);
      }
      lastInserted = spamBtn;
    }

    // Mark as business / Not a business (placed directly under Block & report spam)
    const slug = getConversationSlugFromItem(selectedItem);
    if (slug && !isConversationGroup(selectedItem)) {
      const currentlyBusiness = isShortCodeOrBusiness(selectedItem);
      const bizBtn = createInjectedMenuItem(
        currentlyBusiness ? 'Not a business' : 'Mark as business',
        () => {
          const nextStatus = currentlyBusiness ? 'n' : 'b';
          setBusinessOverride(slug, nextStatus);
          showToast(currentlyBusiness ? 'Unmarked as business' : 'Marked as business', 2000);
          if (bmSettings.helpDetectBusinesses) {
            const phone = extractPhoneNumberForReport(selectedItem);
            if (phone) {
              window.postMessage(
                {
                  source: 'bettermessages',
                  type: 'report-business',
                  number: phone,
                  action: nextStatus === 'b' ? 'business' : 'not-business',
                },
                '*'
              );
            }
          }
        }
      );
      if (lastInserted && lastInserted.parentElement === content) {
        content.insertBefore(bizBtn, lastInserted.nextSibling);
      } else if (archiveItem && archiveItem.parentElement === content) {
        content.insertBefore(bizBtn, archiveItem.nextSibling);
      } else if (deleteItem && deleteItem.parentElement === content) {
        content.insertBefore(bizBtn, deleteItem);
      } else {
        content.appendChild(bizBtn);
      }
    }
  });
}

let lastActiveConvState = null;
let explicitBackUntil = 0;
let autoAdvanceTimer = null;

function stopAutoAdvance() {
  if (autoAdvanceTimer) {
    clearTimeout(autoAdvanceTimer);
    autoAdvanceTimer = null;
  }
  document.documentElement.classList.remove('bettermessages-advancing');
}

function syncAutoAdvanceAfterRemoval() {
  const match = location.pathname.match(/\/conversations\/([^/?#]+)$/);
  const activeSlug = match && !['new', 'archived', 'spam'].includes(match[1]) ? match[1] : null;

  if (activeSlug) {
    stopAutoAdvance();
    const selectedItem = getSelectedConversationItem();
    if (!selectedItem) return;

    const visibleItems = Array.from(
      document.querySelectorAll('mw-main-nav mws-conversation-list-item:not(.bettermessages-conv-hidden)')
    );
    const idx = visibleItems.indexOf(selectedItem);
    if (idx !== -1) {
      const activeHref = selectedItem.querySelector('a.list-item')?.getAttribute('href') || null;
      const nextHref =
        visibleItems[idx + 1]?.querySelector('a.list-item')?.getAttribute('href') || null;
      const prevHref =
        visibleItems[idx - 1]?.querySelector('a.list-item')?.getAttribute('href') || null;
      if (activeHref) {
        lastActiveConvState = { activeHref, nextHref, prevHref };
      }
    }
    return;
  }

  // Only consider auto-advancing when we just landed back on /conversations (not Settings, etc.)
  if (!/\/conversations\/?$/.test(location.pathname)) {
    lastActiveConvState = null;
    stopAutoAdvance();
    return;
  }

  if (!lastActiveConvState || Date.now() < explicitBackUntil || autoAdvanceTimer) return;

  const stateToCheck = lastActiveConvState;
  const targetHref = stateToCheck.nextHref || stateToCheck.prevHref;
  if (!targetHref) {
    lastActiveConvState = null;
    stopAutoAdvance();
    return;
  }

  // Keep the 56px rail locked while we switch to the next chat so the full list never flashes
  document.documentElement.classList.add('bettermessages-advancing');

  const checkRemovalAndAdvance = () => {
    if (!/\/conversations\/?$/.test(location.pathname) || Date.now() < explicitBackUntil) {
      lastActiveConvState = null;
      stopAutoAdvance();
      return true;
    }
    const stillExists = Array.from(
      document.querySelectorAll('mw-main-nav mws-conversation-list-item a.list-item')
    ).some((link) => link.getAttribute('href') === stateToCheck.activeHref);
    if (stillExists) return false;

    lastActiveConvState = null;
    const links = document.querySelectorAll('mw-main-nav mws-conversation-list-item a.list-item');
    for (const link of links) {
      if (link.getAttribute('href') === targetHref) {
        link.click();
        return true;
      }
    }
    stopAutoAdvance();
    return true;
  };

  if (checkRemovalAndAdvance()) return;

  let checks = 0;
  const pollRemoval = () => {
    autoAdvanceTimer = null;
    if (checkRemovalAndAdvance()) return;
    checks++;
    if (checks < 15) {
      autoAdvanceTimer = setTimeout(pollRemoval, 40);
    } else {
      lastActiveConvState = null;
      stopAutoAdvance();
    }
  };
  autoAdvanceTimer = setTimeout(pollRemoval, 20);
}

const initialDeepLinkMatch = location.pathname.match(
  /\/conversations\/(?!new$|archived$|spam$)([^/?#]+)$/i
);
let deepLinkCheckTimer = null;
let deepLinkChecked = !initialDeepLinkMatch;

function checkMissingDeepLinkedConversation() {
  if (deepLinkChecked) return;
  const match = location.pathname.match(/\/conversations\/(?!new$|archived$|spam$)([^/?#]+)$/i);
  if (!match) {
    deepLinkChecked = true;
    if (deepLinkCheckTimer) {
      clearTimeout(deepLinkCheckTimer);
      deepLinkCheckTimer = null;
    }
    return;
  }

  // If the conversation UI actually loaded, deep-link succeeded
  if (document.querySelector('mws-messages-list, mws-message-compose, mw-conversation-header')) {
    deepLinkChecked = true;
    if (deepLinkCheckTimer) {
      clearTimeout(deepLinkCheckTimer);
      deepLinkCheckTimer = null;
    }
    return;
  }

  // Only start the missing-chat grace timer once the conversation list has loaded and no dialog is blocking
  if (
    isBlockingDialogOpen() ||
    !document.querySelector('mw-main-nav mws-conversation-list-item')
  ) {
    return;
  }

  if (!deepLinkCheckTimer) {
    deepLinkCheckTimer = setTimeout(() => {
      deepLinkCheckTimer = null;
      if (deepLinkChecked || isBlockingDialogOpen()) return;
      deepLinkChecked = true;
      if (document.querySelector('mws-messages-list, mws-message-compose, mw-conversation-header')) {
        return;
      }
      // Deep-linked conversation no longer exists: clear it and show the conversation list
      clearRememberedConversation();
      const origBack = findOriginalBackButton();
      if (origBack) {
        origBack.click();
      } else {
        location.replace('/web/conversations');
      }
    }, 3500);
  }
}

function handleDomMutations() {
  checkPairingRequired();
  checkMissingDeepLinkedConversation();
  trackAndRestoreConversation();
  relocateStartChatButton();
  syncHeaderBackButton();
  syncConversationRailTooltips();
  syncConversationFilter();
  syncParticipationFromOpenChat();
  syncComposeAcknowledgeButton();
  syncAutoAdvanceAfterRemoval();
  syncFullScreenDialogs();
  syncBetterMessagesSettingsSection();
  expandMessageActionMenus();
  watchForVerificationCodes();
  hideUnpairMenuItem();
  injectConversationHeaderMenuItems();
}

const observer = new MutationObserver(handleDomMutations);
observer.observe(document.documentElement, { childList: true, subtree: true });
handleDomMutations();
})();

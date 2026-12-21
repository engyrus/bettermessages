# BetterMessages v1.0

## by Jerry Kindall - engyrus@gmail.com

**BetterMessages** is a browser extension for Chrome and Chromium-based browsers (Thorium, Brave, Edge, Vivaldi) that loads [Google Messages for Web](https://messages.google.com/web/)
into the browser's native side panel. It also improves the Google Messages for Web user experience.

## Main Features

- **Native browser side panel**: Opens Google Messages for Web in the browser's side panel via the toolbar icon or **`Alt+Shift+M`** without affecting regular Google Messages tabs.
- **Pinned avatar rail**: Keeps an independently scrollable vertical avatar rail on the left side of active conversations so you can switch chats without returning to the main conversation list. Tooltips show the name or number and last message for each conversation.
- **Active conversation filter**: Separates **Pinned** conversations from unpinned ones with a compact **All / Active / Contacts / My Turn / Their Turn / Groups / Business / Links** dropdown to show everything, unread or recently active chats (configurable from Today through Last 7 days), or saved contacts, chats awaiting your reply, chats awaiting their reply, group chats, business/shortcode senders, and unread chats containing links from the last 30 days.
- **Integrated BetterMessages settings**: Adds a **BetterMessages** section at the top of Google Messages' Settings page to configure returning to the last conversation, hiding phone-only chats, sorting or limiting pinned chats, Active filter range, My Turn behavior, auto-copying security codes, single-instance mode, and business reporting.
- **Remember last active conversation**: Remembers which conversation you had open when closing the sidebar or browser and automatically reopens it the next time.
- **Tightened user interface**: Reclaims wasted space so you have more room for your messages, moves the Start Chat and Back buttons into the top header, and makes all message actions require just one click.
- **Full-resolution images**: Image thumbnails open full-size in a new browser tab (press **`Esc`** to close) rather than being stuck inside the sidebar.
- **Auto-copy verification codes**: When a new message arrives containing a verification code, the code is copied to your clipboard automatically. The clipboard is cleared after 15 seconds if the code is still on it.
- **Automatic pairing handoff**: If Google Messages needs you to sign in or pair your phone, BetterMessages automatically opens a regular browser tab for pairing and closes it once you're connected, reloading the sidebar seamlessly.

---

## Installation (Unpacked Extension)

1. Clone or download this repository.
2. Open your Chromium browser and navigate to `chrome://extensions`.
3. Enable **Developer mode** in the top-right corner.
4. Click **Load unpacked** and select this repository folder.
5. Click the **BetterMessages** icon in the toolbar (or press **`Alt+Shift+M`**, or whatever that is on a Mac) to activate the sidebar. If you aren't already paired with Google Messages for Web, BetterMessages will open a tab for you to sign in and pair your phone, then close it automatically once connected.

BetterMessages will eventually appear in the Chrome Web Store once it's had a shakeout cruise.

---

## A small risk

It's possible that changes Google makes to Google Messages for Web will break some functionality of BetterMessages. I use the extension every day, though,
so I should notice that almost immediately and fix it *tout de suite.* The main lag will probably be how quickly the Chrome Web Store approves the update,
once it's published there.

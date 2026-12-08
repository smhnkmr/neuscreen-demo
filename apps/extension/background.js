// =============================================
// background.js — Extension Service Worker
// =============================================
// 1. Open capture page on icon click (tab-only recording)
// 2. Forward keyboard shortcuts to capture page
// 3. Manage recording state for badge updates
// 4. Context capture: inject content scripts + relay events
// 5. Auth token storage from web app

const CAPTURE_URL = chrome.runtime.getURL('html/capture.html');
const DEFAULT_WEB_APP_ORIGIN = 'https://www.neuscreen.app';
let webAppOrigin = DEFAULT_WEB_APP_ORIGIN;

// Load config overrides at service worker startup
chrome.storage.local.get(['webAppUrl']).then(result => {
  if (result.webAppUrl) webAppOrigin = result.webAppUrl;
});

let recordingTabId = null;
let capturedTabId = null; // the tab being recorded (distinct from capture page tab)
let isRecording = false;

// --- 1. Icon Click → Open Capture Page ---
chrome.action.onClicked.addListener(async () => {
  if (recordingTabId) {
    try {
      await chrome.tabs.update(recordingTabId, { active: true });
      return;
    } catch {
      recordingTabId = null;
    }
  }

  const newTab = await chrome.tabs.create({ url: CAPTURE_URL, pinned: true });
  recordingTabId = newTab.id;
});

// --- 2. Keyboard Shortcuts ---
chrome.commands.onCommand.addListener(async (command) => {
  if (command === 'start-recording') {
    if (!recordingTabId) {
      const newTab = await chrome.tabs.create({ url: CAPTURE_URL, pinned: true });
      recordingTabId = newTab.id;
    } else {
      chrome.tabs.sendMessage(recordingTabId, {
        type: 'SCREENREC_COMMAND',
        command: 'start',
      });
    }
  }

  if (command === 'stop-recording' && recordingTabId) {
    chrome.tabs.sendMessage(recordingTabId, {
      type: 'SCREENREC_COMMAND',
      command: 'stop',
    });
  }

  if (command === 'pause-recording' && recordingTabId) {
    chrome.tabs.sendMessage(recordingTabId, {
      type: 'SCREENREC_COMMAND',
      command: 'pause-toggle',
    });
  }
});

// --- 3. Listen for Messages from Web App (external) ---
chrome.runtime.onMessageExternal.addListener((message, sender, sendResponse) => {
  if (message.type === 'PING') {
    sendResponse({ ok: true });
    return;
  }

  if (message.type === 'STORE_AUTH_TOKEN') {
    chrome.storage.local.set({ authToken: message.token });
    sendResponse({ ok: true });
    return;
  }

  if (message.type === 'CLEAR_AUTH_TOKEN') {
    chrome.storage.local.remove('authToken');
    sendResponse({ ok: true });
    return;
  }

  if (message.type === 'GET_AUTH_TOKEN') {
    chrome.storage.local.get(['authToken'], (result) => {
      sendResponse({ token: result.authToken || null });
    });
    return true; // async sendResponse
  }

  if (message.type === 'SET_CONFIG') {
    if (message.apiUrl) {
      chrome.storage.local.set({ apiUrl: message.apiUrl });
    }
    if (message.webAppUrl) {
      chrome.storage.local.set({ webAppUrl: message.webAppUrl });
      webAppOrigin = message.webAppUrl;
    }
    sendResponse({ ok: true });
    return;
  }

  if (message.type === 'RECORDING_STATE') {
    isRecording = message.isRecording;
    recordingTabId = sender.tab?.id || recordingTabId;
    updateBadge(message);
  }

  if (message.type === 'RECORDING_STARTED_TAB' || message.type === 'RECORDING_STARTED') {
    recordingTabId = sender.tab?.id || recordingTabId;
    // Only inject content scripts for tab capture
    if (!message.captureMode || message.captureMode === 'tab') {
      injectContextCapture();
    }
  }

  if (message.type === 'RECORDING_COMPLETE') {
    stopContextCapture();
    recordingTabId = null;
    isRecording = false;
    updateBadge({ isRecording: false });
  }

  sendResponse({ ok: true });
});

// --- 4. Listen for Messages from Capture Page (internal) ---
chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  // Auth token + config storage (from capture page or internal)
  if (message.type === 'STORE_AUTH_TOKEN') {
    chrome.storage.local.set({ authToken: message.token });
    sendResponse({ ok: true });
    return;
  }

  // Inject token into web app localStorage
  if (message.type === 'INJECT_WEB_APP_TOKEN') {
    injectTokenIntoWebApp(message.token);
    sendResponse({ ok: true });
    return;
  }

  // Tab-only capture request from capture page
  if (message.type === 'REQUEST_TAB_CAPTURE') {
    const senderTab = sender.tab;
    if (!senderTab) {
      sendResponse({ error: 'No sender tab' });
      return true;
    }

    chrome.desktopCapture.chooseDesktopMedia(
      ['tab', 'window', 'screen'],
      senderTab,
      (streamId) => {
        if (!streamId) {
          // User cancelled the picker
          sendResponse({ cancelled: true });
        } else {
          sendResponse({ streamId });
        }
      }
    );
    // Return true to keep the message channel open for async sendResponse
    return true;
  }

  // Recording lifecycle from capture page
  if (message.type === 'RECORDING_STATE') {
    isRecording = message.isRecording;
    recordingTabId = sender.tab?.id || recordingTabId;
    updateBadge(message);
    sendResponse({ ok: true });
    return;
  }

  if (message.type === 'RECORDING_STARTED_TAB' || message.type === 'RECORDING_STARTED') {
    recordingTabId = sender.tab?.id || recordingTabId;
    // Only inject content scripts for tab capture
    if (!message.captureMode || message.captureMode === 'tab') {
      injectContextCapture();
    }
    sendResponse({ ok: true });
    return;
  }

  if (message.type === 'RECORDING_COMPLETE') {
    stopContextCapture();
    recordingTabId = null;
    isRecording = false;
    updateBadge({ isRecording: false });
    sendResponse({ ok: true });
    return;
  }

  // Relay context events from content script to the capture page tab
  if (
    message.type === 'CONTEXT_EVENT' &&
    sender.tab?.id === capturedTabId &&
    recordingTabId
  ) {
    chrome.tabs.sendMessage(recordingTabId, {
      type: 'CONTEXT_EVENT_RELAY',
      event: message.event,
    });
  }

  sendResponse({ ok: true });
});

// --- 5. Badge Updates ---
function updateBadge({ isRecording, isPaused }) {
  if (isRecording) {
    chrome.action.setBadgeText({ text: isPaused ? '||' : 'REC' });
    chrome.action.setBadgeBackgroundColor({
      color: isPaused ? '#F59E0B' : '#EF4444',
    });
  } else {
    chrome.action.setBadgeText({ text: '' });
  }
}

// --- 6. Clean Up on Tab Close ---
chrome.tabs.onRemoved.addListener((tabId) => {
  if (tabId === recordingTabId) {
    recordingTabId = null;
    isRecording = false;
    updateBadge({ isRecording: false });
  }
  if (tabId === capturedTabId) {
    capturedTabId = null;
  }
});

// --- 7. Context Capture: Inject + Relay ---

async function findCapturedTab() {
  // Find the active tab that is NOT the capture page tab
  const tabs = await chrome.tabs.query({ active: true, currentWindow: true });
  for (const tab of tabs) {
    if (tab.id !== recordingTabId && tab.url && !tab.url.startsWith('chrome://') && !tab.url.startsWith('chrome-extension://')) {
      return tab.id;
    }
  }
  // Fallback: query all tabs and find the most recently active non-capture tab
  const allTabs = await chrome.tabs.query({ currentWindow: true });
  for (const tab of allTabs) {
    if (tab.id !== recordingTabId && tab.url && !tab.url.startsWith('chrome://') && !tab.url.startsWith('chrome-extension://')) {
      return tab.id;
    }
  }
  return null;
}

async function injectContextCapture() {
  try {
    capturedTabId = await findCapturedTab();
    if (!capturedTabId) {
      console.warn('No captured tab found for context injection');
      return;
    }

    // Inject MAIN world script (console + network capture)
    await chrome.scripting.executeScript({
      target: { tabId: capturedTabId },
      files: ['content/console-capture.js'],
      world: 'MAIN',
    });

    // Inject ISOLATED world script (DOM events + mutation observer)
    await chrome.scripting.executeScript({
      target: { tabId: capturedTabId },
      files: ['content/context-capture.js'],
      world: 'ISOLATED',
    });

    // Tell content script to start capturing
    chrome.tabs.sendMessage(capturedTabId, { type: 'START_CAPTURE' });
  } catch (err) {
    console.warn('Failed to inject context capture scripts:', err);
    capturedTabId = null;
  }
}

function stopContextCapture() {
  if (capturedTabId) {
    try {
      chrome.tabs.sendMessage(capturedTabId, { type: 'STOP_CAPTURE' });
    } catch {
      // tab may already be closed
    }
    capturedTabId = null;
  }
}

// --- 8. Inject Token into Web App localStorage ---
async function injectTokenIntoWebApp(token) {
  try {
    // Find an existing web app tab, or create a temporary one
    const tabs = await chrome.tabs.query({ url: `${webAppOrigin}/*` });
    let tabId;
    let tempTab = false;

    if (tabs.length > 0) {
      tabId = tabs[0].id;
    } else {
      // Create an offscreen-style tab to inject into
      const tab = await chrome.tabs.create({ url: webAppOrigin, active: false });
      tabId = tab.id;
      tempTab = true;
      // Wait for the tab to load
      await new Promise((resolve) => {
        const listener = (id, info) => {
          if (id === tabId && info.status === 'complete') {
            chrome.tabs.onUpdated.removeListener(listener);
            resolve();
          }
        };
        chrome.tabs.onUpdated.addListener(listener);
      });
    }

    // Inject the token into localStorage
    await chrome.scripting.executeScript({
      target: { tabId },
      func: (t) => {
        localStorage.setItem('neuscreen_token', t);
      },
      args: [token],
    });

    // Clean up temp tab
    if (tempTab) {
      chrome.tabs.remove(tabId).catch(() => {});
    }
  } catch (err) {
    console.warn('Failed to inject token into web app:', err);
  }
}

/**
 * Context Capture — ISOLATED world content script
 * Captures user interaction events (clicks, inputs, scrolls, navigation)
 * and DOM mutations, then relays them to the extension background.
 */
if (window.__neuscreenContextCaptureLoaded) { /* already injected */ } else {
window.__neuscreenContextCaptureLoaded = true;

// Inline selector utility (content scripts can't import ES modules)
function getSelector(el) {
  if (!el || el.nodeType !== 1) return '';
  if (el.id) return `#${el.id}`;
  const testId = el.getAttribute('data-testid');
  if (testId) return `[data-testid="${testId}"]`;

  const parts = [];
  let current = el;
  for (let i = 0; i < 3 && current && current !== document.body; i++) {
    let part = current.tagName.toLowerCase();
    const classes = Array.from(current.classList).slice(0, 2);
    if (classes.length > 0) part += '.' + classes.join('.');
    if (current.parentElement) {
      const siblings = Array.from(current.parentElement.children).filter(
        (s) => s.tagName === current.tagName
      );
      if (siblings.length > 1) {
        part += ':nth-child(' + (siblings.indexOf(current) + 1) + ')';
      }
    }
    parts.unshift(part);
    current = current.parentElement;
  }
  const sel = parts.join(' > ');
  return sel.length > 200 ? sel.slice(0, 200) : sel;
}

function isSensitive(el) {
  if (!el) return false;
  if (el.type === 'password') return true;
  if (el.closest('[data-sensitive], [autocomplete="cc-number"]')) return true;
  return false;
}

function truncate(str, max = 100) {
  if (!str) return '';
  return str.length > max ? str.slice(0, max) + '…' : str;
}

// Fix 2: Extract associated label text for form elements
function getFieldLabel(el) {
  if (!el) return undefined;
  try {
    // Check <label for="id">
    if (el.id) {
      const label = document.querySelector('label[for="' + CSS.escape(el.id) + '"]');
      if (label?.textContent) return truncate(label.textContent.trim());
    }
    // Check closest <label> ancestor
    const parentLabel = el.closest('label');
    if (parentLabel?.textContent) return truncate(parentLabel.textContent.trim());
    // Check placeholder or aria-label
    const placeholder = el.getAttribute('placeholder');
    if (placeholder) return truncate(placeholder);
    const ariaLabel = el.getAttribute('aria-label');
    if (ariaLabel) return truncate(ariaLabel);
  } catch {
    // never break
  }
  return undefined;
}

let captureStartTime = 0;
let capturing = false;
let lastActionEvent = null;
let lastActionTime = 0;
let pendingEventTimer = null;

// --- Scroll throttle ---
let lastScrollTime = 0;
const SCROLL_THROTTLE_MS = 2000;

// --- Input debounce ---
const inputTimers = new Map();
const INPUT_DEBOUNCE_MS = 500;

// --- Change handler for <select> elements (Fix 3) ---
function onChangeCapture(e) {
  if (!capturing) return;
  const el = e.target;
  if (isSensitive(el)) return;
  if (el.tagName !== 'SELECT') return;

  const event = {
    t: now(),
    type: 'input',
    selector: getSelector(el),
    value: truncate(el.selectedOptions?.[0]?.text || ''),
  };
  const label = getFieldLabel(el);
  if (label) event.label = label;
  sendEvent(event);
}

// --- DOM Mutation Observer ---
let mutationObserver = null;
let pendingMutations = [];
let pendingRemovals = [];
let mutationDebounceTimer = null;
const MUTATION_DEBOUNCE_MS = 300;
const ACTION_CORRELATION_MS = 500;

function now() {
  return Date.now() - captureStartTime;
}

// Fix 1: Deferred send — wait for correlation window before sending
function sendEvent(event) {
  // Flush any pending event before starting a new one
  if (pendingEventTimer) {
    clearTimeout(pendingEventTimer);
    flushPendingEvent();
  }
  lastActionEvent = event;
  lastActionTime = Date.now();
  // Delay sending to allow response correlation within the window
  pendingEventTimer = setTimeout(flushPendingEvent, ACTION_CORRELATION_MS);
}

function flushPendingEvent() {
  if (lastActionEvent) {
    chrome.runtime.sendMessage({ type: 'CONTEXT_EVENT', event: lastActionEvent });
    lastActionEvent = null;
    pendingEventTimer = null;
  }
}

function attachResponse(responseData) {
  // Attach response to the last action event if within correlation window
  if (lastActionEvent && Date.now() - lastActionTime < ACTION_CORRELATION_MS) {
    if (!lastActionEvent.response) lastActionEvent.response = {};
    Object.assign(lastActionEvent.response, responseData);
    // Don't send — the pending timer will flush with accumulated responses
  } else {
    // Standalone event (no recent user action to correlate with)
    const event = {
      t: now(),
      type: responseData.consoleErrors ? 'console' : 'network',
      response: responseData,
    };
    chrome.runtime.sendMessage({ type: 'CONTEXT_EVENT', event });
  }
}

// --- Click handler ---
function onClickCapture(e) {
  if (!capturing) return;
  const el = e.target;
  if (isSensitive(el)) return;

  const event = {
    t: now(),
    type: 'click',
    selector: getSelector(el),
    aria: el.getAttribute('aria-label') || undefined,
    text: truncate(el.innerText),
    position: { x: Math.round(e.clientX), y: Math.round(e.clientY) },
  };

  // Fix 2: Add label for form elements
  const formEl = el.closest('input, select, textarea') || el;
  if (['INPUT', 'SELECT', 'TEXTAREA'].includes(formEl.tagName)) {
    const label = getFieldLabel(formEl);
    if (label) event.label = label;
  }

  // Fix 3: Capture selected option / checked state
  try {
    const selectEl = el.tagName === 'SELECT' ? el : el.closest('select');
    if (selectEl?.selectedOptions?.[0]) {
      event.value = truncate(selectEl.selectedOptions[0].text);
    } else if (formEl.type === 'checkbox' || formEl.type === 'radio') {
      event.value = formEl.checked ? 'checked' : 'unchecked';
    }
  } catch {
    // ignore
  }

  sendEvent(event);
}

// --- Input handler ---
function onInputCapture(e) {
  if (!capturing) return;
  const el = e.target;
  if (isSensitive(el)) return;

  const key = getSelector(el);
  if (inputTimers.has(key)) clearTimeout(inputTimers.get(key));

  inputTimers.set(
    key,
    setTimeout(() => {
      inputTimers.delete(key);
      const inputEvent = {
        t: now(),
        type: 'input',
        selector: key,
        value: `[length:${(el.value || '').length}]`,
      };
      const label = getFieldLabel(el);
      if (label) inputEvent.label = label;
      sendEvent(inputEvent);
    }, INPUT_DEBOUNCE_MS)
  );
}

// --- Scroll handler (Fix 5: capture phase to catch child element scrolls) ---
function onScrollCapture(e) {
  if (!capturing) return;
  const elapsed = Date.now();
  if (elapsed - lastScrollTime < SCROLL_THROTTLE_MS) return;
  lastScrollTime = elapsed;

  const target = e.target;
  if (target === document || target === document.documentElement) {
    // Document-level scroll
    sendEvent({
      t: now(),
      type: 'scroll',
      position: { x: Math.round(window.scrollX), y: Math.round(window.scrollY) },
    });
  } else if (target && target.nodeType === 1) {
    // Element-level scroll (e.g., scrollable div)
    sendEvent({
      t: now(),
      type: 'scroll',
      selector: getSelector(target),
      position: { x: Math.round(target.scrollLeft), y: Math.round(target.scrollTop) },
    });
  }
}

// --- Navigation handlers ---
function onPopState() {
  if (!capturing) return;
  sendEvent({
    t: now(),
    type: 'navigate',
    url: location.href,
    text: document.title,
  });
}

// Wrap history methods to detect SPA navigation
const originalPushState = history.pushState;
const originalReplaceState = history.replaceState;

function wrapHistoryMethod(original) {
  return function (...args) {
    const result = original.apply(this, args);
    if (capturing) {
      sendEvent({
        t: now(),
        type: 'navigate',
        url: location.href,
        text: document.title,
      });
    }
    return result;
  };
}

// --- DOM Mutation Observer ---
function startMutationObserver() {
  mutationObserver = new MutationObserver((mutations) => {
    if (!capturing) return;

    for (const m of mutations) {
      for (const node of m.addedNodes) {
        if (node.nodeType === 1) {
          pendingMutations.push(getSelector(node));
        }
      }
      for (const node of m.removedNodes) {
        if (node.nodeType === 1) {
          pendingRemovals.push(getSelector(node));
        }
      }
    }

    if (mutationDebounceTimer) clearTimeout(mutationDebounceTimer);
    mutationDebounceTimer = setTimeout(flushMutations, MUTATION_DEBOUNCE_MS);
  });

  mutationObserver.observe(document.body, { childList: true, subtree: true });
}

function flushMutations() {
  if (pendingMutations.length === 0 && pendingRemovals.length === 0) return;
  const responseData = { domChanged: true };
  if (pendingMutations.length > 0) {
    responseData.newElements = pendingMutations.slice(0, 20);
  }
  if (pendingRemovals.length > 0) {
    responseData.removedElements = pendingRemovals.slice(0, 20);
  }
  pendingMutations = [];
  pendingRemovals = [];

  attachResponse(responseData);
}

function stopMutationObserver() {
  if (mutationObserver) {
    mutationObserver.disconnect();
    mutationObserver = null;
  }
  pendingMutations = [];
  pendingRemovals = [];
  if (mutationDebounceTimer) {
    clearTimeout(mutationDebounceTimer);
    mutationDebounceTimer = null;
  }
}

// --- Listen for MAIN world messages (console + network capture) ---
function onMainWorldMessage(event) {
  if (!capturing) return;
  if (event.source !== window) return;

  const data = event.data;
  if (data?.source !== 'neuscreen-main-world') return;

  if (data.type === 'CONSOLE_CAPTURE') {
    attachResponse({
      consoleErrors: [data.message],
    });
  }

  if (data.type === 'NETWORK_CAPTURE') {
    const call = {
      url: data.url,
      method: data.method,
      status: data.status,
      durationMs: data.durationMs,
    };
    if (data.contentType) call.contentType = data.contentType;
    if (data.contentLength) call.contentLength = data.contentLength;
    if (data.preview) call.preview = data.preview;
    if (data.requestContentType) call.requestContentType = data.requestContentType;
    attachResponse({ networkCalls: [call] });
  }
}

// --- Start / Stop ---
function startCapture() {
  captureStartTime = Date.now();
  capturing = true;
  lastActionEvent = null;
  lastActionTime = 0;
  lastScrollTime = 0;
  pendingEventTimer = null;
  inputTimers.clear();

  // Fix 4: Emit initial page context as the first event
  chrome.runtime.sendMessage({
    type: 'CONTEXT_EVENT',
    event: {
      t: 0,
      type: 'page-start',
      url: location.href,
      text: document.title,
      viewport: {
        width: window.innerWidth,
        height: window.innerHeight,
      },
      meta: {
        userAgent: navigator.userAgent,
        language: navigator.language,
        devicePixelRatio: window.devicePixelRatio,
      },
    },
  });

  document.addEventListener('click', onClickCapture, true);
  document.addEventListener('input', onInputCapture, true);
  document.addEventListener('change', onChangeCapture, true);
  // Fix 5: Use capture phase on window to catch child element scrolls
  window.addEventListener('scroll', onScrollCapture, { capture: true, passive: true });
  window.addEventListener('popstate', onPopState);
  window.addEventListener('message', onMainWorldMessage);

  history.pushState = wrapHistoryMethod(originalPushState);
  history.replaceState = wrapHistoryMethod(originalReplaceState);

  startMutationObserver();
}

function stopCapture() {
  // Fix 1: Flush any pending event before cleanup
  if (pendingEventTimer) {
    clearTimeout(pendingEventTimer);
    flushPendingEvent();
  }

  capturing = false;

  document.removeEventListener('click', onClickCapture, true);
  document.removeEventListener('input', onInputCapture, true);
  document.removeEventListener('change', onChangeCapture, true);
  // Fix 5: Match the capture phase listener
  window.removeEventListener('scroll', onScrollCapture, { capture: true });
  window.removeEventListener('popstate', onPopState);
  window.removeEventListener('message', onMainWorldMessage);

  history.pushState = originalPushState;
  history.replaceState = originalReplaceState;

  stopMutationObserver();
  inputTimers.clear();

  // Tell MAIN world to restore overridden console/fetch/XHR
  window.postMessage({ source: 'neuscreen-isolated', type: 'RESTORE_OVERRIDES' }, '*');
}

// --- Message listener from background ---
chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  if (message.type === 'START_CAPTURE') {
    startCapture();
    sendResponse({ ok: true });
  }
  if (message.type === 'STOP_CAPTURE') {
    stopCapture();
    sendResponse({ ok: true });
  }
});

} // end guard

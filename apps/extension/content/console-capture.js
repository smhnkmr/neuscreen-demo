/**
 * Console & Network Capture — MAIN world script
 * Must run in the page's JS context to intercept console/fetch/XHR.
 * Communicates with the ISOLATED world content script via window.postMessage.
 */

(function () {
  'use strict';

  if (window.__neuscreenMainWorldLoaded) return;
  window.__neuscreenMainWorldLoaded = true;

  console.debug('[neuscreen] MAIN world capture loaded');
  const SOURCE = 'neuscreen-main-world';

  // --- Console capture ---
  const originalError = console.error;
  const originalWarn = console.warn;

  console.error = function (...args) {
    try {
      const message = args
        .map((a) => (typeof a === 'string' ? a : JSON.stringify(a)))
        .join(' ');
      window.postMessage(
        { source: SOURCE, type: 'CONSOLE_CAPTURE', level: 'error', message },
        '*'
      );
    } catch {
      // never break the page
    }
    return originalError.apply(console, args);
  };

  console.warn = function (...args) {
    try {
      const message = args
        .map((a) => (typeof a === 'string' ? a : JSON.stringify(a)))
        .join(' ');
      window.postMessage(
        { source: SOURCE, type: 'CONSOLE_CAPTURE', level: 'warn', message },
        '*'
      );
    } catch {
      // never break the page
    }
    return originalWarn.apply(console, args);
  };

  // --- Fetch capture ---
  const originalFetch = window.fetch;

  window.fetch = new Proxy(originalFetch, {
    apply(target, thisArg, args) {
      const input = args[0];
      const init = args[1] || {};
      let url = '';
      let method = 'GET';

      try {
        if (typeof input === 'string') {
          url = input;
        } else if (input instanceof URL) {
          url = input.href;
        } else if (input instanceof Request) {
          url = input.url;
          method = input.method;
        }
        method = (init.method || method).toUpperCase();
      } catch {
        // fall through
      }

      // Filter: only same-origin or /api/ requests
      if (!shouldCapture(url)) {
        return Reflect.apply(target, thisArg, args);
      }

      // Extract request content type if available
      let requestContentType = '';
      try {
        if (init.headers) {
          if (init.headers instanceof Headers) {
            requestContentType = init.headers.get('content-type') || '';
          } else if (typeof init.headers === 'object') {
            requestContentType = init.headers['Content-Type'] || init.headers['content-type'] || '';
          }
        }
      } catch { /* ignore */ }

      const startTime = performance.now();
      return Reflect.apply(target, thisArg, args).then(
        (response) => {
          try {
            const msg = {
              source: SOURCE,
              type: 'NETWORK_CAPTURE',
              url: truncateUrl(url),
              method,
              status: response.status,
              durationMs: Math.round(performance.now() - startTime),
              contentType: response.headers.get('content-type') || '',
              contentLength: parseInt(response.headers.get('content-length') || '0', 10),
            };
            if (requestContentType) msg.requestContentType = requestContentType;

            // Read response preview for JSON/text responses
            const ct = (msg.contentType || '').toLowerCase();
            if (ct.includes('json') || ct.includes('text/')) {
              response.clone().text().then((body) => {
                msg.preview = body.slice(0, 200);
                window.postMessage(msg, '*');
              }).catch(() => {
                window.postMessage(msg, '*');
              });
            } else {
              window.postMessage(msg, '*');
            }
          } catch {
            // never break the page
          }
          return response;
        },
        (err) => {
          try {
            window.postMessage(
              {
                source: SOURCE,
                type: 'NETWORK_CAPTURE',
                url: truncateUrl(url),
                method,
                status: 0,
                durationMs: Math.round(performance.now() - startTime),
              },
              '*'
            );
          } catch {
            // never break the page
          }
          throw err;
        }
      );
    },
  });

  // --- XMLHttpRequest capture ---
  const originalXhrOpen = XMLHttpRequest.prototype.open;
  const originalXhrSend = XMLHttpRequest.prototype.send;

  XMLHttpRequest.prototype.open = function (method, url, ...rest) {
    this._neuscreenMethod = (method || 'GET').toUpperCase();
    this._neuscreenUrl = typeof url === 'string' ? url : String(url);
    return originalXhrOpen.apply(this, [method, url, ...rest]);
  };

  XMLHttpRequest.prototype.send = function (...args) {
    if (shouldCapture(this._neuscreenUrl)) {
      const startTime = performance.now();
      this.addEventListener('loadend', () => {
        try {
          const msg = {
            source: SOURCE,
            type: 'NETWORK_CAPTURE',
            url: truncateUrl(this._neuscreenUrl),
            method: this._neuscreenMethod,
            status: this.status,
            durationMs: Math.round(performance.now() - startTime),
            contentType: this.getResponseHeader('content-type') || '',
            contentLength: parseInt(this.getResponseHeader('content-length') || '0', 10),
          };
          // Preview for text/JSON responses
          const ct = (msg.contentType || '').toLowerCase();
          if (ct.includes('json') || ct.includes('text/')) {
            msg.preview = (this.responseText || '').slice(0, 200);
          }
          window.postMessage(msg, '*');
        } catch {
          // never break the page
        }
      });
    }
    return originalXhrSend.apply(this, args);
  };

  // --- Helpers ---
  function shouldCapture(url) {
    if (!url) return false;
    try {
      const parsed = new URL(url, location.origin);
      // Skip known static asset / CDN / analytics domains
      const skipHosts = [
        'cdn.', 'fonts.googleapis.com', 'fonts.gstatic.com',
        'www.google-analytics.com', 'www.googletagmanager.com',
        'cdn.jsdelivr.net', 'unpkg.com', 'cdnjs.cloudflare.com',
      ];
      if (skipHosts.some((h) => parsed.hostname.includes(h))) return false;
      // Skip static asset file extensions
      if (/\.(js|css|woff2?|ttf|eot|svg|png|jpe?g|gif|ico|map)(\?|$)/i.test(parsed.pathname))
        return false;
      return true;
    } catch {
      // Relative URLs are likely app requests
      return true;
    }
  }

  function truncateUrl(url) {
    if (!url) return '';
    return url.length > 200 ? url.slice(0, 200) : url;
  }

  // --- Cleanup support ---
  window.addEventListener('message', (event) => {
    if (
      event.source === window &&
      event.data?.source === 'neuscreen-isolated' &&
      event.data?.type === 'RESTORE_OVERRIDES'
    ) {
      console.error = originalError;
      console.warn = originalWarn;
      window.fetch = originalFetch;
      XMLHttpRequest.prototype.open = originalXhrOpen;
      XMLHttpRequest.prototype.send = originalXhrSend;
    }
  });
})();

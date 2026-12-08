// =============================================
// capture.js — Recording logic for capture.html
// =============================================
// Uses chrome.desktopCapture.chooseDesktopMedia(['tab']) via background.js
// to show a tab-only picker (no Window/Screen options).

import {
  requestPresignedUrl,
  uploadToR2,
  requestThumbnailPresignedUrl,
  requestContextPresignedUrl,
  completeUpload,
  withRetry,
} from './upload.js';

// Production defaults — overridable via chrome.storage.local for dev/staging
const DEFAULT_API_URL = 'https://neuscreen-api.onrender.com';
const DEFAULT_WEB_APP_URL = 'https://www.neuscreen.app';
let apiUrl = DEFAULT_API_URL;
let webAppUrl = DEFAULT_WEB_APP_URL;

const SCREENSHOT_THROTTLE_MS = 3000;
const SCREENSHOT_WIDTH = 800;
const SCREENSHOT_QUALITY = 0.75;
const MAX_MANIFEST_SIZE_FOR_SCREENSHOTS = 8 * 1024 * 1024; // 8MB

// --- DOM References ---
const micToggle = document.getElementById('mic-toggle');
const micSelect = document.getElementById('mic-select');
const startBtn = document.getElementById('start-btn');
const stopBtn = document.getElementById('stop-btn');
const pauseBtn = document.getElementById('pause-btn');
const timerDisplay = document.getElementById('timer');
const statusText = document.getElementById('status-text');
const statusDot = document.getElementById('status-dot');
const progressBar = document.getElementById('progress-bar');
const progressPercent = document.getElementById('progress-percent');

const setupView = document.getElementById('setup-view');
const recordingView = document.getElementById('recording-view');
const uploadingView = document.getElementById('uploading-view');
const errorView = document.getElementById('error-view');
const authView = document.getElementById('auth-view');
const errorMessage = document.getElementById('error-message');

// Auth form DOM
const authEmailStep = document.getElementById('auth-email-step');
const authOtpStep = document.getElementById('auth-otp-step');
const authEmailInput = document.getElementById('auth-email');
const authOtpInput = document.getElementById('auth-otp');
const authSendCodeBtn = document.getElementById('auth-send-code');
const authVerifyBtn = document.getElementById('auth-verify');
const authBackLink = document.getElementById('auth-back-link');
const authError = document.getElementById('auth-error');

// --- State ---
let authToken = null;
let displayStream = null;
let micStream = null;
let mediaRecorder = null;
let bufferedBlobs = [];
let bufferedSize = 0;
let mimeType = '';
let elapsedSeconds = 0;
let timerInterval = null;
let isPaused = false;
let lastScreenshotTime = 0;
let captureMode = 'tab';
let screenshotInterval = null;

// Context collection
let contextEvents = [];
let contextStartTime = 0;
let contextStartedAt = '';
let contextSerializedSize = 0;
const MAX_EVENTS = 5000;
const MAX_SIZE_BYTES = 5 * 1024 * 1024;

// AudioContext for mixing
let audioContext = null;
let audioDestination = null;

// --- Init ---
init();

async function init() {
  // Load config overrides from extension storage
  const config = await chrome.storage.local.get(['apiUrl', 'webAppUrl']);
  if (config.apiUrl) apiUrl = config.apiUrl;
  if (config.webAppUrl) webAppUrl = config.webAppUrl;

  // Load auth token from extension storage
  const stored = await chrome.storage.local.get(['authToken']);
  authToken = stored.authToken || null;

  if (!authToken) {
    showView('auth');
    return;
  }

  await initSetupView();
}

async function initSetupView() {
  // Don't enumerate devices yet — mic is off by default.
  // Devices will be populated when user toggles mic on.
  micSelect.style.display = 'none';
  showView('setup');
}

// --- Auth: OTP Login ---
authSendCodeBtn.addEventListener('click', handleSendCode);
authEmailInput.addEventListener('keydown', (e) => {
  if (e.key === 'Enter') handleSendCode();
});

authVerifyBtn.addEventListener('click', handleVerifyCode);
authOtpInput.addEventListener('keydown', (e) => {
  if (e.key === 'Enter') handleVerifyCode();
});

authBackLink.addEventListener('click', () => {
  authOtpStep.classList.add('hidden');
  authEmailStep.classList.remove('hidden');
  authError.textContent = '';
  authOtpInput.value = '';
});

async function handleSendCode() {
  const email = authEmailInput.value.trim();
  if (!email) return;

  authError.textContent = '';
  authSendCodeBtn.disabled = true;
  authSendCodeBtn.textContent = 'Sending...';

  try {
    const res = await fetch(`${apiUrl}/api/auth/request-otp`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email }),
    });

    if (!res.ok) {
      const body = await res.json().catch(() => ({}));
      throw new Error(body.error || 'Failed to send code');
    }

    // Show OTP step
    authEmailStep.classList.add('hidden');
    authOtpStep.classList.remove('hidden');
    authOtpInput.focus();
  } catch (err) {
    authError.textContent = err.message;
  } finally {
    authSendCodeBtn.disabled = false;
    authSendCodeBtn.textContent = 'Send Code';
  }
}

async function handleVerifyCode() {
  const email = authEmailInput.value.trim();
  const code = authOtpInput.value.trim();
  if (!code) return;

  authError.textContent = '';
  authVerifyBtn.disabled = true;
  authVerifyBtn.textContent = 'Verifying...';

  try {
    const res = await fetch(`${apiUrl}/api/auth/verify-otp`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, code }),
    });

    if (!res.ok) {
      const body = await res.json().catch(() => ({}));
      throw new Error(body.error || 'Invalid code');
    }

    const data = await res.json();
    authToken = data.token;

    // Store in extension storage
    await chrome.storage.local.set({ authToken: data.token });

    // Inject token into web app localStorage via background.js
    chrome.runtime.sendMessage({
      type: 'INJECT_WEB_APP_TOKEN',
      token: data.token,
    });

    // Proceed to setup
    await initSetupView();
  } catch (err) {
    authError.textContent = err.message;
  } finally {
    authVerifyBtn.disabled = false;
    authVerifyBtn.textContent = 'Verify';
  }
}

// --- View Management ---
function showView(view) {
  setupView.classList.add('hidden');
  recordingView.classList.add('hidden');
  uploadingView.classList.add('hidden');
  errorView.classList.add('hidden');
  authView.classList.add('hidden');

  if (view === 'setup') setupView.classList.remove('hidden');
  else if (view === 'recording') recordingView.classList.remove('hidden');
  else if (view === 'uploading') uploadingView.classList.remove('hidden');
  else if (view === 'error') errorView.classList.remove('hidden');
  else if (view === 'auth') authView.classList.remove('hidden');
}

// --- Mic Toggle ---
micToggle.addEventListener('change', async () => {
  if (micToggle.checked) {
    try {
      // Request mic permission — triggers browser prompt on first use
      const tempStream = await navigator.mediaDevices.getUserMedia({ audio: true });
      // Stop the temporary stream immediately
      tempStream.getTracks().forEach((t) => t.stop());

      // Now enumerate with real labels
      const devices = await navigator.mediaDevices.enumerateDevices();
      const mics = devices.filter((d) => d.kind === 'audioinput' && d.deviceId !== 'default' && d.deviceId !== 'communications');
      micSelect.innerHTML = '';
      for (const mic of mics) {
        const opt = document.createElement('option');
        opt.value = mic.deviceId;
        opt.textContent = mic.label || `Microphone ${mic.deviceId.slice(0, 8)}`;
        micSelect.appendChild(opt);
      }

      if (mics.length === 0) {
        micToggle.checked = false;
        micSelect.style.display = 'none';
        return;
      }

      micSelect.style.display = 'block';
    } catch {
      // Permission denied or error — revert toggle
      micToggle.checked = false;
      micSelect.style.display = 'none';
    }
  } else {
    micSelect.style.display = 'none';
  }
});

// --- Start Recording ---
startBtn.addEventListener('click', startRecording);

async function startRecording() {
  try {
    startBtn.disabled = true;

    // 1. Request tab-only capture via background.js (chrome.desktopCapture API)
    const response = await chrome.runtime.sendMessage({ type: 'REQUEST_TAB_CAPTURE' });

    if (response?.cancelled || !response?.streamId) {
      // User cancelled the picker
      startBtn.disabled = false;
      return;
    }

    // 2. Get the MediaStream from the streamId
    displayStream = await navigator.mediaDevices.getUserMedia({
      video: {
        mandatory: {
          chromeMediaSource: 'desktop',
          chromeMediaSourceId: response.streamId,
        },
      },
      audio: {
        mandatory: {
          chromeMediaSource: 'desktop',
          chromeMediaSourceId: response.streamId,
        },
      },
    });

    if (!displayStream) {
      startBtn.disabled = false;
      return;
    }

    const videoTrack = displayStream.getVideoTracks()[0];

    // Detect capture surface type
    const settings = videoTrack.getSettings();
    const displaySurface = settings.displaySurface || 'browser';
    captureMode = displaySurface === 'browser' ? 'tab'
                : displaySurface === 'window' ? 'window'
                : 'screen';

    // 2. Acquire microphone if enabled
    if (micToggle.checked) {
      try {
        const deviceId = micSelect.value || undefined;
        micStream = await navigator.mediaDevices.getUserMedia({
          audio: {
            deviceId: deviceId ? { exact: deviceId } : undefined,
            echoCancellation: true,
            noiseSuppression: true,
            autoGainControl: true,
            sampleRate: 48000,
          },
          video: false,
        });
      } catch {
        console.warn('Microphone access denied');
        micStream = null;
      }
    }

    // 3. Mix audio tracks
    const combinedStream = mixAudio(displayStream, micStream);

    // 4. Determine mime type
    mimeType = getBestMimeType();
    bufferedBlobs = [];
    bufferedSize = 0;

    // 5. Start context collection
    contextEvents = [];
    contextStartTime = Date.now();
    contextStartedAt = new Date().toISOString();
    contextSerializedSize = 0;

    // 6. Start MediaRecorder
    mediaRecorder = new MediaRecorder(combinedStream, {
      mimeType,
      videoBitsPerSecond: 2_500_000,
    });

    mediaRecorder.ondataavailable = (event) => {
      if (event.data.size > 0) {
        bufferedBlobs.push(event.data);
        bufferedSize += event.data.size;
      }
    };

    mediaRecorder.onstop = () => {
      finalize();
    };

    mediaRecorder.start(5000); // 5-second chunks

    // 7. Listen for stream ending
    videoTrack.addEventListener('ended', () => {
      stopRecording();
    });

    // 8. Notify background.js to inject context capture scripts (only for tab mode)
    chrome.runtime.sendMessage({ type: 'RECORDING_STARTED', captureMode });

    // 9. Start periodic screenshots for window/screen capture
    if (captureMode !== 'tab') {
      screenshotInterval = setInterval(() => capturePeriodicScreenshot(), 5000);
      capturePeriodicScreenshot(); // immediate first capture
    }

    // 10. Start timer
    elapsedSeconds = 0;
    isPaused = false;
    startTimer();
    showView('recording');
    updateRecordingUI();

    // Update badge
    chrome.runtime.sendMessage({
      type: 'RECORDING_STATE',
      isRecording: true,
      isPaused: false,
    });
  } catch (err) {
    if (err.name === 'NotAllowedError' || err.name === 'AbortError') {
      // User cancelled the picker or denied permission
      startBtn.disabled = false;
      return;
    }
    showError(`Failed to start recording: ${err.message}`);
    startBtn.disabled = false;
  }
}

// --- Stop Recording ---
stopBtn.addEventListener('click', stopRecording);

function stopRecording() {
  if (!mediaRecorder || (mediaRecorder.state !== 'recording' && mediaRecorder.state !== 'paused')) {
    return;
  }

  mediaRecorder.stop();
  stopTimer();

  // Clean up periodic screenshot interval
  if (screenshotInterval) {
    clearInterval(screenshotInterval);
    screenshotInterval = null;
  }

  // Release streams
  displayStream?.getTracks().forEach((t) => t.stop());
  micStream?.getTracks().forEach((t) => t.stop());
  displayStream = null;
  micStream = null;

  // Destroy audio mixer
  if (audioContext) {
    audioContext.close();
    audioContext = null;
    audioDestination = null;
  }

  // Notify extension
  chrome.runtime.sendMessage({ type: 'RECORDING_COMPLETE' });
  chrome.runtime.sendMessage({
    type: 'RECORDING_STATE',
    isRecording: false,
    isPaused: false,
  });
}

// --- Pause/Resume ---
pauseBtn.addEventListener('click', togglePause);

function togglePause() {
  if (!mediaRecorder) return;

  if (isPaused) {
    mediaRecorder.resume();
    isPaused = false;
    startTimer();
  } else {
    mediaRecorder.pause();
    isPaused = true;
    stopTimer();
  }

  updateRecordingUI();
  chrome.runtime.sendMessage({
    type: 'RECORDING_STATE',
    isRecording: true,
    isPaused,
  });
}

// --- Timer ---
function startTimer() {
  timerInterval = setInterval(() => {
    elapsedSeconds++;
    updateTimerDisplay();

    // Auto-stop at 5 minutes
    if (elapsedSeconds >= 300) {
      stopRecording();
    }
  }, 1000);
}

function stopTimer() {
  if (timerInterval) {
    clearInterval(timerInterval);
    timerInterval = null;
  }
}

function updateTimerDisplay() {
  const mins = String(Math.floor(elapsedSeconds / 60)).padStart(2, '0');
  const secs = String(elapsedSeconds % 60).padStart(2, '0');
  timerDisplay.textContent = `${mins}:${secs}`;
}

function updateRecordingUI() {
  if (isPaused) {
    statusDot.className = 'status-dot paused';
    statusText.textContent = 'Paused';
    pauseBtn.textContent = 'Resume';
  } else {
    statusDot.className = 'status-dot recording';
    statusText.textContent = 'Recording';
    pauseBtn.textContent = 'Pause';
  }
}

// --- Finalize: Upload ---
async function finalize() {
  showView('uploading');
  progressBar.style.width = '0%';
  progressPercent.textContent = '0%';

  try {
    const blob = new Blob(bufferedBlobs, { type: mimeType });

    // 1. Get presigned URL and upload (with retry)
    const { presignedUrl, slug } = await withRetry(
      () => requestPresignedUrl(blob.size, mimeType, authToken, apiUrl),
      { maxRetries: 2 }
    );

    await withRetry(
      () => uploadToR2(presignedUrl, blob, (percent) => {
        progressBar.style.width = `${percent}%`;
        progressPercent.textContent = `${percent}%`;
      }),
      { maxRetries: 2, shouldRetry: (err) => !err.message?.includes('abort') }
    );

    // 2. Upload thumbnail (non-fatal)
    let thumbnailKey;
    try {
      const thumbBlob = await captureThumbnail(blob);
      const thumbResult = await requestThumbnailPresignedUrl(slug, thumbBlob.size, authToken, apiUrl);
      await fetch(thumbResult.presignedUrl, {
        method: 'PUT',
        headers: { 'Content-Type': 'image/jpeg' },
        body: thumbBlob,
      });
      thumbnailKey = thumbResult.thumbnailKey;
    } catch (thumbErr) {
      console.warn('Thumbnail upload failed (non-fatal):', thumbErr);
    }

    // 3. Upload context manifest (non-fatal)
    let contextKey;
    try {
      const manifest = buildContextManifest();
      const contextBlob = new Blob([JSON.stringify(manifest)], { type: 'application/json' });
      if (contextBlob.size > 0) {
        const ctxResult = await requestContextPresignedUrl(slug, contextBlob.size, authToken, apiUrl);
        await fetch(ctxResult.presignedUrl, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: contextBlob,
        });
        contextKey = ctxResult.contextKey;
      }
    } catch (ctxErr) {
      console.warn('Context upload failed (non-fatal):', ctxErr);
    }

    // 4. Complete upload (with retry)
    const { viewUrl } = await withRetry(() => completeUpload(
      slug,
      elapsedSeconds || undefined,
      blob.size,
      thumbnailKey,
      contextKey,
      authToken,
      apiUrl
    ), { maxRetries: 2 });

    // 5. Auto-transcribe if mic was on, or auto-summarize from context if mic was off
    if (micToggle.checked) {
      fetch(`${apiUrl}/api/recordings/${slug}/transcribe`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${authToken}` },
      }).catch(() => {});
    } else if (contextKey) {
      fetch(`${apiUrl}/api/recordings/${slug}/summarize`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${authToken}` },
      }).catch(() => {});
    }

    // 6. Ensure web app has the token before redirect
    chrome.runtime.sendMessage({
      type: 'INJECT_WEB_APP_TOKEN',
      token: authToken,
    });

    // 7. Redirect to web app dashboard
    bufferedBlobs = [];
    bufferedSize = 0;
    window.location.href = `${webAppUrl}/dashboard/${slug}`;
  } catch (err) {
    showError(`Upload failed: ${err.message}`);
  }
}

// --- Context Event Collection ---
// Listen for relayed context events from background.js
chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message.type === 'CONTEXT_EVENT_RELAY') {
    const event = message.event;

    // Attempt screenshot for click events
    if (event.type === 'click') {
      captureScreenshot(event);
    }

    addContextEvent(event);
  }

  // Handle keyboard shortcut commands
  if (message.type === 'SCREENREC_COMMAND') {
    if (message.command === 'stop') stopRecording();
    if (message.command === 'pause-toggle') togglePause();
  }

  sendResponse({ ok: true });
});

function addContextEvent(event) {
  const eventSize = JSON.stringify(event).length;

  if (contextEvents.length >= MAX_EVENTS || contextSerializedSize + eventSize > MAX_SIZE_BYTES) {
    const scrollIdx = contextEvents.findIndex((e) => e.type === 'scroll');
    if (scrollIdx !== -1) {
      const removed = contextEvents.splice(scrollIdx, 1)[0];
      contextSerializedSize -= JSON.stringify(removed).length;
    } else {
      return;
    }
  }

  contextEvents.push(event);
  contextSerializedSize += eventSize;
}

function buildContextManifest() {
  const duration = Math.round((Date.now() - contextStartTime) / 1000);
  contextEvents.sort((a, b) => a.t - b.t);
  return {
    version: 1,
    captureMode: captureMode,
    startedAt: contextStartedAt,
    duration,
    eventCount: contextEvents.length,
    events: contextEvents,
  };
}

// --- Screenshot Capture ---
async function captureScreenshot(event) {
  try {
    const now = Date.now();
    if (now - lastScreenshotTime < SCREENSHOT_THROTTLE_MS) return;

    // Check manifest size estimate
    const estimatedSize = contextSerializedSize;
    if (estimatedSize > MAX_MANIFEST_SIZE_FOR_SCREENSHOTS) return;

    const videoTrack = displayStream?.getVideoTracks()[0];
    if (!videoTrack) return;

    const imageCapture = new ImageCapture(videoTrack);
    const bitmap = await imageCapture.grabFrame();

    const canvas = new OffscreenCanvas(
      SCREENSHOT_WIDTH,
      Math.round(SCREENSHOT_WIDTH * (bitmap.height / bitmap.width))
    );
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    bitmap.close();

    const blob = await canvas.convertToBlob({ type: 'image/jpeg', quality: SCREENSHOT_QUALITY });
    const buffer = await blob.arrayBuffer();
    const base64 = btoa(
      new Uint8Array(buffer).reduce((data, byte) => data + String.fromCharCode(byte), '')
    );
    event.screenshot = `data:image/jpeg;base64,${base64}`;
    lastScreenshotTime = now;
  } catch {
    // Screenshot capture is non-fatal
  }
}

// --- Periodic Screenshot (for window/screen capture) ---
async function capturePeriodicScreenshot() {
  try {
    if (Date.now() - lastScreenshotTime < SCREENSHOT_THROTTLE_MS) return;
    if (contextSerializedSize > MAX_MANIFEST_SIZE_FOR_SCREENSHOTS) return;
    const videoTrack = displayStream?.getVideoTracks()[0];
    if (!videoTrack) return;

    const imageCapture = new ImageCapture(videoTrack);
    const bitmap = await imageCapture.grabFrame();
    const canvas = new OffscreenCanvas(SCREENSHOT_WIDTH, Math.round(SCREENSHOT_WIDTH * (bitmap.height / bitmap.width)));
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    bitmap.close();

    const blob = await canvas.convertToBlob({ type: 'image/jpeg', quality: SCREENSHOT_QUALITY });
    const buffer = await blob.arrayBuffer();
    const base64 = btoa(new Uint8Array(buffer).reduce((d, b) => d + String.fromCharCode(b), ''));

    addContextEvent({
      t: Date.now() - contextStartTime,
      type: 'screenshot',
      screenshot: `data:image/jpeg;base64,${base64}`,
    });
    lastScreenshotTime = Date.now();
  } catch { /* non-fatal */ }
}

// --- Audio Mixing ---
function mixAudio(dispStream, mic) {
  const videoTrack = dispStream.getVideoTracks()[0];
  const systemAudioTracks = dispStream.getAudioTracks();

  // No mic and no system audio
  if (!mic && systemAudioTracks.length === 0) return dispStream;

  // Only system audio
  if (!mic && systemAudioTracks.length > 0) return dispStream;

  // Only mic (no system audio)
  if (mic && systemAudioTracks.length === 0) {
    const combined = new MediaStream();
    combined.addTrack(videoTrack);
    mic.getAudioTracks().forEach((t) => combined.addTrack(t));
    return combined;
  }

  // Both system audio and mic — mix via AudioContext
  audioContext = new AudioContext();
  audioDestination = audioContext.createMediaStreamDestination();

  const systemSource = audioContext.createMediaStreamSource(new MediaStream(systemAudioTracks));
  systemSource.connect(audioDestination);

  if (mic) {
    const micSource = audioContext.createMediaStreamSource(mic);
    const micGain = audioContext.createGain();
    micGain.gain.value = 1.0;
    micSource.connect(micGain);
    micGain.connect(audioDestination);
  }

  const combinedStream = new MediaStream();
  combinedStream.addTrack(videoTrack);
  audioDestination.stream.getAudioTracks().forEach((t) => {
    combinedStream.addTrack(t);
  });

  return combinedStream;
}

// --- Thumbnail Capture ---
async function captureThumbnail(videoBlob) {
  return new Promise((resolve, reject) => {
    const video = document.createElement('video');
    video.muted = true;
    video.playsInline = true;

    const url = URL.createObjectURL(videoBlob);
    video.src = url;

    video.addEventListener('loadeddata', () => {
      // Seek to 1 second in
      video.currentTime = Math.min(1, video.duration / 2);
    });

    video.addEventListener('seeked', () => {
      try {
        const canvas = document.createElement('canvas');
        canvas.width = 640;
        canvas.height = Math.round(640 * (video.videoHeight / video.videoWidth));
        const ctx = canvas.getContext('2d');
        ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
        URL.revokeObjectURL(url);

        canvas.toBlob(
          (blob) => {
            if (blob) resolve(blob);
            else reject(new Error('Thumbnail blob conversion failed'));
          },
          'image/jpeg',
          0.8
        );
      } catch (err) {
        URL.revokeObjectURL(url);
        reject(err);
      }
    });

    video.addEventListener('error', () => {
      URL.revokeObjectURL(url);
      reject(new Error('Video load failed for thumbnail'));
    });

    video.load();
  });
}

// --- Codec Detection ---
function getBestMimeType() {
  const candidates = [
    'video/webm;codecs=vp9,opus',
    'video/webm;codecs=vp8,opus',
    'video/webm;codecs=vp9',
    'video/webm;codecs=vp8',
    'video/webm',
  ];

  for (const candidate of candidates) {
    if (MediaRecorder.isTypeSupported(candidate)) {
      return candidate;
    }
  }

  return 'video/webm';
}

// --- Error Display ---
function showError(msg) {
  errorMessage.textContent = msg;
  showView('error');
}

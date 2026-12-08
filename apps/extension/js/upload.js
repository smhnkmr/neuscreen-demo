// =============================================
// upload.js — Upload helpers for capture page
// =============================================

/**
 * Retry wrapper with exponential backoff.
 */
export async function withRetry(fn, { maxRetries = 2, baseDelay = 1000, shouldRetry = () => true } = {}) {
  let lastError;
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      return await fn();
    } catch (err) {
      lastError = err;
      if (attempt === maxRetries || !shouldRetry(err)) throw err;
      await new Promise(r => setTimeout(r, baseDelay * Math.pow(2, attempt)));
    }
  }
  throw lastError;
}

/**
 * Request a presigned URL for the main recording video.
 */
export async function requestPresignedUrl(fileSize, mimeType, token, apiUrl) {
  const baseMimeType = mimeType.split(';')[0].trim();

  const res = await fetch(`${apiUrl}/api/upload/presigned`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({
      filename: 'recording.webm',
      size: fileSize,
      mimeType: baseMimeType,
    }),
  });

  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new Error(body.error || `Presigned URL request failed (${res.status})`);
  }

  return res.json(); // { presignedUrl, slug }
}

/**
 * Upload a blob to R2 via presigned URL with progress tracking.
 */
export function uploadToR2(presignedUrl, blob, onProgress) {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.timeout = 5 * 60 * 1000; // 5 minutes

    xhr.upload.addEventListener('progress', (e) => {
      if (e.lengthComputable && onProgress) {
        const percent = Math.round((e.loaded / e.total) * 100);
        onProgress(percent);
      }
    });

    xhr.addEventListener('load', () => {
      if (xhr.status >= 200 && xhr.status < 300) {
        resolve();
      } else {
        reject(new Error(`R2 upload failed (${xhr.status})`));
      }
    });

    xhr.addEventListener('error', () => reject(new Error('R2 upload network error')));
    xhr.addEventListener('abort', () => reject(new Error('R2 upload aborted')));
    xhr.addEventListener('timeout', () => reject(new Error('R2 upload timed out')));

    xhr.open('PUT', presignedUrl);
    xhr.setRequestHeader('Content-Type', blob.type || 'video/webm');
    xhr.send(blob);
  });
}

/**
 * Request a presigned URL for thumbnail upload.
 */
export async function requestThumbnailPresignedUrl(slug, size, token, apiUrl) {
  const res = await fetch(`${apiUrl}/api/upload/presigned-thumbnail`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({ slug, size }),
  });

  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new Error(body.error || `Thumbnail presigned URL failed (${res.status})`);
  }

  return res.json(); // { presignedUrl, thumbnailKey }
}

/**
 * Request a presigned URL for context manifest upload.
 */
export async function requestContextPresignedUrl(slug, size, token, apiUrl) {
  const res = await fetch(`${apiUrl}/api/upload/presigned-context`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({ slug, size }),
  });

  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new Error(body.error || `Context presigned URL failed (${res.status})`);
  }

  return res.json(); // { presignedUrl, contextKey }
}

/**
 * Mark the upload as complete on the API.
 */
export async function completeUpload(slug, duration, fileSize, thumbnailKey, contextKey, token, apiUrl) {
  const res = await fetch(`${apiUrl}/api/upload/complete`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({
      slug,
      fileSize,
      duration,
      thumbnailKey,
      contextKey,
    }),
  });

  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new Error(body.error || `Complete upload failed (${res.status})`);
  }

  return res.json(); // { viewUrl, slug }
}

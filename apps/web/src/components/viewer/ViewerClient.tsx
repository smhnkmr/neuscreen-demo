'use client';

import { useState, useEffect, useRef, useCallback } from 'react';
import Link from 'next/link';
import { ThemeToggle } from '@/components/ui/ThemeToggle';
import { parseVtt, type VttCue } from '@/lib/parseVtt';

const API_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001';

interface Recording {
  slug: string;
  title: string | null;
  duration: number | null;
  videoUrl: string;
  thumbnailUrl: string | null;
  status: string;
  transcriptionStatus: string | null;
  summary: string | null;
  vttUrl: string | null;
  createdAt: string;
}

interface ViewerClientProps {
  recording: Recording;
}

function formatDuration(seconds: number | null): string {
  if (!seconds) return '0:00';
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

function formatCueTime(seconds: number): string {
  const m = Math.floor(seconds / 60);
  const s = Math.floor(seconds % 60);
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export function ViewerClient({ recording: initialRecording }: ViewerClientProps) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const transcriptRef = useRef<HTMLDivElement>(null);
  const [recording, setRecording] = useState(initialRecording);
  const [cues, setCues] = useState<VttCue[]>([]);
  const [activeCueIndex, setActiveCueIndex] = useState(-1);
  const [copiedSummary, setCopiedSummary] = useState(false);
  const [copiedTranscript, setCopiedTranscript] = useState(false);

  const watchStartRef = useRef<number | null>(null);
  const lastReportedRef = useRef(0);

  const reportWatchDuration = useCallback(() => {
    if (watchStartRef.current === null) return;
    const elapsed = Date.now() - watchStartRef.current;
    if (elapsed <= lastReportedRef.current) return;
    lastReportedRef.current = elapsed;
    const body = JSON.stringify({ watchDurationMs: elapsed });
    if (navigator.sendBeacon) {
      const blob = new Blob([body], { type: 'application/json' });
      navigator.sendBeacon(`${API_URL}/api/recordings/r/${recording.slug}/watch`, blob);
    } else {
      fetch(`${API_URL}/api/recordings/r/${recording.slug}/watch`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body,
        keepalive: true,
      }).catch(() => {});
    }
  }, [recording.slug]);

  // Track video play/pause for watch duration
  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;

    const onPlay = () => {
      if (watchStartRef.current === null) {
        watchStartRef.current = Date.now();
      }
    };
    const onPause = () => reportWatchDuration();
    const onEnded = () => reportWatchDuration();

    video.addEventListener('play', onPlay);
    video.addEventListener('pause', onPause);
    video.addEventListener('ended', onEnded);

    return () => {
      video.removeEventListener('play', onPlay);
      video.removeEventListener('pause', onPause);
      video.removeEventListener('ended', onEnded);
    };
  }, [reportWatchDuration]);

  // Report on page unload
  useEffect(() => {
    const handleUnload = () => reportWatchDuration();
    window.addEventListener('beforeunload', handleUnload);
    return () => window.removeEventListener('beforeunload', handleUnload);
  }, [reportWatchDuration]);

  const title = recording.title || 'Screen Recording';
  const ts = recording.transcriptionStatus;

  // Fetch VTT if available
  useEffect(() => {
    if (!recording.vttUrl) return;
    fetch(recording.vttUrl)
      .then((res) => (res.ok ? res.text() : ''))
      .then((text) => {
        if (text) setCues(parseVtt(text));
      })
      .catch(() => {});
  }, [recording.vttUrl]);

  // Track active cue via timeupdate
  useEffect(() => {
    const video = videoRef.current;
    if (!video || cues.length === 0) return;

    const handleTimeUpdate = () => {
      const t = video.currentTime;
      const idx = cues.findIndex((c) => t >= c.start && t <= c.end);
      setActiveCueIndex(idx);
    };

    video.addEventListener('timeupdate', handleTimeUpdate);
    return () => video.removeEventListener('timeupdate', handleTimeUpdate);
  }, [cues]);

  // Auto-scroll active cue into view
  useEffect(() => {
    if (activeCueIndex < 0) return;
    const container = transcriptRef.current;
    if (!container) return;
    const el = container.children[activeCueIndex] as HTMLElement;
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
  }, [activeCueIndex]);

  // Poll for processing / transcription status
  const needsPolling =
    recording.status === 'processing' ||
    recording.status === 'uploading' ||
    recording.transcriptionStatus === 'processing';

  useEffect(() => {
    if (!needsPolling) return;

    const interval = setInterval(async () => {
      try {
        const res = await fetch(`${API_URL}/api/recordings/r/${recording.slug}?poll=1`);
        if (res.ok) {
          const data = await res.json();
          setRecording(data);
          const stillProcessing =
            data.status === 'processing' ||
            data.status === 'uploading' ||
            data.transcriptionStatus === 'processing';
          if (!stillProcessing) {
            clearInterval(interval);
          }
        }
      } catch {
        // ignore
      }
    }, 5000);

    return () => clearInterval(interval);
  }, [needsPolling, recording.slug]);

  const handleSeek = useCallback((time: number) => {
    const video = videoRef.current;
    if (video) {
      video.currentTime = time;
      video.play().catch(() => {});
    }
  }, []);

  const handleCopySummary = useCallback(async () => {
    if (!recording.summary) return;
    await navigator.clipboard.writeText(recording.summary);
    setCopiedSummary(true);
    setTimeout(() => setCopiedSummary(false), 2000);
  }, [recording.summary]);

  const handleCopyTranscript = useCallback(async () => {
    if (cues.length === 0) return;
    await navigator.clipboard.writeText(cues.map((c) => c.text).join('\n'));
    setCopiedTranscript(true);
    setTimeout(() => setCopiedTranscript(false), 2000);
  }, [cues]);

  return (
    <div className="min-h-screen bg-bg">
      <div className="max-w-6xl mx-auto px-4 py-12">
        {/* Branded header */}
        <div className="flex items-center justify-between mb-6">
          <Link href="/" className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-lg bg-primary flex items-center justify-center">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none">
                <rect x="2" y="3" width="20" height="14" rx="2" fill="#fff"/>
                <circle cx="18" cy="5" r="3" fill="#ff4444"/>
              </svg>
            </div>
            <span className="text-text-primary font-semibold">neuscreen</span>
          </Link>
          <ThemeToggle />
        </div>

        {/* Video Player */}
        <div className="rounded-2xl overflow-hidden bg-black shadow-[var(--shadow-xl)] border border-border">
          {recording.status === 'processing' || recording.status === 'uploading' ? (
            <div className="w-full aspect-video flex flex-col items-center justify-center gap-3">
              <svg className="w-8 h-8 animate-spin text-text-muted" fill="none" viewBox="0 0 24 24">
                <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" />
              </svg>
              <p className="text-text-muted text-sm">
                {recording.status === 'uploading' ? 'Upload in progress...' : 'Processing video...'}
              </p>
            </div>
          ) : (
            <video
              ref={videoRef}
              src={recording.videoUrl}
              poster={recording.thumbnailUrl || undefined}
              controls
              autoPlay
              className="w-full aspect-video"
            />
          )}
        </div>

        {/* Info */}
        <div className="mt-6 flex items-start justify-between">
          <div>
            <h1 className="text-xl font-semibold text-text-primary">{title}</h1>
            <div className="flex items-center gap-4 mt-2 text-sm text-text-muted">
              <span>{formatDuration(recording.duration)}</span>
              <span>{new Date(recording.createdAt).toLocaleDateString('en-US')}</span>
            </div>
          </div>

          {/* Processing status indicator */}
          {ts === 'processing' && (
            <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-primary-subtle text-primary text-sm font-medium">
              <svg className="w-4 h-4 animate-spin" fill="none" viewBox="0 0 24 24">
                <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" />
              </svg>
              Analyzing...
            </span>
          )}
        </div>

        {/* No speech detected message */}
        {ts === 'completed' && !recording.summary && cues.length === 0 && (
          <div className="mt-8 bg-surface border border-border rounded-2xl p-6 text-center">
            <p className="text-sm text-text-muted">No speech detected in this recording.</p>
          </div>
        )}

        {/* Summary + Transcript panels */}
        <div className="mt-8 grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* Summary card */}
          {recording.summary && (
            <div className="bg-surface border border-border rounded-2xl p-6">
              <div className="flex items-center justify-between mb-3">
                <h2 className="text-sm font-semibold text-text-muted uppercase tracking-wider">Summary</h2>
                <button
                  type="button"
                  onClick={handleCopySummary}
                  className="p-1.5 rounded-lg text-text-muted hover:text-text-primary hover:bg-surface-hover transition-colors cursor-pointer"
                  title="Copy summary"
                >
                  {copiedSummary ? (
                    <svg className="w-4 h-4 text-success" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                      <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
                    </svg>
                  ) : (
                    <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                      <rect x="9" y="9" width="13" height="13" rx="2" />
                      <path d="M5 15H4a2 2 0 01-2-2V4a2 2 0 012-2h9a2 2 0 012 2v1" />
                    </svg>
                  )}
                </button>
              </div>
              <p className="text-sm text-text-secondary leading-relaxed">{recording.summary}</p>
            </div>
          )}

          {/* Transcript panel */}
          {cues.length > 0 && (
            <div className={`bg-surface border border-border rounded-2xl p-6 ${recording.summary ? '' : 'lg:col-span-2'}`}>
              <div className="flex items-center justify-between mb-3">
                <h2 className="text-sm font-semibold text-text-muted uppercase tracking-wider">Transcript</h2>
                <button
                  type="button"
                  onClick={handleCopyTranscript}
                  className="p-1.5 rounded-lg text-text-muted hover:text-text-primary hover:bg-surface-hover transition-colors cursor-pointer"
                  title="Copy transcript"
                >
                  {copiedTranscript ? (
                    <svg className="w-4 h-4 text-success" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                      <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
                    </svg>
                  ) : (
                    <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                      <rect x="9" y="9" width="13" height="13" rx="2" />
                      <path d="M5 15H4a2 2 0 01-2-2V4a2 2 0 012-2h9a2 2 0 012 2v1" />
                    </svg>
                  )}
                </button>
              </div>
              <div ref={transcriptRef} className="max-h-80 overflow-y-auto space-y-1 scrollbar-thin">
                {cues.map((cue, i) => (
                  <button
                    key={i}
                    type="button"
                    onClick={() => handleSeek(cue.start)}
                    className={`w-full text-left px-3 py-2 rounded-lg transition-colors cursor-pointer flex gap-3 items-start ${
                      i === activeCueIndex
                        ? 'bg-primary-subtle text-text-primary'
                        : 'text-text-muted hover:bg-surface-hover hover:text-text-secondary'
                    }`}
                  >
                    <span className="text-xs text-text-faint font-mono shrink-0 mt-0.5">
                      {formatCueTime(cue.start)}
                    </span>
                    <span className="text-sm">{cue.text}</span>
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

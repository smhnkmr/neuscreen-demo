'use client';

import { useState, useEffect, useRef, useCallback } from 'react';
import { useParams } from 'next/navigation';
import Link from 'next/link';
import { useAuth, authHeaders } from '@/hooks/useAuth';
import { LoginGate } from '@/components/auth/LoginGate';
import { NavHeader } from '@/components/layout/NavHeader';
import { Button } from '@/components/ui/Button';
import { parseVtt, type VttCue } from '@/lib/parseVtt';
import { formatTime } from '@/core/utils/timer';
import { FeedbackWidget } from '@/components/ui/FeedbackWidget';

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
  viewCount: number;
  createdAt: string;
}

function formatCueTime(seconds: number): string {
  const m = Math.floor(seconds / 60);
  const s = Math.floor(seconds % 60);
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

function DetailContent({ user, logout }: { user: { id: string; email: string }; logout: () => Promise<void> }) {
  const { slug } = useParams<{ slug: string }>();
  const videoRef = useRef<HTMLVideoElement>(null);
  const transcriptRef = useRef<HTMLDivElement>(null);

  const [recording, setRecording] = useState<Recording | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [cues, setCues] = useState<VttCue[]>([]);
  const [activeCueIndex, setActiveCueIndex] = useState(-1);
  const [copied, setCopied] = useState(false);
  const [copiedSummary, setCopiedSummary] = useState(false);
  const [copiedTranscript, setCopiedTranscript] = useState(false);
  const [isEditing, setIsEditing] = useState(false);
  const [editTitle, setEditTitle] = useState('');
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);

  // Fetch recording
  useEffect(() => {
    if (!slug) return;
    fetch(`${API_URL}/api/recordings/r/${slug}`, { headers: authHeaders() })
      .then((res) => {
        if (!res.ok) throw new Error('Recording not found');
        return res.json();
      })
      .then((data) => {
        setRecording(data);
        setEditTitle(data.title || '');
      })
      .catch((err) => setError(err.message))
      .finally(() => setLoading(false));
  }, [slug]);

  // Fetch VTT
  useEffect(() => {
    if (!recording?.vttUrl) return;
    fetch(recording.vttUrl)
      .then((res) => (res.ok ? res.text() : ''))
      .then((text) => { if (text) setCues(parseVtt(text)); })
      .catch(() => {});
  }, [recording?.vttUrl]);

  // Track active cue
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

  // Auto-scroll active cue
  useEffect(() => {
    if (activeCueIndex < 0) return;
    const container = transcriptRef.current;
    if (!container) return;
    const el = container.children[activeCueIndex] as HTMLElement;
    if (el) el.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }, [activeCueIndex]);

  // Poll for transcription status
  const needsPolling =
    recording?.status === 'processing' ||
    recording?.status === 'uploading' ||
    recording?.transcriptionStatus === 'processing';

  useEffect(() => {
    if (!needsPolling || !slug) return;
    const interval = setInterval(async () => {
      try {
        const res = await fetch(`${API_URL}/api/recordings/r/${slug}?poll=1`, { headers: authHeaders() });
        if (res.ok) {
          const data = await res.json();
          setRecording(data);
          const still =
            data.status === 'processing' ||
            data.status === 'uploading' ||
            data.transcriptionStatus === 'processing';
          if (!still) clearInterval(interval);
        }
      } catch { /* ignore */ }
    }, 5000);
    return () => clearInterval(interval);
  }, [needsPolling, slug]);

  const handleSeek = useCallback((time: number) => {
    const video = videoRef.current;
    if (video) {
      video.currentTime = time;
      video.play().catch(() => {});
    }
  }, []);

  const handleDownload = useCallback(async () => {
    if (!recording) return;
    const res = await fetch(recording.videoUrl);
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${recording.title || recording.slug}.webm`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  }, [recording]);

  const handleCopyLink = useCallback(async () => {
    if (!recording) return;
    const url = `${window.location.origin}/v/${recording.slug}`;
    await navigator.clipboard.writeText(url);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }, [recording]);

  const handleCopySummary = useCallback(async () => {
    if (!recording?.summary) return;
    await navigator.clipboard.writeText(recording.summary);
    setCopiedSummary(true);
    setTimeout(() => setCopiedSummary(false), 2000);
  }, [recording]);

  const handleCopyTranscript = useCallback(async () => {
    if (cues.length === 0) return;
    await navigator.clipboard.writeText(cues.map((c) => c.text).join('\n'));
    setCopiedTranscript(true);
    setTimeout(() => setCopiedTranscript(false), 2000);
  }, [cues]);

  const handleSaveTitle = useCallback(async () => {
    if (!recording) return;
    const trimmed = editTitle.trim();
    if (trimmed && trimmed !== recording.title) {
      try {
        await fetch(`${API_URL}/api/recordings/${recording.slug}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json', ...authHeaders() },
          body: JSON.stringify({ title: trimmed }),
        });
        setRecording((r) => r ? { ...r, title: trimmed } : r);
      } catch { /* ignore */ }
    }
    setIsEditing(false);
  }, [editTitle, recording]);

  const handleDelete = useCallback(async () => {
    if (!recording) return;
    try {
      await fetch(`${API_URL}/api/recordings/${recording.slug}`, {
        method: 'DELETE',
        headers: authHeaders(),
      });
      window.location.href = '/dashboard';
    } catch { /* ignore */ }
  }, [recording]);

  if (loading) {
    return (
      <>
        <NavHeader user={user} onLogout={logout} />
        <div className="min-h-screen bg-bg flex items-center justify-center">
          <div className="w-6 h-6 border-2 border-border border-t-primary rounded-full animate-spin" />
        </div>
      </>
    );
  }

  if (error || !recording) {
    return (
      <>
        <NavHeader user={user} onLogout={logout} />
        <div className="min-h-screen bg-bg flex items-center justify-center">
          <div className="text-center">
            <p className="text-text-muted mb-4">{error || 'Recording not found'}</p>
            <Link href="/dashboard" className="text-primary hover:underline text-sm">Back to Dashboard</Link>
          </div>
        </div>
      </>
    );
  }

  const title = recording.title || 'Screen Recording';
  const ts = recording.transcriptionStatus;

  return (
    <>
      <NavHeader user={user} onLogout={logout} />
      <main className="relative z-10 pt-20 pb-12 px-4 max-w-6xl mx-auto">
        {/* Back link */}
        <Link href="/dashboard" className="inline-flex items-center gap-1 text-text-muted hover:text-text-primary text-sm mb-6 transition-colors">
          <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M15 19l-7-7 7-7" />
          </svg>
          Back to Dashboard
        </Link>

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

        {/* Info row */}
        <div className="mt-6 flex items-start justify-between gap-4">
          <div className="flex-1 min-w-0">
            {/* Editable title */}
            {isEditing ? (
              <input
                type="text"
                value={editTitle}
                onChange={(e) => setEditTitle(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') handleSaveTitle();
                  if (e.key === 'Escape') { setEditTitle(title); setIsEditing(false); }
                }}
                onBlur={handleSaveTitle}
                autoFocus
                className="w-full bg-surface border border-border rounded-lg px-3 py-1.5 text-xl font-semibold text-text-primary focus:outline-none focus:border-primary"
              />
            ) : (
              <button
                type="button"
                onClick={() => { setEditTitle(title); setIsEditing(true); }}
                className="text-xl font-semibold text-text-primary hover:text-primary transition-colors text-left cursor-pointer"
                title="Click to rename"
              >
                {title}
              </button>
            )}
            <div className="flex items-center gap-4 mt-2 text-sm text-text-muted">
              {recording.duration != null && <span>{formatTime(Math.round(recording.duration))}</span>}
              <span>{new Date(recording.createdAt).toLocaleDateString('en-US')}</span>
              {recording.viewCount > 0 && (
                <span>{recording.viewCount} {recording.viewCount === 1 ? 'view' : 'views'}</span>
              )}
            </div>
          </div>
        </div>

        {/* Action buttons */}
        <div className="mt-4 flex items-center gap-2 flex-wrap">
          <Button variant="secondary" size="sm" onClick={handleCopyLink}>
            <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M13.828 10.172a4 4 0 00-5.656 0l-4 4a4 4 0 105.656 5.656l1.102-1.101" />
              <path strokeLinecap="round" strokeLinejoin="round" d="M10.172 13.828a4 4 0 005.656 0l4-4a4 4 0 00-5.656-5.656l-1.102 1.101" />
            </svg>
            {copied ? 'Copied!' : 'Copy Link'}
          </Button>
          <a href={`/v/${recording.slug}`} target="_blank" rel="noopener noreferrer">
            <Button variant="secondary" size="sm">
              <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M18 13v6a2 2 0 01-2 2H5a2 2 0 01-2-2V8a2 2 0 012-2h6" />
                <path strokeLinecap="round" strokeLinejoin="round" d="M15 3h6v6" />
                <path strokeLinecap="round" strokeLinejoin="round" d="M10 14L21 3" />
              </svg>
              Open Public Link
            </Button>
          </a>
          <Button variant="secondary" size="sm" onClick={handleDownload}>
            <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4" />
            </svg>
            Download
          </Button>

          {/* Processing status badge */}
          {ts === 'processing' && (
            <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-primary-subtle text-primary text-sm font-medium">
              <svg className="w-4 h-4 animate-spin" fill="none" viewBox="0 0 24 24">
                <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" />
              </svg>
              Analyzing...
            </span>
          )}

          <Button
            variant="ghost"
            size="sm"
            onClick={() => setShowDeleteConfirm(true)}
            className="hover:!bg-danger-subtle hover:!text-danger"
          >
            <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
            </svg>
            Delete
          </Button>
        </div>

        {/* Delete confirmation */}
        {showDeleteConfirm && (
          <div className="mt-4 bg-surface border border-danger rounded-xl p-4 flex items-center gap-4">
            <p className="text-text-primary text-sm">Are you sure you want to delete this recording?</p>
            <Button variant="danger" size="sm" onClick={handleDelete}>Delete</Button>
            <Button variant="ghost" size="sm" onClick={() => setShowDeleteConfirm(false)}>Cancel</Button>
          </div>
        )}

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
      </main>
      <FeedbackWidget />
    </>
  );
}

export default function RecordingDetailPage() {
  const { user, isLoading: authLoading, requestOtp, verifyOtp, logout } = useAuth();

  if (authLoading) {
    return (
      <div className="min-h-screen bg-bg flex items-center justify-center">
        <div className="flex items-center gap-3">
          <div className="w-5 h-5 border-2 border-border border-t-primary rounded-full animate-spin" />
          <span className="text-text-muted text-sm">Loading...</span>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-bg">
      <LoginGate isLoggedIn={!!user} onRequestOtp={requestOtp} onLogin={verifyOtp}>
        <DetailContent user={user!} logout={logout} />
      </LoginGate>
    </div>
  );
}

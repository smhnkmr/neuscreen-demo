'use client';

import { useState, useRef, useCallback } from 'react';
import { usePostHog } from 'posthog-js/react';
import { Button } from '@/components/ui/Button';
import { formatTime } from '@/core/utils/timer';
import type { Recording } from '@/hooks/useRecordings';

interface RecordingCardProps {
  recording: Recording;
  onRename: (slug: string, title: string) => Promise<void>;
  onDelete: (slug: string) => Promise<void>;
}

const PlayIcon = () => (
  <svg className="w-10 h-10 text-white drop-shadow-lg" viewBox="0 0 24 24" fill="currentColor">
    <path d="M8 5v14l11-7z" />
  </svg>
);

function timeAgo(dateStr: string): string {
  const seconds = Math.round((Date.now() - new Date(dateStr).getTime()) / 1000);
  const rtf = new Intl.RelativeTimeFormat('en', { numeric: 'auto' });

  const intervals: [number, Intl.RelativeTimeFormatUnit][] = [
    [60, 'second'],
    [60, 'minute'],
    [24, 'hour'],
    [30, 'day'],
    [12, 'month'],
    [Infinity, 'year'],
  ];

  let value = seconds;
  for (const [divisor, unit] of intervals) {
    if (Math.abs(value) < divisor) {
      return rtf.format(-Math.round(value), unit);
    }
    value /= divisor;
  }
  return rtf.format(-Math.round(value), 'year');
}

function formatFileSize(bytes: number): string {
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function RecordingCard({ recording, onRename, onDelete }: RecordingCardProps) {
  const posthog = usePostHog();
  const videoRef = useRef<HTMLVideoElement>(null);
  const [isEditing, setIsEditing] = useState(false);
  const [editTitle, setEditTitle] = useState(recording.title);
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const [copied, setCopied] = useState(false);

  const handleMouseEnter = useCallback(() => {
    videoRef.current?.play().catch(() => {});
  }, []);

  const handleMouseLeave = useCallback(() => {
    const video = videoRef.current;
    if (video) {
      video.pause();
      video.currentTime = 0;
    }
  }, []);

  const startEditing = useCallback(() => {
    setEditTitle(recording.title);
    setIsEditing(true);
  }, [recording.title]);

  const saveTitle = useCallback(async () => {
    const trimmed = editTitle.trim();
    if (trimmed && trimmed !== recording.title) {
      try {
        await onRename(recording.slug, trimmed);
      } catch {
        // rollback handled by hook
      }
    }
    setIsEditing(false);
  }, [editTitle, recording.title, recording.slug, onRename]);

  const cancelEdit = useCallback(() => {
    setEditTitle(recording.title);
    setIsEditing(false);
  }, [recording.title]);

  const handleCopyLink = useCallback(async () => {
    const url = `${window.location.origin}/v/${recording.slug}`;
    await navigator.clipboard.writeText(url);
    posthog?.capture('link_copied');
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }, [recording.slug, posthog]);

  const handleDelete = useCallback(async () => {
    try {
      await onDelete(recording.slug);
    } catch {
      // rollback handled by hook
    }
    setShowDeleteConfirm(false);
  }, [recording.slug, onDelete]);

  const isReady = recording.status === 'ready';

  return (
    <div className="bg-surface border border-border rounded-2xl overflow-hidden group relative">
      {/* Thumbnail / Video preview */}
      <a href={`/dashboard/${recording.slug}`} className="block">
        <div
          className="aspect-video bg-black relative"
          onMouseEnter={handleMouseEnter}
          onMouseLeave={handleMouseLeave}
        >
          {recording.thumbnailUrl ? (
            <>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={recording.thumbnailUrl}
                alt={recording.title}
                className="w-full h-full object-cover"
              />
              <div className="absolute inset-0 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity bg-black/30">
                <PlayIcon />
              </div>
            </>
          ) : (
            <video
              ref={videoRef}
              src={recording.videoUrl}
              preload="metadata"
              muted
              playsInline
              className="w-full h-full object-cover"
            />
          )}
          {!isReady && (
            <div className="absolute top-2 left-2">
              <span className={`px-2 py-0.5 rounded-full text-xs font-medium ${
                recording.status === 'failed'
                  ? 'bg-red-500/20 text-red-400'
                  : recording.status === 'uploading'
                  ? 'bg-blue-500/20 text-blue-400'
                  : 'bg-amber-500/20 text-amber-400'
              }`}>
                {recording.status === 'failed' ? 'Failed' : recording.status === 'uploading' ? 'Uploading' : 'Processing'}
              </span>
            </div>
          )}
        </div>
      </a>

      {/* Info */}
      <div className="p-4">
        {/* Title */}
        <div className="flex items-center gap-2 mb-2 min-h-[28px]">
          {isEditing ? (
            <input
              type="text"
              value={editTitle}
              onChange={(e) => setEditTitle(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') saveTitle();
                if (e.key === 'Escape') cancelEdit();
              }}
              onBlur={saveTitle}
              autoFocus
              className="flex-1 bg-surface border border-border rounded-lg px-2 py-1 text-sm text-text-primary focus:outline-none focus:border-primary"
            />
          ) : (
            <>
              <h3 className="text-sm font-medium text-text-primary truncate flex-1">
                {recording.title}
              </h3>
              <button
                type="button"
                onClick={startEditing}
                className="text-text-faint hover:text-text-muted transition-colors opacity-0 group-hover:opacity-100 cursor-pointer shrink-0"
                title="Rename"
              >
                <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M15.232 5.232l3.536 3.536m-2.036-5.036a2.5 2.5 0 113.536 3.536L6.5 21.036H3v-3.572L16.732 3.732z" />
                </svg>
              </button>
            </>
          )}
        </div>

        {/* Meta */}
        <div className="flex items-center gap-2 text-xs text-text-faint mb-3">
          <span>{formatTime(Math.round(recording.duration))}</span>
          <span>·</span>
          <span>{formatFileSize(recording.fileSize)}</span>
          <span>·</span>
          <span>{timeAgo(recording.createdAt)}</span>
          {recording.viewCount > 0 && (
            <>
              <span>·</span>
              <span>{recording.viewCount} {recording.viewCount === 1 ? 'view' : 'views'}</span>
            </>
          )}
        </div>

        {/* Summary preview */}
        {recording.summary && (
          <p className="text-xs text-text-muted mb-3 line-clamp-2">{recording.summary}</p>
        )}

        {/* Actions */}
        <div className="flex items-center gap-1">
          <Button variant="ghost" size="sm" onClick={handleCopyLink} className="!p-1.5" title="Copy link">
            {copied ? (
              <svg className="w-4 h-4 text-success" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
              </svg>
            ) : (
              <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M13.828 10.172a4 4 0 00-5.656 0l-4 4a4 4 0 105.656 5.656l1.102-1.101" />
                <path strokeLinecap="round" strokeLinejoin="round" d="M10.172 13.828a4 4 0 005.656 0l4-4a4 4 0 00-5.656-5.656l-1.102 1.101" />
              </svg>
            )}
          </Button>
          <a href={`/v/${recording.slug}`} target="_blank" rel="noopener noreferrer">
            <Button variant="ghost" size="sm" className="!p-1.5" title="Open in new tab">
              <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M18 13v6a2 2 0 01-2 2H5a2 2 0 01-2-2V8a2 2 0 012-2h6" />
                <path strokeLinecap="round" strokeLinejoin="round" d="M15 3h6v6" />
                <path strokeLinecap="round" strokeLinejoin="round" d="M10 14L21 3" />
              </svg>
            </Button>
          </a>

          <Button
            variant="ghost"
            size="sm"
            onClick={() => setShowDeleteConfirm(true)}
            className="!p-1.5 hover:!bg-danger-subtle hover:!text-danger"
            title="Delete"
          >
            <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
            </svg>
          </Button>
        </div>
      </div>

      {/* Delete confirmation overlay */}
      {showDeleteConfirm && (
        <div className="absolute inset-0 bg-bg/90 backdrop-blur-sm flex flex-col items-center justify-center gap-3 rounded-2xl z-10">
          <p className="text-text-primary text-sm font-medium">Delete this recording?</p>
          <div className="flex items-center gap-2">
            <Button variant="danger" size="sm" onClick={handleDelete}>
              Delete
            </Button>
            <Button variant="ghost" size="sm" onClick={() => setShowDeleteConfirm(false)}>
              Cancel
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}

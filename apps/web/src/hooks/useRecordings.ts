'use client';

import { useState, useEffect, useCallback, useRef } from 'react';
import { authHeaders } from './useAuth';

const API_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001';
const PAGE_SIZE = 12;

export interface Recording {
  id: string;
  slug: string;
  title: string;
  duration: number;
  fileSize: number;
  status: string;
  videoUrl: string;
  thumbnailUrl: string | null;
  transcriptionStatus: string | null;
  summary: string | null;
  viewCount: number;
  createdAt: string;
}

interface UseRecordingsReturn {
  recordings: Recording[];
  isLoading: boolean;
  error: string | null;
  page: number;
  hasMore: boolean;
  nextPage: () => void;
  prevPage: () => void;
  renameRecording: (slug: string, title: string) => Promise<void>;
  deleteRecording: (slug: string) => Promise<void>;
  refresh: () => void;
}

export function useRecordings(): UseRecordingsReturn {
  const [recordings, setRecordings] = useState<Recording[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [page, setPage] = useState(0);
  const [hasMore, setHasMore] = useState(false);
  const refreshRef = useRef(0);

  const fetchRecordings = useCallback(async (p: number) => {
    setIsLoading(true);
    setError(null);
    try {
      const res = await fetch(
        `${API_URL}/api/recordings?limit=${PAGE_SIZE}&offset=${p * PAGE_SIZE}`,
        { headers: authHeaders() }
      );
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body.error || 'Failed to load recordings');
      }
      const data = await res.json();
      setRecordings(data.recordings);
      setHasMore(data.recordings.length === PAGE_SIZE);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to load recordings');
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchRecordings(page);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [page, fetchRecordings, refreshRef.current]);

  // Poll every 5s when any recording is processing
  useEffect(() => {
    const hasProcessing = recordings.some((r) => r.transcriptionStatus === 'processing');
    if (!hasProcessing) return;

    const interval = setInterval(async () => {
      try {
        const res = await fetch(
          `${API_URL}/api/recordings?limit=${PAGE_SIZE}&offset=${page * PAGE_SIZE}`,
          { headers: authHeaders() }
        );
        if (res.ok) {
          const data = await res.json();
          setRecordings(data.recordings);
        }
      } catch {
        // ignore polling errors
      }
    }, 5000);

    return () => clearInterval(interval);
  }, [recordings, page]);

  const renameRecording = useCallback(async (slug: string, title: string) => {
    const prev = [...recordings];
    setRecordings((recs) =>
      recs.map((r) => (r.slug === slug ? { ...r, title } : r))
    );
    try {
      const res = await fetch(`${API_URL}/api/recordings/${slug}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', ...authHeaders() },
        body: JSON.stringify({ title }),
      });
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body.error || 'Failed to rename');
      }
    } catch (err: unknown) {
      setRecordings(prev);
      throw err;
    }
  }, [recordings]);

  const deleteRecording = useCallback(async (slug: string) => {
    const prev = [...recordings];
    const filtered = recordings.filter((r) => r.slug !== slug);
    setRecordings(filtered);

    try {
      const res = await fetch(`${API_URL}/api/recordings/${slug}`, {
        method: 'DELETE',
        headers: authHeaders(),
      });
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body.error || 'Failed to delete');
      }
      // If page is now empty and we're not on the first page, go back
      if (filtered.length === 0 && page > 0) {
        setPage((p) => p - 1);
      }
    } catch (err: unknown) {
      setRecordings(prev);
      throw err;
    }
  }, [recordings, page]);

  const nextPage = useCallback(() => {
    if (hasMore) setPage((p) => p + 1);
  }, [hasMore]);

  const prevPage = useCallback(() => {
    if (page > 0) setPage((p) => p - 1);
  }, [page]);

  const refresh = useCallback(() => {
    refreshRef.current += 1;
    setPage((p) => p); // trigger re-render
    fetchRecordings(page);
  }, [fetchRecordings, page]);

  return {
    recordings,
    isLoading,
    error,
    page,
    hasMore,
    nextPage,
    prevPage,
    renameRecording,
    deleteRecording,
    refresh,
  };
}

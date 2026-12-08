'use client';

import { Button } from '@/components/ui/Button';

const EXTENSION_URL = 'https://chromewebstore.google.com/detail/neuscreen';

export function EmptyState() {
  return (
    <div className="bg-surface border border-border rounded-2xl p-12 flex flex-col items-center text-center">
      <svg
        className="w-16 h-16 text-text-faint mb-6"
        fill="none"
        viewBox="0 0 24 24"
        stroke="currentColor"
        strokeWidth={1}
      >
        <path
          strokeLinecap="round"
          strokeLinejoin="round"
          d="M15 10l4.553-2.276A1 1 0 0121 8.618v6.764a1 1 0 01-1.447.894L15 14M5 18h8a2 2 0 002-2V8a2 2 0 00-2-2H5a2 2 0 00-2 2v8a2 2 0 002 2z"
        />
      </svg>
      <h3 className="text-xl font-semibold text-text-primary mb-2">No recordings yet</h3>
      <p className="text-text-muted text-sm mb-6">Install the Chrome extension to start recording</p>
      <a href={EXTENSION_URL} target="_blank" rel="noopener noreferrer">
        <Button variant="primary" size="md">
          Install Chrome Extension
        </Button>
      </a>
    </div>
  );
}

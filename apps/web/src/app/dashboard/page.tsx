'use client';

import { NavHeader } from '@/components/layout/NavHeader';
import { RecordingCard } from '@/components/dashboard/RecordingCard';
import { EmptyState } from '@/components/dashboard/EmptyState';
import { LoginGate } from '@/components/auth/LoginGate';
import { Button } from '@/components/ui/Button';
import { useAuth } from '@/hooks/useAuth';
import { useRecordings } from '@/hooks/useRecordings';
import { FeedbackWidget } from '@/components/ui/FeedbackWidget';

function SkeletonGrid() {
  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
      {Array.from({ length: 12 }).map((_, i) => (
        <div key={i} className="bg-surface border border-border rounded-2xl overflow-hidden animate-pulse">
          <div className="aspect-video bg-surface-hover" />
          <div className="p-4 space-y-3">
            <div className="h-4 bg-surface-hover rounded w-3/4" />
            <div className="h-3 bg-surface-hover rounded w-1/2" />
            <div className="h-7 bg-surface-hover rounded w-full" />
          </div>
        </div>
      ))}
    </div>
  );
}

function DashboardContent({ user, logout }: { user: { id: string; email: string }; logout: () => Promise<void> }) {
  const {
    recordings,
    isLoading,
    error,
    page,
    hasMore,
    nextPage,
    prevPage,
    renameRecording,
    deleteRecording,
  } = useRecordings();

  return (
    <>
      <NavHeader user={user} onLogout={logout} />

      <main className="relative z-10 pt-20 pb-12 px-4 max-w-7xl mx-auto">
        <h1 className="text-2xl font-bold text-text-primary mb-6">My Recordings</h1>

        {/* Error banner */}
        {error && (
          <div className="bg-danger-subtle border border-danger text-danger text-sm px-5 py-3 rounded-xl mb-6">
            {error}
          </div>
        )}

        {/* Loading */}
        {isLoading && <SkeletonGrid />}

        {/* Empty state */}
        {!isLoading && !error && recordings.length === 0 && <EmptyState />}

        {/* Recordings grid */}
        {!isLoading && recordings.length > 0 && (
          <>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
              {recordings.map((rec) => (
                <RecordingCard
                  key={rec.slug}
                  recording={rec}
                  onRename={renameRecording}
                  onDelete={deleteRecording}
                />
              ))}
            </div>

            {/* Pagination */}
            {(page > 0 || hasMore) && (
              <div className="flex items-center justify-center gap-3 mt-8">
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={prevPage}
                  disabled={page === 0}
                >
                  Previous
                </Button>
                <span className="text-text-muted text-sm">Page {page + 1}</span>
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={nextPage}
                  disabled={!hasMore}
                >
                  Next
                </Button>
              </div>
            )}
          </>
        )}
      </main>
      <FeedbackWidget />
    </>
  );
}

export default function DashboardPage() {
  const { user, isLoading: authLoading, requestOtp, verifyOtp, logout } = useAuth();

  // Auth loading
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
    <div className={`min-h-screen bg-bg ${!user ? 'flex items-center justify-center' : ''}`}>
      <LoginGate isLoggedIn={!!user} onRequestOtp={requestOtp} onLogin={verifyOtp}>
        <DashboardContent user={user!} logout={logout} />
      </LoginGate>
    </div>
  );
}

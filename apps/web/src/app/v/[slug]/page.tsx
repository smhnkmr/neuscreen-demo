import type { Metadata } from 'next';
import { ViewerClient } from '@/components/viewer/ViewerClient';

const API_URL = process.env.API_URL || process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001';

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

async function getRecording(slug: string): Promise<Recording | null> {
  try {
    const res = await fetch(`${API_URL}/api/recordings/r/${slug}`, {
      next: { revalidate: 60 },
    });
    if (!res.ok) return null;
    return res.json();
  } catch {
    return null;
  }
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const recording = await getRecording(slug);

  if (!recording) {
    return { title: 'Recording Not Found' };
  }

  const title = recording.title || 'Screen Recording';

  return {
    title,
    openGraph: {
      title,
      type: 'video.other',
      videos: [{ url: recording.videoUrl }],
      ...(recording.thumbnailUrl ? { images: [{ url: recording.thumbnailUrl }] } : {}),
    },
    twitter: {
      card: 'player',
      title,
      players: [
        {
          playerUrl: recording.videoUrl,
          streamUrl: recording.videoUrl,
          width: 1280,
          height: 720,
        },
      ],
    },
  };
}

export default async function ViewPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const recording = await getRecording(slug);

  if (!recording) {
    return (
      <div className="min-h-screen bg-bg flex items-center justify-center">
        <div className="text-center">
          <h1 className="text-2xl font-bold text-text-primary mb-2">Recording Not Found</h1>
          <p className="text-text-muted">This recording may have been deleted or the link is invalid.</p>
        </div>
      </div>
    );
  }

  return <ViewerClient recording={recording} />;
}

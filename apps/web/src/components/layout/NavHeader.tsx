'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { ThemeToggle } from '@/components/ui/ThemeToggle';

interface NavHeaderProps {
  user: { id: string; email: string } | null;
  onLogout: () => Promise<void>;
}

const navLinks = [
  { href: '/dashboard', label: 'My Recordings' },
];

export function NavHeader({ user, onLogout }: NavHeaderProps) {
  const pathname = usePathname();

  return (
    <header className="fixed top-0 left-0 right-0 z-30 bg-[var(--bg)]/80 backdrop-blur-xl border-b border-border">
      <div className="max-w-7xl mx-auto px-4 h-14 flex items-center justify-between">
        {/* Left: brand + nav */}
        <div className="flex items-center gap-6">
          <Link href="/dashboard" className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-lg bg-primary flex items-center justify-center">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none">
                <rect x="2" y="3" width="20" height="14" rx="2" fill="#fff"/>
                <circle cx="18" cy="5" r="3" fill="#ff4444"/>
              </svg>
            </div>
            <span className="text-text-primary font-semibold">neuscreen</span>
            <span className="px-2 py-0.5 rounded-full text-xs font-medium bg-[rgba(229,72,77,0.15)] text-[#E5484D]">Beta</span>
          </Link>

          <nav className="flex items-center gap-1">
            {navLinks.map((link) => (
              <Link
                key={link.href}
                href={link.href}
                className={`px-3 py-1.5 rounded-lg text-sm font-medium transition-colors ${
                  pathname === link.href
                    ? 'text-text-primary'
                    : 'text-text-muted hover:text-text-secondary'
                }`}
              >
                {link.label}
              </Link>
            ))}
          </nav>
        </div>

        {/* Right: theme toggle + user info */}
        <div className="flex items-center gap-3">
          <ThemeToggle />
          {user && (
            <div className="flex items-center gap-2">
              <span className="text-sm text-text-muted">{user.email}</span>
              <button
                type="button"
                onClick={onLogout}
                title="Sign out"
                className="p-1.5 rounded-lg text-text-faint hover:text-text-muted hover:bg-surface-hover transition-colors cursor-pointer"
              >
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M18.36 6.64a9 9 0 11-12.73 0" />
                  <line x1="12" y1="2" x2="12" y2="12" />
                </svg>
              </button>
            </div>
          )}
        </div>
      </div>
    </header>
  );
}

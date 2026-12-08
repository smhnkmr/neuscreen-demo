'use client';

import { useState, useEffect, useCallback } from 'react';

const API_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001';
const TOKEN_KEY = 'neuscreen_token';
const EXTENSION_ID = process.env.NEXT_PUBLIC_EXTENSION_ID || '';

interface ChromeRuntime {
  sendMessage: (id: string, msg: Record<string, string>) => Promise<{ token?: string }>;
}

function getChromeRuntime(): ChromeRuntime | null {
  if (typeof window === 'undefined') return null;
  const w = window as Window & { chrome?: { runtime?: ChromeRuntime } };
  return w.chrome?.runtime ?? null;
}

export function getAuthToken(): string | null {
  if (typeof window === 'undefined') return null;
  return localStorage.getItem(TOKEN_KEY);
}

export function authHeaders(): Record<string, string> {
  const token = getAuthToken();
  return token ? { Authorization: `Bearer ${token}` } : {};
}

interface User {
  id: string;
  email: string;
}

interface UseAuthReturn {
  user: User | null;
  isLoading: boolean;
  requestOtp: (email: string) => Promise<void>;
  verifyOtp: (email: string, code: string) => Promise<void>;
  logout: () => Promise<void>;
}

export function useAuth(): UseAuthReturn {
  const [user, setUser] = useState<User | null>(null);
  const [isReady, setIsReady] = useState(false);

  useEffect(() => {
    async function initAuth() {
      let token = getAuthToken();

      // If no local token, ask extension if it has one
      if (!token && EXTENSION_ID) {
        try {
          const runtime = getChromeRuntime();
          if (runtime) {
            const resp = await runtime.sendMessage(EXTENSION_ID, { type: 'GET_AUTH_TOKEN' });
            if (resp?.token) {
              localStorage.setItem(TOKEN_KEY, resp.token);
              token = resp.token;
            }
          }
        } catch {
          // Extension not available — ignore
        }
      }

      if (!token) {
        setIsReady(true);
        return;
      }

      try {
        const res = await fetch(`${API_URL}/api/auth/me`, {
          headers: { Authorization: `Bearer ${token}` },
        });
        const data = res.ok ? await res.json() : null;
        if (data?.user) setUser(data.user);
        else localStorage.removeItem(TOKEN_KEY);
      } catch {
        // network error — ignore
      } finally {
        setIsReady(true);
      }
    }

    initAuth();
  }, []);

  const requestOtp = useCallback(async (email: string) => {
    const res = await fetch(`${API_URL}/api/auth/request-otp`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email }),
    });

    if (!res.ok) {
      const body = await res.json().catch(() => ({}));
      throw new Error(body.error || 'Failed to send code');
    }
  }, []);

  const verifyOtp = useCallback(async (email: string, code: string) => {
    const res = await fetch(`${API_URL}/api/auth/verify-otp`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, code }),
    });

    if (!res.ok) {
      const body = await res.json().catch(() => ({}));
      throw new Error(body.error || 'Invalid code');
    }

    const data = await res.json();
    localStorage.setItem(TOKEN_KEY, data.token);
    setUser(data.user);

    // Send token to extension for capture page auth
    try {
      const runtime = getChromeRuntime();
      if (runtime && EXTENSION_ID) {
        runtime.sendMessage(EXTENSION_ID, { type: 'STORE_AUTH_TOKEN', token: data.token });
      }
    } catch {
      // Extension not available — ignore
    }
  }, []);

  const logout = useCallback(async () => {
    localStorage.removeItem(TOKEN_KEY);
    setUser(null);

    // Clear token from extension
    try {
      const runtime = getChromeRuntime();
      if (runtime && EXTENSION_ID) {
        runtime.sendMessage(EXTENSION_ID, { type: 'CLEAR_AUTH_TOKEN' });
      }
    } catch {
      // Extension not available — ignore
    }
  }, []);

  return { user, isLoading: !isReady, requestOtp, verifyOtp, logout };
}

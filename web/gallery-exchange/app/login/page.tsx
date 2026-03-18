'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { LoginPage } from '@arc/shared/auth';
import useAuth from '@arc/shared/hooks/useAuth';

const DEV_PERSON_ID = process.env.NEXT_PUBLIC_EXCHANGE_PERSON_ID || 'collector1';
const DEV_PASSWORD = process.env.NEXT_PUBLIC_EXCHANGE_PASSWORD || 'Collect0r!2026';

export default function ExchangeLoginPage() {
  const router = useRouter();
  const { login, isAuthenticated, isLoading } = useAuth();

  useEffect(() => {
    if (!isLoading && isAuthenticated) {
      window.location.href = '/';
    }
  }, [isLoading, isAuthenticated]);

  async function handleLogin(identifier: string, password: string) {
    await login(identifier, password);
  }

  return (
    <LoginPage
      portal="Gallery Exchange"
      onLogin={handleLogin}
      identifierLabel="Collector ID"
      identifierPlaceholder="collector1"
      theme="emerald"
      quickActions={
        process.env.NODE_ENV === 'development'
          ? [
              {
                label: `Quick Sign In (${DEV_PERSON_ID})`,
                identifier: DEV_PERSON_ID,
                password: DEV_PASSWORD,
              },
            ]
          : []
      }
    />
  );
}

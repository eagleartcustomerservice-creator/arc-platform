'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { LoginPage } from '@arc/shared/auth';
import useAuth from '@arc/shared/hooks/useAuth';

const DEV_PERSON_ID = process.env.NEXT_PUBLIC_ADMIN_PERSON_ID || 'admin1';
const DEV_PASSWORD = process.env.NEXT_PUBLIC_ADMIN_PASSWORD || 'Admin!2026';

export default function AdminLoginPage() {
  const router = useRouter();
  const { login, isAuthenticated, isLoading } = useAuth();

  useEffect(() => {
    if (!isLoading && isAuthenticated) {
      router.push('/');
    }
  }, [isLoading, isAuthenticated, router]);

  async function handleLogin(identifier: string, password: string) {
    await login(identifier, password);
    router.push('/');
  }

  return (
    <LoginPage
      portal="Control"
      onLogin={handleLogin}
      theme="purple"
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

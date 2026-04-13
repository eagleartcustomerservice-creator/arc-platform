'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { LoginPage } from '@arc/shared/auth';
import useAuth from '@arc/shared/hooks/useAuth';

export default function MerchLoginPage() {
  const router = useRouter();
  const { login, isAuthenticated, isLoading } = useAuth();

  useEffect(() => {
    if (!isLoading && isAuthenticated) {
      router.push('/account');
    }
  }, [isLoading, isAuthenticated, router]);

  async function handleLogin(identifier: string, password: string) {
    await login(identifier, password);
    router.push('/account');
  }

  return (
    <LoginPage
      portal="Eagle Merch"
      onLogin={handleLogin}
      theme="orange"
    />
  );
}

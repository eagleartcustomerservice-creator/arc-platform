'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { LoginPage } from '@arc/shared/auth';
import useAuth from '@arc/shared/hooks/useAuth';

export default function CortexAILoginPage() {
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
      portal="Cortex AI"
      onLogin={handleLogin}
      theme="cyan"
      identifierLabel="Member ID"
      identifierPlaceholder="Enter your member ID"
      quickActions={
        process.env.NODE_ENV === 'development'
          ? [
              { label: 'Quick Sign-In (Marshall)', identifier: 'tech1', password: 'LabTech!2026' },
            ]
          : []
      }
    />
  );
}

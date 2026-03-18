'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { LoginPage } from '@arc/shared/auth';
import useAuth from '@arc/shared/hooks/useAuth';

const DEV_LAB_PERSON_ID = process.env.NEXT_PUBLIC_EAGLE_LAB_PERSON_ID || 'tech1';
const DEV_LAB_PASSWORD = process.env.NEXT_PUBLIC_EAGLE_LAB_PASSWORD || 'LabTech!2026';

export default function LabLoginPage() {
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
      portal="Fulfillment"
      onLogin={handleLogin}
      identifierLabel="Lab ID"
      identifierPlaceholder="tech1"
      theme="orange"
      quickActions={
        process.env.NODE_ENV === 'development'
          ? [
              {
                label: `Quick Sign In (${DEV_LAB_PERSON_ID})`,
                identifier: DEV_LAB_PERSON_ID,
                password: DEV_LAB_PASSWORD,
              },
            ]
          : []
      }
    />
  );
}

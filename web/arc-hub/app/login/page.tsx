'use client';

import { useRouter } from 'next/navigation';
import { LoginPage } from '@arc/shared/auth';
import useAuth from '@arc/shared/hooks/useAuth';

const DEV_ID = process.env.NEXT_PUBLIC_HUB_PERSON_ID || 'person_admin';
const DEV_PW = process.env.NEXT_PUBLIC_HUB_PASSWORD || 'Admin!2026';

export default function HubLoginPage() {
  const router = useRouter();
  const { login } = useAuth();

  async function handleLogin(identifier: string, password: string) {
    await login(identifier, password);
    router.push('/');
  }

  return (
    <LoginPage
      portal="Hub"
      onLogin={handleLogin}
      identifierLabel="ARC ID"
      identifierPlaceholder="admin1"
      theme="gold"
      quickActions={
        process.env.NODE_ENV === 'development'
          ? [{ label: `Quick Sign In (${DEV_ID})`, identifier: DEV_ID, password: DEV_PW }]
          : []
      }
    />
  );
}

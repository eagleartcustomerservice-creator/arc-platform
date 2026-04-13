'use client';

import { useRouter } from 'next/navigation';
import { LoginPage } from '@arc/shared/auth';
import { useAuth } from '@arc/shared/hooks/useAuth';

const DEV_PERSON_ID = process.env.NEXT_PUBLIC_CMA_PERSON_ID || 'artist1';
const DEV_PASSWORD = process.env.NEXT_PUBLIC_CMA_PASSWORD || 'DevArtist!2026';

export default function CmaLoginPage() {
  const router = useRouter();
  const { login } = useAuth();

  async function handleLogin(identifier: string, password: string) {
    await login(identifier, password);
    router.push('/artist');
  }

  return (
    <LoginPage
      portal="Master Artist"
      onLogin={handleLogin}
      identifierLabel="Person ID"
      identifierPlaceholder="artist_..."
      theme="cyan"
      quickActions={
        process.env.NODE_ENV === 'development' && DEV_PERSON_ID
          ? [{ label: `Dev Sign In (${DEV_PERSON_ID})`, identifier: DEV_PERSON_ID, password: DEV_PASSWORD }]
          : []
      }
    />
  );
}

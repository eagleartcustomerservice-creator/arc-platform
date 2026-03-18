'use client';

import { useRouter } from 'next/navigation';
import { LoginPage } from '@arc/shared/auth';
import useAuth from '@arc/shared/hooks/useAuth';

const DEV_PERSON_ID = process.env.NEXT_PUBLIC_CHROMA_PERSON_ID || 'tech1';
const DEV_PASSWORD = process.env.NEXT_PUBLIC_CHROMA_PASSWORD || 'LabTech!2026';

export default function ChromaLoginPage() {
  const router = useRouter();
  const { login } = useAuth();

  async function handleLogin(identifier: string, password: string) {
    await login(identifier, password);
    router.push('/');
  }

  return (
    <LoginPage
      portal="Capture"
      onLogin={handleLogin}
      identifierLabel="Lab ID"
      identifierPlaceholder="tech1"
      theme="cyan"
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

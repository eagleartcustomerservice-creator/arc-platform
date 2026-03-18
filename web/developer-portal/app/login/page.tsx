'use client';

import { useRouter } from 'next/navigation';
import { LoginPage } from '@arc/shared/auth/LoginPage';
import { useAuth } from '@arc/shared/hooks/useAuth';

export default function DevLoginPage() {
  const router = useRouter();
  const { login } = useAuth();

  async function handleLogin(identifier: string, password: string) {
    await login(identifier, password);
    router.push('/dashboard');
  }

  return (
    <LoginPage
      portal="Developer"
      onLogin={handleLogin}
      identifierLabel="Person ID or Email"
      identifierPlaceholder="person_dev"
      theme="cyan"
      quickActions={
        process.env.NODE_ENV === 'development'
          ? [{ label: 'Quick Sign In (person_admin)', identifier: 'person_admin', password: 'ArcAdmin2025!Secure' }]
          : []
      }
    />
  );
}

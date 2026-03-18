'use client';

import { useRouter } from 'next/navigation';
import { LoginPage } from '@arc/shared/auth';
import { AuthProvider } from '@arc/shared/auth/AuthProvider';
import useAuth from '@arc/shared/hooks/useAuth';

function MarketplaceLoginContent() {
  const router = useRouter();
  const { login } = useAuth();

  async function handleLogin(email: string, password: string) {
    await login(email, password);
    router.push('/');
  }

  return <LoginPage portal="Marketplace" onLogin={handleLogin} />;
}

export default function MarketplaceLoginPage() {
  return (
    <AuthProvider apiBaseUrl={process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3000'}>
      <MarketplaceLoginContent />
    </AuthProvider>
  );
}

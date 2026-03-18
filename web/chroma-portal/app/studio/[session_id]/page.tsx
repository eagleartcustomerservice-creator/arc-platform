'use client';

import { use } from 'react';
import { StudioLauncher } from '../../../components/studio/StudioLauncher';

export default function StudioSessionPage({
  params,
}: {
  params: Promise<{ session_id: string }>;
}) {
  const { session_id } = use(params);
  return <StudioLauncher sessionId={session_id} />;
}

import { DevelopEditorClient } from '../components/DevelopEditorClient';

type DevelopDetailPageProps = {
  params: Promise<{ raw_asset_id: string }>;
};

export default async function ChromaDevelopDetailPage({ params }: DevelopDetailPageProps) {
  const { raw_asset_id: rawAssetId } = await params;
  return <DevelopEditorClient rawAssetId={rawAssetId} />;
}

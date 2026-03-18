import { ApiReferencePanel } from '../../components/ApiReferencePanel';
import { API_CATEGORIES } from '../../lib/apiReference';

export default function ApiReferencePage() {
  return <ApiReferencePanel categories={API_CATEGORIES} />;
}

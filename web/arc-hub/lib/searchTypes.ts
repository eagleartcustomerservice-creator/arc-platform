export interface SearchResult {
  type: 'person' | 'asset';
  id: string;
  title: string;
  subtitle: string;
  meta?: Record<string, unknown>;
}

export interface SearchResponse {
  ok: boolean;
  data: SearchResult[];
  timestamp: string;
}

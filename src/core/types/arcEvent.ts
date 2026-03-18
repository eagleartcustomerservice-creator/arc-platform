export interface ArcEvent<T = unknown> {
  type: string;
  payload: T;
  timestamp: number;
  source?: string;
}

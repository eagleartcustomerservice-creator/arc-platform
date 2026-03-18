export interface DeveloperStats {
  total_accounts: number;
  active_accounts: number;
  total_api_keys: number;
  live_api_keys: number;
  total_webhooks: number;
  active_webhooks: number;
}

export interface ApiActivity {
  endpoint: string;
  method: string;
  status_code: number;
  response_time_ms: number;
  company_name: string | null;
  created_at: string;
}

export interface UsageSummary {
  total_requests: number;
  successful_requests: number;
  failed_requests: number;
  avg_response_time_ms: number;
}

export interface TopDeveloper {
  developer_id: string;
  company_name: string | null;
  account_tier: string;
  total_requests: number;
}

export interface WebhookEndpoint {
  endpoint_id: string;
  url: string;
  status: string;
  failure_count: number;
  last_triggered_at: string | null;
  company_name: string | null;
}

export interface SdkDownload {
  sdk_name: string;
  version: string;
  platform: string;
  download_count: number;
}

/**
 * Admin Portal API Service
 *
 * Extends the shared API client with admin-specific endpoints
 */

import { request, api as baseApi } from '@arc/shared/lib/api-client';

// ---------------------------------------------------------------------------
// Admin-specific Types
// ---------------------------------------------------------------------------

export interface AdminUser {
  id: string;
  email: string;
  name: string;
  identity_type: 'artist' | 'collector' | 'institutional' | 'curator' | 'lab_technician';
  status: 'active' | 'inactive' | 'suspended';
  created_at: string;
  last_login?: string;
  verified: boolean;
  wallet_address?: string;
}

export interface AdminTransaction {
  transaction_id: string;
  type: string;
  amount_cents: number;
  status: string;
  created_at: string;
  user_id?: string;
  user_email?: string;
  description?: string;
}

export interface AdminFinancialAnalytics {
  period: string;
  revenue_cents: number;
  transactions_count: number;
  avg_transaction_cents: number;
  growth_percentage: number;
}

export interface AdminBlockchainTransaction {
  transaction_id: string;
  token_id: string;
  type: 'mint' | 'transfer' | 'burn';
  status: 'pending' | 'confirmed' | 'failed';
  block_number?: number;
  gas_used?: number;
  created_at: string;
}

export interface AdminMintingJob {
  job_id: string;
  token_id: string;
  status: 'pending' | 'minting' | 'completed' | 'failed';
  priority: number;
  attempts: number;
  error_message?: string;
  created_at: string;
  completed_at?: string;
}

export interface AdminGasMetrics {
  current_gas_price: number;
  avg_gas_price_24h: number;
  avg_gas_used: number;
  total_gas_spent: number;
}

export interface AdminActivityLog {
  id: string;
  type: string;
  description: string;
  user_id?: string;
  user_email?: string;
  metadata?: Record<string, any>;
  created_at: string;
}

export interface AdminCertificationRequest {
  request_id: string;
  master_id: string;
  artist_id: string;
  artist_name: string;
  title: string;
  status: 'pending' | 'approved' | 'rejected';
  submitted_at: string;
  reviewed_at?: string;
  reviewer_id?: string;
}

export interface AdminFeaturedContent {
  id: string;
  content_type: 'master' | 'token' | 'artist';
  content_id: string;
  title: string;
  status: 'active' | 'inactive' | 'scheduled';
  display_order: number;
  start_date?: string;
  end_date?: string;
}

export interface AdminErrorLog {
  id: string;
  level: 'error' | 'warn' | 'info';
  message: string;
  stack?: string;
  context?: Record<string, any>;
  timestamp: string;
}

export interface AdminHealthCheck {
  service: string;
  status: 'healthy' | 'degraded' | 'down';
  response_time_ms: number;
  last_check: string;
  details?: Record<string, any>;
}

// ---------------------------------------------------------------------------
// Admin API Methods
// ---------------------------------------------------------------------------

export const adminApi = {
  // Extend base API
  ...baseApi,

  // --- User Management ---
  users: {
    list: async (params?: { status?: string; identity_type?: string; search?: string; limit?: number }) => {
      const qs = new URLSearchParams();
      if (params?.status) qs.set('status', params.status);
      if (params?.identity_type) qs.set('identity_type', params.identity_type);
      if (params?.search) qs.set('search', params.search);
      if (params?.limit) qs.set('limit', String(params.limit));

      return request<AdminUser[]>(`/ops/users${qs.toString() ? `?${qs}` : ''}`);
    },

    get: (userId: string) =>
      request<AdminUser>(`/ops/users/${userId}`),

    update: (userId: string, data: Partial<AdminUser>) =>
      request<AdminUser>(`/ops/users/${userId}`, { method: 'PATCH', body: data }),

    suspend: (userId: string, reason?: string) =>
      request<AdminUser>(`/ops/users/${userId}/suspend`, {
        method: 'POST',
        body: { reason },
      }),

    reactivate: (userId: string) =>
      request<AdminUser>(`/ops/users/${userId}/reactivate`, { method: 'POST' }),

    delete: (userId: string) =>
      request<void>(`/ops/users/${userId}`, { method: 'DELETE' }),
  },

  // --- Financial Controls ---
  transactions: {
    list: async (params?: { status?: string; type?: string; user_id?: string; start_date?: string; end_date?: string }) => {
      const qs = new URLSearchParams();
      if (params?.status) qs.set('status', params.status);
      if (params?.type) qs.set('type', params.type);
      if (params?.user_id) qs.set('user_id', params.user_id);
      if (params?.start_date) qs.set('start_date', params.start_date);
      if (params?.end_date) qs.set('end_date', params.end_date);

      return request<AdminTransaction[]>(`/ops/transactions${qs.toString() ? `?${qs}` : ''}`);
    },

    get: (transactionId: string) =>
      request<AdminTransaction>(`/ops/transactions/${transactionId}`),

    refund: (transactionId: string, amount_cents?: number) =>
      request<AdminTransaction>(`/ops/transactions/${transactionId}/refund`, {
        method: 'POST',
        body: { amount_cents },
      }),
  },

  analytics: {
    financial: (period: '7d' | '30d' | '90d' = '30d') =>
      request<AdminFinancialAnalytics>(`/ops/analytics/financial?period=${period}`),

    revenue: (start_date: string, end_date: string) =>
      request<{ date: string; revenue_cents: number }[]>(
        `/ops/analytics/revenue?start_date=${start_date}&end_date=${end_date}`
      ),

    users: (period: '7d' | '30d' | '90d' = '30d') =>
      request<{ date: string; count: number }[]>(`/ops/analytics/users?period=${period}`),
  },

  // --- Blockchain Operations ---
  blockchainOps: {
    transactions: (limit = 20) =>
      request<AdminBlockchainTransaction[]>(`/ops/blockchain/transactions?limit=${limit}`),

    mintingQueue: (status?: 'pending' | 'minting' | 'completed' | 'failed') =>
      request<AdminMintingJob[]>(
        `/ops/blockchain/minting${status ? `?status=${status}` : ''}`
      ),

    gasMetrics: () =>
      request<AdminGasMetrics>('/ops/blockchain/gas-metrics'),

    retryMinting: (jobId: string) =>
      request<AdminMintingJob>(`/ops/blockchain/minting/${jobId}/retry`, { method: 'POST' }),

    cancelMinting: (jobId: string) =>
      request<void>(`/ops/blockchain/minting/${jobId}/cancel`, { method: 'POST' }),
  },

  // --- System Monitoring ---
  monitoring: {
    activities: (limit = 50) =>
      request<AdminActivityLog[]>(`/ops/activities/recent?limit=${limit}`),

    health: () =>
      request<AdminHealthCheck[]>('/ops/health/services'),

    errors: (params?: { level?: 'error' | 'warn' | 'info' | 'all'; limit?: number }) => {
      const qs = new URLSearchParams();
      if (params?.level) qs.set('level', params.level);
      if (params?.limit) qs.set('limit', String(params.limit));

      return request<AdminErrorLog[]>(`/ops/logs/errors${qs.toString() ? `?${qs}` : ''}`);
    },

    performance: () =>
      request<{
        cpu_usage: number;
        memory_usage: number;
        active_connections: number;
        requests_per_second: number;
      }>('/ops/monitoring/performance'),
  },

  // --- Content Management ---
  contentManagement: {
    certifications: {
      list: (status?: 'pending' | 'approved' | 'rejected') =>
        request<AdminCertificationRequest[]>(
          `/ops/certifications/requests${status ? `?status=${status}` : ''}`
        ),

      approve: (requestId: string) =>
        request<AdminCertificationRequest>(`/ops/certifications/requests/${requestId}/approve`, {
          method: 'POST',
        }),

      reject: (requestId: string, reason: string) =>
        request<AdminCertificationRequest>(`/ops/certifications/requests/${requestId}/reject`, {
          method: 'POST',
          body: { reason },
        }),
    },

    featured: {
      list: (status?: 'active' | 'inactive' | 'scheduled') =>
        request<AdminFeaturedContent[]>(
          `/ops/featured${status ? `?status=${status}` : ''}`
        ),

      add: (data: Omit<AdminFeaturedContent, 'id'>) =>
        request<AdminFeaturedContent>('/ops/featured', { method: 'POST', body: data }),

      update: (id: string, data: Partial<AdminFeaturedContent>) =>
        request<AdminFeaturedContent>(`/ops/featured/${id}`, { method: 'PATCH', body: data }),

      remove: (id: string) =>
        request<void>(`/ops/featured/${id}`, { method: 'DELETE' }),

      reorder: (items: { id: string; display_order: number }[]) =>
        request<AdminFeaturedContent[]>('/ops/featured/reorder', {
          method: 'POST',
          body: { items },
        }),
    },
  },

  // --- Audit Logs ---
  audit: {
    list: (params?: { action?: string; user_id?: string; start_date?: string; end_date?: string; limit?: number }) => {
      const qs = new URLSearchParams();
      if (params?.action) qs.set('action', params.action);
      if (params?.user_id) qs.set('user_id', params.user_id);
      if (params?.start_date) qs.set('start_date', params.start_date);
      if (params?.end_date) qs.set('end_date', params.end_date);
      if (params?.limit) qs.set('limit', String(params.limit));

      return request<AdminActivityLog[]>(`/ops/audit${qs.toString() ? `?${qs}` : ''}`);
    },

    export: (format: 'csv' | 'json', params?: Record<string, string>) => {
      const qs = new URLSearchParams({ format, ...params });
      return request<{ url: string }>(`/ops/audit/export?${qs}`);
    },
  },

  // --- Settings ---
  settings: {
    get: () =>
      request<Record<string, any>>('/ops/settings'),

    update: (settings: Record<string, any>) =>
      request<Record<string, any>>('/ops/settings', { method: 'PATCH', body: settings }),

    reset: (key: string) =>
      request<void>(`/ops/settings/${key}/reset`, { method: 'POST' }),
  },
};

export default adminApi;

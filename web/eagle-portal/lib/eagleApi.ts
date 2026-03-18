/**
 * EAGLE API Client
 *
 * API client for EAGLE Fulfillment & Production
 * Routes: /lab/* (legacy) or /eagle/* (future)
 */

const API_BASE = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3000';

interface PrintJob {
  queue_id: string;
  order_id: string;
  state: string;
  claimed_by?: string;
  created_at: string;
  updated_at: string;
}

interface FulfillmentIntent {
  intent_id: string;
  marketplace_order_id: string;
  token_id: string;
  state: 'queued' | 'issued' | 'cancelled';
  created_at: string;
}

interface PrintPartner {
  partner_id: string;
  name: string;
  status: 'active' | 'inactive';
  capabilities: string[];
}

export const eagleApi = {
  /**
   * Print Queue Operations
   */
  queue: {
    list: async (): Promise<{ ok: boolean; data: PrintJob[] }> => {
      const res = await fetch(`${API_BASE}/v1/lab/queue`, {
        headers: {
          Authorization: `Bearer ${localStorage.getItem('arc_access_token')}`,
        },
      });
      return res.json();
    },

    get: async (queueId: string): Promise<{ ok: boolean; data: PrintJob }> => {
      const res = await fetch(`${API_BASE}/v1/lab/queue/${queueId}`, {
        headers: {
          Authorization: `Bearer ${localStorage.getItem('arc_access_token')}`,
        },
      });
      return res.json();
    },

    claim: async (queueId: string): Promise<{ ok: boolean; data: PrintJob }> => {
      const res = await fetch(`${API_BASE}/v1/lab/queue/${queueId}/claim`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${localStorage.getItem('arc_access_token')}`,
        },
      });
      return res.json();
    },

    startPrinting: async (queueId: string): Promise<{ ok: boolean }> => {
      const res = await fetch(`${API_BASE}/v1/lab/queue/${queueId}/start-printing`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${localStorage.getItem('arc_access_token')}`,
        },
      });
      return res.json();
    },

    markPrinted: async (queueId: string): Promise<{ ok: boolean }> => {
      const res = await fetch(`${API_BASE}/v1/lab/queue/${queueId}/mark-printed`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${localStorage.getItem('arc_access_token')}`,
        },
      });
      return res.json();
    },

    qcPass: async (queueId: string): Promise<{ ok: boolean }> => {
      const res = await fetch(`${API_BASE}/v1/lab/queue/${queueId}/qc-pass`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${localStorage.getItem('arc_access_token')}`,
        },
      });
      return res.json();
    },

    pack: async (queueId: string): Promise<{ ok: boolean }> => {
      const res = await fetch(`${API_BASE}/v1/lab/queue/${queueId}/pack`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${localStorage.getItem('arc_access_token')}`,
        },
      });
      return res.json();
    },

    createShipment: async (
      queueId: string,
      data: {
        carrier: string;
        tracking_number: string;
        shipping_address: string;
      }
    ): Promise<{ ok: boolean }> => {
      const res = await fetch(`${API_BASE}/v1/lab/queue/${queueId}/create-shipment`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${localStorage.getItem('arc_access_token')}`,
        },
        body: JSON.stringify(data),
      });
      return res.json();
    },

    markShipped: async (queueId: string): Promise<{ ok: boolean }> => {
      const res = await fetch(`${API_BASE}/v1/lab/queue/${queueId}/mark-shipped`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${localStorage.getItem('arc_access_token')}`,
        },
      });
      return res.json();
    },

    complete: async (queueId: string): Promise<{ ok: boolean }> => {
      const res = await fetch(`${API_BASE}/v1/lab/queue/${queueId}/complete`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${localStorage.getItem('arc_access_token')}`,
        },
      });
      return res.json();
    },
  },

  /**
   * Fulfillment Queue Operations
   */
  fulfillment: {
    list: async (): Promise<{ ok: boolean; data: FulfillmentIntent[] }> => {
      const res = await fetch(`${API_BASE}/v1/lab/fulfillment-queue`, {
        headers: {
          Authorization: `Bearer ${localStorage.getItem('arc_access_token')}`,
        },
      });
      return res.json();
    },

    issue: async (intentId: string): Promise<{ ok: boolean; data: { queue_id: string } }> => {
      const res = await fetch(`${API_BASE}/v1/lab/fulfillment-queue/${intentId}/issue`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${localStorage.getItem('arc_access_token')}`,
        },
      });
      return res.json();
    },

    cancel: async (intentId: string): Promise<{ ok: boolean }> => {
      const res = await fetch(`${API_BASE}/v1/lab/fulfillment-queue/${intentId}/cancel`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${localStorage.getItem('arc_access_token')}`,
        },
      });
      return res.json();
    },
  },

  /**
   * Print Partners (Future: may be moved from admin portal)
   */
  partners: {
    list: async (): Promise<{ ok: boolean; data: PrintPartner[] }> => {
      const res = await fetch(`${API_BASE}/v1/ops/print-partners`, {
        headers: {
          Authorization: `Bearer ${localStorage.getItem('arc_access_token')}`,
        },
      });
      return res.json();
    },
  },
};

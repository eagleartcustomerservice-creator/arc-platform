/**
 * CHROMA API Client
 *
 * API client for CHROMA Digital Capture Studio
 * Routes: /ops/capture/* (legacy) or /chroma/* (future)
 */

const API_BASE = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3000';

interface CaptureSession {
  session_id: string;
  status: 'setup' | 'capturing' | 'qc' | 'approved' | 'rejected';
  photographer_person_id: string;
  setup_notes?: string;
  created_at: string;
  updated_at: string;
}

interface MasterAsset {
  master_id: string;
  title: string;
  is_certified: boolean;
  certification_id?: string;
  created_at: string;
}

interface QCCheckpoint {
  checkpoint_id: string;
  session_id: string;
  checkpoint_type: string;
  passed: boolean;
  notes?: string;
  created_at: string;
}

export const chromaApi = {
  /**
   * Capture Sessions
   */
  sessions: {
    list: async (): Promise<{ ok: boolean; data: CaptureSession[] }> => {
      const res = await fetch(`${API_BASE}/v1/ops/capture/sessions`, {
        headers: {
          Authorization: `Bearer ${localStorage.getItem('arc_access_token')}`,
        },
      });
      return res.json();
    },

    create: async (data: {
      photographer_person_id: string;
      setup_notes?: string;
    }): Promise<{ ok: boolean; data: CaptureSession }> => {
      const res = await fetch(`${API_BASE}/v1/ops/capture/sessions`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${localStorage.getItem('arc_access_token')}`,
        },
        body: JSON.stringify(data),
      });
      return res.json();
    },

    get: async (id: string): Promise<{ ok: boolean; data: CaptureSession }> => {
      const res = await fetch(`${API_BASE}/v1/ops/capture/sessions/${id}`, {
        headers: {
          Authorization: `Bearer ${localStorage.getItem('arc_access_token')}`,
        },
      });
      return res.json();
    },

    approve: async (id: string): Promise<{ ok: boolean; data: CaptureSession }> => {
      const res = await fetch(`${API_BASE}/v1/ops/capture/sessions/${id}/approve`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${localStorage.getItem('arc_access_token')}`,
        },
      });
      return res.json();
    },

    reject: async (id: string, reason: string): Promise<{ ok: boolean }> => {
      const res = await fetch(`${API_BASE}/v1/ops/capture/sessions/${id}/reject`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${localStorage.getItem('arc_access_token')}`,
        },
        body: JSON.stringify({ reason }),
      });
      return res.json();
    },
  },

  /**
   * Master Assets
   */
  masters: {
    list: async (): Promise<{ ok: boolean; data: MasterAsset[] }> => {
      const res = await fetch(`${API_BASE}/v1/ops/masters`, {
        headers: {
          Authorization: `Bearer ${localStorage.getItem('arc_access_token')}`,
        },
      });
      return res.json();
    },

    get: async (id: string): Promise<{ ok: boolean; data: MasterAsset }> => {
      const res = await fetch(`${API_BASE}/v1/ops/masters/${id}`, {
        headers: {
          Authorization: `Bearer ${localStorage.getItem('arc_access_token')}`,
        },
      });
      return res.json();
    },
  },

  /**
   * QC Checkpoints
   */
  qc: {
    list: async (sessionId: string): Promise<{ ok: boolean; data: QCCheckpoint[] }> => {
      const res = await fetch(
        `${API_BASE}/v1/ops/capture/sessions/${sessionId}/qc`,
        {
          headers: {
            Authorization: `Bearer ${localStorage.getItem('arc_access_token')}`,
          },
        }
      );
      return res.json();
    },

    record: async (
      sessionId: string,
      data: {
        checkpoint_type: string;
        passed: boolean;
        notes?: string;
      }
    ): Promise<{ ok: boolean; data: QCCheckpoint }> => {
      const res = await fetch(
        `${API_BASE}/v1/ops/capture/sessions/${sessionId}/qc`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${localStorage.getItem('arc_access_token')}`,
          },
          body: JSON.stringify(data),
        }
      );
      return res.json();
    },
  },
};

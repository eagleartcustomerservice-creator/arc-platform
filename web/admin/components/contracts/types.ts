import type {
  ContractApproval,
  ContractDocument,
  ContractEvent,
  DealRoomDTO,
  DocStatus,
  SignatureEnvelope,
} from '../../../shared/lib/types';

export interface ContractMetricsSummary {
  scope: {
    deal_id: string | null;
  };
  templates: {
    total: number;
    active: number;
  };
  documents: {
    total: number;
    by_status: Record<DocStatus, number>;
  };
  approvals: {
    total: number;
    pending: number;
    approved: number;
    rejected: number;
  };
  signatures: {
    total: number;
    signed: number;
    signed_reduced: number;
    sent: number;
    viewed: number;
  };
  events: {
    last_24h: number;
  };
}

export interface ContractSnapshotResponse {
  ok: boolean;
  data: {
    room: DealRoomDTO;
    contracts: {
      documents: ContractDocument[];
      approvals: ContractApproval[];
      approvals_total: number;
      signatures: SignatureEnvelope[];
      events: ContractEvent[];
      events_total: number;
      metrics: ContractMetricsSummary;
    };
  };
}

export interface ContractMetricsResponse {
  ok: boolean;
  data: {
    metrics: ContractMetricsSummary;
  };
}

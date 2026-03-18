/**
 * Document Workflow Component
 *
 * Per-deal document list with status badges, generate/upload actions,
 * signature sending, and envelope tracking.
 */

'use client';

import { type FormEvent, useEffect, useMemo, useState } from 'react';
import { ApiError, request } from '../../lib/api-client';
import type {
  ContractApproval,
  ContractDocument,
  ContractTemplate,
  DocStatus,
  LicenseContact,
  SignatureEnvelope,
  SignatureProvider,
} from '../../../shared/lib/types';
import { DocumentStatusBadge } from './DocumentStatusBadge';
import { SignatureEnvelopeDetails } from './SignatureEnvelopeDetails';
import type { ContractSnapshotResponse } from './types';

interface DocumentWorkflowProps {
  dealId: string | null;
  autoRefresh?: boolean;
  refreshInterval?: number;
}

type TemplateListResponse = {
  ok: boolean;
  data: {
    templates: ContractTemplate[];
    total: number;
  };
};

type SignedUrlResponse = {
  ok: boolean;
  data: {
    signed_url: string;
    expires_at: string;
    disposition: 'inline' | 'attachment';
  };
};

type Notice = { tone: 'success' | 'error'; message: string } | null;
type SignerDraft = {
  name: string;
  email: string;
  role: string;
};
type SignatureDefaults = {
  provider: SignatureProvider;
  signers: SignerDraft[];
};

const API_BASE = process.env.NEXT_PUBLIC_API_URL ?? '';
const apiUrl = (path: string) => `${API_BASE}${path}`;
const resolveSignedPath = (path: string): string => {
  if (/^https?:\/\//i.test(path)) return path;
  if (!API_BASE) return path;
  if (API_BASE.endsWith('/v1') && path.startsWith('/v1/')) {
    return `${API_BASE.slice(0, -3)}${path}`;
  }
  return `${API_BASE}${path}`;
};
const signatureProviders: SignatureProvider[] = ['DOCUSIGN', 'ADOBESIGN', 'HELLOSIGN', 'OTHER'];
const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const signatureDefaultsStorageKey = 'arc.contracts.signatureDefaults.v1';

const emptySignerDraft = (): SignerDraft => ({ name: '', email: '', role: 'SIGNER' });
const sanitizeSignerDraft = (row: Partial<SignerDraft> | null | undefined): SignerDraft => ({
  name: String(row?.name ?? '').trim(),
  email: String(row?.email ?? '').trim(),
  role: String(row?.role ?? 'SIGNER').trim() || 'SIGNER',
});
const isSignatureProvider = (value: string): value is SignatureProvider =>
  signatureProviders.includes(value as SignatureProvider);

export function DocumentWorkflow({ dealId, autoRefresh = false, refreshInterval = 30000 }: DocumentWorkflowProps) {
  const [documents, setDocuments] = useState<ContractDocument[]>([]);
  const [envelopes, setEnvelopes] = useState<SignatureEnvelope[]>([]);
  const [approvals, setApprovals] = useState<ContractApproval[]>([]);
  const [templates, setTemplates] = useState<ContractTemplate[]>([]);
  const [loading, setLoading] = useState(false);
  const [loadingTemplates, setLoadingTemplates] = useState(false);
  const [notice, setNotice] = useState<Notice>(null);

  const [showGenerateForm, setShowGenerateForm] = useState(false);
  const [showUploadForm, setShowUploadForm] = useState(false);
  const [generateTemplateId, setGenerateTemplateId] = useState('');
  const [generateFormat, setGenerateFormat] = useState<'DOCX' | 'PDF'>('DOCX');
  const [uploadStorageUri, setUploadStorageUri] = useState('');
  const [uploadSha256, setUploadSha256] = useState('');
  const [uploadFormat, setUploadFormat] = useState<'DOCX' | 'PDF'>('PDF');
  const [generating, setGenerating] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [dealContacts, setDealContacts] = useState<LicenseContact[]>([]);

  const [sendComposerDocId, setSendComposerDocId] = useState<string | null>(null);
  const [sendProvider, setSendProvider] = useState<SignatureProvider>('DOCUSIGN');
  const [sendSigners, setSendSigners] = useState<SignerDraft[]>([
    emptySignerDraft(),
  ]);
  const [defaultProvider, setDefaultProvider] = useState<SignatureProvider>('DOCUSIGN');
  const [defaultSigners, setDefaultSigners] = useState<SignerDraft[]>([emptySignerDraft()]);

  const [sending, setSending] = useState<string | null>(null);
  const [requesting, setRequesting] = useState<string | null>(null);
  const [approvalComposerDocId, setApprovalComposerDocId] = useState<string | null>(null);
  const [approvalApproverId, setApprovalApproverId] = useState('');
  const [updatingStatus, setUpdatingStatus] = useState<string | null>(null);
  const [voiding, setVoiding] = useState<string | null>(null);
  const [downloading, setDownloading] = useState<string | null>(null);
  const [issuingLink, setIssuingLink] = useState<string | null>(null);
  const [expandedEnvelopeId, setExpandedEnvelopeId] = useState<string | null>(null);

  const loadSignatureDefaults = (): SignatureDefaults | null => {
    if (typeof window === 'undefined') return null;
    try {
      const raw = window.localStorage.getItem(signatureDefaultsStorageKey);
      if (!raw) return null;
      const parsed = JSON.parse(raw) as { provider?: string; signers?: Array<Partial<SignerDraft>> } | null;
      if (!parsed || typeof parsed.provider !== 'string' || !isSignatureProvider(parsed.provider)) {
        return null;
      }
      const signers = Array.isArray(parsed.signers)
        ? parsed.signers.map((row) => sanitizeSignerDraft(row)).filter((row) => row.name || row.email)
        : [];

      return {
        provider: parsed.provider,
        signers: signers.length > 0 ? signers : [emptySignerDraft()],
      };
    } catch {
      return null;
    }
  };

  const persistSignatureDefaults = (provider: SignatureProvider, signers: SignerDraft[]) => {
    if (typeof window === 'undefined') return;
    const payload: SignatureDefaults = {
      provider,
      signers: signers.map((row) => sanitizeSignerDraft(row)).filter((row) => row.name || row.email),
    };
    if (payload.signers.length === 0) {
      payload.signers = [emptySignerDraft()];
    }
    try {
      window.localStorage.setItem(signatureDefaultsStorageKey, JSON.stringify(payload));
    } catch {
      // Best-effort persistence only.
    }
  };

  const signersFromContacts = (contacts: LicenseContact[]): SignerDraft[] => {
    const rows = contacts
      .filter((contact) => Boolean(contact.email && contact.email.trim()))
      .sort((a, b) => Number(b.is_primary ?? 0) - Number(a.is_primary ?? 0))
      .map((contact) => ({
        name: contact.name?.trim() || '',
        email: contact.email?.trim() || '',
        role: contact.role?.trim() || 'SIGNER',
      }))
      .filter((row) => row.name && row.email)
      .slice(0, 6);

    return rows.length > 0 ? rows : [emptySignerDraft()];
  };

  const approvalSuggestions = useMemo(() => {
    const values = new Set<string>();
    for (const contact of dealContacts) {
      if (contact.email?.trim()) values.add(contact.email.trim());
      values.add(contact.contact_id);
    }
    return Array.from(values).slice(0, 12);
  }, [dealContacts]);

  const fetchData = async () => {
    if (!dealId) return;
    try {
      const snapshot = await request<ContractSnapshotResponse>(
        `/arc/licensing/deals/${encodeURIComponent(dealId)}/contract-snapshot?approvals_limit=500&approvals_offset=0`,
      );

      if (snapshot.ok && snapshot.data?.contracts) {
        setDocuments(snapshot.data.contracts.documents || []);
        setEnvelopes(snapshot.data.contracts.signatures || []);
        setApprovals(snapshot.data.contracts.approvals || []);
        setDealContacts(snapshot.data.room?.contacts || []);
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Failed to load document workflow';
      setNotice({ tone: 'error', message });
    } finally {
      setLoading(false);
    }
  };

  const fetchTemplates = async () => {
    if (!dealId) return;
    setLoadingTemplates(true);
    try {
      const response = await request<TemplateListResponse>('/arc/licensing/templates?active_only=true&limit=200');
      if (response.ok && response.data?.templates) {
        setTemplates(response.data.templates);
        if (!generateTemplateId && response.data.templates.length > 0) {
          setGenerateTemplateId(response.data.templates[0].template_id);
        }
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Failed to load templates';
      setNotice({ tone: 'error', message });
    } finally {
      setLoadingTemplates(false);
    }
  };

  useEffect(() => {
    const defaults = loadSignatureDefaults();
    if (!defaults) return;
    setDefaultProvider(defaults.provider);
    setDefaultSigners(defaults.signers);
    setSendProvider(defaults.provider);
    setSendSigners(defaults.signers);
  }, []);

  useEffect(() => {
    if (dealId) {
      setLoading(true);
      setNotice(null);
      fetchData();
      fetchTemplates();
      if (autoRefresh) {
        const interval = setInterval(fetchData, refreshInterval);
        return () => clearInterval(interval);
      }
    } else {
      setDocuments([]);
      setEnvelopes([]);
      setApprovals([]);
      setTemplates([]);
      setDealContacts([]);
      setGenerateTemplateId('');
      setShowGenerateForm(false);
      setShowUploadForm(false);
      setSendComposerDocId(null);
      setApprovalComposerDocId(null);
      setApprovalApproverId('');
      setSendProvider(defaultProvider);
      setSendSigners(defaultSigners);
      setExpandedEnvelopeId(null);
      setNotice(null);
    }
  }, [dealId, autoRefresh, refreshInterval, defaultProvider, defaultSigners]);

  const openSendComposer = (docId: string) => {
    setSendComposerDocId((current) => {
      if (current === docId) return null;

      const hasStoredDefaults = defaultSigners.some((row) => row.name || row.email);
      const nextSigners = hasStoredDefaults ? defaultSigners : signersFromContacts(dealContacts);
      setSendProvider(defaultProvider);
      setSendSigners(nextSigners.length > 0 ? nextSigners : [emptySignerDraft()]);
      setApprovalComposerDocId(null);
      setApprovalApproverId('');
      return docId;
    });
  };

  const openApprovalComposer = (docId: string) => {
    setApprovalComposerDocId((current) => {
      if (current === docId) return null;
      setSendComposerDocId(null);
      setApprovalApproverId('');
      return docId;
    });
  };

  const handleSendSignerChange = (index: number, key: keyof SignerDraft, value: string) => {
    setSendSigners((current) => current.map((row, idx) => (idx === index ? { ...row, [key]: value } : row)));
  };

  const addSignerDraft = () => {
    setSendSigners((current) => [...current, emptySignerDraft()]);
  };

  const removeSignerDraft = (index: number) => {
    setSendSigners((current) => {
      if (current.length <= 1) return current;
      return current.filter((_, idx) => idx !== index);
    });
  };

  const resetSignersFromContacts = () => {
    setSendSigners(signersFromContacts(dealContacts));
  };

  const handleSendForSignature = async (event: FormEvent<HTMLFormElement>, docId: string) => {
    event.preventDefault();
    if (!dealId) return;

    const trimmed = sendSigners.map((row) => ({
      name: row.name.trim(),
      email: row.email.trim(),
      role: row.role.trim() || 'SIGNER',
    })).filter((row) => row.name || row.email);

    if (trimmed.length === 0) {
      setNotice({ tone: 'error', message: 'Add at least one signer before sending.' });
      return;
    }

    const invalid = trimmed.find((row) => !row.name || !row.email || !emailPattern.test(row.email));
    if (invalid) {
      setNotice({ tone: 'error', message: 'Each signer requires a valid name and email.' });
      return;
    }

    setSending(docId);
    try {
      await request<{ ok: boolean }>(`/arc/licensing/deals/${encodeURIComponent(dealId)}/signatures/send`, {
        method: 'POST',
        body: {
          doc_id: docId,
          provider: sendProvider,
          signers_json: JSON.stringify(trimmed),
        },
      });
      persistSignatureDefaults(sendProvider, trimmed);
      setDefaultProvider(sendProvider);
      setDefaultSigners(trimmed);
      setNotice({ tone: 'success', message: 'Signature envelope sent.' });
      setSendComposerDocId(null);
      fetchData();
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Failed to send for signature';
      setNotice({ tone: 'error', message });
    } finally {
      setSending(null);
    }
  };

  const handleRequestApproval = async (docId: string, approverInput: string) => {
    if (!dealId) return;
    const approver = approverInput.trim();
    if (!approver) {
      setNotice({ tone: 'error', message: 'Approver user ID is required.' });
      return;
    }
    setRequesting(docId);
    try {
      await request<{ ok: boolean }>(`/arc/licensing/deals/${encodeURIComponent(dealId)}/approvals`, {
        method: 'POST',
        body: { doc_id: docId, approver_user_id: approver.trim() },
      });
      setNotice({ tone: 'success', message: `Approval requested from ${approver.trim()}.` });
      setApprovalComposerDocId(null);
      setApprovalApproverId('');
      fetchData();
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Failed to request approval';
      setNotice({ tone: 'error', message });
    } finally {
      setRequesting(null);
    }
  };

  const handleGenerateDocument = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!dealId) return;
    if (!generateTemplateId) {
      setNotice({ tone: 'error', message: 'Select a template first.' });
      return;
    }

    setGenerating(true);
    try {
      await request<{ ok: boolean }>(`/arc/licensing/deals/${encodeURIComponent(dealId)}/documents/generate`, {
        method: 'POST',
        body: {
          template_id: generateTemplateId,
          output_format: generateFormat,
        },
      });

      setNotice({ tone: 'success', message: 'Document generated from template.' });
      setShowGenerateForm(false);
      await fetchData();
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Failed to generate document';
      setNotice({ tone: 'error', message });
    } finally {
      setGenerating(false);
    }
  };

  const handleUploadDocument = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!dealId) return;
    if (!uploadStorageUri.trim() || !uploadSha256.trim()) {
      setNotice({ tone: 'error', message: 'Storage URI and SHA256 are required.' });
      return;
    }

    setUploading(true);
    try {
      await request<{ ok: boolean }>(`/arc/licensing/deals/${encodeURIComponent(dealId)}/documents/upload`, {
        method: 'POST',
        body: {
          storage_uri: uploadStorageUri.trim(),
          sha256: uploadSha256.trim(),
          doc_format: uploadFormat,
        },
      });

      setNotice({ tone: 'success', message: 'Document uploaded to deal workflow.' });
      setUploadStorageUri('');
      setUploadSha256('');
      setUploadFormat('PDF');
      setShowUploadForm(false);
      await fetchData();
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Failed to upload document';
      setNotice({ tone: 'error', message });
    } finally {
      setUploading(false);
    }
  };

  const handleUpdateStatus = async (docId: string, status: Exclude<DocStatus, 'SENT_FOR_SIGNATURE' | 'SIGNED'>) => {
    const key = `${docId}:${status}`;
    setUpdatingStatus(key);
    try {
      await request<{ ok: boolean }>(`/arc/licensing/documents/${encodeURIComponent(docId)}/status`, {
        method: 'PATCH',
        body: { status },
      });
      setNotice({ tone: 'success', message: `Document moved to ${status}.` });
      await fetchData();
    } catch (err) {
      const message = err instanceof Error ? err.message : `Failed to update status to ${status}`;
      setNotice({ tone: 'error', message });
    } finally {
      setUpdatingStatus(null);
    }
  };

  const handleVoidDocument = async (docId: string) => {
    const reason = window.prompt('Void reason (optional)') || undefined;
    setVoiding(docId);
    try {
      await request<{ ok: boolean }>(`/arc/licensing/documents/${encodeURIComponent(docId)}/void`, {
        method: 'POST',
        body: reason ? { reason } : {},
      });
      setNotice({ tone: 'success', message: 'Document voided.' });
      await fetchData();
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Failed to void document';
      setNotice({ tone: 'error', message });
    } finally {
      setVoiding(null);
    }
  };

  const handleDownload = (docId: string) => {
    setDownloading(docId);
    try {
      window.open(
        apiUrl(`/arc/licensing/documents/${encodeURIComponent(docId)}/download`),
        '_blank',
        'noopener,noreferrer',
      );
    } finally {
      setDownloading(null);
    }
  };

  const handleCopySignedUrl = async (docId: string) => {
    setIssuingLink(docId);
    try {
      const response = await request<SignedUrlResponse>(
        `/arc/licensing/documents/${encodeURIComponent(docId)}/signed-url`,
        {
          method: 'POST',
          body: { expires_in_seconds: 3600, disposition: 'inline' },
        },
      );

      const signedPath = response.data?.signed_url;
      if (!signedPath) {
        throw new Error('Signed URL response missing url');
      }
      const absoluteSignedUrl = resolveSignedPath(signedPath);

      if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(absoluteSignedUrl);
      } else {
        window.prompt('Copy signed URL', absoluteSignedUrl);
      }

      setNotice({ tone: 'success', message: 'Signed URL copied to clipboard.' });
    } catch (err) {
      const message = err instanceof ApiError || err instanceof Error
        ? err.message
        : 'Failed to issue signed URL';
      setNotice({ tone: 'error', message });
    } finally {
      setIssuingLink(null);
    }
  };

  if (!dealId) {
    return (
      <div className="bg-arc-bg-2 rounded-[var(--arc-radius-small)] border border-arc-border-1 p-12 text-center">
        <div className="text-5xl mb-4">📄</div>
        <p className="text-arc-text-2 text-lg">Select a deal to manage documents</p>
        <p className="text-arc-text-3 text-sm mt-2">Documents are scoped to individual deals</p>
      </div>
    );
  }

  if (loading) {
    return (
      <div className="bg-arc-bg-2 rounded-[var(--arc-radius-small)] border border-arc-border-1 p-8 animate-pulse">
        <div className="h-4 bg-arc-bg-3 rounded w-1/3 mb-4" />
        {[...Array(2)].map((_, i) => (
          <div key={i} className="h-16 bg-arc-bg-3 rounded mb-2" />
        ))}
      </div>
    );
  }

  const getEnvelopeForDoc = (docId: string) =>
    envelopes.find((e) => e.doc_id === docId);
  const getApprovalsForDoc = (docId: string) =>
    approvals.filter((a) => a.doc_id === docId);

  return (
    <div className="bg-arc-bg-2 rounded-[var(--arc-radius-small)] border border-arc-border-1">
      <div className="px-6 py-4 border-b border-arc-border-1 space-y-4">
        <div className="flex justify-between items-center">
          <div>
            <h2 className="text-xl font-semibold text-arc-text-1">Documents & Signatures</h2>
            <p className="text-sm text-arc-text-2 mt-1">Contract documents for this deal</p>
          </div>
          <span className="px-3 py-1 bg-arc-info-dim text-arc-info text-sm font-semibold rounded-[var(--arc-radius-pill)]">
            {documents.length} docs
          </span>
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            onClick={() => {
              setShowGenerateForm((current) => !current);
              setShowUploadForm(false);
            }}
            className="px-3 py-1.5 bg-arc-gold-1 hover:bg-arc-gold-1/90 text-arc-black text-xs font-semibold rounded-[var(--arc-radius-button)] duration-[var(--arc-transition-fast)]"
          >
            {showGenerateForm ? 'Close Generate' : 'Generate Document'}
          </button>
          <button
            onClick={() => {
              setShowUploadForm((current) => !current);
              setShowGenerateForm(false);
            }}
            className="px-3 py-1.5 bg-arc-info hover:bg-arc-info/90 text-white text-xs font-semibold rounded-[var(--arc-radius-button)] duration-[var(--arc-transition-fast)]"
          >
            {showUploadForm ? 'Close Upload' : 'Upload Document'}
          </button>
        </div>

        {notice ? (
          <div
            className={`rounded-[var(--arc-radius-small)] border px-3 py-2 text-sm ${
              notice.tone === 'success'
                ? 'border-arc-success bg-arc-success-dim text-arc-success'
                : 'border-arc-danger bg-arc-danger-dim text-arc-danger'
            }`}
          >
            {notice.message}
          </div>
        ) : null}

        {showGenerateForm ? (
          <form onSubmit={handleGenerateDocument} className="bg-arc-bg-3 border border-arc-border-1 rounded-[var(--arc-radius-small)] p-4 space-y-3">
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              <div className="md:col-span-2">
                <label className="block text-xs text-arc-text-3 mb-1">Active Template</label>
                <select
                  value={generateTemplateId}
                  onChange={(e) => setGenerateTemplateId(e.target.value)}
                  className="w-full px-3 py-2 bg-arc-bg-2 border border-arc-border-1 text-arc-text-1 rounded-[var(--arc-radius-small)] text-sm"
                  disabled={loadingTemplates || templates.length === 0}
                >
                  {templates.length === 0 ? (
                    <option value="">
                      {loadingTemplates ? 'Loading templates...' : 'No active templates found'}
                    </option>
                  ) : (
                    templates.map((template) => (
                      <option key={template.template_id} value={template.template_id}>
                        {template.name} v{template.version}
                      </option>
                    ))
                  )}
                </select>
              </div>
              <div>
                <label className="block text-xs text-arc-text-3 mb-1">Output Format</label>
                <select
                  value={generateFormat}
                  onChange={(e) => setGenerateFormat(e.target.value as 'DOCX' | 'PDF')}
                  className="w-full px-3 py-2 bg-arc-bg-2 border border-arc-border-1 text-arc-text-1 rounded-[var(--arc-radius-small)] text-sm"
                >
                  <option value="DOCX">DOCX</option>
                  <option value="PDF">PDF</option>
                </select>
              </div>
            </div>
            <button
              type="submit"
              disabled={generating || !generateTemplateId}
              className="px-3 py-1.5 bg-arc-gold-1 hover:bg-arc-gold-1/90 text-arc-black text-xs font-semibold rounded-[var(--arc-radius-button)] disabled:opacity-50"
            >
              {generating ? 'Generating...' : 'Generate'}
            </button>
          </form>
        ) : null}

        {showUploadForm ? (
          <form onSubmit={handleUploadDocument} className="bg-arc-bg-3 border border-arc-border-1 rounded-[var(--arc-radius-small)] p-4 space-y-3">
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              <div className="md:col-span-2">
                <label className="block text-xs text-arc-text-3 mb-1">Storage URI</label>
                <input
                  value={uploadStorageUri}
                  onChange={(e) => setUploadStorageUri(e.target.value)}
                  placeholder="contracts/deal-123/contract-v2.pdf"
                  className="w-full px-3 py-2 bg-arc-bg-2 border border-arc-border-1 text-arc-text-1 rounded-[var(--arc-radius-small)] text-sm font-mono"
                />
              </div>
              <div>
                <label className="block text-xs text-arc-text-3 mb-1">Format</label>
                <select
                  value={uploadFormat}
                  onChange={(e) => setUploadFormat(e.target.value as 'DOCX' | 'PDF')}
                  className="w-full px-3 py-2 bg-arc-bg-2 border border-arc-border-1 text-arc-text-1 rounded-[var(--arc-radius-small)] text-sm"
                >
                  <option value="PDF">PDF</option>
                  <option value="DOCX">DOCX</option>
                </select>
              </div>
            </div>
            <div>
              <label className="block text-xs text-arc-text-3 mb-1">SHA256</label>
              <input
                value={uploadSha256}
                onChange={(e) => setUploadSha256(e.target.value)}
                placeholder="hex sha256 hash"
                className="w-full px-3 py-2 bg-arc-bg-2 border border-arc-border-1 text-arc-text-1 rounded-[var(--arc-radius-small)] text-sm font-mono"
              />
            </div>
            <button
              type="submit"
              disabled={uploading}
              className="px-3 py-1.5 bg-arc-info hover:bg-arc-info/90 text-white text-xs font-semibold rounded-[var(--arc-radius-button)] disabled:opacity-50"
            >
              {uploading ? 'Uploading...' : 'Upload'}
            </button>
          </form>
        ) : null}
      </div>

      {documents.length === 0 ? (
        <div className="text-center py-12">
          <div className="text-5xl mb-4">📂</div>
          <p className="text-arc-text-2">No documents yet</p>
          <p className="text-arc-text-3 text-sm mt-2">Generate from a template or upload a document</p>
        </div>
      ) : (
        <div className="divide-y divide-arc-border-1">
          {documents.map((doc) => {
            const envelope = getEnvelopeForDoc(doc.doc_id);
            const docApprovals = getApprovalsForDoc(doc.doc_id);
            const pendingApprovals = docApprovals.filter((a) => a.status === 'PENDING').length;
            return (
              <div key={doc.doc_id} className="px-6 py-4 hover:bg-arc-bg-3 duration-[var(--arc-transition-fast)]">
                <div className="flex justify-between items-start">
                  <div>
                    <div className="flex items-center gap-2">
                      <DocumentStatusBadge status={doc.status} />
                      <span className="text-sm font-medium text-arc-text-1">{doc.doc_format}</span>
                      {doc.template_id && (
                        <span className="text-xs text-arc-text-3">from template</span>
                      )}
                    </div>
                    <div className="text-xs text-arc-text-3 mt-1 font-mono">{doc.doc_id}</div>
                    <div className="text-xs text-arc-text-3 mt-0.5">
                      Created {new Date(doc.created_at).toLocaleString()}
                      {doc.created_by && ` by ${doc.created_by}`}
                    </div>
                    {docApprovals.length > 0 && (
                      <div className="mt-2 flex flex-wrap gap-2">
                        {docApprovals.map((approval) => (
                          <span key={approval.approval_id} className="inline-flex items-center gap-1">
                            <DocumentStatusBadge status={approval.status} />
                            <span className="text-xs text-arc-text-3">{approval.approver_user_id}</span>
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      onClick={() => handleDownload(doc.doc_id)}
                      disabled={downloading === doc.doc_id}
                      className="px-3 py-1.5 bg-arc-bg-1 hover:bg-arc-bg-2 text-arc-text-1 text-xs font-semibold rounded-[var(--arc-radius-button)] border border-arc-border-1 duration-[var(--arc-transition-fast)] disabled:opacity-50"
                    >
                      {downloading === doc.doc_id ? 'Opening...' : 'Download'}
                    </button>
                    <button
                      onClick={() => handleCopySignedUrl(doc.doc_id)}
                      disabled={issuingLink === doc.doc_id}
                      className="px-3 py-1.5 bg-arc-bg-1 hover:bg-arc-bg-2 text-arc-text-1 text-xs font-semibold rounded-[var(--arc-radius-button)] border border-arc-border-1 duration-[var(--arc-transition-fast)] disabled:opacity-50"
                    >
                      {issuingLink === doc.doc_id ? 'Issuing...' : 'Copy Link'}
                    </button>
                    {(doc.status === 'DRAFT' || doc.status === 'IN_REVIEW') && (
                      <button
                        onClick={() => openApprovalComposer(doc.doc_id)}
                        disabled={requesting === doc.doc_id}
                        className="px-3 py-1.5 bg-arc-info hover:bg-arc-info/90 text-white text-xs font-semibold rounded-[var(--arc-radius-button)] duration-[var(--arc-transition-fast)] disabled:opacity-50"
                      >
                        {requesting === doc.doc_id
                          ? 'Requesting...'
                          : (approvalComposerDocId === doc.doc_id ? 'Close Approval Request' : 'Request Approval')}
                      </button>
                    )}
                    {doc.status === 'APPROVED' && !envelope && (
                      <button
                        onClick={() => openSendComposer(doc.doc_id)}
                        disabled={sending === doc.doc_id}
                        className="px-3 py-1.5 bg-arc-gold-1 hover:bg-arc-gold-1/90 text-arc-black text-xs font-semibold rounded-[var(--arc-radius-button)] duration-[var(--arc-transition-fast)] disabled:opacity-50"
                      >
                        {sendComposerDocId === doc.doc_id ? 'Close Send' : 'Send for Signature'}
                      </button>
                    )}
                    {doc.status === 'DRAFT' && (
                      <button
                        onClick={() => handleUpdateStatus(doc.doc_id, 'IN_REVIEW')}
                        disabled={updatingStatus === `${doc.doc_id}:IN_REVIEW`}
                        className="px-3 py-1.5 bg-arc-bg-1 hover:bg-arc-bg-2 text-arc-text-1 text-xs font-semibold rounded-[var(--arc-radius-button)] border border-arc-border-1 duration-[var(--arc-transition-fast)] disabled:opacity-50"
                      >
                        {updatingStatus === `${doc.doc_id}:IN_REVIEW` ? 'Updating...' : 'Mark In Review'}
                      </button>
                    )}
                    {doc.status === 'IN_REVIEW' && (
                      <>
                        <button
                          onClick={() => handleUpdateStatus(doc.doc_id, 'DRAFT')}
                          disabled={updatingStatus === `${doc.doc_id}:DRAFT`}
                          className="px-3 py-1.5 bg-arc-bg-1 hover:bg-arc-bg-2 text-arc-text-1 text-xs font-semibold rounded-[var(--arc-radius-button)] border border-arc-border-1 duration-[var(--arc-transition-fast)] disabled:opacity-50"
                        >
                          {updatingStatus === `${doc.doc_id}:DRAFT` ? 'Updating...' : 'Move To Draft'}
                        </button>
                        <button
                          onClick={() => handleUpdateStatus(doc.doc_id, 'APPROVED')}
                          disabled={updatingStatus === `${doc.doc_id}:APPROVED`}
                          className="px-3 py-1.5 bg-arc-success hover:bg-arc-success/90 text-white text-xs font-semibold rounded-[var(--arc-radius-button)] duration-[var(--arc-transition-fast)] disabled:opacity-50"
                        >
                          {updatingStatus === `${doc.doc_id}:APPROVED` ? 'Approving...' : 'Mark Approved'}
                        </button>
                      </>
                    )}
                    {doc.status === 'APPROVED' && (
                      <button
                        onClick={() => handleUpdateStatus(doc.doc_id, 'IN_REVIEW')}
                        disabled={updatingStatus === `${doc.doc_id}:IN_REVIEW`}
                        className="px-3 py-1.5 bg-arc-bg-1 hover:bg-arc-bg-2 text-arc-text-1 text-xs font-semibold rounded-[var(--arc-radius-button)] border border-arc-border-1 duration-[var(--arc-transition-fast)] disabled:opacity-50"
                      >
                        {updatingStatus === `${doc.doc_id}:IN_REVIEW` ? 'Updating...' : 'Back To Review'}
                      </button>
                    )}
                    {doc.status !== 'VOID' && doc.status !== 'SIGNED' && (
                      <button
                        onClick={() => handleVoidDocument(doc.doc_id)}
                        disabled={voiding === doc.doc_id}
                        className="px-3 py-1.5 bg-arc-danger hover:bg-arc-danger/90 text-white text-xs font-semibold rounded-[var(--arc-radius-button)] duration-[var(--arc-transition-fast)] disabled:opacity-50"
                      >
                        {voiding === doc.doc_id ? 'Voiding...' : 'Void'}
                      </button>
                    )}
                    {pendingApprovals > 0 && (
                      <span className="px-2 py-0.5 bg-arc-warning-dim text-arc-warning text-xs font-semibold rounded-[var(--arc-radius-pill)]">
                        {pendingApprovals} pending
                      </span>
                    )}
                  </div>
                </div>

                {(doc.status === 'DRAFT' || doc.status === 'IN_REVIEW') && approvalComposerDocId === doc.doc_id ? (
                  <form
                    onSubmit={(event) => {
                      event.preventDefault();
                      handleRequestApproval(doc.doc_id, approvalApproverId);
                    }}
                    className="mt-3 bg-arc-bg-3 rounded-[var(--arc-radius-small)] p-3 border border-arc-border-1 space-y-3"
                  >
                    <div>
                      <label className="block text-xs text-arc-text-3 mb-1">Approver User ID</label>
                      <input
                        value={approvalApproverId}
                        onChange={(event) => setApprovalApproverId(event.target.value)}
                        list={`approval-suggestions-${doc.doc_id}`}
                        placeholder="legal.reviewer@org.com or user_123"
                        className="w-full px-3 py-2 bg-arc-bg-2 border border-arc-border-1 text-arc-text-1 rounded-[var(--arc-radius-small)] text-sm"
                      />
                      <datalist id={`approval-suggestions-${doc.doc_id}`}>
                        {approvalSuggestions.map((value) => (
                          <option key={`${doc.doc_id}-${value}`} value={value} />
                        ))}
                      </datalist>
                    </div>
                    {approvalSuggestions.length > 0 ? (
                      <div className="flex flex-wrap items-center gap-2">
                        {approvalSuggestions.slice(0, 6).map((value) => (
                          <button
                            key={`${doc.doc_id}-chip-${value}`}
                            type="button"
                            onClick={() => setApprovalApproverId(value)}
                            className="px-2.5 py-1 text-xs rounded-[var(--arc-radius-button)] border border-arc-border-1 bg-arc-bg-2 hover:bg-arc-bg-1 text-arc-text-2"
                          >
                            {value}
                          </button>
                        ))}
                      </div>
                    ) : null}
                    <div className="flex items-center gap-2">
                      <button
                        type="submit"
                        disabled={requesting === doc.doc_id}
                        className="px-3 py-1.5 bg-arc-info hover:bg-arc-info/90 text-white text-xs font-semibold rounded-[var(--arc-radius-button)] disabled:opacity-50"
                      >
                        {requesting === doc.doc_id ? 'Requesting...' : 'Submit Approval Request'}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setApprovalComposerDocId(null);
                          setApprovalApproverId('');
                        }}
                        className="px-3 py-1.5 bg-arc-bg-2 hover:bg-arc-bg-1 text-arc-text-1 text-xs font-semibold rounded-[var(--arc-radius-button)] border border-arc-border-1"
                      >
                        Cancel
                      </button>
                    </div>
                  </form>
                ) : null}

                {doc.status === 'APPROVED' && !envelope && sendComposerDocId === doc.doc_id ? (
                  <form
                    onSubmit={(event) => handleSendForSignature(event, doc.doc_id)}
                    className="mt-3 bg-arc-bg-3 rounded-[var(--arc-radius-small)] p-3 border border-arc-border-1 space-y-3"
                  >
                    <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
                      <div>
                        <label className="block text-xs text-arc-text-3 mb-1">Provider</label>
                        <select
                          value={sendProvider}
                          onChange={(event) => setSendProvider(event.target.value as SignatureProvider)}
                          className="w-full px-3 py-2 bg-arc-bg-2 border border-arc-border-1 text-arc-text-1 rounded-[var(--arc-radius-small)] text-sm"
                        >
                          {signatureProviders.map((provider) => (
                            <option key={provider} value={provider}>
                              {provider}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div className="md:col-span-3">
                        <div className="flex items-center justify-between gap-2 mb-1">
                          <label className="block text-xs text-arc-text-3">Signers</label>
                          <span className="text-[11px] text-arc-text-3">
                            {dealContacts.filter((contact) => contact.email).length} deal contacts with email
                          </span>
                        </div>
                        <div className="space-y-2">
                          {sendSigners.map((signer, index) => (
                            <div key={`${doc.doc_id}-signer-${index}`} className="grid grid-cols-1 md:grid-cols-12 gap-2">
                              <input
                                value={signer.name}
                                onChange={(event) => handleSendSignerChange(index, 'name', event.target.value)}
                                placeholder="Signer name"
                                className="md:col-span-4 px-3 py-2 bg-arc-bg-2 border border-arc-border-1 text-arc-text-1 rounded-[var(--arc-radius-small)] text-sm"
                              />
                              <input
                                value={signer.email}
                                onChange={(event) => handleSendSignerChange(index, 'email', event.target.value)}
                                placeholder="Signer email"
                                className="md:col-span-5 px-3 py-2 bg-arc-bg-2 border border-arc-border-1 text-arc-text-1 rounded-[var(--arc-radius-small)] text-sm"
                              />
                              <input
                                value={signer.role}
                                onChange={(event) => handleSendSignerChange(index, 'role', event.target.value)}
                                placeholder="Role"
                                className="md:col-span-2 px-3 py-2 bg-arc-bg-2 border border-arc-border-1 text-arc-text-1 rounded-[var(--arc-radius-small)] text-sm"
                              />
                              <button
                                type="button"
                                onClick={() => removeSignerDraft(index)}
                                disabled={sendSigners.length <= 1}
                                className="md:col-span-1 px-2 py-2 bg-arc-bg-2 hover:bg-arc-bg-1 text-arc-text-1 text-xs font-semibold rounded-[var(--arc-radius-button)] border border-arc-border-1 disabled:opacity-50"
                              >
                                Remove
                              </button>
                            </div>
                          ))}
                        </div>
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={addSignerDraft}
                        className="px-3 py-1.5 bg-arc-bg-2 hover:bg-arc-bg-1 text-arc-text-1 text-xs font-semibold rounded-[var(--arc-radius-button)] border border-arc-border-1"
                      >
                        Add Signer
                      </button>
                      <button
                        type="button"
                        onClick={resetSignersFromContacts}
                        className="px-3 py-1.5 bg-arc-bg-2 hover:bg-arc-bg-1 text-arc-text-1 text-xs font-semibold rounded-[var(--arc-radius-button)] border border-arc-border-1"
                      >
                        Use Deal Contacts
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setSendProvider(defaultProvider);
                          setSendSigners(defaultSigners);
                        }}
                        className="px-3 py-1.5 bg-arc-bg-2 hover:bg-arc-bg-1 text-arc-text-1 text-xs font-semibold rounded-[var(--arc-radius-button)] border border-arc-border-1"
                      >
                        Use Saved Defaults
                      </button>
                      <button
                        type="submit"
                        disabled={sending === doc.doc_id}
                        className="px-3 py-1.5 bg-arc-gold-1 hover:bg-arc-gold-1/90 text-arc-black text-xs font-semibold rounded-[var(--arc-radius-button)] disabled:opacity-50"
                      >
                        {sending === doc.doc_id ? 'Sending...' : 'Send Envelope'}
                      </button>
                      <button
                        type="button"
                        onClick={() => setSendComposerDocId(null)}
                        className="px-3 py-1.5 bg-arc-bg-2 hover:bg-arc-bg-1 text-arc-text-1 text-xs font-semibold rounded-[var(--arc-radius-button)] border border-arc-border-1"
                      >
                        Cancel
                      </button>
                    </div>
                  </form>
                ) : null}

                {/* Signature Envelope */}
                {envelope && (
                  <div className="mt-3 bg-arc-bg-3 rounded-[var(--arc-radius-small)] p-3 border border-arc-border-1">
                    <div className="flex items-center gap-3">
                      <span className="text-sm">✍️</span>
                      <DocumentStatusBadge status={envelope.status} />
                      <span className="text-xs text-arc-text-3">{envelope.provider}</span>
                      {envelope.signed_at && (
                        <span className="text-xs text-arc-success font-semibold">
                          Signed {new Date(envelope.signed_at).toLocaleDateString()}
                        </span>
                      )}
                      <button
                        onClick={() => setExpandedEnvelopeId((current) => current === envelope.envelope_id ? null : envelope.envelope_id)}
                        className="px-2 py-1 text-[11px] font-semibold rounded-[var(--arc-radius-button)] border border-arc-border-1 bg-arc-bg-2 hover:bg-arc-bg-1 text-arc-text-1 ml-auto"
                      >
                        {expandedEnvelopeId === envelope.envelope_id ? 'Hide Details' : 'Details'}
                      </button>
                      {envelope.status === 'SIGNED' || envelope.status === 'SIGNED_REDUCED' ? (
                        <span className="px-2 py-0.5 bg-arc-success-dim text-arc-success text-xs font-bold rounded-[var(--arc-radius-pill)]">
                          Rights Granted
                        </span>
                      ) : null}
                    </div>
                    {expandedEnvelopeId === envelope.envelope_id ? (
                      <SignatureEnvelopeDetails
                        envelope={envelope}
                        onReplayCompleted={() => {
                          setNotice({ tone: 'success', message: 'Reducer replay completed.' });
                          fetchData();
                        }}
                      />
                    ) : null}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

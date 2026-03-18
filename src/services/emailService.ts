/**
 * Email Notification Service (conditional loader)
 *
 * If EMAIL_ENABLED=true and SENDGRID_API_KEY (or SMTP_HOST) is set,
 * exports the real EmailServiceImpl.  Otherwise exports a safe stub
 * that logs instead of sending, keeping the server bootable without
 * email credentials.
 *
 * Pattern follows src/services/stripe.ts
 */

const EMAIL_DISABLED_RESULT = {
  ok: false as const,
  error: 'EMAIL_DISABLED' as const,
  reason: 'Email notifications are not configured. Set EMAIL_ENABLED=true and provide SENDGRID_API_KEY to enable.',
};

// ── Email Templates ───────────────────────────────────────────────────────────
export const EMAIL_TEMPLATES = {
  // Order lifecycle
  ORDER_CONFIRMED: 'order_confirmed',
  ORDER_SHIPPED: 'order_shipped',
  ORDER_DELIVERED: 'order_delivered',
  ORDER_CANCELLED: 'order_cancelled',
  ORDER_REFUNDED: 'order_refunded',

  // Artist notifications
  ARTWORK_CERTIFIED: 'artwork_certified',
  EDITION_SOLD: 'edition_sold',
  PAYOUT_COMPLETED: 'payout_completed',
  PAYOUT_FAILED: 'payout_failed',

  // Lab notifications
  QC_PASSED: 'qc_passed',
  QC_FAILED: 'qc_failed',
  PRINT_JOB_ASSIGNED: 'print_job_assigned',

  // Token events
  TOKEN_MINTED: 'token_minted',
  TOKEN_TRANSFERRED: 'token_transferred',

  // Account
  WELCOME: 'welcome',
  PASSWORD_RESET: 'password_reset',
  PASSWORD_CHANGED: 'password_changed',
  LOGIN_ALERT: 'login_alert',

  // Custom (admin-composed)
  CUSTOM: 'custom',

  // Billing
  INVOICE_READY: 'invoice_ready',
  PAYMENT_RECEIPT: 'payment_receipt',
  PAYMENT_FAILED: 'payment_failed',
  DUE_SOON_7D: 'due_soon_7d',
  DUE_SOON_3D: 'due_soon_3d',
  DUE_SOON_1D: 'due_soon_1d',
  OVERDUE_1D: 'overdue_1d',
  OVERDUE_7D: 'overdue_7d',
  FINAL_NOTICE: 'final_notice',
  INVOICE_VOIDED: 'invoice_voided',

  // ── Estimates ──
  ESTIMATE_READY: 'estimate_ready',
  ESTIMATE_ACCEPTED: 'estimate_accepted',
  ESTIMATE_DECLINED: 'estimate_declined',
  ESTIMATE_EXPIRED: 'estimate_expired',
  ESTIMATE_FOLLOWUP: 'estimate_followup',

  // ── Credit Notes ──
  CREDIT_NOTE_ISSUED: 'credit_note_issued',

  // ── Recurring ──
  RECURRING_INVOICE_GENERATED: 'recurring_invoice_generated',
  RECURRING_SCHEDULE_COMPLETED: 'recurring_schedule_completed',

  // ── Expenses ──
  EXPENSE_SUBMITTED: 'expense_submitted',
  EXPENSE_APPROVED: 'expense_approved',
  EXPENSE_REJECTED: 'expense_rejected',
} as const;

export type EmailTemplate = (typeof EMAIL_TEMPLATES)[keyof typeof EMAIL_TEMPLATES];

export interface QueueEmailParams {
  to: string;
  toName?: string;
  subject: string;
  template: EmailTemplate;
  data?: Record<string, any>;
  eventType?: string;
  eventId?: string;
  personId?: string;
  entityType?: string;
  entityId?: string;
  idempotencyKey?: string;
}

export interface EmailServiceInterface {
  isEnabled(): boolean;
  queue(params: QueueEmailParams): string | null;
  processQueue(batchSize?: number): Promise<{ sent: number; failed: number; skipped: number }>;
  getStats(days?: number): any;
  getEmailStatus(emailId: string): any;
  cancelEmail(emailId: string): boolean;
  getPreferences(personId: string): any[];
  updatePreference(personId: string, eventType: string, enabled: boolean): void;
}

// ── Stub (no-op when email is disabled) ───────────────────────────────────────
class EmailServiceStub implements EmailServiceInterface {
  private logger: any;

  constructor(_db?: any, logger?: any) {
    this.logger = logger || console;
  }

  isEnabled(): boolean {
    return false;
  }

  queue(params: QueueEmailParams): string | null {
    this.logger.info?.({ to: params.to, template: params.template }, 'Email queued (stub — not sending)');
    return null;
  }

  async processQueue(): Promise<{ sent: number; failed: number; skipped: number }> {
    return { sent: 0, failed: 0, skipped: 0 };
  }

  getStats(): any {
    return { ...EMAIL_DISABLED_RESULT };
  }
  getEmailStatus(): any {
    return null;
  }
  cancelEmail(): boolean {
    return false;
  }
  getPreferences(): any[] {
    return [];
  }
  updatePreference(): void {}
}

// ── Conditional loader ────────────────────────────────────────────────────────
let EmailService: new (db: any, logger?: any) => EmailServiceInterface = EmailServiceStub;

if (process.env.EMAIL_ENABLED === 'true' && (process.env.SENDGRID_API_KEY || process.env.SMTP_HOST)) {
  try {
    const mod = await import('./emailService-impl.js');
    EmailService = mod.EmailServiceImpl;
  } catch (err: any) {
    console.warn(`Email enabled but emailService-impl failed to load: ${err.message}`);
  }
}

export { EmailService };
export default EmailService;

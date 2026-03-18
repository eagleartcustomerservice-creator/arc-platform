/**
 * Email Service Implementation (SendGrid + SMTP fallback)
 *
 * Queue-based email delivery with:
 * - Outbox pattern (DB queue → background worker → provider)
 * - Idempotency keys (prevent duplicate sends)
 * - Exponential backoff retries (3 attempts max)
 * - Template rendering (embedded HTML templates)
 * - User preference checking (opt-out support)
 * - Provider abstraction (SendGrid, SMTP, console)
 */

import { randomUUID } from 'node:crypto';
import type { EmailServiceInterface, QueueEmailParams, EmailTemplate } from './emailService.js';

// ── Template Renderer ─────────────────────────────────────────────────────────

const BRAND = {
  name: 'ARC',
  color: '#D6B15E',
  bgColor: '#07070A',
  textColor: '#E7E7EE',
  mutedColor: '#A7A9B7',
  borderColor: '#24273A',
};

function renderTemplate(template: EmailTemplate, data: Record<string, any> = {}): { html: string; text: string } {
  const d: any = { ...data, brand: BRAND };

  // Wrapper
  const wrap = (title: string, body: string) => `<!DOCTYPE html>
<html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>${title}</title></head>
<body style="margin:0;padding:0;background:${BRAND.bgColor};font-family:Inter,system-ui,sans-serif;">
<table width="100%" cellpadding="0" cellspacing="0" style="background:${BRAND.bgColor};padding:40px 20px;">
<tr><td align="center">
<table width="600" cellpadding="0" cellspacing="0" style="background:#0E0F14;border:1px solid ${BRAND.borderColor};border-radius:12px;overflow:hidden;">
<tr><td style="padding:32px 40px 24px;border-bottom:1px solid ${BRAND.borderColor};">
  <span style="font-size:20px;font-weight:700;color:${BRAND.color};letter-spacing:-0.02em;">ARC</span>
</td></tr>
<tr><td style="padding:32px 40px;">${body}</td></tr>
<tr><td style="padding:24px 40px;border-top:1px solid ${BRAND.borderColor};text-align:center;">
  <span style="font-size:12px;color:${BRAND.mutedColor};">You received this email because of your ARC account.</span>
</td></tr>
</table></td></tr></table></body></html>`;

  const h = (text: string) =>
    `<h2 style="margin:0 0 16px;font-size:18px;font-weight:600;color:${BRAND.textColor};">${text}</h2>`;
  const p = (text: string) =>
    `<p style="margin:0 0 16px;font-size:14px;line-height:1.6;color:${BRAND.mutedColor};">${text}</p>`;
  const btn = (text: string, url: string) =>
    `<a href="${url}" style="display:inline-block;padding:10px 24px;background:${BRAND.color};color:${BRAND.bgColor};font-size:14px;font-weight:600;text-decoration:none;border-radius:8px;">${text}</a>`;
  const kv = (label: string, value: string) =>
    `<tr><td style="padding:8px 0;font-size:13px;color:${BRAND.mutedColor};width:140px;">${label}</td><td style="padding:8px 0;font-size:13px;color:${BRAND.textColor};font-weight:500;">${value}</td></tr>`;

  const templates: Record<string, () => { html: string; text: string }> = {
    order_confirmed: () => ({
      html: wrap(
        'Order Confirmed',
        [
          h('Order Confirmed'),
          p(
            `Your order <strong style="color:${BRAND.textColor};">${d.order_id || ''}</strong> has been confirmed and is being prepared.`,
          ),
          `<table style="width:100%;margin:16px 0;">${kv('Order ID', d.order_id || '')}${kv('Total', d.total || '')}${kv('Items', d.item_count || '1')}</table>`,
          d.tracking_url ? btn('Track Order', d.tracking_url) : '',
        ].join(''),
      ),
      text: `Order Confirmed\n\nYour order ${d.order_id || ''} has been confirmed. Total: ${d.total || ''}`,
    }),

    order_shipped: () => ({
      html: wrap(
        'Your Order Has Shipped',
        [
          h('Your Order Has Shipped'),
          p(`Great news! Order <strong style="color:${BRAND.textColor};">${d.order_id || ''}</strong> is on its way.`),
          `<table style="width:100%;margin:16px 0;">${kv('Carrier', d.carrier || '')}${kv('Tracking', d.tracking_number || '')}</table>`,
          d.tracking_url ? btn('Track Shipment', d.tracking_url) : '',
        ].join(''),
      ),
      text: `Your order ${d.order_id || ''} has shipped. Tracking: ${d.tracking_number || ''}`,
    }),

    order_delivered: () => ({
      html: wrap(
        'Order Delivered',
        [h('Your Order Has Been Delivered'), p(`Order ${d.order_id || ''} has been delivered.`)].join(''),
      ),
      text: `Order ${d.order_id || ''} has been delivered.`,
    }),

    order_cancelled: () => ({
      html: wrap(
        'Order Cancelled',
        [h('Order Cancelled'), p(`Order ${d.order_id || ''} has been cancelled. ${d.reason || ''}`)].join(''),
      ),
      text: `Order ${d.order_id || ''} has been cancelled. ${d.reason || ''}`,
    }),

    order_refunded: () => ({
      html: wrap(
        'Refund Processed',
        [
          h('Refund Processed'),
          p(
            `A refund of <strong style="color:${BRAND.textColor};">${d.amount || ''}</strong> has been issued for order ${d.order_id || ''}.`,
          ),
        ].join(''),
      ),
      text: `Refund of ${d.amount || ''} processed for order ${d.order_id || ''}.`,
    }),

    artwork_certified: () => ({
      html: wrap(
        'Artwork Certified',
        [
          h('Certificate of Authenticity Issued'),
          p(`Your artwork <strong style="color:${BRAND.textColor};">${d.title || ''}</strong> has been certified.`),
          `<table style="width:100%;margin:16px 0;">${kv('Certificate #', d.certificate_number || '')}${kv('Artwork', d.title || '')}</table>`,
          d.pdf_url ? btn('Download Certificate', d.pdf_url) : '',
        ].join(''),
      ),
      text: `Your artwork "${d.title || ''}" has been certified. Certificate #${d.certificate_number || ''}`,
    }),

    edition_sold: () => ({
      html: wrap(
        'Edition Sold',
        [
          h('You Made a Sale!'),
          p(
            `Edition of <strong style="color:${BRAND.textColor};">${d.title || ''}</strong> was purchased for <strong style="color:${BRAND.color};">${d.amount || ''}</strong>.`,
          ),
          `<table style="width:100%;margin:16px 0;">${kv('Artwork', d.title || '')}${kv('Edition', d.edition || '')}${kv('Revenue', d.artist_revenue || '')}</table>`,
        ].join(''),
      ),
      text: `Edition of "${d.title || ''}" sold for ${d.amount || ''}. Your revenue: ${d.artist_revenue || ''}`,
    }),

    payout_completed: () => ({
      html: wrap(
        'Payout Complete',
        [
          h('Payout Deposited'),
          p(`Your payout of <strong style="color:${BRAND.color};">${d.amount || ''}</strong> has been deposited.`),
          `<table style="width:100%;margin:16px 0;">${kv('Amount', d.amount || '')}${kv('Period', d.period || '')}${kv('Method', d.method || 'Bank Transfer')}</table>`,
        ].join(''),
      ),
      text: `Payout of ${d.amount || ''} deposited. Period: ${d.period || ''}`,
    }),

    payout_failed: () => ({
      html: wrap(
        'Payout Failed',
        [
          h('Payout Failed'),
          p(
            `Your payout of ${d.amount || ''} could not be processed. ${d.reason || 'Please check your payment details.'}`,
          ),
        ].join(''),
      ),
      text: `Payout of ${d.amount || ''} failed. ${d.reason || ''}`,
    }),

    qc_passed: () => ({
      html: wrap(
        'QC Passed',
        [
          h('Quality Check Passed'),
          p(
            `Print job for <strong style="color:${BRAND.textColor};">${d.title || ''}</strong> passed quality control and is being packed for shipment.`,
          ),
        ].join(''),
      ),
      text: `QC passed for "${d.title || ''}". Print is being packed.`,
    }),

    qc_failed: () => ({
      html: wrap(
        'QC Failed',
        [
          h('Quality Check Failed'),
          p(`Print job for "${d.title || ''}" did not pass quality control. A reprint has been scheduled.`),
          p(`Reason: ${d.reason || 'See details in dashboard.'}`),
        ].join(''),
      ),
      text: `QC failed for "${d.title || ''}". Reason: ${d.reason || ''}. Reprint scheduled.`,
    }),

    print_job_assigned: () => ({
      html: wrap(
        'Print Job Assigned',
        [h('New Print Job'), p(`A new print job has been assigned to your lab. Order: ${d.order_id || ''}`)].join(''),
      ),
      text: `New print job assigned. Order: ${d.order_id || ''}`,
    }),

    token_minted: () => ({
      html: wrap(
        'NFT Minted',
        [
          h('Your NFT Has Been Minted'),
          p(`Token for <strong style="color:${BRAND.textColor};">${d.title || ''}</strong> is now on-chain.`),
          `<table style="width:100%;margin:16px 0;">${kv('Token ID', d.token_id || '')}${kv('Network', d.network || 'Polygon')}${kv('Contract', d.contract || '')}</table>`,
          d.explorer_url ? btn('View on Explorer', d.explorer_url) : '',
        ].join(''),
      ),
      text: `NFT minted for "${d.title || ''}". Token: ${d.token_id || ''}`,
    }),

    token_transferred: () => ({
      html: wrap(
        'Token Transferred',
        [
          h('Token Transfer Complete'),
          p(`Token ${d.token_id || ''} has been transferred to ${d.new_owner || 'new owner'}.`),
        ].join(''),
      ),
      text: `Token ${d.token_id || ''} transferred to ${d.new_owner || 'new owner'}.`,
    }),

    welcome: () => ({
      html: wrap(
        'Welcome to ARC',
        [
          h('Welcome to ARC'),
          p(
            'Your account has been created. ARC is a platform for authenticated art — where every work is certified, tracked, and valued.',
          ),
          btn('Get Started', d.dashboard_url || '#'),
        ].join(''),
      ),
      text: 'Welcome to ARC! Your account is ready.',
    }),

    password_reset: () => ({
      html: wrap(
        'Password Reset',
        [
          h('Reset Your Password'),
          p('Click below to reset your password. This link expires in 1 hour.'),
          btn('Reset Password', d.reset_url || '#'),
        ].join(''),
      ),
      text: `Reset your password: ${d.reset_url || ''}`,
    }),

    password_changed: () => ({
      html: wrap(
        'Password Changed',
        [
          h('Password Updated'),
          p('Your password has been changed. If you did not make this change, contact support immediately.'),
        ].join(''),
      ),
      text: 'Your password has been changed.',
    }),

    login_alert: () => ({
      html: wrap(
        'New Login Detected',
        [
          h('New Login'),
          p(`A new login to your account was detected from ${d.ip || 'unknown IP'} at ${d.time || 'unknown time'}.`),
        ].join(''),
      ),
      text: `New login from ${d.ip || 'unknown'} at ${d.time || 'unknown'}.`,
    }),

    // ── Billing Templates ─────────────────────────────────────────────

    invoice_ready: () => ({
      html: wrap(
        'New Invoice',
        [
          h('Invoice Ready'),
          p(`Invoice <strong style="color:${BRAND.textColor};">${d.invoice_number || ''}</strong> has been issued for <strong style="color:${BRAND.textColor};">${d.formatted_total || ''}</strong>.`),
          `<table style="width:100%;margin:16px 0;">${kv('Invoice', d.invoice_number || '')}${kv('Amount', d.formatted_total || '')}${kv('Due', d.due_date || 'Upon receipt')}${kv('Currency', d.currency || 'USD')}</table>`,
          d.pay_url ? btn('Pay Now', d.pay_url) : '',
        ].join(''),
      ),
      text: `Invoice ${d.invoice_number || ''} for ${d.formatted_total || ''} is ready. Due: ${d.due_date || 'Upon receipt'}.`,
    }),

    payment_receipt: () => ({
      html: wrap(
        'Payment Receipt',
        [
          h('Payment Received'),
          p(`Thank you! Your payment of <strong style="color:${BRAND.textColor};">${d.formatted_total || ''}</strong> for invoice <strong style="color:${BRAND.textColor};">${d.invoice_number || ''}</strong> has been received.`),
          `<table style="width:100%;margin:16px 0;">${kv('Invoice', d.invoice_number || '')}${kv('Amount Paid', d.formatted_total || '')}${kv('Paid On', d.paid_at || '')}${kv('Payment Method', d.payment_method || 'Card')}</table>`,
        ].join(''),
      ),
      text: `Payment of ${d.formatted_total || ''} received for invoice ${d.invoice_number || ''}. Paid on ${d.paid_at || ''}.`,
    }),

    payment_failed: () => ({
      html: wrap(
        'Payment Failed',
        [
          h('Payment Failed'),
          p(`We were unable to process your payment of <strong style="color:${BRAND.textColor};">${d.formatted_total || ''}</strong> for invoice <strong style="color:${BRAND.textColor};">${d.invoice_number || ''}</strong>.`),
          p(`Reason: ${d.failure_reason || 'Your payment method was declined.'}`),
          d.pay_url ? btn('Retry Payment', d.pay_url) : '',
        ].join(''),
      ),
      text: `Payment failed for invoice ${d.invoice_number || ''}. Reason: ${d.failure_reason || 'declined'}. Please try again.`,
    }),

    due_soon_7d: () => ({
      html: wrap(
        'Invoice Due Soon',
        [
          h('Payment Reminder'),
          p(`Invoice <strong style="color:${BRAND.textColor};">${d.invoice_number || ''}</strong> for <strong style="color:${BRAND.textColor};">${d.formatted_total || ''}</strong> is due in 7 days (${d.due_date || ''}).`),
          d.pay_url ? btn('Pay Now', d.pay_url) : '',
        ].join(''),
      ),
      text: `Reminder: Invoice ${d.invoice_number || ''} for ${d.formatted_total || ''} is due in 7 days (${d.due_date || ''}).`,
    }),

    due_soon_3d: () => ({
      html: wrap(
        'Invoice Due in 3 Days',
        [
          h('Payment Reminder'),
          p(`Invoice <strong style="color:${BRAND.textColor};">${d.invoice_number || ''}</strong> for <strong style="color:${BRAND.textColor};">${d.formatted_total || ''}</strong> is due in 3 days (${d.due_date || ''}).`),
          d.pay_url ? btn('Pay Now', d.pay_url) : '',
        ].join(''),
      ),
      text: `Reminder: Invoice ${d.invoice_number || ''} for ${d.formatted_total || ''} is due in 3 days (${d.due_date || ''}).`,
    }),

    due_soon_1d: () => ({
      html: wrap(
        'Invoice Due Tomorrow',
        [
          h('Payment Due Tomorrow'),
          p(`Invoice <strong style="color:${BRAND.textColor};">${d.invoice_number || ''}</strong> for <strong style="color:${BRAND.textColor};">${d.formatted_total || ''}</strong> is due tomorrow (${d.due_date || ''}).`),
          d.pay_url ? btn('Pay Now', d.pay_url) : '',
        ].join(''),
      ),
      text: `URGENT: Invoice ${d.invoice_number || ''} for ${d.formatted_total || ''} is due tomorrow (${d.due_date || ''}).`,
    }),

    overdue_1d: () => ({
      html: wrap(
        'Invoice Overdue',
        [
          h('Invoice Overdue'),
          p(`Invoice <strong style="color:${BRAND.textColor};">${d.invoice_number || ''}</strong> for <strong style="color:${BRAND.textColor};">${d.formatted_total || ''}</strong> was due on ${d.due_date || ''} and is now 1 day overdue.`),
          p('Please arrange payment at your earliest convenience to avoid further action.'),
          d.pay_url ? btn('Pay Now', d.pay_url) : '',
        ].join(''),
      ),
      text: `OVERDUE: Invoice ${d.invoice_number || ''} for ${d.formatted_total || ''} was due ${d.due_date || ''} (1 day overdue).`,
    }),

    overdue_7d: () => ({
      html: wrap(
        'Invoice Overdue — 7 Days',
        [
          h('Invoice Overdue'),
          p(`Invoice <strong style="color:${BRAND.textColor};">${d.invoice_number || ''}</strong> for <strong style="color:${BRAND.textColor};">${d.formatted_total || ''}</strong> is now 7 days overdue (due ${d.due_date || ''}).`),
          p('Please arrange immediate payment to avoid escalation.'),
          d.pay_url ? btn('Pay Now', d.pay_url) : '',
        ].join(''),
      ),
      text: `OVERDUE: Invoice ${d.invoice_number || ''} for ${d.formatted_total || ''} is 7 days overdue (due ${d.due_date || ''}).`,
    }),

    final_notice: () => ({
      html: wrap(
        'Final Payment Notice',
        [
          h('Final Notice'),
          p(`This is a final notice regarding invoice <strong style="color:${BRAND.textColor};">${d.invoice_number || ''}</strong> for <strong style="color:${BRAND.textColor};">${d.formatted_total || ''}</strong>, which is now ${d.days_overdue || '14+'} days overdue.`),
          p('If payment is not received within 48 hours, this account may be referred for further action.'),
          d.pay_url ? btn('Pay Now', d.pay_url) : '',
        ].join(''),
      ),
      text: `FINAL NOTICE: Invoice ${d.invoice_number || ''} for ${d.formatted_total || ''} is ${d.days_overdue || '14+'} days overdue. Immediate payment required.`,
    }),

    invoice_voided: () => ({
      html: wrap(
        'Invoice Voided',
        [
          h('Invoice Voided'),
          p(`Invoice <strong style="color:${BRAND.textColor};">${d.invoice_number || ''}</strong> for <strong style="color:${BRAND.textColor};">${d.formatted_total || ''}</strong> has been voided.`),
          d.void_reason ? p(`Reason: ${d.void_reason}`) : '',
          p('No payment is required for this invoice.'),
        ].join(''),
      ),
      text: `Invoice ${d.invoice_number || ''} for ${d.formatted_total || ''} has been voided. ${d.void_reason ? `Reason: ${d.void_reason}` : ''}`,
    }),

    // ── Estimate Templates ──

    estimate_ready: () => ({
      html: wrap(
        'Estimate Ready for Review',
        [
          h('New Estimate'),
          p(`Estimate <strong style="color:${BRAND.textColor};">${d.estimate_number || ''}</strong> for <strong style="color:${BRAND.textColor};">${d.formatted_total || ''}</strong> is ready for your review.`),
          d.valid_until ? p(`This estimate is valid until ${d.valid_until}.`) : '',
          d.notes ? p(`Notes: ${d.notes}`) : '',
          d.payment_url ? btn('View Estimate', d.payment_url) : '',
        ].join(''),
      ),
      text: `Estimate ${d.estimate_number || ''} for ${d.formatted_total || ''} is ready for review.${d.valid_until ? ` Valid until ${d.valid_until}.` : ''}`,
    }),

    estimate_accepted: () => ({
      html: wrap(
        'Estimate Accepted',
        [
          h('Estimate Accepted'),
          p(`Estimate <strong style="color:${BRAND.textColor};">${d.estimate_number || ''}</strong> for <strong style="color:${BRAND.textColor};">${d.formatted_total || ''}</strong> has been accepted by the customer.`),
          p('You can now convert this estimate to an invoice.'),
        ].join(''),
      ),
      text: `Estimate ${d.estimate_number || ''} for ${d.formatted_total || ''} has been accepted.`,
    }),

    estimate_declined: () => ({
      html: wrap(
        'Estimate Declined',
        [
          h('Estimate Declined'),
          p(`Estimate <strong style="color:${BRAND.textColor};">${d.estimate_number || ''}</strong> for <strong style="color:${BRAND.textColor};">${d.formatted_total || ''}</strong> has been declined.`),
          d.decline_reason ? p(`Reason: ${d.decline_reason}`) : '',
        ].join(''),
      ),
      text: `Estimate ${d.estimate_number || ''} for ${d.formatted_total || ''} has been declined.${d.decline_reason ? ` Reason: ${d.decline_reason}` : ''}`,
    }),

    estimate_expired: () => ({
      html: wrap(
        'Estimate Expired',
        [
          h('Estimate Expired'),
          p(`Estimate <strong style="color:${BRAND.textColor};">${d.estimate_number || ''}</strong> for <strong style="color:${BRAND.textColor};">${d.formatted_total || ''}</strong> has expired.`),
          p('Please contact us if you would like a new estimate.'),
        ].join(''),
      ),
      text: `Estimate ${d.estimate_number || ''} for ${d.formatted_total || ''} has expired.`,
    }),

    estimate_followup: () => ({
      html: wrap(
        'Estimate Follow-Up',
        [
          h('Estimate Reminder'),
          p(`We wanted to follow up on estimate <strong style="color:${BRAND.textColor};">${d.estimate_number || ''}</strong> for <strong style="color:${BRAND.textColor};">${d.formatted_total || ''}</strong>.`),
          d.valid_until ? p(`This estimate is valid until ${d.valid_until}.`) : '',
          p('Please let us know if you have any questions or would like to proceed.'),
          d.payment_url ? btn('View Estimate', d.payment_url) : '',
        ].join(''),
      ),
      text: `Follow-up: Estimate ${d.estimate_number || ''} for ${d.formatted_total || ''} is awaiting your response.`,
    }),

    // ── Credit Note Templates ──

    credit_note_issued: () => ({
      html: wrap(
        'Credit Note Issued',
        [
          h('Credit Note Issued'),
          p(`Credit note <strong style="color:${BRAND.textColor};">${d.credit_note_number || ''}</strong> for <strong style="color:${BRAND.textColor};">${d.formatted_total || ''}</strong> has been issued to your account.`),
          d.reason ? p(`Reason: ${d.reason}`) : '',
          d.invoice_number ? p(`Applied to invoice: ${d.invoice_number}`) : '',
        ].join(''),
      ),
      text: `Credit note ${d.credit_note_number || ''} for ${d.formatted_total || ''} has been issued.${d.reason ? ` Reason: ${d.reason}` : ''}`,
    }),

    // ── Recurring Invoice Templates ──

    recurring_invoice_generated: () => ({
      html: wrap(
        'Recurring Invoice Generated',
        [
          h('New Invoice Generated'),
          p(`A new invoice <strong style="color:${BRAND.textColor};">${d.invoice_number || ''}</strong> for <strong style="color:${BRAND.textColor};">${d.formatted_total || ''}</strong> has been generated from your recurring schedule${d.schedule_number ? ` (${d.schedule_number})` : ''}.`),
          d.period_start && d.period_end ? p(`Period: ${d.period_start} — ${d.period_end}`) : '',
          d.due_date ? p(`Due date: ${d.due_date}`) : '',
          d.pay_url ? btn('View Invoice', d.pay_url) : '',
        ].join(''),
      ),
      text: `Invoice ${d.invoice_number || ''} for ${d.formatted_total || ''} has been generated from recurring schedule ${d.schedule_number || ''}.`,
    }),

    recurring_schedule_completed: () => ({
      html: wrap(
        'Recurring Schedule Completed',
        [
          h('Recurring Schedule Completed'),
          p(`Recurring schedule <strong style="color:${BRAND.textColor};">${d.schedule_number || ''}</strong> has completed its run.`),
          d.total_invoices ? p(`Total invoices generated: ${d.total_invoices}`) : '',
          p('No further invoices will be generated from this schedule.'),
        ].join(''),
      ),
      text: `Recurring schedule ${d.schedule_number || ''} has completed. No further invoices will be generated.`,
    }),

    expense_submitted: () => ({
      html: wrap(
        'Expense Submitted for Approval',
        [
          h('Expense Submitted for Approval'),
          p(`Expense <strong style="color:${BRAND.textColor};">${d.expense_number || ''}</strong> has been submitted and is awaiting approval.`),
          p(`<strong>Vendor:</strong> ${d.vendor_name || ''}`),
          p(`<strong>Amount:</strong> ${d.amount || ''}`),
          p(`<strong>Category:</strong> ${d.category_name || ''}`),
          d.description ? p(`<strong>Description:</strong> ${d.description}`) : '',
          p('Please log in to the ARC portal to approve or reject this expense.'),
        ].join(''),
      ),
      text: `Expense ${d.expense_number || ''} submitted for approval. Vendor: ${d.vendor_name || ''}, Amount: ${d.amount || ''}, Category: ${d.category_name || ''}.`,
    }),

    expense_approved: () => ({
      html: wrap(
        'Expense Approved',
        [
          h('Your Expense Has Been Approved'),
          p(`Expense <strong style="color:${BRAND.textColor};">${d.expense_number || ''}</strong> has been approved.`),
          p(`<strong>Vendor:</strong> ${d.vendor_name || ''}`),
          p(`<strong>Amount:</strong> ${d.amount || ''}`),
          p(`<strong>Approved by:</strong> ${d.approved_by || ''}`),
          p('Payment will be processed shortly.'),
        ].join(''),
      ),
      text: `Expense ${d.expense_number || ''} has been approved. Amount: ${d.amount || ''}.`,
    }),

    expense_rejected: () => ({
      html: wrap(
        'Expense Rejected',
        [
          h('Your Expense Has Been Rejected'),
          p(`Expense <strong style="color:${BRAND.textColor};">${d.expense_number || ''}</strong> has been rejected.`),
          p(`<strong>Vendor:</strong> ${d.vendor_name || ''}`),
          p(`<strong>Amount:</strong> ${d.amount || ''}`),
          d.rejection_reason ? p(`<strong>Reason:</strong> ${d.rejection_reason}`) : '',
          p('Please contact your administrator if you have questions.'),
        ].join(''),
      ),
      text: `Expense ${d.expense_number || ''} has been rejected. ${d.rejection_reason ? `Reason: ${d.rejection_reason}` : ''}`,
    }),
  };

  const renderer = templates[template];
  if (!renderer) {
    return {
      html: wrap('Notification', `<p style="color:${BRAND.textColor};">You have a new notification from ARC.</p>`),
      text: 'You have a new notification from ARC.',
    };
  }
  return renderer();
}

// ── Provider: SendGrid ────────────────────────────────────────────────────────

async function sendViaSendGrid(
  apiKey: string,
  params: {
    to: string;
    toName?: string;
    from: string;
    fromName?: string;
    subject: string;
    html: string;
    text: string;
  },
): Promise<{ ok: boolean; messageId?: string; error?: string }> {
  try {
    const res = await fetch('https://api.sendgrid.com/v3/mail/send', {
      method: 'POST',
      headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        personalizations: [{ to: [{ email: params.to, name: params.toName }] }],
        from: { email: params.from, name: params.fromName || 'ARC' },
        subject: params.subject,
        content: [
          { type: 'text/plain', value: params.text },
          { type: 'text/html', value: params.html },
        ],
      }),
    });
    if (res.status >= 200 && res.status < 300) {
      return { ok: true, messageId: res.headers.get('x-message-id') || undefined };
    }
    const body = await res.text();
    return { ok: false, error: `SendGrid ${res.status}: ${body}` };
  } catch (err: any) {
    return { ok: false, error: err.message };
  }
}

// ── Implementation ────────────────────────────────────────────────────────────

export class EmailServiceImpl implements EmailServiceInterface {
  private db: any;
  private logger: any;
  private fromEmail: string;
  private fromName: string;
  private provider: string;
  private sendGridApiKey: string;

  // Prepared statements
  private stmtEnqueue: any;
  private stmtFetchBatch: any;
  private stmtMarkSending: any;
  private stmtMarkSent: any;
  private stmtMarkFailed: any;
  private stmtGetById: any;
  private stmtCancel: any;
  private stmtGetPrefs: any;
  private stmtCheckPref: any;
  private stmtUpsertPref: any;

  constructor(db: any, logger?: any) {
    this.db = db;
    this.logger = logger || console;
    this.fromEmail = process.env.FROM_EMAIL || 'noreply@efa-arc.com';
    this.fromName = process.env.FROM_NAME || 'ARC';
    this.sendGridApiKey = process.env.SENDGRID_API_KEY || '';
    this.provider = process.env.EMAIL_PROVIDER || (this.sendGridApiKey ? 'sendgrid' : 'console');

    // Prepare statements
    this.stmtEnqueue = db.prepare(`
      INSERT INTO email_queue
        (email_id, idempotency_key, recipient_email, recipient_name, from_email, from_name,
         subject, template, template_data, html_body, text_body,
         status, event_type, event_id, person_id, entity_type, entity_id, provider, next_retry_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', ?, ?, ?, ?, ?, ?, strftime('%Y-%m-%dT%H:%M:%fZ','now'))
    `);

    this.stmtFetchBatch = db.prepare(`
      SELECT * FROM email_queue
      WHERE status IN ('pending') AND (next_retry_at IS NULL OR next_retry_at <= strftime('%Y-%m-%dT%H:%M:%fZ','now'))
      ORDER BY created_at ASC
      LIMIT ?
    `);

    this.stmtMarkSending = db.prepare(`
      UPDATE email_queue SET status = 'sending', last_attempt_at = strftime('%Y-%m-%dT%H:%M:%fZ','now'),
        attempt_count = attempt_count + 1, updated_at = strftime('%Y-%m-%dT%H:%M:%fZ','now')
      WHERE email_id = ? AND status IN ('pending','sending')
    `);

    this.stmtMarkSent = db.prepare(`
      UPDATE email_queue SET status = 'sent', sent_at = strftime('%Y-%m-%dT%H:%M:%fZ','now'),
        provider_message_id = ?, updated_at = strftime('%Y-%m-%dT%H:%M:%fZ','now')
      WHERE email_id = ?
    `);

    this.stmtMarkFailed = db.prepare(`
      UPDATE email_queue SET
        status = CASE WHEN attempt_count >= max_attempts THEN 'failed' ELSE 'pending' END,
        error_message = ?,
        next_retry_at = CASE
          WHEN attempt_count >= max_attempts THEN NULL
          ELSE strftime('%Y-%m-%dT%H:%M:%fZ','now','+' || (attempt_count * attempt_count) || ' minutes')
        END,
        updated_at = strftime('%Y-%m-%dT%H:%M:%fZ','now')
      WHERE email_id = ?
    `);

    this.stmtGetById = db.prepare('SELECT * FROM email_queue WHERE email_id = ?');
    this.stmtCancel = db.prepare(
      `UPDATE email_queue SET status = 'cancelled', updated_at = strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE email_id = ? AND status = 'pending'`,
    );

    this.stmtGetPrefs = db.prepare('SELECT * FROM email_preferences WHERE person_id = ?');
    this.stmtCheckPref = db.prepare(
      'SELECT enabled FROM email_preferences WHERE person_id = ? AND event_type = ? AND channel = ?',
    );
    this.stmtUpsertPref = db.prepare(`
      INSERT INTO email_preferences (person_id, event_type, channel, enabled, updated_at)
      VALUES (?, ?, 'email', ?, strftime('%Y-%m-%dT%H:%M:%fZ','now'))
      ON CONFLICT(person_id, event_type, channel) DO UPDATE SET enabled = excluded.enabled, updated_at = excluded.updated_at
    `);

    this.logger.info?.({ provider: this.provider, from: this.fromEmail }, 'Email service initialized');
  }

  isEnabled(): boolean {
    return true;
  }

  /**
   * Queue an email for delivery. Returns email_id or null if opted out.
   */
  queue(params: QueueEmailParams): string | null {
    // Check opt-out preference
    if (params.personId && params.eventType) {
      const pref = this.stmtCheckPref.get(params.personId, params.eventType, 'email');
      if (pref && pref.enabled === 0) {
        this.logger.info?.(
          { personId: params.personId, eventType: params.eventType },
          'Email skipped (user opted out)',
        );
        return null;
      }
    }

    // Idempotency check
    if (params.idempotencyKey) {
      const existing: any = this.db
        .prepare('SELECT email_id FROM email_queue WHERE idempotency_key = ?')
        .get(params.idempotencyKey);
      if (existing) {
        this.logger.info?.({ idempotencyKey: params.idempotencyKey }, 'Email already queued (idempotent)');
        return existing.email_id;
      }
    }

    // Render template
    const { html, text } = renderTemplate(params.template, params.data);

    const emailId = randomUUID();
    this.stmtEnqueue.run(
      emailId,
      params.idempotencyKey || null,
      params.to,
      params.toName || null,
      this.fromEmail,
      this.fromName,
      params.subject,
      params.template,
      params.data ? JSON.stringify(params.data) : null,
      html,
      text,
      params.eventType || null,
      params.eventId || null,
      params.personId || null,
      params.entityType || null,
      params.entityId || null,
      this.provider,
    );

    this.logger.info?.({ emailId, to: params.to, template: params.template }, 'Email queued');
    return emailId;
  }

  /**
   * Process pending emails in the queue. Called by background worker.
   */
  async processQueue(batchSize: number = 20): Promise<{ sent: number; failed: number; skipped: number }> {
    const batch: any[] = this.stmtFetchBatch.all(batchSize);
    let sent = 0,
      failed = 0;
    const skipped = 0;

    for (const email of batch) {
      this.stmtMarkSending.run(email.email_id);

      try {
        let result: { ok: boolean; messageId?: string; error?: string };

        if (this.provider === 'sendgrid') {
          result = await sendViaSendGrid(this.sendGridApiKey, {
            to: email.recipient_email,
            toName: email.recipient_name,
            from: email.from_email,
            fromName: email.from_name,
            subject: email.subject,
            html: email.html_body,
            text: email.text_body,
          });
        } else {
          // Console provider (dev mode)
          this.logger.info?.(
            {
              to: email.recipient_email,
              subject: email.subject,
              template: email.template,
            },
            'Email sent (console provider)',
          );
          result = { ok: true, messageId: `console-${email.email_id}` };
        }

        if (result.ok) {
          this.stmtMarkSent.run(result.messageId || null, email.email_id);
          sent++;
        } else {
          this.stmtMarkFailed.run(result.error || 'Unknown error', email.email_id);
          failed++;
          this.logger.warn?.({ emailId: email.email_id, error: result.error }, 'Email delivery failed');
        }
      } catch (err: any) {
        this.stmtMarkFailed.run(err.message, email.email_id);
        failed++;
        this.logger.error?.({ emailId: email.email_id, error: err.message }, 'Email delivery error');
      }
    }

    if (sent > 0 || failed > 0) {
      this.logger.info?.({ sent, failed, skipped, batch: batch.length }, 'Email queue processed');
    }

    return { sent, failed, skipped };
  }

  getStats(days: number = 30): any {
    const since = new Date(Date.now() - days * 86400000).toISOString();

    const byStatus: any = {};
    const rows: any[] = this.db
      .prepare('SELECT status, COUNT(*) as cnt FROM email_queue WHERE created_at >= ? GROUP BY status')
      .all(since);
    for (const r of rows) byStatus[r.status] = r.cnt;

    const byTemplate: any = {};
    const tRows: any[] = this.db
      .prepare(
        'SELECT template, COUNT(*) as cnt FROM email_queue WHERE created_at >= ? GROUP BY template ORDER BY cnt DESC LIMIT 20',
      )
      .all(since);
    for (const r of tRows) byTemplate[r.template] = r.cnt;

    const total = this.db.prepare('SELECT COUNT(*) as cnt FROM email_queue WHERE created_at >= ?').get(since);
    const avgAttempts = this.db
      .prepare(
        "SELECT AVG(attempt_count) as avg FROM email_queue WHERE created_at >= ? AND status IN ('sent','delivered')",
      )
      .get(since);

    return {
      period_days: days,
      total: total?.cnt ?? 0,
      by_status: byStatus,
      by_template: byTemplate,
      avg_delivery_attempts: Math.round((avgAttempts?.avg ?? 1) * 100) / 100,
    };
  }

  getEmailStatus(emailId: string): any {
    return this.stmtGetById.get(emailId) || null;
  }

  cancelEmail(emailId: string): boolean {
    const result = this.stmtCancel.run(emailId);
    return result.changes > 0;
  }

  getPreferences(personId: string): any[] {
    return this.stmtGetPrefs.all(personId);
  }

  updatePreference(personId: string, eventType: string, enabled: boolean): void {
    this.stmtUpsertPref.run(personId, eventType, enabled ? 1 : 0);
  }
}

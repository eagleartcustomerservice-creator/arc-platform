import type { IntentSpec } from '../domain/intent.js';
import type { PlanSpec } from '../domain/plan.js';

export class ActionRouter {
  plan(intent: IntentSpec): PlanSpec {
    switch (intent.kind) {
      case 'status':
        return {
          summary: 'Report current Cortex status.',
          riskTier: 0,
          requiresConfirmation: false,
          confirmationPrompt: '',
          steps: [
            {
              stepId: 'step_status_notify',
              actionId: 'sys.notify',
              description: 'Emit status notification.',
              riskTier: 0,
              input: {
                title: 'Cortex status',
                message: 'Status requested.',
              },
            },
          ],
        };
      case 'set_mode':
        return {
          summary: 'Set Cortex operation mode.',
          riskTier: 0,
          requiresConfirmation: false,
          confirmationPrompt: '',
          steps: [],
        };
      case 'open_app':
        return {
          summary: 'Open a macOS app.',
          riskTier: 0,
          requiresConfirmation: false,
          confirmationPrompt: '',
          steps: [
            {
              stepId: 'step_sys_open_app',
              actionId: 'sys.open_app',
              description: 'Open application by name.',
              riskTier: 0,
              input: {
                app_name: typeof intent.entities.app_name === 'string' ? intent.entities.app_name : '',
              },
            },
          ],
        };
      case 'get_clipboard_text':
        return {
          summary: 'Read current clipboard text.',
          riskTier: 0,
          requiresConfirmation: false,
          confirmationPrompt: '',
          steps: [
            {
              stepId: 'step_sys_clipboard_get',
              actionId: 'sys.get_clipboard_text',
              description: 'Read clipboard text from system.',
              riskTier: 0,
              input: {},
            },
          ],
        };
      case 'set_clipboard_text':
        return {
          summary: 'Set clipboard text.',
          riskTier: 0,
          requiresConfirmation: false,
          confirmationPrompt: '',
          steps: [
            {
              stepId: 'step_sys_clipboard_set',
              actionId: 'sys.set_clipboard_text',
              description: 'Write text to clipboard.',
              riskTier: 0,
              input: {
                text: typeof intent.entities.text === 'string' ? intent.entities.text : '',
              },
            },
          ],
        };
      case 'summarize_selected_email':
        return {
          summary: 'Read selected Apple Mail message for summarization.',
          riskTier: 0,
          requiresConfirmation: false,
          confirmationPrompt: '',
          steps: [
            {
              stepId: 'step_mail_selected',
              actionId: 'mail.get_selected_message',
              description: 'Get selected message from Apple Mail.',
              riskTier: 0,
              input: {},
            },
          ],
        };
      case 'draft_reply_selected_email':
        return {
          summary: 'Create draft reply for selected Apple Mail message.',
          riskTier: 1,
          requiresConfirmation: false,
          confirmationPrompt: 'Draft reply to selected email?',
          steps: [
            {
              stepId: 'step_mail_draft_reply',
              actionId: 'mail.create_draft_reply',
              description: 'Create draft reply in Apple Mail.',
              riskTier: 1,
              input: {
                body: typeof intent.entities.body === 'string' ? intent.entities.body : '',
              },
            },
          ],
        };
      case 'move_selected_email':
        return {
          summary: 'Move selected Apple Mail message to mailbox.',
          riskTier: 1,
          requiresConfirmation: false,
          confirmationPrompt: 'Move selected email to mailbox?',
          steps: [
            {
              stepId: 'step_mail_move_selected',
              actionId: 'mail.move_message',
              description: 'Move selected Apple Mail message.',
              riskTier: 1,
              input: {
                mailbox_name: typeof intent.entities.mailbox_name === 'string' ? intent.entities.mailbox_name : '',
              },
            },
          ],
        };
      case 'flag_selected_email':
        return {
          summary: 'Set selected Apple Mail message flag state.',
          riskTier: 1,
          requiresConfirmation: false,
          confirmationPrompt: 'Update flag state for selected email?',
          steps: [
            {
              stepId: 'step_mail_flag_selected',
              actionId: 'mail.flag_message',
              description: 'Flag/unflag selected Apple Mail message.',
              riskTier: 1,
              input: {
                flag: intent.entities.flag !== false,
              },
            },
          ],
        };
      case 'mark_selected_email':
        return {
          summary: 'Set selected Apple Mail message read state.',
          riskTier: 1,
          requiresConfirmation: false,
          confirmationPrompt: 'Update read state for selected email?',
          steps: [
            {
              stepId: 'step_mail_mark_read_selected',
              actionId: 'mail.mark_read',
              description: 'Mark selected Apple Mail message read/unread.',
              riskTier: 1,
              input: {
                read: intent.entities.read !== false,
              },
            },
          ],
        };
      case 'inbox_scan':
        {
          const requestedLimit =
            typeof intent.entities.inbox_limit === 'number' && Number.isFinite(intent.entities.inbox_limit)
              ? Math.max(1, Math.min(Math.floor(intent.entities.inbox_limit), 20))
              : 20;
        return {
          summary: 'Scan unread Gmail inbox and normalize queue items.',
          riskTier: 0,
          requiresConfirmation: false,
          confirmationPrompt: '',
          steps: [
            {
              stepId: 'step_gmail_unread',
              actionId: 'gmail.list_unread',
              description: 'List unread Gmail threads.',
              riskTier: 0,
              input: {
                query: typeof intent.entities.query === 'string' ? intent.entities.query : 'is:unread',
                limit: requestedLimit,
              },
            },
          ],
        };
      }
      case 'draft_email':
        return {
          summary: 'Create email draft.',
          riskTier: 1,
          requiresConfirmation: false,
          confirmationPrompt: 'Create draft reply?',
          steps: [
            {
              stepId: 'step_gmail_draft',
              actionId: intent.providerHint === 'apple_mail' ? 'mail.create_draft_reply' : 'gmail.create_draft_reply',
              description: 'Create provider draft.',
              riskTier: 1,
              input: {
                body: typeof intent.entities.body === 'string' ? intent.entities.body : '',
                thread_id: typeof intent.entities.thread_id === 'string' ? intent.entities.thread_id : undefined,
              },
            },
          ],
        };
      case 'send_email':
        return {
          summary: 'Send draft email using provider.',
          riskTier: 2,
          requiresConfirmation: true,
          confirmationPrompt: 'Say "Send now" and confirm on screen to send.',
          steps: [
            {
              stepId: 'step_send_email',
              actionId: 'gmail.send_draft',
              description: 'Send Gmail draft.',
              riskTier: 2,
              input: {
                draft_id: typeof intent.entities.draft_id === 'string' ? intent.entities.draft_id : '',
              },
            },
          ],
        };
      // ── EFOS Provenance-Native Intents ──
      case 'diagnose_drift':
        return {
          summary: 'Gather drift evidence and create attested recommendation.',
          riskTier: 0,
          requiresConfirmation: false,
          steps: [
            { stepId: 'step_efos_gather', actionId: 'efos.gather_drift_evidence', description: 'Gather diagnostic evidence bundle.', riskTier: 0, input: { printer_id: intent.entities.printer_id ?? '' } },
            { stepId: 'step_efos_recommend', actionId: 'efos.create_recommendation', description: 'Create attested recommendation.', riskTier: 0, input: { printer_id: intent.entities.printer_id ?? '' } },
          ],
        };
      case 'analyze_color':
        return {
          summary: 'Analyze color state for printer.',
          riskTier: 0,
          requiresConfirmation: false,
          steps: [
            { stepId: 'step_efos_gather_color', actionId: 'efos.gather_drift_evidence', description: 'Gather color evidence.', riskTier: 0, input: { printer_id: intent.entities.printer_id ?? '' } },
          ],
        };
      case 'recommend_maintenance':
        return {
          summary: 'Generate maintenance recommendation.',
          riskTier: 0,
          requiresConfirmation: false,
          steps: [
            { stepId: 'step_efos_gather_maint', actionId: 'efos.gather_drift_evidence', description: 'Gather maintenance evidence.', riskTier: 0, input: { printer_id: intent.entities.printer_id ?? '' } },
            { stepId: 'step_efos_recommend_maint', actionId: 'efos.create_recommendation', description: 'Create maintenance recommendation.', riskTier: 0, input: { printer_id: intent.entities.printer_id ?? '' } },
          ],
        };
      case 'explain_incident':
        return {
          summary: 'Build case file for incident investigation.',
          riskTier: 0,
          requiresConfirmation: false,
          steps: [
            { stepId: 'step_efos_gather_incident', actionId: 'efos.gather_drift_evidence', description: 'Gather incident evidence.', riskTier: 0, input: { printer_id: intent.entities.printer_id ?? '' } },
            { stepId: 'step_efos_case', actionId: 'efos.build_case_file', description: 'Build forensic case file.', riskTier: 0, input: { printer_id: intent.entities.printer_id ?? '', incident_id: intent.entities.incident_id ?? null } },
          ],
        };
      case 'printer_fleet':
        return {
          summary: 'Report fleet-wide printer risk status.',
          riskTier: 0,
          requiresConfirmation: false,
          steps: [
            { stepId: 'step_efos_fleet', actionId: 'efos.printer_fleet', description: 'Get fleet risk overview.', riskTier: 0, input: {} },
          ],
        };
      case 'predict_eta':
        return {
          summary: 'Predict job completion ETA.',
          riskTier: 0,
          requiresConfirmation: false,
          steps: [
            { stepId: 'step_efos_eta', actionId: 'efos.predict_eta', description: 'Estimate job completion time.', riskTier: 0, input: { job_id: intent.entities.job_id ?? '' } },
          ],
        };
      case 'risk_assessment':
        return {
          summary: 'Assess risk for printer.',
          riskTier: 0,
          requiresConfirmation: false,
          steps: [
            { stepId: 'step_efos_gather_risk', actionId: 'efos.gather_drift_evidence', description: 'Gather evidence for risk assessment.', riskTier: 0, input: { printer_id: intent.entities.printer_id ?? '' } },
            { stepId: 'step_efos_assess', actionId: 'efos.assess_risk', description: 'Compute risk score.', riskTier: 0, input: { printer_id: intent.entities.printer_id ?? '' } },
          ],
        };
      case 'raise_incident':
        return {
          summary: 'Raise new EFOS incident.',
          riskTier: 1,
          requiresConfirmation: false,
          confirmationPrompt: 'Raise a new incident for this printer?',
          steps: [
            { stepId: 'step_efos_gather_inc', actionId: 'efos.gather_drift_evidence', description: 'Gather evidence before raising.', riskTier: 0, input: { printer_id: intent.entities.printer_id ?? '' } },
            { stepId: 'step_efos_raise', actionId: 'efos.raise_incident', description: 'Raise incident.', riskTier: 1, input: { printer_id: intent.entities.printer_id ?? '', severity: intent.entities.severity ?? 'warning', category: intent.entities.category ?? 'general', summary: intent.entities.summary ?? '' } },
          ],
        };
      case 'build_case_file':
        return {
          summary: 'Build forensic case file.',
          riskTier: 0,
          requiresConfirmation: false,
          steps: [
            { stepId: 'step_efos_gather_case', actionId: 'efos.gather_drift_evidence', description: 'Gather evidence for case file.', riskTier: 0, input: { printer_id: intent.entities.printer_id ?? '' } },
            { stepId: 'step_efos_build_case', actionId: 'efos.build_case_file', description: 'Build case file.', riskTier: 0, input: { printer_id: intent.entities.printer_id ?? '', incident_id: intent.entities.incident_id ?? null } },
          ],
        };
      case 'propose_change':
        return {
          summary: 'Propose EFOS change request.',
          riskTier: 1,
          requiresConfirmation: false,
          confirmationPrompt: 'Propose a change request?',
          steps: [
            { stepId: 'step_efos_gather_change', actionId: 'efos.gather_drift_evidence', description: 'Gather evidence for change proposal.', riskTier: 0, input: { printer_id: intent.entities.printer_id ?? '' } },
            { stepId: 'step_efos_propose', actionId: 'efos.propose_change_request', description: 'Propose change request.', riskTier: 1, input: { printer_id: intent.entities.printer_id ?? '', description: intent.entities.description ?? '' } },
          ],
        };
      case 'generate_poq':
        return {
          summary: 'Generate Proof-of-Quality certificate.',
          riskTier: 1,
          requiresConfirmation: false,
          confirmationPrompt: 'Generate PoQ certificate for this job?',
          steps: [
            { stepId: 'step_efos_poq_gen', actionId: 'efos.generate_poq', description: 'Generate PoQ certificate.', riskTier: 1, input: { job_id: intent.entities.job_id ?? '' } },
          ],
        };
      case 'verify_poq':
        return {
          summary: 'Verify Proof-of-Quality certificate.',
          riskTier: 0,
          requiresConfirmation: false,
          steps: [
            { stepId: 'step_efos_poq_verify', actionId: 'efos.verify_poq', description: 'Verify PoQ certificate.', riskTier: 0, input: { certificate_id: intent.entities.certificate_id ?? '' } },
          ],
        };

      case 'custom':
      default:
        return {
          summary: 'No deterministic action resolved.',
          riskTier: 0,
          requiresConfirmation: false,
          confirmationPrompt: '',
          steps: [],
        };
    }
  }
}

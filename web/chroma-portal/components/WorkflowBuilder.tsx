'use client';

/**
 * Workflow Automation Builder
 *
 * Visual drag-and-drop automation builder - create powerful workflows
 * without code. Think Zapier meets admin panel.
 */

import { useState } from 'react';

// Workflow Types
type TriggerType = 'user_created' | 'order_placed' | 'payment_received' | 'nft_minted' | 'certification_submitted' | 'schedule';
type ConditionType = 'amount_greater' | 'amount_less' | 'country_equals' | 'role_equals' | 'status_equals' | 'time_after' | 'count_greater';
type ActionType = 'send_email' | 'send_slack' | 'suspend_user' | 'approve_cert' | 'mint_nft' | 'create_order' | 'webhook' | 'update_status';

interface WorkflowTrigger {
  id: string;
  type: TriggerType;
  config: Record<string, any>;
}

interface WorkflowCondition {
  id: string;
  type: ConditionType;
  field: string;
  operator: string;
  value: any;
}

interface WorkflowAction {
  id: string;
  type: ActionType;
  config: Record<string, any>;
}

interface Workflow {
  id: string;
  name: string;
  description: string;
  enabled: boolean;
  trigger: WorkflowTrigger;
  conditions: WorkflowCondition[];
  actions: WorkflowAction[];
  created_at: string;
  last_run?: string;
  run_count: number;
}

export function WorkflowBuilder() {
  const [workflows, setWorkflows] = useState<Workflow[]>([]);
  const [isCreating, setIsCreating] = useState(false);
  const [currentWorkflow, setCurrentWorkflow] = useState<Partial<Workflow> | null>(null);

  // Available triggers
  const triggerTemplates = [
    { type: 'user_created', icon: '👤', label: 'User Created', description: 'When a new user signs up' },
    { type: 'order_placed', icon: '📦', label: 'Order Placed', description: 'When a customer places an order' },
    { type: 'payment_received', icon: '💰', label: 'Payment Received', description: 'When payment is confirmed' },
    { type: 'nft_minted', icon: '🎨', label: 'NFT Minted', description: 'When an NFT is minted' },
    { type: 'certification_submitted', icon: '✓', label: 'Certification Submitted', description: 'When cert request submitted' },
    { type: 'schedule', icon: '⏰', label: 'Schedule', description: 'Run on a schedule (cron)' },
  ];

  // Available conditions
  const conditionTemplates = [
    { type: 'amount_greater', label: 'Amount >', description: 'Value is greater than' },
    { type: 'amount_less', label: 'Amount <', description: 'Value is less than' },
    { type: 'country_equals', label: 'Country =', description: 'Country matches' },
    { type: 'role_equals', label: 'Role =', description: 'User role matches' },
    { type: 'status_equals', label: 'Status =', description: 'Status matches' },
  ];

  // Available actions
  const actionTemplates = [
    { type: 'send_email', icon: '📧', label: 'Send Email', description: 'Send an email notification' },
    { type: 'send_slack', icon: '💬', label: 'Send Slack Message', description: 'Post to Slack channel' },
    { type: 'suspend_user', icon: '🚫', label: 'Suspend User', description: 'Suspend the user account' },
    { type: 'approve_cert', icon: '✅', label: 'Approve Certification', description: 'Auto-approve certification' },
    { type: 'mint_nft', icon: '🎨', label: 'Mint NFT', description: 'Trigger NFT minting' },
    { type: 'webhook', icon: '🔗', label: 'Call Webhook', description: 'HTTP POST to webhook URL' },
    { type: 'update_status', icon: '🔄', label: 'Update Status', description: 'Change record status' },
  ];

  // Preset workflow templates
  const workflowTemplates = [
    {
      name: 'Auto-approve Small Orders',
      description: 'Automatically approve orders under $100',
      trigger: { type: 'order_placed', config: {} },
      conditions: [{ field: 'amount', operator: '<', value: 100 }],
      actions: [{ type: 'update_status', config: { status: 'approved' } }],
    },
    {
      name: 'High-Value Alert',
      description: 'Notify Slack when payment over $5000',
      trigger: { type: 'payment_received', config: {} },
      conditions: [{ field: 'amount', operator: '>', value: 5000 }],
      actions: [{ type: 'send_slack', config: { channel: '#alerts', message: 'High-value payment received' } }],
    },
    {
      name: 'Welcome Email',
      description: 'Send welcome email to new users',
      trigger: { type: 'user_created', config: {} },
      conditions: [],
      actions: [{ type: 'send_email', config: { template: 'welcome', to: '{{user.email}}' } }],
    },
    {
      name: 'Auto-mint Certified NFTs',
      description: 'Mint NFT when certification approved',
      trigger: { type: 'certification_submitted', config: {} },
      conditions: [{ field: 'status', operator: '=', value: 'approved' }],
      actions: [{ type: 'mint_nft', config: { queue: 'high-priority' } }],
    },
  ];

  const startCreatingWorkflow = (template?: any) => {
    if (template) {
      setCurrentWorkflow({
        id: `workflow_${Date.now()}`,
        name: template.name,
        description: template.description,
        enabled: true,
        trigger: { id: `trigger_${Date.now()}`, type: template.trigger.type as TriggerType, config: template.trigger.config },
        conditions: template.conditions.map((c: any, i: number) => ({
          id: `cond_${i}`,
          type: c.operator === '>' ? 'amount_greater' : c.operator === '<' ? 'amount_less' : 'amount_greater',
          field: c.field,
          operator: c.operator,
          value: c.value,
        })),
        actions: template.actions.map((a: any, i: number) => ({
          id: `action_${i}`,
          type: a.type as ActionType,
          config: a.config,
        })),
        created_at: new Date().toISOString(),
        run_count: 0,
      });
    } else {
      setCurrentWorkflow({
        id: `workflow_${Date.now()}`,
        name: '',
        description: '',
        enabled: true,
        trigger: { id: `trigger_${Date.now()}`, type: 'user_created', config: {} },
        conditions: [],
        actions: [],
        created_at: new Date().toISOString(),
        run_count: 0,
      });
    }
    setIsCreating(true);
  };

  const saveWorkflow = () => {
    if (currentWorkflow && currentWorkflow.name) {
      setWorkflows(prev => [...prev, currentWorkflow as Workflow]);
      setIsCreating(false);
      setCurrentWorkflow(null);
      alert('Workflow saved! It will run automatically when triggered.');
    }
  };

  const toggleWorkflow = (id: string) => {
    setWorkflows(prev =>
      prev.map(w => w.id === id ? { ...w, enabled: !w.enabled } : w)
    );
  };

  const deleteWorkflow = (id: string) => {
    if (confirm('Delete this workflow?')) {
      setWorkflows(prev => prev.filter(w => w.id !== id));
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-2xl font-bold text-arc-text-1">Workflow Automation</h2>
          <p className="text-arc-text-2 mt-1">Create powerful automations without code</p>
        </div>

        <button
          onClick={() => startCreatingWorkflow()}
          className="px-6 py-3 bg-gradient-to-r from-arc-gold-3 to-arc-info text-white rounded-[var(--arc-radius-button)] hover:from-arc-gold-3 hover:to-arc-info font-medium shadow-[var(--arc-shadow-card-hover)] hover:shadow-[var(--arc-shadow-panel)] transition-all"
        >
          ⚡ Create Workflow
        </button>
      </div>

      {/* Quick Templates */}
      {!isCreating && workflows.length === 0 && (
        <div className="bg-gradient-to-br from-arc-gold-dim to-arc-info-dim rounded-[var(--arc-radius-button)] p-6 border border-arc-gold-border">
          <h3 className="text-lg font-semibold mb-4 text-arc-gold-3">🚀 Quick Start Templates</h3>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {workflowTemplates.map((template, idx) => (
              <button
                key={idx}
                onClick={() => startCreatingWorkflow(template)}
                className="text-left p-4 bg-arc-bg-2 rounded-[var(--arc-radius-button)] border border-arc-gold-border hover:border-arc-gold-1 hover:shadow-[var(--arc-shadow-card)] transition-all group"
              >
                <h4 className="font-semibold text-arc-text-1 group-hover:text-arc-gold-1 transition-colors">
                  {template.name}
                </h4>
                <p className="text-sm text-arc-text-2 mt-1">{template.description}</p>
                <div className="mt-3 flex items-center gap-2 text-xs text-arc-gold-1">
                  <span>Click to customize →</span>
                </div>
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Workflow Builder Modal */}
      {isCreating && currentWorkflow && (
        <div className="fixed inset-0 bg-black bg-opacity-50 z-50 flex items-center justify-center p-4">
          <div className="bg-arc-bg-2 rounded-[var(--arc-radius-card)] shadow-2xl w-full max-w-4xl max-h-[90vh] overflow-y-auto">
            {/* Builder Header */}
            <div className="bg-gradient-to-r from-arc-gold-3 to-arc-info p-6 rounded-t-xl">
              <h2 className="text-2xl font-bold text-white">Workflow Builder</h2>
              <p className="text-arc-gold-2 mt-1">Design your automation flow</p>
            </div>

            <div className="p-6 space-y-6">
              {/* Workflow Info */}
              <div className="space-y-4">
                <div>
                  <label className="block text-sm font-medium text-arc-text-2 mb-2">Workflow Name</label>
                  <input
                    type="text"
                    value={currentWorkflow.name}
                    onChange={(e) => setCurrentWorkflow({ ...currentWorkflow, name: e.target.value })}
                    placeholder="e.g., High-Value Order Alert"
                    className="w-full px-4 py-2 border border-arc-border-2 rounded-[var(--arc-radius-button)] focus:outline-none focus:ring-2 focus:ring-arc-gold-1"
                  />
                </div>

                <div>
                  <label className="block text-sm font-medium text-arc-text-2 mb-2">Description</label>
                  <input
                    type="text"
                    value={currentWorkflow.description}
                    onChange={(e) => setCurrentWorkflow({ ...currentWorkflow, description: e.target.value })}
                    placeholder="What does this workflow do?"
                    className="w-full px-4 py-2 border border-arc-border-2 rounded-[var(--arc-radius-button)] focus:outline-none focus:ring-2 focus:ring-arc-gold-1"
                  />
                </div>
              </div>

              {/* Visual Flow */}
              <div className="space-y-4">
                {/* Trigger */}
                <div className="bg-arc-success-dim border-2 border-arc-success rounded-[var(--arc-radius-button)] p-4">
                  <div className="flex items-center gap-2 mb-3">
                    <span className="text-2xl">🔔</span>
                    <h3 className="font-semibold text-arc-success">TRIGGER</h3>
                    <span className="text-xs text-arc-success">When this happens</span>
                  </div>

                  <select
                    value={currentWorkflow.trigger?.type}
                    onChange={(e) => setCurrentWorkflow({
                      ...currentWorkflow,
                      trigger: { ...currentWorkflow.trigger!, type: e.target.value as TriggerType }
                    })}
                    className="w-full px-4 py-2 border border-arc-success rounded-[var(--arc-radius-button)] bg-arc-bg-2 focus:outline-none focus:ring-2 focus:ring-arc-success"
                  >
                    {triggerTemplates.map(t => (
                      <option key={t.type} value={t.type}>
                        {t.icon} {t.label} - {t.description}
                      </option>
                    ))}
                  </select>
                </div>

                {/* Arrow */}
                <div className="flex justify-center">
                  <div className="text-4xl text-arc-text-3">↓</div>
                </div>

                {/* Conditions */}
                <div className="bg-arc-warning-dim border-2 border-arc-warning rounded-[var(--arc-radius-button)] p-4">
                  <div className="flex items-center gap-2 mb-3">
                    <span className="text-2xl">🎯</span>
                    <h3 className="font-semibold text-arc-warning">CONDITIONS</h3>
                    <span className="text-xs text-arc-gold-1">Only if these are true</span>
                  </div>

                  {currentWorkflow.conditions && currentWorkflow.conditions.length > 0 ? (
                    <div className="space-y-2">
                      {currentWorkflow.conditions.map((cond, idx) => (
                        <div key={cond.id} className="bg-arc-bg-2 p-3 rounded border border-arc-warning flex items-center gap-2">
                          <input
                            type="text"
                            value={cond.field}
                            placeholder="Field"
                            className="flex-1 px-2 py-1 border border-arc-border-2 rounded text-sm"
                            readOnly
                          />
                          <span className="text-arc-text-3">{cond.operator}</span>
                          <input
                            type="text"
                            value={cond.value}
                            placeholder="Value"
                            className="flex-1 px-2 py-1 border border-arc-border-2 rounded text-sm"
                            readOnly
                          />
                        </div>
                      ))}
                    </div>
                  ) : (
                    <p className="text-sm text-arc-warning">No conditions (workflow runs for all triggers)</p>
                  )}
                </div>

                {/* Arrow */}
                <div className="flex justify-center">
                  <div className="text-4xl text-arc-text-3">↓</div>
                </div>

                {/* Actions */}
                <div className="bg-arc-info-dim border-2 border-arc-info rounded-[var(--arc-radius-button)] p-4">
                  <div className="flex items-center gap-2 mb-3">
                    <span className="text-2xl">⚡</span>
                    <h3 className="font-semibold text-arc-info">ACTIONS</h3>
                    <span className="text-xs text-arc-info">Then do this</span>
                  </div>

                  {currentWorkflow.actions && currentWorkflow.actions.length > 0 ? (
                    <div className="space-y-2">
                      {currentWorkflow.actions.map((action) => {
                        const template = actionTemplates.find(t => t.type === action.type);
                        return (
                          <div key={action.id} className="bg-arc-bg-2 p-3 rounded border border-arc-info flex items-center gap-3">
                            <span className="text-2xl">{template?.icon}</span>
                            <div className="flex-1">
                              <p className="font-medium text-arc-text-1">{template?.label}</p>
                              <p className="text-xs text-arc-text-2">{template?.description}</p>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  ) : (
                    <p className="text-sm text-arc-info">No actions configured</p>
                  )}
                </div>
              </div>

              {/* Actions */}
              <div className="flex gap-3 pt-4 border-t border-arc-border-1">
                <button
                  onClick={() => {
                    setIsCreating(false);
                    setCurrentWorkflow(null);
                  }}
                  className="flex-1 px-6 py-3 bg-arc-bg-2 text-arc-text-2 rounded-[var(--arc-radius-button)] hover:bg-arc-bg-3 font-medium"
                >
                  Cancel
                </button>
                <button
                  onClick={saveWorkflow}
                  disabled={!currentWorkflow.name}
                  className="flex-1 px-6 py-3 bg-gradient-to-r from-arc-gold-3 to-arc-info text-white rounded-[var(--arc-radius-button)] hover:from-arc-gold-3 hover:to-arc-info font-medium disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  Save Workflow
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Existing Workflows */}
      {workflows.length > 0 && (
        <div className="bg-arc-bg-2 rounded-[var(--arc-radius-button)] shadow">
          <div className="p-6 border-b border-arc-border-1">
            <h3 className="text-lg font-semibold">Your Workflows</h3>
            <p className="text-sm text-arc-text-2 mt-1">{workflows.length} automation{workflows.length !== 1 ? 's' : ''} configured</p>
          </div>

          <div className="divide-y divide-arc-border-1">
            {workflows.map((workflow) => (
              <div key={workflow.id} className="p-6 hover:bg-arc-bg-1 transition-colors">
                <div className="flex items-start justify-between">
                  <div className="flex-1">
                    <div className="flex items-center gap-3 mb-2">
                      <h4 className="font-semibold text-arc-text-1">{workflow.name}</h4>
                      <span className={`px-2 py-1 text-xs font-semibold rounded-full ${workflow.enabled ? 'bg-arc-success-dim text-arc-success' : 'bg-arc-bg-2 text-arc-text-1'}`}>
                        {workflow.enabled ? '✓ Active' : '○ Disabled'}
                      </span>
                    </div>

                    <p className="text-sm text-arc-text-2 mb-3">{workflow.description}</p>

                    <div className="flex items-center gap-4 text-xs text-arc-text-3">
                      <span>Runs: {workflow.run_count}</span>
                      {workflow.last_run && (
                        <span>Last run: {new Date(workflow.last_run).toLocaleString()}</span>
                      )}
                      <span>Created: {new Date(workflow.created_at).toLocaleDateString()}</span>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 ml-4">
                    <button
                      onClick={() => toggleWorkflow(workflow.id)}
                      className={`px-4 py-2 rounded-[var(--arc-radius-button)] font-medium text-sm ${workflow.enabled ? 'bg-arc-warning-dim text-arc-warning hover:bg-arc-warning-dim' : 'bg-arc-success-dim text-arc-success hover:bg-arc-success-dim'}`}
                    >
                      {workflow.enabled ? 'Disable' : 'Enable'}
                    </button>
                    <button
                      onClick={() => deleteWorkflow(workflow.id)}
                      className="px-4 py-2 bg-arc-danger-dim text-arc-danger rounded-[var(--arc-radius-button)] hover:bg-arc-danger-dim font-medium text-sm"
                    >
                      Delete
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

'use client';

/**
 * Workflows Page
 *
 * Automation management - create and manage workflow automations
 */

import { WorkflowBuilder } from '../../components/WorkflowBuilder';

export default function WorkflowsPage() {
  return (
    <div className="p-8 max-w-7xl mx-auto">
      <WorkflowBuilder />

      {/* TODO: Add workflow execution history */}
      {/* TODO: Add workflow analytics (success rate, errors) */}
      {/* TODO: Add workflow debugging/testing */}
      {/* TODO: Add workflow versioning */}
      {/* TODO: Add workflow sharing/export */}
    </div>
  );
}

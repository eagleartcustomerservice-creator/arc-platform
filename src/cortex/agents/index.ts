// agents/index.ts — barrel exports + shared AgentResult type

import type { RoutedIntent } from '../brain/intentRouter.js';

export interface AgentResult {
  agent: string;
  success: boolean;
  actions: string[];
  summary: string;
  data?: Record<string, unknown>;
}

export interface DomainAgent {
  handle(intent: RoutedIntent): Promise<AgentResult>;
}

export { FraudAgent } from './fraudAgent.js';
export { VerificationAgent } from './verificationAgent.js';
export { LicensingAgent } from './licensingAgent.js';
export { ConversationAgent } from './conversationAgent.js';
export { CommandAgent } from './commandAgent.js';

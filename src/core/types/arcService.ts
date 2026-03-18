export type ServiceDomain =
  | 'asset'
  | 'derivative'
  | 'licensing'
  | 'marketplace'
  | 'print'
  | 'identity'
  | 'fraud'
  | 'ops'
  | 'billing'
  | 'ai'
  | 'storage'
  | 'cms';

export interface ServiceContext {
  userId?: string;
  permissions?: string[];
  requestId?: string;
  traceId?: string;
  timestamp?: number;
}

export interface ServiceDescriptor {
  name: string;
  domain: ServiceDomain;
  description: string;
  version?: string;
  capabilities?: string[];
}

export interface ExecutableService<Input = unknown, Output = unknown> {
  execute(input: Input, context?: ServiceContext): Promise<Output>;
}

export interface RegisteredService<T = unknown> {
  descriptor: ServiceDescriptor;
  instance: T;
}

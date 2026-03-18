export interface ModuleDef {
  id: string;
  name: string;
  description: string;
  domain: 'recognition' | 'production' | 'commerce' | 'intelligence' | 'infrastructure';
  routePrefixes: string[];
}

export const MODULES: ModuleDef[] = [
  { id: 'vision-analysis', name: 'Vision Analysis', description: 'OpenAI Vision for style, subject, and composition extraction', domain: 'recognition', routePrefixes: ['/v1/vision', '/v1/asset-analysis'] },
  { id: 'defect-detection', name: 'Defect Detection', description: 'ML banding, color shift, and nozzle clog classification', domain: 'recognition', routePrefixes: ['/v1/defect', '/v1/quality/defect'] },
  { id: 'fingerprint-service', name: 'Fingerprint Service', description: 'Perceptual hash duplicate detection and asset verification', domain: 'recognition', routePrefixes: ['/v1/fingerprint'] },
  { id: 'metadata-extractor', name: 'Metadata Extractor', description: 'Confidence-gated AI metadata population', domain: 'recognition', routePrefixes: ['/v1/metadata'] },
  { id: 'quality-scoring', name: 'Quality Scoring', description: 'Composite scoring across 5 tiers (Museum to Basic)', domain: 'recognition', routePrefixes: ['/v1/quality'] },
  { id: 'derivative-factory', name: 'Derivative Factory', description: 'Recipe-based derivative generation with trust gates', domain: 'production', routePrefixes: ['/v1/derivatives'] },
  { id: 'print-state-machine', name: 'Print State Machine', description: 'Legal state transitions with audit trail', domain: 'production', routePrefixes: ['/v1/print'] },
  { id: 'stcc-engine', name: 'STCC Engine', description: 'Spectral thermal color calibration', domain: 'production', routePrefixes: ['/v1/efos/stcc', '/v1/efos/calibration'] },
  { id: 'sublimation-pipeline', name: 'Sublimation Pipeline', description: 'Ink-jet production pipeline state machine', domain: 'production', routePrefixes: ['/v1/efos/sublimation'] },
  { id: 'deep-zoom-tiles', name: 'Deep Zoom Tiles', description: 'Gigapixel image pyramid generation', domain: 'production', routePrefixes: ['/v1/deep-zoom', '/v1/tiles'] },
  { id: 'certificate-pdf', name: 'Certificate PDF', description: 'RSA-2048 signed certificates with QR verification', domain: 'production', routePrefixes: ['/v1/certificates'] },
  { id: 'fraud-detection', name: 'Fraud Detection', description: 'GAN detection, reverse image search, risk scoring', domain: 'commerce', routePrefixes: ['/v1/fraud'] },
  { id: 'rights-engine', name: 'Rights Engine', description: 'REL policy evaluator with deny-wins ABAC', domain: 'commerce', routePrefixes: ['/v1/rights'] },
  { id: 'order-matching', name: 'Order Matching Engine', description: 'Continuous double auction for fractional shares', domain: 'commerce', routePrefixes: ['/v1/fractional', '/v1/secondary-market'] },
  { id: 'recommendation-engine', name: 'Recommendation Engine', description: 'Collaborative + content-based recommendations', domain: 'commerce', routePrefixes: ['/v1/recommendations', '/v1/discover'] },
  { id: 'passport-service', name: 'Passport Service', description: 'Asset passport issuance and confidence vectors', domain: 'commerce', routePrefixes: ['/v1/passport'] },
  { id: 'cortex-ai', name: 'Cortex AI', description: 'Autonomous task engine, 6 agents, knowledge graph', domain: 'intelligence', routePrefixes: ['/v1/cortex'] },
  { id: 'turnaround-prediction', name: 'Turnaround Prediction', description: 'ETA prediction using historical duration analysis', domain: 'intelligence', routePrefixes: ['/v1/turnaround', '/v1/eta'] },
  { id: 'hybrid-search', name: 'Hybrid Search', description: 'Lexical + vector similarity search', domain: 'intelligence', routePrefixes: ['/v1/search', '/v1/hub/search'] },
  { id: 'etl-orchestrator', name: 'ETL Orchestrator', description: 'Job orchestration with retry and deadletter', domain: 'infrastructure', routePrefixes: ['/v1/etl'] },
];

export const MODULE_DOMAIN_LABELS: Record<string, string> = {
  recognition: 'Recognition & Analysis',
  production: 'Production & Rendering',
  commerce: 'Commerce & Rights',
  intelligence: 'Intelligence',
  infrastructure: 'Infrastructure',
};

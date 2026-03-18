import Ajv from 'ajv';
import { CortexRepo } from '../../storage/cortexRepo.js';
import { FactsCollector } from './FactsCollector.js';
import { classifyAudience } from './AudienceClassifier.js';
import { JccNarrator } from './JccNarrator.js';
import { verifyBriefing } from './JccVerifier.js';
import { jccBriefingV1Schema } from '../../../schemas/jcc.v1.js';
import type { JccAudienceMode, JccTone, JccResult } from '../../domain/jcc.js';

export class JccService {
  private readonly factsCollector: FactsCollector;
  private readonly narrator: JccNarrator;
  private readonly validateBriefing: ReturnType<Ajv['compile']>;

  constructor(private readonly repo: CortexRepo) {
    this.factsCollector = new FactsCollector();
    this.narrator = new JccNarrator();

    const ajv = new Ajv({ allErrors: true });
    this.validateBriefing = ajv.compile(jccBriefingV1Schema);
  }

  async generateBriefing(input: {
    runId: string;
    audience?: JccAudienceMode;
    tone?: JccTone;
    includeTechnicalAppendix?: boolean;
  }): Promise<JccResult> {
    const runDetail = this.repo.getRunDetail(input.runId);
    if (!runDetail) {
      throw new Error(`Run not found: ${input.runId}`);
    }

    const facts = this.factsCollector.collect(runDetail);
    const classification = classifyAudience(facts, input.audience, input.tone);
    const briefing = this.narrator.buildBriefing({
      facts,
      audience: classification.audience,
      tone: classification.tone,
      includeTechnicalAppendix: input.includeTechnicalAppendix,
    });
    const verification = verifyBriefing(briefing);
    const schemaValid = this.validateBriefing(verification.briefing) as boolean;

    return {
      briefing: verification.briefing,
      verification,
      schemaValid,
      schemaErrors: schemaValid ? undefined : (this.validateBriefing.errors ?? undefined),
    };
  }
}

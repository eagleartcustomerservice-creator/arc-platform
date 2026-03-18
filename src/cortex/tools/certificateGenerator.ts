// certificateGenerator.ts
// Generates authenticity certificates based on reasoning results.

import type Database from 'better-sqlite3';

function safeQuery<T>(fn: () => T | Promise<T>, fallback: T): Promise<T> {
  try {
    const result = fn();
    return result instanceof Promise ? result.catch(() => fallback) : Promise.resolve(result);
  } catch { return Promise.resolve(fallback); }
}

interface CertificateDeps {
  db: Database.Database;
}

export async function createCertificate(
  assetId: string,
  score: number,
  deps?: CertificateDeps,
): Promise<any> {
  if (!deps?.db) {
    return { assetId, score, status: 'no_db' };
  }

  const { CertificationService } = await import('../../services/certification.js');
  const certService = new CertificationService(deps.db);

  const master = await safeQuery(
    () => deps.db.prepare('SELECT * FROM master_assets WHERE master_id = ?').get(assetId) as any,
    null,
  );
  if (!master) {
    return { assetId, score, status: 'asset_not_found' };
  }

  const result = await safeQuery(
    () => certService.issueCertificate({
      masterId: assetId,
      captureData: {
        lightTemperature: 5000,
        colorProfile: 'sRGB',
        cameraSystem: 'automated',
        polarizationApplied: false,
        colorAccuracyDeltaE: 1.0,
        resolutionPPI: 300,
      },
      technicianPersonId: master.creator_person_id,
    }),
    null,
  );

  if (!result) {
    return { assetId, score, status: 'issuance_failed' };
  }

  return {
    assetId,
    score,
    status: 'issued',
    certificateId: (result as any).certificateId ?? (result as any).certificate_id,
    precisionLevel: (result as any).precisionLevel ?? (result as any).precision_level,
  };
}

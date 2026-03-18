// licenseManager.ts
// Handles licensing operations such as granting, revoking, and querying
// active licenses.

import type Database from 'better-sqlite3';

function safeQuery<T>(fn: () => T, fallback: T): T {
  try { return fn(); } catch { return fallback; }
}

interface LicenseManagerDeps {
  db: Database.Database;
}

export async function manageLicense(
  action: string,
  details: any,
  deps?: LicenseManagerDeps,
): Promise<any> {
  if (!deps?.db) {
    return { action, details, status: 'no_db' };
  }

  const { EnterpriseLicensingService } = await import('../../services/enterpriseLicensing.js');
  const svc = new EnterpriseLicensingService(deps.db);

  switch (action) {
    case 'create': {
      const agreementId = safeQuery(
        () => svc.createLicense(details),
        null,
      );
      return agreementId
        ? { action, status: 'created', agreementId }
        : { action, status: 'create_failed' };
    }

    case 'activate': {
      safeQuery(() => svc.activateLicense(details.agreement_id, details.contract_url), undefined);
      const license = safeQuery(() => svc.getLicense(details.agreement_id), null);
      return license
        ? { action, status: 'activated', license }
        : { action, status: 'activate_failed' };
    }

    case 'terminate': {
      safeQuery(() => svc.terminateLicense(details.agreement_id, details.reason), undefined);
      return { action, status: 'terminated', agreementId: details.agreement_id };
    }

    case 'query': {
      const license = safeQuery(() => svc.getLicense(details.agreement_id), null);
      return license
        ? { action, status: 'found', license }
        : { action, status: 'not_found' };
    }

    case 'track_usage': {
      const eventId = safeQuery(() => svc.trackUsage(details), null);
      return eventId
        ? { action, status: 'tracked', eventId }
        : { action, status: 'track_failed' };
    }

    case 'revenue_summary': {
      const summary = safeQuery(() => svc.getLicenseRevenueSummary(details), null);
      return { action, status: 'ok', summary };
    }

    default:
      return { action, status: 'unknown_action', details };
  }
}

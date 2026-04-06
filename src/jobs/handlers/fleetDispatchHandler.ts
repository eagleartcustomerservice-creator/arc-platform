/**
 * fleet.v1 job handler
 *
 * Reads the dispatch_package from the job's payload_json, POSTs it to the
 * Enterprise Fleet sidecar at EF_SIDECAR_URL/fleet/dispatch, and returns
 * the result so the worker can write it to result_json.
 */

interface EFFleetResult {
  result_id: string;
  dispatch_id: string;
  project_title: string;
  status: string;
  specialist_results: unknown[];
  compliance_record_id: string;
  timestamp: string;
}

export async function handleFleetDispatch(
  job: { job_id: string; job_type: string; payload_json: string },
  _db: any,
  log: any,
): Promise<EFFleetResult> {
  const efUrl = process.env.EF_SIDECAR_URL ?? 'http://localhost:8080';
  const endpoint = `${efUrl}/fleet/dispatch`;

  let payload: unknown;
  try {
    payload = JSON.parse(job.payload_json);
  } catch {
    throw new Error(`fleet.v1 job ${job.job_id}: invalid payload_json — not valid JSON`);
  }

  log.info?.({ job_id: job.job_id, endpoint }, 'fleet.v1 dispatching job');

  const response = await fetch(endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(120_000),
  });

  if (!response.ok) {
    const body = await response.text().catch(() => '');
    throw new Error(
      `fleet.v1 job ${job.job_id}: EF sidecar returned ${response.status} — ${body}`,
    );
  }

  const result = await response.json() as EFFleetResult;

  log.info?.(
    {
      job_id: job.job_id,
      status: result.status,
      specialist_count: result.specialist_results?.length ?? 0,
    },
    'fleet.v1 job complete',
  );

  return result;
}

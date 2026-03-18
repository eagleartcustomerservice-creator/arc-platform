import { randomUUID } from 'crypto';
import type {
  ManufacturingEvent,
  ManufacturingEventStage,
  ManufacturingEventStatus,
  SensorReading,
  SensorReadingType,
  PressSensorData,
} from '../types/fsmaHardware.js';

export class ManufacturingEventLogger {
  private db: any;
  private logger: any;

  constructor(db: any, logger?: any) {
    this.db = db;
    this.logger = logger || console;
  }

  logEvent(
    sublimationJobId: string,
    stage: ManufacturingEventStage,
    status: ManufacturingEventStatus,
    durationMs?: number,
    metadata?: Record<string, unknown>,
  ): ManufacturingEvent {
    const id = randomUUID();
    const now = new Date().toISOString();
    const metadataJson = metadata ? JSON.stringify(metadata) : null;

    this.db.prepare(`
      INSERT INTO efos_manufacturing_events (
        event_id, sublimation_job_id, stage, status, duration_ms, metadata_json, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?)
    `).run(id, sublimationJobId, stage, status, durationMs ?? null, metadataJson, now);

    return this.db.prepare(
      'SELECT * FROM efos_manufacturing_events WHERE event_id = ?',
    ).get(id) as ManufacturingEvent;
  }

  logSensorReading(
    sublimationJobId: string,
    deviceProfileId: string,
    readingType: SensorReadingType,
    sensorData: PressSensorData,
  ): SensorReading {
    const id = randomUUID();
    const now = new Date().toISOString();

    this.db.prepare(`
      INSERT INTO efos_sensor_readings (
        reading_id, sublimation_job_id, device_profile_id,
        press_temp_f, press_pressure_psi, ambient_temp_f, ambient_humidity,
        reading_type, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      id, sublimationJobId, deviceProfileId,
      sensorData.tempF, sensorData.pressurePsi,
      sensorData.ambientTempF, sensorData.ambientHumidity,
      readingType, now,
    );

    return this.db.prepare(
      'SELECT * FROM efos_sensor_readings WHERE reading_id = ?',
    ).get(id) as SensorReading;
  }

  getJobEvents(sublimationJobId: string): ManufacturingEvent[] {
    return this.db.prepare(
      'SELECT * FROM efos_manufacturing_events WHERE sublimation_job_id = ? ORDER BY created_at',
    ).all(sublimationJobId) as ManufacturingEvent[];
  }

  getJobSensorReadings(sublimationJobId: string): SensorReading[] {
    return this.db.prepare(
      'SELECT * FROM efos_sensor_readings WHERE sublimation_job_id = ? ORDER BY created_at',
    ).all(sublimationJobId) as SensorReading[];
  }

  getNodeMetrics(deviceProfileId: string, since?: string): {
    totalJobs: number;
    completedJobs: number;
    failedJobs: number;
    passRate: number;
    avgDeltaE: number | null;
  } {
    const sinceClause = since ? 'AND e.created_at >= ?' : '';
    const params: any[] = [deviceProfileId];
    if (since) params.push(since);

    const row = this.db.prepare(`
      SELECT
        COUNT(DISTINCT j.sublimation_job_id) as total_jobs,
        COUNT(DISTINCT CASE WHEN j.production_state = 'completed' THEN j.sublimation_job_id END) as completed_jobs,
        COUNT(DISTINCT CASE WHEN j.production_state = 'failed' THEN j.sublimation_job_id END) as failed_jobs,
        AVG(j.delta_e_measured) as avg_delta_e
      FROM efos_sublimation_jobs j
      LEFT JOIN efos_manufacturing_events e ON j.sublimation_job_id = e.sublimation_job_id
      WHERE j.device_profile_id = ? ${sinceClause}
    `).get(...params) as any;

    const total = row?.total_jobs ?? 0;
    const completed = row?.completed_jobs ?? 0;

    return {
      totalJobs: total,
      completedJobs: completed,
      failedJobs: row?.failed_jobs ?? 0,
      passRate: total > 0 ? completed / total : 0,
      avgDeltaE: row?.avg_delta_e ?? null,
    };
  }
}

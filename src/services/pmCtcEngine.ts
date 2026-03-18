import type { NodeHealthMonitor, NodeHealthReport } from './nodeHealthMonitor.js';
import type { MaintenanceScheduler } from './maintenanceScheduler.js';
import type { ContinuousThermalCalibration } from './continuousThermalCalibration.js';

export interface NodeStatus {
  deviceProfileId: string;
  healthReport: NodeHealthReport;
  pendingMaintenance: any[];
  driftTrend: any[];
  productionReady: boolean;
}

export class PMCTCEngine {
  private db: any;
  private logger: any;
  private healthMonitor: NodeHealthMonitor;
  private scheduler: MaintenanceScheduler;
  private ctc: ContinuousThermalCalibration;

  constructor(
    db: any,
    logger: any,
    healthMonitor: NodeHealthMonitor,
    scheduler: MaintenanceScheduler,
    ctc: ContinuousThermalCalibration,
  ) {
    this.db = db;
    this.logger = logger || console;
    this.healthMonitor = healthMonitor;
    this.scheduler = scheduler;
    this.ctc = ctc;
  }

  runNodeHealthCheck(deviceProfileId: string): NodeHealthReport {
    const report = this.healthMonitor.evaluateNodeHealth(deviceProfileId);

    // Auto-schedule maintenance for critical alerts
    for (const alert of report.alerts) {
      if (alert.level === 'critical') {
        const task = this.metricToMaintenanceTask(alert.metric);
        this.scheduler.scheduleMaintenance(
          deviceProfileId, task, 'critical',
          alert.metric, alert.value, alert.criticalValue,
        );
        this.logger.warn?.({
          device_profile_id: deviceProfileId,
          metric: alert.metric,
          value: alert.value,
        }, 'Critical alert — maintenance auto-scheduled');
      }
    }

    return report;
  }

  processPostJobFeedback(sublimationJobId: string): void {
    const job = this.db.prepare(
      'SELECT * FROM efos_sublimation_jobs WHERE sublimation_job_id = ?',
    ).get(sublimationJobId) as any;

    if (!job) return;

    // 1. CTC profile update
    this.ctc.processJobFeedback(sublimationJobId);

    // 2. Health check
    this.runNodeHealthCheck(job.device_profile_id);
  }

  getNodeStatus(deviceProfileId: string): NodeStatus {
    const healthReport = this.healthMonitor.evaluateNodeHealth(deviceProfileId);
    const pendingMaintenance = this.scheduler.getPendingMaintenance(deviceProfileId);

    // Get drift trend from the first press profile for this device
    const pressProfile = this.db.prepare(
      `SELECT pp.press_profile_id FROM efos_sublimation_press_profiles pp
       JOIN efos_sublimation_materials m ON pp.material_id = m.material_id
       WHERE m.status = 'active' LIMIT 1`,
    ).get() as any;

    const driftTrend = pressProfile
      ? this.ctc.getProfileDriftTrend(pressProfile.press_profile_id)
      : [];

    const productionReady = this.scheduler.isNodeProductionReady(deviceProfileId)
      && healthReport.healthScore > 50;

    return {
      deviceProfileId,
      healthReport,
      pendingMaintenance,
      driftTrend,
      productionReady,
    };
  }

  runPeriodicCheck(deviceProfileId: string): NodeHealthReport {
    return this.runNodeHealthCheck(deviceProfileId);
  }

  private metricToMaintenanceTask(metric: string): string {
    switch (metric) {
      case 'press_temp_drift': return 'press_recalibration';
      case 'delta_e_avg': return 'full_calibration';
      case 'ambient_temp_range': return 'general_maintenance';
      case 'ambient_humidity_range': return 'general_maintenance';
      default: return 'general_maintenance';
    }
  }
}

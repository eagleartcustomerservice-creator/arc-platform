import { validateMutation } from "../core/validators.ts";
import { db } from "../db/connection.ts";
import { getMasterAsset } from "../db/repo.ts";
function getActor(req) {
    return {
        actor_person_id: req.headers["x-actor-id"] ?? "dev-actor",
        roles: (req.headers["x-roles"] ? String(req.headers["x-roles"]).split(",") : ["Traveler"]).map((s) => s.trim()),
    };
}
const RC = {
    DIST_ORDERS_CLEARED: "distribution_orders_cleared",
    DIST_LICENSES_CLEARED: "distribution_licenses_cleared",
    DIST_UTILITIES_CLEARED: "distribution_utilities_cleared",
};
export async function distributionStatusRoutes(app, runtime) {
    const bundle = runtime.bundle;
    app.get("/distribution/:masterId/status", async (req, reply) => {
        const actor = getActor(req);
        const gate = validateMutation(bundle, actor, {
            objectType: "System",
            objectId: "arc-core",
            field: "read",
            from: "na",
            to: "na",
            actionId: "distribution.status.read",
            reasonCode: "status_read",
            before: {},
            facts: { now: new Date().toISOString() },
        });
        if (!gate.ok)
            return reply.code(403).send(gate);
        const params = req.params;
        const masterId = String(params.masterId);
        const master = getMasterAsset(masterId);
        if (!master)
            return reply.code(404).send({ ok: false, error: "NOT_FOUND" });
        // Totals (domain rows)
        const counts = {
            orders_total: db.prepare(`SELECT COUNT(*) AS c FROM orders WHERE master_id=?`).get(masterId)?.c ?? 0,
            licenses_total: db.prepare(`SELECT COUNT(*) AS c FROM licenses WHERE master_id=?`).get(masterId)?.c ?? 0,
            utilities_total: db.prepare(`SELECT COUNT(*) AS c FROM utilities WHERE master_id=?`).get(masterId)?.c ?? 0,
        };
        // Domain "issued/granted" subsets
        // NOTE: If your orders table uses settlement_state only, adjust this to match your issuance column.
        const issued = {
            orders_issued: db
                .prepare(`SELECT COUNT(*) AS c FROM orders WHERE master_id=? AND issuance_state='issued'`)
                .get(masterId)?.c ?? 0,
            licenses_active: db
                .prepare(`SELECT COUNT(*) AS c FROM licenses WHERE master_id=? AND status='active'`)
                .get(masterId)?.c ?? 0,
            utilities_active: db
                .prepare(`SELECT COUNT(*) AS c FROM utilities WHERE master_id=? AND status='active'`)
                .get(masterId)?.c ?? 0,
        };
        // Proof existence (master-scoped)
        const hasProof = (reasonCode) => {
            const row = db.prepare(`SELECT COUNT(*) AS c, MAX(timestamp) AS newest_ts
         FROM audit_events
         WHERE object_type='Distribution' AND object_id=? AND reason_code=?`).get(masterId, reasonCode);
            return {
                present: (row?.c ?? 0) > 0,
                newest_ts: row?.newest_ts ?? null,
                count: row?.c ?? 0,
            };
        };
        const proofs = {
            orders_cleared: hasProof(RC.DIST_ORDERS_CLEARED),
            licenses_cleared: hasProof(RC.DIST_LICENSES_CLEARED),
            utilities_cleared: hasProof(RC.DIST_UTILITIES_CLEARED),
        };
        // Derived readiness:
        // Distribution transition requires these 3 closeout attestations per proofs.yaml.
        const derived = {
            orders_proof_present: proofs.orders_cleared.present,
            licenses_proof_present: proofs.licenses_cleared.present,
            utilities_proof_present: proofs.utilities_cleared.present,
        };
        const distributionReady = derived.orders_proof_present &&
            derived.licenses_proof_present &&
            derived.utilities_proof_present;
        // Operator playbook
        const nextActions = distributionReady
            ? ["distributed_transition"]
            : [
                ...(derived.orders_proof_present ? [] : ["closeout_orders"]),
                ...(derived.licenses_proof_present ? [] : ["closeout_licenses"]),
                ...(derived.utilities_proof_present ? [] : ["closeout_utilities"]),
            ];
        return reply.code(200).send({
            ok: true,
            master: {
                master_id: master.master_id,
                state: master.state,
                lifecycle_phase: master.lifecycle_phase,
                era_id: master.era_id,
                updated_at: master.updated_at,
            },
            counts,
            issued,
            proofs,
            derived: {
                ...derived,
                distribution_ready: distributionReady,
                next_actions: nextActions,
            },
            viewer: { actor_person_id: actor.actor_person_id, roles: actor.roles },
        });
    });
}

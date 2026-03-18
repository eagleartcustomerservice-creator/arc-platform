import { validateMutation } from "../core/validators.ts";
import { db } from "../db/connection.ts";
import { writeAuditEvent } from "../services/auditService.ts";
import { getMasterAsset, listUnresolvedOrders, listUnresolvedLicenses, listUnresolvedUtilities } from "../db/repo.ts";
function getActor(req) {
    return {
        actor_person_id: req.headers["x-actor-id"] ?? "dev-actor",
        roles: (req.headers["x-roles"] ? String(req.headers["x-roles"]).split(",") : ["Traveler"]).map((s) => s.trim()),
        ip_ref: req.ip,
        device_ref: req.headers["user-agent"] ?? "unknown",
    };
}
function nowIso() {
    return new Date().toISOString();
}
const RC = {
    ORDER_SETTLED: "order_settled",
    ORDER_REFUNDED: "order_refunded",
    ORDER_VOIDED: "order_voided",
    LICENSE_EXPIRED: "license_expired",
    LICENSE_REVOKED: "license_revoked",
    UTILITY_EXPIRED: "utility_expired",
    UTILITY_REVOKED: "utility_revoked",
    // Closeout attestations (master-scoped)
    DECOM_ORDERS_CLEARED: "decommission_orders_cleared",
    DECOM_LICENSES_CLEARED: "decommission_licenses_cleared",
    DECOM_UTILITIES_CLEARED: "decommission_utilities_cleared",
};
export async function decommissionRoutes(app, runtime) {
    const bundle = runtime.bundle;
    // --- STATUS ENDPOINT ---
    app.get("/decommission/:masterId/status", async (req, reply) => {
        const actor = getActor(req);
        const gate = validateMutation(bundle, actor, {
            objectType: "System",
            objectId: "arc-core",
            field: "read",
            from: "na",
            to: "na",
            actionId: "decommission.status.read",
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
        // Unresolved counts (empty set = cleared)
        const unresolvedOrders = listUnresolvedOrders(masterId);
        const unresolvedLicenses = listUnresolvedLicenses(masterId);
        const unresolvedUtilities = listUnresolvedUtilities(masterId);
        const counts = {
            orders_total: db.prepare(`SELECT COUNT(*) AS c FROM orders WHERE master_id=?`).get(masterId)?.c ?? 0,
            licenses_total: db.prepare(`SELECT COUNT(*) AS c FROM licenses WHERE master_id=?`).get(masterId)?.c ?? 0,
            utilities_total: db.prepare(`SELECT COUNT(*) AS c FROM utilities WHERE master_id=?`).get(masterId)?.c ?? 0,
            orders_unresolved: unresolvedOrders.length,
            licenses_unresolved: unresolvedLicenses.length,
            utilities_unresolved: unresolvedUtilities.length,
        };
        // Attestation proofs (existence)
        const hasProof = (reasonCode) => {
            const row = db.prepare(`SELECT COUNT(*) AS c, MAX(timestamp) AS newest_ts
         FROM audit_events
         WHERE object_type='Decommission' AND object_id=? AND reason_code=?`).get(masterId, reasonCode);
            return {
                present: (row?.c ?? 0) > 0,
                newest_ts: row?.newest_ts ?? null,
                count: row?.c ?? 0,
            };
        };
        const proofs = {
            orders_cleared: hasProof(RC.DECOM_ORDERS_CLEARED),
            licenses_cleared: hasProof(RC.DECOM_LICENSES_CLEARED),
            utilities_cleared: hasProof(RC.DECOM_UTILITIES_CLEARED),
        };
        // Archive package proof (required by proofs.yaml)
        const archiveProof = (() => {
            const row = db.prepare(`SELECT COUNT(*) AS c, MAX(timestamp) AS newest_ts
         FROM audit_events
         WHERE object_type='ArchivePackage' AND object_id=? AND reason_code IN ('restore_pass','restore_test_recorded')`).get(masterId);
            return {
                present: (row?.c ?? 0) > 0,
                newest_ts: row?.newest_ts ?? null,
                count: row?.c ?? 0,
            };
        })();
        // Derived readiness:
        // - must have no unresolved items
        // - must have closeout attestations (or can be attested if none exist)
        // - must have archive package proof
        const derived = {
            orders_clearable: counts.orders_unresolved === 0,
            licenses_clearable: counts.licenses_unresolved === 0,
            utilities_clearable: counts.utilities_unresolved === 0,
            // attestations are required by proofs.yaml, but can be created immediately if clearable
            orders_attested: proofs.orders_cleared.present,
            licenses_attested: proofs.licenses_cleared.present,
            utilities_attested: proofs.utilities_cleared.present,
            archive_package_present: archiveProof.present,
        };
        const archiveReady = derived.archive_package_present &&
            derived.orders_clearable &&
            derived.licenses_clearable &&
            derived.utilities_clearable &&
            derived.orders_attested &&
            derived.licenses_attested &&
            derived.utilities_attested;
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
            unresolved: {
                orders: unresolvedOrders,
                licenses: unresolvedLicenses,
                utilities: unresolvedUtilities,
            },
            proofs: {
                archive_package: archiveProof,
                closeouts: proofs,
            },
            derived: {
                ...derived,
                archive_ready: archiveReady,
                next_actions: archiveReady
                    ? ["archive_transition"]
                    : [
                        ...(derived.archive_package_present ? [] : ["create_archive_package_proof"]),
                        ...(derived.orders_clearable ? (derived.orders_attested ? [] : ["attest_orders_closeout"]) : ["resolve_orders"]),
                        ...(derived.licenses_clearable ? (derived.licenses_attested ? [] : ["attest_licenses_closeout"]) : ["resolve_licenses"]),
                        ...(derived.utilities_clearable ? (derived.utilities_attested ? [] : ["attest_utilities_closeout"]) : ["resolve_utilities"]),
                    ],
            },
            viewer: { actor_person_id: actor.actor_person_id, roles: actor.roles },
        });
    });
    // --- ORDERS: settle/refund/void ---
    app.post("/sop/orders/:orderId/settle", async (req, reply) => {
        const actor = getActor(req);
        const params = req.params;
        const body = req.body;
        const master = getMasterAsset(body.master_id);
        if (!master)
            return reply.code(404).send({ ok: false, error: "NOT_FOUND" });
        const v = validateMutation(bundle, actor, {
            objectType: "Order",
            objectId: params.orderId,
            field: "settlement_state",
            from: "open",
            to: "settled",
            actionId: "order.settle",
            reasonCode: RC.ORDER_SETTLED,
            note: body.note,
            before: {},
            facts: { now: nowIso() },
        });
        if (!v.ok)
            return reply.code(400).send(v);
        const before = db.prepare(`SELECT order_id, master_id, settlement_state, updated_at FROM orders WHERE order_id=?`).get(params.orderId);
        db.exec("BEGIN");
        try {
            db.prepare(`INSERT OR REPLACE INTO orders(order_id, master_id, settlement_state, updated_at) VALUES (?,?,?,?)`).run(params.orderId, body.master_id, "settled", nowIso());
            const after = db.prepare(`SELECT order_id, master_id, settlement_state, updated_at FROM orders WHERE order_id=?`).get(params.orderId);
            writeAuditEvent({
                actor,
                action: before ? "update" : "create",
                object_type: "Order",
                object_id: params.orderId,
                reason_code: RC.ORDER_SETTLED,
                note: body.note ?? null,
                before_snapshot: before ?? null,
                after_snapshot: after ?? null,
            });
            writeAuditEvent({
                actor,
                action: "update",
                object_type: "Decommission",
                object_id: body.master_id,
                reason_code: RC.ORDER_SETTLED,
                note: `Decommission proof for master ${body.master_id}`,
                before_snapshot: null,
                after_snapshot: { category: "Order", id: params.orderId, state: "settled" },
            });
            db.exec("COMMIT");
            return reply.code(200).send({ ok: true, order: after });
        }
        catch (e) {
            db.exec("ROLLBACK");
            return reply.code(500).send({ ok: false, error: "DB_ERROR", message: e?.message ?? "unknown" });
        }
    });
    app.post("/sop/orders/:orderId/refund", async (req, reply) => {
        const actor = getActor(req);
        const params = req.params;
        const body = req.body;
        const master = getMasterAsset(body.master_id);
        if (!master)
            return reply.code(404).send({ ok: false, error: "NOT_FOUND" });
        const v = validateMutation(bundle, actor, {
            objectType: "Order",
            objectId: params.orderId,
            field: "settlement_state",
            from: "open",
            to: "refunded",
            actionId: "order.refund",
            reasonCode: RC.ORDER_REFUNDED,
            note: body.note,
            before: {},
            facts: { now: nowIso() },
        });
        if (!v.ok)
            return reply.code(400).send(v);
        const before = db.prepare(`SELECT order_id, master_id, settlement_state, updated_at FROM orders WHERE order_id=?`).get(params.orderId);
        db.exec("BEGIN");
        try {
            db.prepare(`INSERT OR REPLACE INTO orders(order_id, master_id, settlement_state, updated_at) VALUES (?,?,?,?)`)
                .run(params.orderId, body.master_id, "refunded", nowIso());
            const after = db.prepare(`SELECT order_id, master_id, settlement_state, updated_at FROM orders WHERE order_id=?`).get(params.orderId);
            writeAuditEvent({
                actor,
                action: before ? "update" : "create",
                object_type: "Order",
                object_id: params.orderId,
                reason_code: RC.ORDER_REFUNDED,
                note: body.note ?? null,
                before_snapshot: before ?? null,
                after_snapshot: after ?? null,
            });
            writeAuditEvent({
                actor,
                action: "update",
                object_type: "Decommission",
                object_id: body.master_id,
                reason_code: RC.ORDER_REFUNDED,
                note: `Decommission proof for master ${body.master_id}`,
                before_snapshot: null,
                after_snapshot: { category: "Order", id: params.orderId, state: "refunded" },
            });
            db.exec("COMMIT");
            return reply.code(200).send({ ok: true, order: after });
        }
        catch (e) {
            db.exec("ROLLBACK");
            return reply.code(500).send({ ok: false, error: "DB_ERROR", message: e?.message ?? "unknown" });
        }
    });
    app.post("/sop/orders/:orderId/void", async (req, reply) => {
        const actor = getActor(req);
        const params = req.params;
        const body = req.body;
        const master = getMasterAsset(body.master_id);
        if (!master)
            return reply.code(404).send({ ok: false, error: "NOT_FOUND" });
        const v = validateMutation(bundle, actor, {
            objectType: "Order",
            objectId: params.orderId,
            field: "settlement_state",
            from: "open",
            to: "void",
            actionId: "order.void",
            reasonCode: RC.ORDER_VOIDED,
            note: body.note,
            before: {},
            facts: { now: nowIso() },
        });
        if (!v.ok)
            return reply.code(400).send(v);
        const before = db.prepare(`SELECT order_id, master_id, settlement_state, updated_at FROM orders WHERE order_id=?`).get(params.orderId);
        db.exec("BEGIN");
        try {
            db.prepare(`INSERT OR REPLACE INTO orders(order_id, master_id, settlement_state, updated_at) VALUES (?,?,?,?)`)
                .run(params.orderId, body.master_id, "void", nowIso());
            const after = db.prepare(`SELECT order_id, master_id, settlement_state, updated_at FROM orders WHERE order_id=?`).get(params.orderId);
            writeAuditEvent({
                actor,
                action: before ? "update" : "create",
                object_type: "Order",
                object_id: params.orderId,
                reason_code: RC.ORDER_VOIDED,
                note: body.note ?? null,
                before_snapshot: before ?? null,
                after_snapshot: after ?? null,
            });
            writeAuditEvent({
                actor,
                action: "update",
                object_type: "Decommission",
                object_id: body.master_id,
                reason_code: RC.ORDER_VOIDED,
                note: `Decommission proof for master ${body.master_id}`,
                before_snapshot: null,
                after_snapshot: { category: "Order", id: params.orderId, state: "void" },
            });
            db.exec("COMMIT");
            return reply.code(200).send({ ok: true, order: after });
        }
        catch (e) {
            db.exec("ROLLBACK");
            return reply.code(500).send({ ok: false, error: "DB_ERROR", message: e?.message ?? "unknown" });
        }
    });
    // --- LICENSES: expire/revoke ---
    app.post("/sop/licenses/:licenseId/expire", async (req, reply) => {
        const actor = getActor(req);
        const params = req.params;
        const body = req.body;
        const master = getMasterAsset(body.master_id);
        if (!master)
            return reply.code(404).send({ ok: false, error: "NOT_FOUND" });
        const v = validateMutation(bundle, actor, {
            objectType: "License",
            objectId: params.licenseId,
            field: "status",
            from: "active",
            to: "expired",
            actionId: "license.expire",
            reasonCode: RC.LICENSE_EXPIRED,
            note: body.note,
            before: {},
            facts: { now: nowIso() },
        });
        if (!v.ok)
            return reply.code(400).send(v);
        const before = db.prepare(`SELECT license_id, master_id, status, updated_at FROM licenses WHERE license_id=?`).get(params.licenseId);
        db.exec("BEGIN");
        try {
            db.prepare(`INSERT OR REPLACE INTO licenses(license_id, master_id, status, updated_at) VALUES (?,?,?,?)`)
                .run(params.licenseId, body.master_id, "expired", nowIso());
            const after = db.prepare(`SELECT license_id, master_id, status, updated_at FROM licenses WHERE license_id=?`).get(params.licenseId);
            writeAuditEvent({
                actor,
                action: before ? "update" : "create",
                object_type: "License",
                object_id: params.licenseId,
                reason_code: RC.LICENSE_EXPIRED,
                note: body.note ?? null,
                before_snapshot: before ?? null,
                after_snapshot: after ?? null,
            });
            writeAuditEvent({
                actor,
                action: "update",
                object_type: "Decommission",
                object_id: body.master_id,
                reason_code: RC.LICENSE_EXPIRED,
                note: `Decommission proof for master ${body.master_id}`,
                before_snapshot: null,
                after_snapshot: { category: "License", id: params.licenseId, state: "expired" },
            });
            db.exec("COMMIT");
            return reply.code(200).send({ ok: true, license: after });
        }
        catch (e) {
            db.exec("ROLLBACK");
            return reply.code(500).send({ ok: false, error: "DB_ERROR", message: e?.message ?? "unknown" });
        }
    });
    app.post("/sop/licenses/:licenseId/revoke", async (req, reply) => {
        const actor = getActor(req);
        const params = req.params;
        const body = req.body;
        const master = getMasterAsset(body.master_id);
        if (!master)
            return reply.code(404).send({ ok: false, error: "NOT_FOUND" });
        const v = validateMutation(bundle, actor, {
            objectType: "License",
            objectId: params.licenseId,
            field: "status",
            from: "active",
            to: "revoked",
            actionId: "license.revoke",
            reasonCode: RC.LICENSE_REVOKED,
            note: body.note,
            before: {},
            facts: { now: nowIso() },
        });
        if (!v.ok)
            return reply.code(400).send(v);
        const before = db.prepare(`SELECT license_id, master_id, status, updated_at FROM licenses WHERE license_id=?`).get(params.licenseId);
        db.exec("BEGIN");
        try {
            db.prepare(`INSERT OR REPLACE INTO licenses(license_id, master_id, status, updated_at) VALUES (?,?,?,?)`)
                .run(params.licenseId, body.master_id, "revoked", nowIso());
            const after = db.prepare(`SELECT license_id, master_id, status, updated_at FROM licenses WHERE license_id=?`).get(params.licenseId);
            writeAuditEvent({
                actor,
                action: before ? "update" : "create",
                object_type: "License",
                object_id: params.licenseId,
                reason_code: RC.LICENSE_REVOKED,
                note: body.note ?? null,
                before_snapshot: before ?? null,
                after_snapshot: after ?? null,
            });
            writeAuditEvent({
                actor,
                action: "update",
                object_type: "Decommission",
                object_id: body.master_id,
                reason_code: RC.LICENSE_REVOKED,
                note: `Decommission proof for master ${body.master_id}`,
                before_snapshot: null,
                after_snapshot: { category: "License", id: params.licenseId, state: "revoked" },
            });
            db.exec("COMMIT");
            return reply.code(200).send({ ok: true, license: after });
        }
        catch (e) {
            db.exec("ROLLBACK");
            return reply.code(500).send({ ok: false, error: "DB_ERROR", message: e?.message ?? "unknown" });
        }
    });
    // --- UTILITIES: expire/revoke ---
    app.post("/sop/utilities/:utilityId/expire", async (req, reply) => {
        const actor = getActor(req);
        const params = req.params;
        const body = req.body;
        const master = getMasterAsset(body.master_id);
        if (!master)
            return reply.code(404).send({ ok: false, error: "NOT_FOUND" });
        const v = validateMutation(bundle, actor, {
            objectType: "Utility",
            objectId: params.utilityId,
            field: "status",
            from: "active",
            to: "expired",
            actionId: "utility.expire",
            reasonCode: RC.UTILITY_EXPIRED,
            note: body.note,
            before: {},
            facts: { now: nowIso() },
        });
        if (!v.ok)
            return reply.code(400).send(v);
        const before = db.prepare(`SELECT utility_id, master_id, status, updated_at FROM utilities WHERE utility_id=?`).get(params.utilityId);
        db.exec("BEGIN");
        try {
            db.prepare(`INSERT OR REPLACE INTO utilities(utility_id, master_id, status, updated_at) VALUES (?,?,?,?)`)
                .run(params.utilityId, body.master_id, "expired", nowIso());
            const after = db.prepare(`SELECT utility_id, master_id, status, updated_at FROM utilities WHERE utility_id=?`).get(params.utilityId);
            writeAuditEvent({
                actor,
                action: before ? "update" : "create",
                object_type: "Utility",
                object_id: params.utilityId,
                reason_code: RC.UTILITY_EXPIRED,
                note: body.note ?? null,
                before_snapshot: before ?? null,
                after_snapshot: after ?? null,
            });
            writeAuditEvent({
                actor,
                action: "update",
                object_type: "Decommission",
                object_id: body.master_id,
                reason_code: RC.UTILITY_EXPIRED,
                note: `Decommission proof for master ${body.master_id}`,
                before_snapshot: null,
                after_snapshot: { category: "Utility", id: params.utilityId, state: "expired" },
            });
            db.exec("COMMIT");
            return reply.code(200).send({ ok: true, utility: after });
        }
        catch (e) {
            db.exec("ROLLBACK");
            return reply.code(500).send({ ok: false, error: "DB_ERROR", message: e?.message ?? "unknown" });
        }
    });
    app.post("/sop/utilities/:utilityId/revoke", async (req, reply) => {
        const actor = getActor(req);
        const params = req.params;
        const body = req.body;
        const master = getMasterAsset(body.master_id);
        if (!master)
            return reply.code(404).send({ ok: false, error: "NOT_FOUND" });
        const v = validateMutation(bundle, actor, {
            objectType: "Utility",
            objectId: params.utilityId,
            field: "status",
            from: "active",
            to: "revoked",
            actionId: "utility.revoke",
            reasonCode: RC.UTILITY_REVOKED,
            note: body.note,
            before: {},
            facts: { now: nowIso() },
        });
        if (!v.ok)
            return reply.code(400).send(v);
        const before = db.prepare(`SELECT utility_id, master_id, status, updated_at FROM utilities WHERE utility_id=?`).get(params.utilityId);
        db.exec("BEGIN");
        try {
            db.prepare(`INSERT OR REPLACE INTO utilities(utility_id, master_id, status, updated_at) VALUES (?,?,?,?)`)
                .run(params.utilityId, body.master_id, "revoked", nowIso());
            const after = db.prepare(`SELECT utility_id, master_id, status, updated_at FROM utilities WHERE utility_id=?`).get(params.utilityId);
            writeAuditEvent({
                actor,
                action: before ? "update" : "create",
                object_type: "Utility",
                object_id: params.utilityId,
                reason_code: RC.UTILITY_REVOKED,
                note: body.note ?? null,
                before_snapshot: before ?? null,
                after_snapshot: after ?? null,
            });
            writeAuditEvent({
                actor,
                action: "update",
                object_type: "Decommission",
                object_id: body.master_id,
                reason_code: RC.UTILITY_REVOKED,
                note: `Decommission proof for master ${body.master_id}`,
                before_snapshot: null,
                after_snapshot: { category: "Utility", id: params.utilityId, state: "revoked" },
            });
            db.exec("COMMIT");
            return reply.code(200).send({ ok: true, utility: after });
        }
        catch (e) {
            db.exec("ROLLBACK");
            return reply.code(500).send({ ok: false, error: "DB_ERROR", message: e?.message ?? "unknown" });
        }
    });
    // --- CLOSEOUT ATTESTATIONS (master-scoped) ---
    app.post("/sop/decommission/attest-orders-cleared", async (req, reply) => {
        const actor = getActor(req);
        const body = req.body;
        if (!body.master_id) {
            return reply.code(400).send({ ok: false, error: "MISSING_MASTER_ID" });
        }
        const master = getMasterAsset(body.master_id);
        if (!master)
            return reply.code(404).send({ ok: false, error: "NOT_FOUND" });
        const v = validateMutation(bundle, actor, {
            objectType: "Decommission",
            objectId: body.master_id,
            field: "attestation",
            from: "",
            to: "orders_cleared",
            actionId: "decommission.attest_orders_cleared",
            reasonCode: RC.DECOM_ORDERS_CLEARED,
            note: body.note ?? "",
            before: {},
            facts: { now: nowIso() },
        });
        if (!v.ok)
            return reply.code(400).send(v);
        try {
            db.exec("BEGIN");
            writeAuditEvent({
                actor,
                action: "update",
                object_type: "Decommission",
                object_id: body.master_id,
                reason_code: RC.DECOM_ORDERS_CLEARED,
                note: body.note ?? "Attestation: all orders cleared for decommission",
                before_snapshot: null,
                after_snapshot: { attestation: "orders_cleared" },
            });
            db.exec("COMMIT");
            return reply.code(200).send({ ok: true, attestation: "orders_cleared" });
        }
        catch (e) {
            db.exec("ROLLBACK");
            return reply.code(500).send({ ok: false, error: "DB_ERROR", message: e?.message ?? "unknown" });
        }
    });
    app.post("/sop/decommission/attest-licenses-cleared", async (req, reply) => {
        const actor = getActor(req);
        const body = req.body;
        if (!body.master_id) {
            return reply.code(400).send({ ok: false, error: "MISSING_MASTER_ID" });
        }
        const master = getMasterAsset(body.master_id);
        if (!master)
            return reply.code(404).send({ ok: false, error: "NOT_FOUND" });
        const v = validateMutation(bundle, actor, {
            objectType: "Decommission",
            objectId: body.master_id,
            field: "attestation",
            from: "",
            to: "licenses_cleared",
            actionId: "decommission.attest_licenses_cleared",
            reasonCode: RC.DECOM_LICENSES_CLEARED,
            note: body.note ?? "",
            before: {},
            facts: { now: nowIso() },
        });
        if (!v.ok)
            return reply.code(400).send(v);
        try {
            db.exec("BEGIN");
            writeAuditEvent({
                actor,
                action: "update",
                object_type: "Decommission",
                object_id: body.master_id,
                reason_code: RC.DECOM_LICENSES_CLEARED,
                note: body.note ?? "Attestation: all licenses cleared for decommission",
                before_snapshot: null,
                after_snapshot: { attestation: "licenses_cleared" },
            });
            db.exec("COMMIT");
            return reply.code(200).send({ ok: true, attestation: "licenses_cleared" });
        }
        catch (e) {
            db.exec("ROLLBACK");
            return reply.code(500).send({ ok: false, error: "DB_ERROR", message: e?.message ?? "unknown" });
        }
    });
    app.post("/sop/decommission/attest-utilities-cleared", async (req, reply) => {
        const actor = getActor(req);
        const body = req.body;
        if (!body.master_id) {
            return reply.code(400).send({ ok: false, error: "MISSING_MASTER_ID" });
        }
        const master = getMasterAsset(body.master_id);
        if (!master)
            return reply.code(404).send({ ok: false, error: "NOT_FOUND" });
        const v = validateMutation(bundle, actor, {
            objectType: "Decommission",
            objectId: body.master_id,
            field: "attestation",
            from: "",
            to: "utilities_cleared",
            actionId: "decommission.attest_utilities_cleared",
            reasonCode: RC.DECOM_UTILITIES_CLEARED,
            note: body.note ?? "",
            before: {},
            facts: { now: nowIso() },
        });
        if (!v.ok)
            return reply.code(400).send(v);
        try {
            db.exec("BEGIN");
            writeAuditEvent({
                actor,
                action: "update",
                object_type: "Decommission",
                object_id: body.master_id,
                reason_code: RC.DECOM_UTILITIES_CLEARED,
                note: body.note ?? "Attestation: all utilities cleared for decommission",
                before_snapshot: null,
                after_snapshot: { attestation: "utilities_cleared" },
            });
            db.exec("COMMIT");
            return reply.code(200).send({ ok: true, attestation: "utilities_cleared" });
        }
        catch (e) {
            db.exec("ROLLBACK");
            return reply.code(500).send({ ok: false, error: "DB_ERROR", message: e?.message ?? "unknown" });
        }
    });
    // --- CLOSEOUT ATTESTATIONS (with validation) ---
    app.post("/sop/decommission/:masterId/orders/closeout", async (req, reply) => {
        const actor = getActor(req);
        const params = req.params;
        const body = (req.body ?? {});
        const masterId = String(params.masterId);
        const master = getMasterAsset(masterId);
        if (!master)
            return reply.code(404).send({ ok: false, error: "NOT_FOUND" });
        const v = validateMutation(bundle, actor, {
            objectType: "Decommission",
            objectId: masterId,
            field: "orders_closeout",
            from: "open",
            to: "cleared",
            actionId: "order.settle",
            reasonCode: RC.DECOM_ORDERS_CLEARED,
            note: body.note ?? "",
            before: {},
            facts: { now: nowIso() },
        });
        if (!v.ok)
            return reply.code(400).send(v);
        const unresolved = listUnresolvedOrders(masterId);
        if (unresolved.length > 0) {
            return reply.code(400).send({
                ok: false,
                errors: [{
                        code: "DECOMMISSION_NOT_CLEARED",
                        message: "Orders closeout denied: unresolved orders exist.",
                        details: { master_id: masterId, unresolved },
                    }],
                warnings: [],
                auditRequired: true,
            });
        }
        writeAuditEvent({
            actor,
            action: "update",
            object_type: "Decommission",
            object_id: masterId,
            reason_code: RC.DECOM_ORDERS_CLEARED,
            note: body.note ?? "Orders closeout attested: all orders resolved",
            before_snapshot: null,
            after_snapshot: { master_id: masterId, category: "Order", cleared: true },
        });
        return reply.code(200).send({ ok: true, master_id: masterId, attested: RC.DECOM_ORDERS_CLEARED });
    });
    app.post("/sop/decommission/:masterId/licenses/closeout", async (req, reply) => {
        const actor = getActor(req);
        const params = req.params;
        const body = (req.body ?? {});
        const masterId = String(params.masterId);
        const master = getMasterAsset(masterId);
        if (!master)
            return reply.code(404).send({ ok: false, error: "NOT_FOUND" });
        const v = validateMutation(bundle, actor, {
            objectType: "Decommission",
            objectId: masterId,
            field: "licenses_closeout",
            from: "open",
            to: "cleared",
            actionId: "license.expire",
            reasonCode: RC.DECOM_LICENSES_CLEARED,
            note: body.note ?? "",
            before: {},
            facts: { now: nowIso() },
        });
        if (!v.ok)
            return reply.code(400).send(v);
        const unresolved = listUnresolvedLicenses(masterId);
        if (unresolved.length > 0) {
            return reply.code(400).send({
                ok: false,
                errors: [{
                        code: "DECOMMISSION_NOT_CLEARED",
                        message: "Licenses closeout denied: unresolved licenses exist.",
                        details: { master_id: masterId, unresolved },
                    }],
                warnings: [],
                auditRequired: true,
            });
        }
        writeAuditEvent({
            actor,
            action: "update",
            object_type: "Decommission",
            object_id: masterId,
            reason_code: RC.DECOM_LICENSES_CLEARED,
            note: body.note ?? "Licenses closeout attested: all licenses resolved",
            before_snapshot: null,
            after_snapshot: { master_id: masterId, category: "License", cleared: true },
        });
        return reply.code(200).send({ ok: true, master_id: masterId, attested: RC.DECOM_LICENSES_CLEARED });
    });
    app.post("/sop/decommission/:masterId/utilities/closeout", async (req, reply) => {
        const actor = getActor(req);
        const params = req.params;
        const body = (req.body ?? {});
        const masterId = String(params.masterId);
        const master = getMasterAsset(masterId);
        if (!master)
            return reply.code(404).send({ ok: false, error: "NOT_FOUND" });
        const v = validateMutation(bundle, actor, {
            objectType: "Decommission",
            objectId: masterId,
            field: "utilities_closeout",
            from: "open",
            to: "cleared",
            actionId: "utility.expire",
            reasonCode: RC.DECOM_UTILITIES_CLEARED,
            note: body.note ?? "",
            before: {},
            facts: { now: nowIso() },
        });
        if (!v.ok)
            return reply.code(400).send(v);
        const unresolved = listUnresolvedUtilities(masterId);
        if (unresolved.length > 0) {
            return reply.code(400).send({
                ok: false,
                errors: [{
                        code: "DECOMMISSION_NOT_CLEARED",
                        message: "Utilities closeout denied: unresolved utilities exist.",
                        details: { master_id: masterId, unresolved },
                    }],
                warnings: [],
                auditRequired: true,
            });
        }
        writeAuditEvent({
            actor,
            action: "update",
            object_type: "Decommission",
            object_id: masterId,
            reason_code: RC.DECOM_UTILITIES_CLEARED,
            note: body.note ?? "Utilities closeout attested: all utilities resolved",
            before_snapshot: null,
            after_snapshot: { master_id: masterId, category: "Utility", cleared: true },
        });
        return reply.code(200).send({ ok: true, master_id: masterId, attested: RC.DECOM_UTILITIES_CLEARED });
    });
}

import path from "node:path";
import Fastify from "fastify";
import fastifyStatic from "@fastify/static";
import { loadAll } from "./core/yamlLoader";
import { migrate } from "./db/migrate";
import { masterAssetRoutes } from "./routes/masterAssets";
import { sopRoutes } from "./routes/sop.ts";
import { auditRoutes } from "./routes/audit.ts";
import { opsRoutes } from "./routes/ops.ts";
import { policyRoutes } from "./routes/policy.ts";
import { decommissionRoutes } from "./routes/decommission.ts";
import { distributionRoutes } from "./routes/distribution.ts";
import { distributionStatusRoutes } from "./routes/distributionStatus.ts";
import { distributionCloseoutRoutes } from "./routes/distributionCloseout.ts";
import { healthRoutes } from "./routes/health.ts";
import { authPlugin } from "./auth/plugin.ts";
import { authRoutes } from "./routes/auth.ts";
import { loadProofPolicy } from "./core/proofPolicy.ts";
// Import new routes
import masterAssetsRoutes from "./routes/masterAssets.js";
import tokensRoutes from "./routes/tokens.js";
import printOrdersRoutes from "./routes/printOrders.js";
import metricsRoutes from "./services/metrics.js";
export async function buildServer() {
    // 1) DB migrations
    const db = migrate();
    // 2) Load governance (YAML)
    const bundle = loadAll();
    const proofPolicy = loadProofPolicy(process.cwd());
    const runtime = {
        bundle,
        proofPolicy,
    };
    // 3) Server
    const app = Fastify({ logger: true });
    // Decorate with database instance
    app.decorate('db', db);
    app.register(fastifyStatic, {
        root: path.join(process.cwd(), "public"),
        prefix: "/public/",
    });
    // Register custom authz plugin (enforces Bearer token, builds req.actor)
    const { default: authzPlugin } = await import("./services/authz.ts");
    await app.register(authzPlugin);
    await authPlugin(app);
    await authRoutes(app);
    // Register new ARC domain routes
    await app.register(masterAssetsRoutes);
    await app.register(tokensRoutes);
    await app.register(printOrdersRoutes);
    await app.register(metricsRoutes);
    await healthRoutes(app, runtime);
    await masterAssetRoutes(app, runtime);
    await sopRoutes(app, runtime);
    await auditRoutes(app);
    await opsRoutes(app, runtime);
    await policyRoutes(app, runtime);
    await decommissionRoutes(app, runtime);
    await distributionRoutes(app, runtime);
    await distributionStatusRoutes(app, runtime);
    await distributionCloseoutRoutes(app, runtime);
    return app;
}
// Run directly
if (require.main === module) {
    buildServer()
        .then(async (app) => {
        const port = Number(process.env.PORT ?? 3000);
        await app.listen({ port, host: "127.0.0.1" });
        console.log(`Server listening on http://127.0.0.1:${port}`);
    })
        .catch((err) => {
        console.error("Failed to start server:", err);
        process.exit(1);
    });
}

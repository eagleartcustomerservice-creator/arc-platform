/**
 * Swagger UI route — serves OpenAPI spec and interactive documentation.
 *
 * Routes:
 *   GET /docs       → Swagger UI HTML page (uses CDN-hosted Swagger UI)
 *   GET /docs/json  → Raw OpenAPI 3.1 JSON spec
 *   GET /docs/yaml  → Raw OpenAPI 3.1 YAML-ish spec (JSON with indent)
 *
 * Zero npm dependencies — uses swagger-ui CDN assets.
 */

import type { FastifyPluginAsync } from 'fastify';
import { generateOpenApiSpec } from './spec.js';

const swaggerPlugin: FastifyPluginAsync = async (fastify) => {
  // Cache the spec — it's static at runtime
  const spec = generateOpenApiSpec();
  const specJson = JSON.stringify(spec);
  const _specPretty = JSON.stringify(spec, null, 2);

  // ── GET /docs/json — Raw spec ────────────────────────────────────────────
  fastify.get('/docs/json', async (_request, reply) => {
    return reply
      .header('Content-Type', 'application/json')
      .header('Cache-Control', 'public, max-age=3600')
      .send(specJson);
  });

  // ── GET /docs — Swagger UI ───────────────────────────────────────────────
  fastify.get('/docs', async (request, reply) => {
    const docsPath = request.url.split('?')[0].replace(/\/+$/, '') || '/docs';
    const specPath = `${docsPath}/json`;
    const html = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>ARC Platform API — Documentation</title>
  <link rel="stylesheet" href="https://unpkg.com/swagger-ui-dist@5/swagger-ui.css" />
  <style>
    body { margin: 0; background: #0a0a0a; }
    .swagger-ui .topbar { display: none; }
    .swagger-ui { max-width: 1400px; margin: 0 auto; }
    /* ARC Gold accent */
    .swagger-ui .opblock.opblock-get .opblock-summary-method { background: #c9a84c; }
    .swagger-ui .opblock.opblock-post .opblock-summary-method { background: #49a078; }
    .swagger-ui .opblock.opblock-put .opblock-summary-method { background: #c98b4c; }
    .swagger-ui .opblock.opblock-patch .opblock-summary-method { background: #4c8bc9; }
    .swagger-ui .opblock.opblock-delete .opblock-summary-method { background: #c94c4c; }
    .swagger-ui .btn.authorize { border-color: #c9a84c; color: #c9a84c; }
    .swagger-ui .btn.authorize svg { fill: #c9a84c; }
    /* Dark mode support */
    @media (prefers-color-scheme: dark) {
      .swagger-ui { filter: invert(88%) hue-rotate(180deg); }
      .swagger-ui img, .swagger-ui svg { filter: invert(100%) hue-rotate(180deg); }
    }
    /* Header bar */
    .arc-header {
      background: linear-gradient(90deg, #0a0a0a 0%, #1a1a1a 100%);
      border-bottom: 2px solid #c9a84c;
      padding: 16px 24px;
      display: flex;
      align-items: center;
      gap: 16px;
    }
    .arc-header h1 {
      font-family: system-ui, sans-serif;
      font-size: 1.25rem;
      font-weight: 700;
      color: #c9a84c;
      margin: 0;
    }
    .arc-header .badge {
      background: #c9a84c22;
      border: 1px solid #c9a84c44;
      border-radius: 6px;
      padding: 2px 8px;
      font-size: 0.75rem;
      color: #c9a84c;
      font-family: monospace;
    }
    .arc-header a {
      color: #888;
      font-size: 0.8rem;
      text-decoration: none;
      margin-left: auto;
    }
    .arc-header a:hover { color: #c9a84c; }
  </style>
</head>
<body>
  <div class="arc-header">
    <h1>ARC Platform API</h1>
    <span class="badge">v${spec.info.version}</span>
    <span class="badge">${Object.keys(spec.paths).length} endpoints</span>
    <a href="${specPath}" target="_blank">Raw JSON ↗</a>
  </div>
  <div id="swagger-ui"></div>
  <script src="https://unpkg.com/swagger-ui-dist@5/swagger-ui-bundle.js"></script>
  <script>
    SwaggerUIBundle({
      url: '${specPath}',
      dom_id: '#swagger-ui',
      deepLinking: true,
      presets: [
        SwaggerUIBundle.presets.apis,
        SwaggerUIBundle.SwaggerUIStandalonePreset,
      ],
      layout: 'BaseLayout',
      filter: true,
      tagsSorter: 'alpha',
      operationsSorter: 'alpha',
      defaultModelsExpandDepth: -1,
      docExpansion: 'list',
    });
  </script>
</body>
</html>`;

    return reply
      .header('Content-Type', 'text/html; charset=utf-8')
      .header('Cache-Control', 'public, max-age=3600')
      .send(html);
  });

  fastify.log.info(
    `OpenAPI docs available at /docs (${Object.keys(spec.paths).length} paths, ${spec.tags.length} tags)`,
  );
};

export default swaggerPlugin;

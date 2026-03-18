# ARC Platform — Launch Posts

## Hacker News (Show HN)

**Title:** Show HN: ARC Platform – Open-source AI orchestration + print RIP + GPU image editor

**Text:**
Hey HN, we're open-sourcing ARC Platform — an integrated creative-technology platform we've been building for fine art production.

It combines three systems that usually exist as separate commercial products:

1. **Cortex AI** — An autonomous AI constellation with a kernel/brain/governance architecture. It has memory, knowledge graphs, multi-agent orchestration, and a 3D brain visualization. Think of it as an AI operating system for creative workflows.

2. **EFOS RIP Engine** — A production-grade raster image processor with LCMS2 color management, deterministic screening, per-channel halftoning, and 8-gate policy enforcement. It ensures color accuracy from screen to print with blockchain-attested provenance.

3. **Chroma Master Studio** — A GPU-accelerated image editor with 47 WebGL shaders running in a multi-pass FBO pipeline. Real-time curves, HSL, color grading, exposure, plus brush/paint tools and ONNX-based subject detection.

The whole thing sits on a trust/provenance chain: AIx authenticity scoring → fingerprint stack → Merkle accumulation → sealed color transforms.

Tech: Fastify 5, Next.js 15, React 19, TypeScript, SQLite, WebGL2. Apache 2.0.

https://github.com/eagleartcustomerservice-creator/arc-platform

---

## X/Twitter Thread

**Tweet 1:**
We just open-sourced ARC Platform — an integrated creative-technology platform combining AI orchestration, a production-grade print RIP engine, and a GPU-accelerated image editor.

Apache 2.0. 950K lines of TypeScript.

github.com/eagleartcustomerservice-creator/arc-platform

🧵

**Tweet 2:**
Cortex AI — an autonomous AI system with:
- Kernel (capability registry + execution bus)
- Brain (intent routing + task planning)
- Governance (policy enforcement + audit trail)
- Memory + knowledge graph
- 3D tesseract brain visualization

Not a chatbot wrapper. An AI operating system.

**Tweet 3:**
EFOS RIP Engine — production-grade raster image processing:
- LCMS2 native color management
- Deterministic screening + halftoning
- 8-gate policy enforcement
- ICC profile management
- Blockchain-attested provenance

Color accuracy from screen to print, sealed and provable.

**Tweet 4:**
Chroma Master Studio — GPU image editor:
- 47 WebGL shaders in a multi-pass FBO pipeline
- Real-time curves, HSL, color grading, exposure
- Brush/paint engine with blend modes
- ONNX subject detection
- IndexedDB session persistence

All running in the browser.

**Tweet 5:**
Built with:
- Fastify 5 + TypeScript backend
- Next.js 15 + React 19 frontend
- SQLite (WAL mode)
- WebGL2 rendering
- 160+ capability-based auth system

All Apache 2.0. Clone it. Build on it.

github.com/eagleartcustomerservice-creator/arc-platform

---

## Reddit Posts

### r/opensource

**Title:** We open-sourced our creative-technology platform — AI orchestration + print RIP + GPU image editor (Apache 2.0)

**Body:**
We've been building ARC Platform for fine art production and decided to open-source the whole thing. It combines:

- **Cortex AI** — autonomous AI with governance, memory, knowledge graphs, and multi-agent orchestration
- **EFOS RIP** — production-grade raster image processor with LCMS2 color management and deterministic screening
- **Chroma Master Studio** — GPU image editor with 47 WebGL shaders

The trust/provenance chain is open too: authenticity scoring, fingerprint stack, blockchain attestation.

950K lines of TypeScript. Fastify 5, Next.js 15, React 19, SQLite, WebGL2.

https://github.com/eagleartcustomerservice-creator/arc-platform

Looking for contributors, especially around Docker setup, documentation, and LLM provider abstraction. Good first issues are labeled.

### r/selfhosted

**Title:** ARC Platform — self-hosted AI + print production + image editing (Apache 2.0, SQLite, no external deps required)

**Body:**
Just open-sourced ARC Platform. Runs entirely self-hosted with SQLite (no Postgres/Redis needed):

- AI system with chat, task automation, governance
- Print production management (RIP engine, ICC profiles, job orchestration)
- GPU image editor (47 WebGL shaders, runs in browser)

```
git clone https://github.com/eagleartcustomerservice-creator/arc-platform.git
cp .env.example .env
npm install && npm run migrate && npm run dev
```

No external API keys required for core functionality. OpenAI key optional for AI features.

### r/webdev

**Title:** 47 WebGL shaders in a multi-pass FBO pipeline — how we built a browser-based image editor

**Body:**
We open-sourced Chroma Master Studio as part of ARC Platform. It's a GPU-accelerated image editor running entirely in the browser:

- 47 GLSL shaders (exposure, curves, HSL, color grading, clarity, sharpen, denoise, vignette, grain, dehaze, brilliance...)
- Multi-pass FBO chain in ShaderPipeline.ts
- Real-time histogram, waveform, and vectorscope monitors
- Brush/paint engine with blend modes
- ONNX-based subject/background detection
- IndexedDB session persistence

Built with Next.js 15 + React 19 + WebGL2. No canvas2D — everything GPU.

Source: https://github.com/eagleartcustomerservice-creator/arc-platform/tree/main/web/chroma-portal

---

## Dev.to / Hashnode Article Outline

**Title:** "We Open-Sourced 950K Lines of TypeScript — Here's What's Inside"

1. Why we built it (fine art production needs)
2. Why we open-sourced it (trust systems should be transparent)
3. Architecture overview (monorepo, Fastify + Next.js + SQLite)
4. Cortex AI deep dive (kernel, brain, governance)
5. EFOS RIP deep dive (color science, deterministic screening)
6. Chroma Studio deep dive (WebGL pipeline, shaders)
7. The trust chain (provenance, fingerprints, attestation)
8. How to contribute
9. What's next

---

## Product Hunt

**Tagline:** Open-source AI orchestration + print RIP + GPU image editor

**Description:** ARC Platform combines an autonomous AI system (Cortex), a production-grade raster image processor (EFOS RIP), and a GPU-accelerated image editor (Chroma Master Studio) in one integrated platform. Built for fine art production, open-sourced for everyone. Apache 2.0.

**Topics:** Open Source, Developer Tools, Artificial Intelligence, Design Tools, Creative Tools

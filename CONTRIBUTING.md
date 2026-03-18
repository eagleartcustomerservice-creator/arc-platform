# Contributing to ARC Platform

Thanks for your interest in contributing!

## Getting Started

1. Fork the repository
2. Clone your fork: `git clone https://github.com/YOUR_USERNAME/arc-platform.git`
3. Install dependencies: `npm install`
4. Create a branch: `git checkout -b feature/your-feature`
5. Make your changes
6. Run tests: `npm run test:arc`
7. Push and create a Pull Request

## Development Setup

- **Node.js 20** (use `nvm use`)
- **SQLite** (embedded, no external DB needed)
- Run `npm run migrate` to set up the database
- Run `npm run dev` to start the API and all portals

## Code Style

- TypeScript strict mode
- Follow existing patterns in the codebase
- Backend: Fastify plugin pattern, service decoration
- Frontend: Next.js App Router, React Server Components where possible
- Tests: `node:test` for backend, Vitest for frontend

## Pull Request Process

1. Update tests for any changed functionality
2. Ensure `npm run build:app` passes with zero errors
3. Ensure `npm run test:arc` passes
4. Keep PRs focused — one feature or fix per PR
5. Write a clear PR description explaining what and why

## Reporting Issues

Use GitHub Issues. Include:
- Steps to reproduce
- Expected behavior
- Actual behavior
- Node.js version and OS

## Code of Conduct

Be respectful. Be constructive. We're all here to build great software.

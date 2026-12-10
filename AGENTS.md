## SAFETY / LAB - Persistent Development Instructions

### Primary objective

This repository is a cumulative AI engineering project.
Each chapter must extend the existing SAFETY / LAB system
rather than create an unrelated replacement application.

Read docs/PROJECT_HANDOFF.md before implementing new features.

### Development rules

1. Inspect existing implementations before writing new modules.
2. Reuse existing components whenever they satisfy requirements.
3. Preserve previously verified API contracts, UI and security gates.
4. Do not overwrite student implementations when merging upstream.
5. Preserve previous chapter experiment records.
6. Distinguish implemented, tested, integrated and deployed features.
7. Do not report unverified results as PASS.
8. Keep existing tests and add regression tests for actual failures.
9. Never remove or weaken tests merely to obtain a passing result.
10. Keep external model calls, tracing and database operations within
    explicitly approved scopes.
11. Do not use shared Supabase service_role credentials for the
    student's personal database.
12. Public Vercel deployments must remain MOCK unless separately approved.
13. Do not introduce automatic model retries or fallback calls without approval.
14. Update docs/PROJECT_HANDOFF.md after meaningful implementation changes.

### Required workflow

Inspect -> establish baseline -> implement -> offline tests ->
regression tests -> approved LIVE verification -> deployment -> documentation.

Do not confuse passing schema validation with factual correctness.

Do not confuse code deployment with operational feature integration.

### Environment

Windows PowerShell.
Use the Starter Kit Python virtual environment.

Terminal 1: Python, tests, Git and verification.
Terminal 2: FastAPI backend.
Terminal 3: React frontend.

Preserve existing server processes unless a restart is required.

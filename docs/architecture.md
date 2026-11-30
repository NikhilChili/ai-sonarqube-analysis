# Architecture

## Overview

```
Browser ──► Next.js (apps/web, :3000) ──/api/* rewrite──► NestJS (apps/api, :3001)
                                                              ├─► GitHub REST API     (Phase 2, 5)
                                                              ├─► SonarQube Web API   (Phase 3)
                                                              └─► Anthropic Claude    (Phase 4)
```

- **apps/web** renders the dashboard. Client code only ever calls same-origin `/api/*`; the
  `rewrites()` in `next.config.ts` forwards those requests to the backend on the server side. As a
  result the backend URL is not in the client bundle and no CORS configuration is required.
- **apps/api** owns every external integration and every secret. Environment variables are validated
  at boot with Zod (`src/config/env.validation.ts`).
- **packages/shared** holds the request/response contracts (e.g. `HealthResponse`) and domain constants
  (e.g. `SONAR_SEVERITIES`) so both apps stay in sync. It compiles to CommonJS in `dist/`; root `dev:*`,
  `build`, `typecheck` and `test` scripts build it first.

## State

There is no database. Analysis results are computed per request in the backend and kept in React
state on the frontend until the page is refreshed. Posted GitHub PR comments are the durable record;
rerun de-duplication (Phase 5) will be based on hidden markers in those comments.

## Module layout (backend)

| Module            | Responsibility                                                     | Phase |
| ----------------- | ------------------------------------------------------------------ | ----- |
| `ConfigModule`    | Load and validate `.env` (global)                                  | 1     |
| `HealthModule`    | `GET /api/health` – liveness and integration status                | 1     |
| `GithubModule`    | PR metadata, files/diffs (Phase 2); comments (Phase 5)             | 2, 5  |
| `SonarqubeModule` | PR-related issues (PR analysis or changed-file matching)           | 3     |
| `AiModule`        | Per-issue Claude analysis, redaction, structured output validation | 4     |
| `CommentsModule`  | Preview/post/update PR comments (inline or general, de-duplicated) | 5     |

## Trust boundaries

1. **User input** (PR URL) is validated on the backend.
2. **PR code and diffs** are untrusted: never executed, minimized and sanitized before going to Claude.
3. **AI output** is untrusted: schema-validated and rendered as text, never executed or auto-applied.
4. **Secrets** never leave the backend process; health responses expose only booleans.

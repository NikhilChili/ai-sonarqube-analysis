# Architecture

## Overview

```
Browser ──► Next.js app (:3001)
             ├─ pages (src/app/**/page.tsx)      – dashboard UI, calls same-origin /api/*
             └─ Route Handlers (src/app/api/**)  – the API
                   └─ src/server
                        ├─► GitHub REST API     (PRs, diffs, comments, OAuth)
                        ├─► SonarQube Web API   (issues, source)
                        └─► Anthropic Claude    (analysis, suggestions)
```

One Next.js application serves both the UI and the API:

- **Pages** (`src/app`, `src/components`, `src/lib`) render the dashboard. Client code only calls
  same-origin `/api/*`, so the session cookie is sent automatically and no CORS is involved.
- **Route Handlers** (`src/app/api/**/route.ts`) are thin: each declares its body schema and calls a
  service. They run on the Node.js runtime.
- **`src/server`** owns every external integration and every secret. It is only imported by Route
  Handlers, never by client components. Environment variables are validated with Zod
  (`src/server/config/env.validation.ts`) when the services are first created.
- **`src/shared`** holds the request/response contracts (e.g. `HealthResponse`) and helpers (e.g.
  `parsePullRequestUrl`) used on both sides.

## Request pipeline (`apiRoute`, `src/server/http/route.ts`)

Every Route Handler is wrapped by `apiRoute()`, which:

1. decodes the encrypted session cookie and the `X-GitHub-Token` header into a per-request
   `AsyncLocalStorage` context (`src/server/auth/request-context.ts`), so deep services can act on
   behalf of the signed-in user;
2. requires a session (unless the route is `public`) and verifies that a supplied GitHub token belongs
   to the signed-in user;
3. validates the JSON body with the route's Zod schema (400 with the schema's messages);
4. returns the handler's result as JSON;
5. maps thrown `HttpException`s (`src/server/http/errors.ts`) to `{ statusCode, message, error? }`
   responses and logs anything unexpected as a generic 500.

Public routes: `/api/health`, `/api/auth/session`, `/api/auth/github/login`,
`/api/auth/github/callback`, `/api/auth/logout`. Everything else requires sign-in.

## Services and state

`src/server/services.ts` creates the services once, on first use, and shares them across all routes
(Next.js loads shared server modules once per server process). There is no database:

- Claude analyses are cached in memory for 1 hour so the reviewed result can be posted as a comment.
- Verified GitHub tokens and fetched PR data are cached briefly, keyed per user and token.
- On the frontend, the current analysis lives in React state until the page is refreshed.

Posted GitHub PR comments are the durable record; hidden markers in them prevent duplicates on re-post.

Because state is in memory, run the app as a single long-lived Node.js server (`next start`). On
serverless platforms or multiple instances, an analysis made on one instance could not be posted from
another.

## Module layout (`src/server`)

| Module       | Responsibility                                                     |
| ------------ | ------------------------------------------------------------------ |
| `config/`    | Load and validate the environment                                  |
| `http/`      | Route pipeline, HTTP errors, logger                                |
| `auth/`      | GitHub OAuth sign-in, session cookie, GitHub token verification    |
| `health/`    | Liveness and integration status                                    |
| `github/`    | PR metadata, files/diffs                                           |
| `sonarqube/` | PR-related issues (PR analysis or changed-file matching)           |
| `ai/`        | Per-issue Claude analysis, redaction, structured output validation |
| `comments/`  | Preview/post/update PR comments (inline or general, de-duplicated) |

## Trust boundaries

1. **User input** (PR URL, issue keys) is validated on the server.
2. **PR code and diffs** are untrusted: never executed, minimized and sanitized before going to Claude.
3. **AI output** is untrusted: schema-validated and rendered as text, never executed or auto-applied.
4. **Secrets** never leave the server; health responses expose only booleans.

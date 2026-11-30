# AI SonarQube Issue Fixer – Frontend

Next.js dashboard for **AI SonarQube Issue Fixer**: paste a GitHub Pull Request URL, review the
SonarQube issues on it, get Claude's explanation and suggested fix for each, and post the reviewed
analysis back to the PR.

All the work happens in the backend, [`../backend`](../backend) (NestJS).
The browser only calls same-origin `/api/*`; Next.js proxies those requests to the backend on the
server side, so no backend URL, token or CORS setup ends up in client code.

## Tech stack

Next.js 16 (App Router, Turbopack), React 19, Tailwind CSS 4, shadcn/ui (Radix), TypeScript 6,
ESLint 9, Prettier.

## Project structure

```
src/
├── app/          # Dashboard, /analyze, /results, /settings, /sign-in
├── components/   # App shell, cards, empty states; ui/ = shadcn components
├── lib/          # API client, hooks, utils
└── shared/       # API contract types + helpers (copy kept in sync with the api repo)
```

### Shared contract (`src/shared`)

`src/shared` holds the request/response types and helpers (`parsePullRequestUrl`, enum lists,
header names) that the backend also uses. Import it as `@/shared`. `backend/src/shared` is an identical copy.
**When you change an API contract, make the same change in both folders.**

## Prerequisites

- Node.js **20.9+** (developed on Node 24 — see `.nvmrc`)
- npm 10+
- The backend running (see [`../backend/README.md`](../backend/README.md))

## Setup

```bash
npm install
echo "API_URL=http://localhost:3000" > .env.local   # wherever the backend listens
```

| Variable  | Default                 | Description                                                                                                                                       |
| --------- | ----------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| `API_URL` | `http://localhost:3001` | Server-side URL that Next.js proxies `/api/*` to. Not exposed to the browser. Read at **build time** by `next build` — rebuild after changing it. |

## Running

```bash
npm run dev               # http://localhost:3001
```

The **Backend status** card on the Dashboard and Settings pages shows live health and integration
status from the backend.

## Scripts

| Command             | Description                                     |
| ------------------- | ----------------------------------------------- |
| `npm run dev`       | Next.js dev server on port 3001                 |
| `npm run build`     | Production build                                |
| `npm start`         | Serve the production build on port 3001         |
| `npm run lint`      | ESLint                                          |
| `npm run typecheck` | Generate route types and type-check             |
| `npm run format`    | Format with Prettier (`format:check` to verify) |

## Adding shadcn/ui components

```bash
npx shadcn@latest add <component>
```

The current shadcn registry imports `cn` from the `cn` npm package. This project uses the classic local
helper in `src/lib/utils.ts` (`clsx` + `tailwind-merge`) instead, so after adding a component:

1. Replace `import { cn } from "cn"` with `import { cn } from "@/lib/utils"`.
2. Run `npm uninstall cn` if the CLI added it, and check that `package.json`
   still lists `next`, `react` and `react-dom` (the CLI has been seen to drop them).
3. Run `npm run format`.

## Security

- The frontend never holds integration secrets; it talks only to same-origin `/api/*`.
- AI output is rendered as text and never executed; nothing is posted to GitHub without review.

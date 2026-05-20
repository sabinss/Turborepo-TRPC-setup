# tRPC, REST (OpenAPI), and API Documentation

Reference for this monorepo’s API stack: shared tRPC router, Express API app, Next.js web client, and OpenAPI docs.

---

## Table of contents

1. [Architecture overview](#architecture-overview)
2. [Project layout](#project-layout)
3. [Running locally](#running-locally)
4. [Environment variables](#environment-variables)
5. [Shared tRPC package (`@repo/trpc`)](#shared-trpc-package-repotrpc)
6. [Queries vs mutations](#queries-vs-mutations)
7. [Two ways to call the same procedures](#two-ways-to-call-the-same-procedures)
8. [OpenAPI `.meta()` explained](#openapi-meta-explained)
9. [API documentation (Scalar)](#api-documentation-scalar)
10. [Web app client setup](#web-app-client-setup)
11. [CORS](#cors)
12. [pnpm commands cheat sheet](#pnpm-commands-cheat-sheet)
13. [Troubleshooting](#troubleshooting)

---

## Architecture overview

```
┌─────────────────────────────────────────────────────────────────┐
│                     packages/trpc/server                         │
│  Router, procedures, Zod input/output, .meta({ openapi })      │
└────────────────────────────┬────────────────────────────────────┘
                             │
              ┌──────────────┴──────────────┐
              ▼                             ▼
   apps/api (Express :4000)        apps/web (Next.js :3000)
              │                             │
   ┌──────────┴──────────┐                  │
   │                     │                  │
   ▼                     ▼                  ▼
 /trpc              /api              api.health.*.query()
 tRPC protocol      REST/OpenAPI      api.health.*.mutate()
 (web client)       (Postman, curl)   → http://localhost:4000/trpc
```

**One router, two HTTP surfaces:**

| Surface | URL base | Used by |
|---------|----------|---------|
| **tRPC** | `http://localhost:4000/trpc` | Next.js `api` client (`apps/web/trpc`) |
| **REST (OpenAPI)** | `http://localhost:4000/api` | REST clients, Scalar docs, `curl` |
| **OpenAPI spec** | `http://localhost:4000/openapi.json` | Scalar, Swagger Editor, Postman |
| **Docs UI** | `http://localhost:4000/docs` | Scalar interactive reference |

The plain Express route `GET /health` (no `/api` prefix) is **not** tRPC—it’s a simple health check on the API app only.

---

## Project layout

```
practice-turborepo/
├── apps/
│   ├── api/                    # Express server (tRPC + OpenAPI + docs)
│   │   ├── src/
│   │   │   ├── index.ts        # HTTP server bootstrap
│   │   │   ├── server.ts       # Express app, CORS, /trpc, /api, /docs
│   │   │   └── env.ts          # Zod-validated env
│   │   └── .env
│   └── web/                    # Next.js frontend
│       ├── app/page.tsx        # Example: query + mutation
│       └── trpc/
│           ├── server.ts       # createTRPCProxyClient → `api`
│           └── create-client.ts # httpLink → :4000/trpc
├── packages/
│   └── trpc/
│       ├── package.json        # exports ./server, ./client
│       ├── server/
│       │   ├── index.ts        # serverRouter
│       │   ├── trpc.ts         # initTRPC + OpenApiMeta
│       │   ├── schema.ts       # shared Zod models
│       │   └── routes/health/route.ts
│       └── client/
│           └── index.ts        # re-exports @trpc/client + types
└── docs/
    └── TRPC-AND-API.md         # this file
```

---

## Running locally

**Use pnpm** (not npm)—this repo uses `workspace:*` dependencies.

From repo root:

```bash
pnpm install
pnpm run dev
```

Turbo runs `dev` only in packages that define a `dev` script:

| Package | Port | Script |
|---------|------|--------|
| `web` | 3000 | `next dev` |
| `@repo/api` | 4000 | `tsx watch ./src/index.ts` |
| `@repo/database` | — | `drizzle-kit studio` |

Run a single app:

```bash
pnpm --filter @repo/api run dev
pnpm --filter web run dev
pnpm --filter @repo/database run dev
```

---

## Environment variables

### `apps/api/.env`

| Variable | Example | Purpose |
|----------|---------|---------|
| `PORT` | `4000` | API listen port |
| `NODE_ENV` | `development` | Environment |
| `BASE_URL` | `http://localhost:4000` | OpenAPI `baseUrl` prefix |
| `WEB_ORIGIN` | `http://localhost:3000` | CORS allowed origin(s), comma-separated |

OpenAPI REST base URL = `BASE_URL` + `/api` → `http://localhost:4000/api`

### Optional: `apps/web/.env.local`

```env
NEXT_PUBLIC_TRPC_URL=http://localhost:4000/trpc
```

Use in `create-client.ts` instead of hardcoding the URL.

---

## Shared tRPC package (`@repo/trpc`)

### Exports (`packages/trpc/package.json`)

```json
"exports": {
  "./server": "./server/index.ts",
  "./client": "./client/index.ts"
}
```

- **`@repo/trpc/server`** — router, `createContext`, `ServerRouter` type  
- **`@repo/trpc/client`** — `createTRPCProxyClient`, links, re-exported types  

Apps that import these must list `"@repo/trpc": "workspace:*"` in their own `package.json`.

### OpenAPI-enabled tRPC (`packages/trpc/server/trpc.ts`)

```ts
import { OpenApiMeta } from "trpc-to-openapi";

export const tRPCContext = initTRPC
  .meta<OpenApiMeta>()
  .context<typeof createContext>()
  .create({});
```

`OpenApiMeta` allows `.meta({ openapi: { method, path } })` on procedures.

### Input schema (`packages/trpc/server/schema.ts`)

```ts
export const zodMessageModel = z.object({
  messages: z.string().describe("message to be sent"),
});
```

In handlers: `input.messages` (not `message`).

---

## Queries vs mutations

| | **Query** | **Mutation** |
|---|-----------|--------------|
| **Purpose** | Read data | Change / create / side effects |
| **Server** | `.query(async ({ input }) => …)` | `.mutation(async ({ input }) => …)` |
| **Client** | `.query({ … })` | `.mutate({ … })` |
| **Example** | `health.getHealth` | `health.sendMessage` |

### Example: health router

**Query** — `getHealth`:

```ts
getHealth: publicProcedure
  .meta({ openapi: { method: "GET", path: "/health" } })
  .input(zodMessageModel)
  .output(z.object({ status: z.literal("healthy"), message: z.string() }))
  .query(async ({ input }) => ({
    status: "healthy",
    message: input.messages,
  })),
```

**Mutation** — `sendMessage`:

```ts
sendMessage: publicProcedure
  .meta({ openapi: { method: "POST", path: "/health/send-message" } })
  .input(zodMessageModel)
  .output(z.object({ ok: z.boolean(), echoed: z.string() }))
  .mutation(async ({ input }) => ({
    ok: true,
    echoed: `Server got: ${input.messages}`,
  })),
```

Procedure path in tRPC: `health.getHealth`, `health.sendMessage` (router name + procedure name).

---

## Two ways to call the same procedures

### 1. tRPC (from Next.js web)

Client: `apps/web/trpc/server.ts` → `api`

```ts
import { api } from "../trpc/server";

// Query
const health = await api.health.getHealth.query({
  messages: "Hello",
});

// Mutation
const sent = await api.health.sendMessage.mutate({
  messages: "Hello from web",
});
```

HTTP: `POST http://localhost:4000/trpc/...` (tRPC batch/link format).

Link config: `apps/web/trpc/create-client.ts` → `url: "http://localhost:4000/trpc"`.

### 2. REST / OpenAPI (from curl, Postman, mobile, etc.)

| Procedure | OpenAPI meta | REST request |
|-----------|--------------|--------------|
| `getHealth` | `GET /health` | `GET http://localhost:4000/api/health?messages=hello` |
| `sendMessage` | `POST /health/send-message` | `POST http://localhost:4000/api/health/send-message` with JSON body |

```bash
# Query as REST GET
curl "http://localhost:4000/api/health?messages=hello"

# Mutation as REST POST
curl -X POST http://localhost:4000/api/health/send-message \
  -H "Content-Type: application/json" \
  -d '{"messages":"hello"}'
```

---

## OpenAPI `.meta()` explained

### What it does

```ts
.meta({ openapi: { method: "POST", path: "/health/send-message" } })
```

This **does not** change tRPC client behavior. It tells **trpc-to-openapi** to:

1. Add an entry to `openapi.json` (method, path, schemas from Zod).
2. Route REST requests under `/api` to the same handler as the tRPC procedure.

### Setup chain (already in `apps/api/src/server.ts`)

**Step 1 — Generate spec**

```ts
const openApiDocument = generateOpenApiDocument(serverRouter, {
  title: "Turborepo API",
  version: "1.0.0",
  baseUrl: env.BASE_URL.concat("/api"), // http://localhost:4000/api
});
```

**Step 2 — Serve spec**

```ts
app.get("/openapi.json", (req, res) => res.json(openApiDocument));
```

**Step 3 — Serve REST handlers**

```ts
app.use(
  "/api",
  createOpenApiExpressMiddleware({ router: serverRouter, createContext }),
);
```

**Step 4 — Native tRPC (for web)**

```ts
app.use(
  "/trpc",
  trpcExpress.createExpressMiddleware({ router: serverRouter, createContext }),
);
```

### Mental model

```
.meta({ openapi: { method, path } })
        ↓
generateOpenApiDocument()  →  /openapi.json
        ↓
createOpenApiExpressMiddleware()  →  /api/{path}
```

tRPC clients ignore `.meta` and use `/trpc` only.

---

## API documentation (Scalar)

With API running on port 4000:

| URL | What you get |
|-----|----------------|
| http://localhost:4000/openapi.json | Raw OpenAPI 3 JSON |
| http://localhost:4000/docs | Scalar UI—try endpoints interactively |

Scalar is mounted in `apps/api/src/server.ts`:

```ts
import { apiReference } from "@scalar/express-api-reference";

app.use(
  "/docs",
  apiReference({ url: "/openapi.json" }),
);
```

**Other tools:** import `openapi.json` into Postman, Swagger Editor, or Insomnia.

---

## Web app client setup

### Dependencies (`apps/web/package.json`)

- `@repo/trpc` (workspace)
- `next.config.js`: `transpilePackages: ["@repo/trpc"]`

### Files

| File | Role |
|------|------|
| `trpc/create-client.ts` | `httpLink` / `httpBatchStreamLink`, API URL, `fetch` + credentials |
| `trpc/server.ts` | `createTRPCProxyClient<ServerRouter>` → export `api` |
| `trpc/client.ts` | `createTRPCReact` (for React Query—optional) |

### Example page (`apps/web/app/page.tsx`)

Use a **client component** (`"use client"`) because `api.*` uses browser `fetch`:

```tsx
"use client";

import { useEffect, useState } from "react";
import { api } from "../trpc/server";

export default function Home() {
  const [health, setHealth] = useState<string | null>(null);
  const [sent, setSent] = useState<string | null>(null);

  useEffect(() => {
    (async () => {
      const h = await api.health.getHealth.query({ messages: "check" });
      setHealth(h.message);

      const m = await api.health.sendMessage.mutate({ messages: "Hello" });
      setSent(m.echoed);
    })();
  }, []);

  return (
    <div>
      <p>Health: {health}</p>
      <p>Mutation: {sent}</p>
    </div>
  );
}
```

---

## CORS

Web (`:3000`) → API (`:4000`) is cross-origin.

`apps/api/src/server.ts` configures:

- `origin`: `WEB_ORIGIN` (e.g. `http://localhost:3000`)
- `credentials: true` (required when web uses `credentials: "include"` in fetch)

If you see CORS errors:

1. Confirm `WEB_ORIGIN` matches the exact browser URL (including port).
2. Restart the API after changing `.env`.
3. Or remove `credentials: "include"` from `create-client.ts` if you don’t use cookies.

---

## pnpm commands cheat sheet

```bash
# Install (from root)
pnpm install

# Dev all apps with a "dev" script
pnpm run dev

# Single package
pnpm --filter @repo/api run dev
pnpm --filter web run dev
pnpm --filter @repo/database run dev

# Database migrations
pnpm --filter @repo/database run db:migrate
pnpm --filter @repo/database run db:generate

# Add dependency to a package
pnpm add <pkg> --filter @repo/api
pnpm add <pkg> --filter web

# Typecheck
pnpm --filter @repo/api exec tsc --noEmit
pnpm --filter web run check-types
```

**Do not use `npm install`** in this repo—`workspace:*` is pnpm-only.

---

## Troubleshooting

| Problem | Likely cause | Fix |
|---------|----------------|-----|
| `Cannot find module '@repo/trpc/...'` | Missing dependency or exports | Add `@repo/trpc` to app `package.json`, check `exports` in `packages/trpc/package.json` |
| `pnpm run dev` skips api | No `dev` script in `apps/api/package.json` | Add `"dev": "tsx watch ./src/index.ts"` |
| `dotenv: No such command 'tsx'` | Anaconda Python `dotenv` on PATH | Use `tsx watch` only; load env via `import "dotenv/config"` in `index.ts` |
| CORS error from web | Wrong origin or credentials mismatch | Set `WEB_ORIGIN=http://localhost:3000`, enable `credentials` in API CORS |
| tRPC works, REST 404 | Wrong path | REST uses `/api/health`, not `/health` (Express-only route) |
| OpenAPI empty path | Missing `.meta({ openapi: … })` | Add meta to procedure; restart API |
| Output validation error | Return value doesn’t match `.output(z…)` | Align return shape with Zod schema |
| `workspace:*` npm error | Used npm instead of pnpm | Run `pnpm install` from root |

---

## Adding a new procedure (checklist)

1. **Schema** — add Zod types in `packages/trpc/server/schema.ts` if needed.
2. **Route** — add `.query()` or `.mutation()` in a router under `packages/trpc/server/routes/`.
3. **OpenAPI (optional)** — `.meta({ openapi: { method: "GET"|"POST"|…, path: "/your-path" } })`.
4. **Register router** — merge into `serverRouter` in `packages/trpc/server/index.ts`.
5. **Restart API** — `generateOpenApiDocument` runs at startup; refresh `/openapi.json` and `/docs`.
6. **Web client** — call `api.yourRouter.yourProcedure.query()` or `.mutate()` (types update automatically).

---

## Quick URL reference (default ports)

| URL | Description |
|-----|-------------|
| http://localhost:3000 | Next.js web |
| http://localhost:4000 | API root message |
| http://localhost:4000/trpc | tRPC endpoint |
| http://localhost:4000/api/... | REST (OpenAPI) endpoints |
| http://localhost:4000/openapi.json | OpenAPI spec |
| http://localhost:4000/docs | Scalar API docs |
| http://localhost:4000/health | Simple Express health (not tRPC) |

---

*Last updated for: `@repo/trpc` health router (`getHealth` query, `sendMessage` mutation), Express API on port 4000, Next.js web on port 3000.*

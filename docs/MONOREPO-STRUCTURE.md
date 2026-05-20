# Monorepo folder structure — scaling guide

How to grow this Turborepo (`apps/` + `packages/`) without turning it into a mess. Written for **your current stack**: Next.js web, Express API, shared tRPC, Drizzle database.

---

## Table of contents

1. [Core principles](#core-principles)
2. [What you have today](#what-you-have-today)
3. [Target structure (medium → large app)](#target-structure-medium--large-app)
4. [Apps vs packages — who owns what](#apps-vs-packages--who-owns-what)
5. [Package-by-package guide](#package-by-package-guide)
6. [Naming conventions](#naming-conventions)
7. [When to create a new package](#when-to-create-a-new-package)
8. [Import rules (keep boundaries clean)](#import-rules-keep-boundaries-clean)
9. [Turbo & workspace tips](#turbo--workspace-tips)
10. [Migration path from today](#migration-path-from-today)
11. [Anti-patterns to avoid](#anti-patterns-to-avoid)

---

## Core principles

### 1. Apps are thin; packages are thick

| Layer | Responsibility |
|-------|----------------|
| **`apps/*`** | Wire things together: HTTP server, Next routes, env, deploy config |
| **`packages/*`** | Business logic, DB, API contracts, UI kit — **reusable and testable** |

If logic appears in two apps → move it to a package.

### 2. One direction of dependencies

```text
apps/web  ──►  packages/trpc, packages/ui, packages/database (types only on client)
apps/api  ──►  packages/trpc, packages/database
packages/trpc  ──►  packages/database (optional, for procedures that use DB)
packages/database  ──►  (no app imports)
```

**Never:** `packages/database` → `apps/web`  
**Never:** `packages/trpc` → `apps/api`

### 3. Feature folders inside packages, not giant files

Scale by **domain** (user, billing, health), not by file type only.

### 4. Shared API contract lives in one place

tRPC router types come from `@repo/trpc/server`. Web and API both depend on that — you already do this right.

---

## What you have today

```text
practice-turborepo/
├── apps/
│   ├── api/          # Express + tRPC + OpenAPI + Scalar
│   └── web/          # Next.js + tRPC client
├── packages/
│   ├── trpc/         # server router + client re-exports
│   ├── database/     # Drizzle schema, db client
│   ├── ui/           # Shared React components
│   ├── eslint-config/
│   └── typescript-config/
└── docs/
```

**Good foundations:** shared tRPC, separate API app, config packages.  
**Grow next:** split `trpc` routes by domain, organize `web/app` by feature, slim `api` to bootstrap only.

---

## Target structure (medium → large app)

### Full tree (reference)

```text
practice-turborepo/
│
├── apps/
│   ├── web/                          # Next.js — UI only
│   │   ├── app/
│   │   │   ├── (marketing)/          # Route groups (optional)
│   │   │   ├── (dashboard)/
│   │   │   │   ├── layout.tsx
│   │   │   │   ├── page.tsx
│   │   │   │   └── settings/
│   │   │   └── api/                  # Next Route Handlers (BFF) — only if needed
│   │   ├── features/                 # Feature modules (recommended)
│   │   │   ├── health/
│   │   │   │   ├── components/
│   │   │   │   ├── hooks/
│   │   │   │   └── api.ts            # thin wrappers → trpc
│   │   │   └── auth/
│   │   ├── components/               # App-local UI (not shared)
│   │   ├── lib/                      # web-only utils
│   │   └── trpc/                     # client setup (keep as-is)
│   │
│   └── api/                          # Express — transport only
│       ├── src/
│       │   ├── index.ts              # listen()
│       │   ├── app.ts                # express app factory
│       │   ├── env.ts
│       │   ├── middleware/             # cors, auth, logging
│       │   └── routes/               # mount /trpc, /api, /docs
│       └── .env
│
├── packages/
│   ├── trpc/                         # API contract + procedures
│   │   ├── server/
│   │   │   ├── index.ts              # merge routers → serverRouter
│   │   │   ├── trpc.ts               # init, procedures
│   │   │   ├── context.ts
│   │   │   ├── middleware/           # auth, logging
│   │   │   ├── schemas/              # Zod — shared inputs/outputs
│   │   │   │   ├── common.ts
│   │   │   │   └── health.ts
│   │   │   └── routers/              # one folder per domain
│   │   │       ├── health/
│   │   │       │   ├── health.router.ts
│   │   │       │   └── health.service.ts  # optional pure logic
│   │   │       ├── user/
│   │   │       └── index.ts          # re-export all routers
│   │   └── client/
│   │       └── index.ts
│   │
│   ├── database/
│   │   ├── src/
│   │   │   ├── client.ts             # drizzle instance
│   │   │   ├── schema/               # tables per domain
│   │   │   │   ├── index.ts          # export all tables
│   │   │   │   ├── users.ts
│   │   │   │   └── posts.ts
│   │   │   └── repositories/         # optional query layer
│   │   │       └── user.repository.ts
│   │   ├── drizzle/
│   │   ├── drizzle.config.ts
│   │   └── index.ts                  # public exports only
│   │
│   ├── validators/                   # optional — Zod shared web+server
│   │   └── src/
│   │       └── auth.ts
│   │
│   ├── ui/                           # design system (no business logic)
│   │   └── src/
│   │       ├── button.tsx
│   │       └── index.ts
│   │
│   ├── logger/                       # optional — @repo/logger
│   ├── eslint-config/
│   └── typescript-config/
│
├── docs/
├── turbo.json
└── pnpm-workspace.yaml
```

---

## Apps vs packages — who owns what

| Concern | Where it lives | Why |
|---------|----------------|-----|
| tRPC procedures & router | `packages/trpc/server` | Single source of truth for API |
| DB schema & queries | `packages/database` | API and scripts use same DB layer |
| Zod input/output (API) | `packages/trpc/server/schemas` | Co-located with procedures |
| Express / CORS / OpenAPI mount | `apps/api` | Deploy boundary |
| Next pages & feature UI | `apps/web` | Deploy boundary |
| Buttons, cards, tokens | `packages/ui` | Reuse across apps |
| Auth session on server | `packages/trpc` context + middleware | Shared across procedures |
| Auth UI (login form) | `apps/web/features/auth` | UI concern |

---

## Package-by-package guide

### `packages/trpc` — grow by **router domain**

**Today:** `server/routes/health/route.ts`  
**Target:** `server/routers/<domain>/`

```text
packages/trpc/server/
├── index.ts                 # serverRouter = merge(health, user, ...)
├── trpc.ts
├── context.ts
├── middleware/
│   ├── auth.ts              # isAuthed procedure
│   └── logger.ts
├── schemas/
│   ├── common.ts            # pagination, ids
│   └── health.ts
└── routers/
    ├── health/
    │   ├── health.router.ts  # procedures only
    │   └── health.service.ts # DB calls (imports @repo/database)
    └── user/
        ├── user.router.ts
        └── user.service.ts
```

**`health.router.ts`** — thin:

```ts
export const healthRouter = router({
  getHealth: publicProcedure
    .input(healthSchemas.getHealthInput)
    .query(({ input, ctx }) => healthService.getHealth(input, ctx)),
});
```

**`health.service.ts`** — testable logic, DB access:

```ts
export const healthService = {
  getHealth(input, ctx) { /* ... */ },
};
```

**Root merge (`server/index.ts`):**

```ts
export const serverRouter = router({
  health: healthRouter,
  user: userRouter,
});
```

---

### `packages/database` — grow by **schema domain**

**Today:** `schema.ts`, `models/user.ts`  
**Target:**

```text
packages/database/
├── src/
│   ├── client.ts            # drizzle(env.DATABASE_URL)
│   ├── schema/
│   │   ├── index.ts         # export * + relations
│   │   ├── users.ts
│   │   └── posts.ts
│   └── repositories/        # optional but helps readability
│       └── user.repository.ts
├── drizzle/                 # migrations
├── index.ts                 # export { db, schema } only
└── env.ts
```

**Public API** — keep `index.ts` small:

```ts
export { db } from "./src/client";
export * as schema from "./src/schema";
```

Apps import `@repo/database`, not deep paths like `@repo/database/src/schema/users`.

---

### `apps/api` — stay **thin** (transport)

Only:

- Create Express app
- CORS, JSON, logging
- Mount `createExpressMiddleware` (`/trpc`)
- Mount `createOpenApiExpressMiddleware` (`/api`)
- Serve `openapi.json` + Scalar `/docs`
- `index.ts` starts HTTP server

Move nothing business-related here. If `server.ts` grows past ~100 lines, split:

```text
apps/api/src/
├── index.ts
├── app.ts
├── env.ts
├── middleware/
│   └── cors.ts
└── routes/
    ├── trpc.route.ts
    ├── openapi.route.ts
    └── docs.route.ts
```

---

### `apps/web` — grow by **feature** + App Router

**Option A — `features/` (recommended for large apps):**

```text
apps/web/
├── app/                     # routes only — thin pages
│   └── (dashboard)/
│       └── health/
│           └── page.tsx     # imports from features/health
├── features/
│   └── health/
│       ├── components/
│       │   └── health-status.tsx
│       ├── hooks/
│       │   └── use-health.ts
│       └── api.ts           # wraps api.health.getHealth.query
├── components/              # layout, header — app-specific
├── lib/
└── trpc/                    # client config
```

**`features/health/api.ts`:**

```ts
import { api } from "@/trpc/server";

export function fetchHealth(messages: string) {
  return api.health.getHealth.query({ messages });
}
```

Pages stay readable; tRPC details live in one place per feature.

**Option B — colocate under `app/`** (good for smaller teams):

```text
app/(dashboard)/health/_components/
app/(dashboard)/health/_hooks/
```

Use **one style** repo-wide.

---

### `packages/ui` — design system only

- No tRPC, no database, no env secrets
- Export via `package.json` `exports` field
- Optional: `src/primitives/`, `src/forms/`, `src/layout/`

---

### Optional new packages (when needed)

| Package | When |
|---------|------|
| `@repo/validators` | Same Zod schemas in web forms + tRPC |
| `@repo/logger` | Shared logging for api + scripts |
| `@repo/auth` | Shared auth helpers (session, JWT utils) |
| `@repo/config` | Shared constants (not env secrets) |

Do **not** create packages too early — wait until a second consumer exists.

---

## Naming conventions

| Item | Convention | Example |
|------|------------|---------|
| Package name | `@repo/<name>` | `@repo/database` |
| App folder | lowercase | `apps/web`, `apps/api` |
| Router file | `<domain>.router.ts` | `user.router.ts` |
| Service file | `<domain>.service.ts` | `user.service.ts` |
| Schema file | `<domain>.ts` in `schemas/` | `schemas/user.ts` |
| React feature | kebab folder | `features/health-check/` |
| tRPC procedure | camelCase verb | `getHealth`, `sendMessage` |
| tRPC router key | camelCase noun | `health`, `user` |

---

## When to create a new package

```text
                    ┌─────────────────────────────┐
                    │ Used in 2+ apps or packages? │
                    └─────────────┬───────────────┘
                          yes     │     no
                    ┌─────────────▼─────────────┐
                    │      New package?          │
                    └─────────────┬─────────────┘
                          yes     │     no
                    ┌─────────────▼───┐    ┌──────▼──────┐
                    │ Extract package │    │ Keep in app │
                    └─────────────────┘    └─────────────┘
```

Examples:

- User table + queries used in tRPC + seed script → `@repo/database`
- Login form only in web → `apps/web/features/auth`
- Email sender in API + worker → `@repo/email` (later)

---

## Import rules (keep boundaries clean)

### Allowed

```ts
// apps/web
import { api } from "@/trpc/server";
import { Button } from "@repo/ui/button";
import type { RouterOutputs } from "@repo/trpc/client";

// packages/trpc/server/routers/user/user.service.ts
import { db, schema } from "@repo/database";
```

### Avoid

```ts
// apps/web — don't import server-only DB in client components
import { db } from "@repo/database";  // ❌ in "use client" files

// packages/database
import { app } from "apps/api";       // ❌ never

// Deep imports bypassing public API
import { users } from "@repo/database/src/schema/users";  // ❌ prefer @repo/database
```

Use `import "server-only"` in Next for server modules if you add `packages/trpc/server` callers in RSC.

---

## Turbo & workspace tips

### `pnpm-workspace.yaml`

```yaml
packages:
  - "apps/*"
  - "packages/*"
```

Remove `packages/trpc/*` if everything lives under `packages/trpc/` (single package).

### `package.json` exports (every shared package)

```json
{
  "name": "@repo/database",
  "exports": {
    ".": "./index.ts",
    "./schema": "./src/schema/index.ts"
  }
}
```

### Turbo task dependencies

```json
"build": {
  "dependsOn": ["^build"]
}
```

Build order: `database` → `trpc` → `api` / `web`.

Add package-specific outputs when you add libraries:

```json
"outputs": ["dist/**"]
```

---

## Migration path from today

Do incrementally — no big-bang rewrite.

### Phase 1 — tRPC layout (low risk)

1. Rename `server/routes/` → `server/routers/`.
2. Split `health/route.ts` → `health.router.ts` + optional `health.service.ts`.
3. Move `schema.ts` → `schemas/` folder.

### Phase 2 — database layout

1. Move `models/user.ts` → `src/schema/users.ts`.
2. Add `src/client.ts` for drizzle instance.
3. Slim `index.ts` to public exports only.

### Phase 3 — slim API app

1. Extract CORS to `middleware/cors.ts`.
2. Extract route mounting to `routes/*.ts`.

### Phase 4 — web features

1. Add `features/health/` with `api.ts` + components.
2. Thin `app/page.tsx` to compose features.

### Phase 5 — optional packages

- `@repo/validators` when forms duplicate Zod
- `@repo/logger` when logging spreads across apps

---

## Anti-patterns to avoid

| Anti-pattern | Problem | Fix |
|--------------|---------|-----|
| Huge `server.ts` in api with business logic | Hard to test | Move to `packages/trpc` services |
| One `schema.ts` for entire app | Merge conflicts | Split by domain under `schemas/` |
| Copy-paste Zod in web + trpc | Drift | `@repo/validators` or trpc schemas |
| `apps/web` calls DB directly | Leaks secrets, breaks boundaries | tRPC or server actions only |
| 20 tiny packages on day one | Overhead | Extract when reused |
| Different folder styles per feature | Cognitive load | Pick `features/` or `app/_components` |
| Importing from `../../..` across packages | Breaks encapsulation | Use `exports` + package names |

---

## Quick reference: where does new code go?

| I'm building… | Put it in… |
|---------------|------------|
| New API endpoint | `packages/trpc/server/routers/<domain>/` |
| DB table / migration | `packages/database/src/schema/` |
| Reusable button | `packages/ui/src/` |
| Dashboard page | `apps/web/app/(dashboard)/...` |
| Page-specific hook | `apps/web/features/<name>/hooks/` |
| CORS / mount / docs | `apps/api/src/` |
| Shared form validation | `packages/validators` or `trpc/schemas` |

---

## Related docs

- [TRPC-AND-API.md](./TRPC-AND-API.md) — tRPC, OpenAPI, web client, CORS, docs URLs

---

*Align new code with this guide; adjust as your team and product grow.*

# Repo profile

*Worked example: a mobile-first Next.js 16 App Router PWA with Drizzle, Better Auth, and TanStack Query/Form. Copy the shape, not the contents.*

**Stack**: TypeScript 5, React 19.2, Next.js 16 (App Router, `src/proxy.ts`, `"use cache"`), Tailwind CSS v4 (oklch tokens), shadcn/ui, TanStack Query, TanStack Form, Zod 4, Drizzle ORM (Postgres), Better Auth, next-intl, Playwright, pnpm
**Authority**: `AGENTS.md` wins on any conflict (`CLAUDE.md` imports `@AGENTS.md`)
**Default branch**: `main`

## Paths

| What | Where |
|---|---|
| Specs | `docs/specs/` (named `<year>Q[1-4]-<slug>.md`) |
| Reviews | `docs/reviews/` |
| Generated / schema artifacts (never hand-edited) | `drizzle/` migrations, `next-env.d.ts` |
| House rules | `AGENTS.md` |
| Backlog / tickets | `docs/backlog.md` |
| Design system docs | `docs/design-system/` |

## Gates: run these and report the real output

| Gate | Command | When |
|---|---|---|
| types | `pnpm exec tsc --noEmit` | always |
| lint | `pnpm lint` | always |
| i18n | `pnpm i18n:check` | when touching JSX, components, or translation dictionaries |
| build | `pnpm build` | when touching `next.config.ts`, `src/proxy.ts`, route boundaries, `"use cache"`, or `drizzle/` |
| db migrate | `pnpm db:migrate` | when `src/db/schema/` changes (against local Postgres) |
| e2e | `pnpm test:e2e` | `manual`, needs a running app server and seeded Postgres database, so report as unverified when unavailable |

## Lenses

| Lens | Skill | Primary for |
|---|---|---|
| work definition | `ticket-writing` | before any spec, whenever work is defined |
| spec discipline | `spec-driven-development` | always, first |
| language idiom | `effective-typescript` | any `.ts`/`.tsx` diff |
| framework | `next-best-practices`, `next-cache-components` | App Router, `src/proxy.ts`, async `cookies()`/`headers()`/`params`, `"use cache"` |
| React & UI | `vercel-react-best-practices`, `shadcn` | client components, hooks, TanStack Query/Form, shadcn primitives |
| structure | `clean-code` | Repository/Manager layering under `src/lib/<domain>/`, keeping `src/features/` modular |
| security | `security-expert` | auth, session/tenant checks, server actions, route handlers, client boundaries |
| change naming | `commit-conventions` | every commit, branch, and PR title |

## Commit conventions

| What | This repo |
|---|---|
| Scopes | domain or layer (`auth`, `db`, `ui`, `i18n`, `pwa`, `e2e`); omit for cross-cutting changes |
| Extra types | none |
| Branch form | `<type>/<slug>` |
| Ticket id in the commit | off; reference the spec slug in the branch |
| Trunk merge | squash, so the PR title *is* the commit message |
| Release automation | none; releases cut manually from `main` |

## Ladder overrides

- **Server/client boundary and auth checks are promoted to rung 2**, level with security. A missing tenant/session check in a server action or route handler, or a server secret imported into a client component, ships straight to production.
- **Mobile-first viewport and panel layout breaks slot in at rung 5**, ahead of structure. Horizontal overflow at 360px or primary actions clipped off-screen are release blockers.
- **I18n and enum-map discipline sit at rung 7** (idiom). Raw UI strings in JSX and bare string literals where `as const` maps belong fail review.

## Spec-worthy here

- A new route, `src/proxy.ts` rule, or `"use cache"` / `cacheLife` boundary change.
- Any Drizzle schema change or Postgres migration, especially irreversible column/table drops.
- Auth, session, cookie, or role/membership checks.
- A new external service, email template, or PWA/service-worker behaviour (`@serwist/next`, web push).
- A new shared domain module in `src/lib/<domain>/` or shared primitive in `src/components/ui/`.

**Not spec-worthy**: copy or translation tweaks, styling within existing oklch tokens, dependency bumps, single-component bugfixes, E2E test additions.

## Hazards: what actually bites in this codebase

- **Legacy Next.js assumptions.** Next.js 16 uses `src/proxy.ts` (Node runtime) instead of `middleware.ts`, and `cookies()`, `headers()`, and `params` are strictly asynchronous.
- **Mobile overflow and fixed-width sheet traps.** Every layout must hold at ~360px without horizontal scroll: flex content needs `min-w-0 flex-1` and action clusters need `shrink-0`. Fixed-width sheets (~448px) stay narrow on wide screens, so gating verbose text on `lg:`/`2xl:` without also widening the sheet truncates it.
- **`truncate` on inline elements and sticky editor toolbars.** `truncate` does nothing on `inline` nodes (and fails if any flex ancestor omits `min-w-0`). Third-party rich-text toolbars (`position: sticky`) also trap scroll inside drawers unless overridden to `static`.
- **Bare string literals and hand-rolled formatting.** Fixed value sets belong in `src/lib/<domain>/types.ts` as `as const` maps passed directly to `z.enum(...)`. User-facing strings must flow through `t()`/`useTranslations()`, and dates/numbers through `Intl` formatters.
- **Direct DB calls in UI or route handlers.** Keep database access behind Repository/Manager layers in `src/lib/<domain>/` rather than calling Drizzle directly from components.
- **`"use client"` creeping upward and `useState` copying server state.** A `"use client"` imported by a layout pulls the subtree client-side; server data belongs in TanStack Query, not duplicated in `useState`.

## Definition of done

- The spec's `*Status: ...*` line matches reality (`Ready`, `In Progress`, or `Delivered`) and drops abandoned sections.
- New UI holds at a ~360-390px viewport and in fixed-width panels on wide screens, with interactive touch targets >= 44px.
- New user-facing flows cover loading, empty, and recoverable error states plus behavioral Playwright E2E tests.

## Escalate elsewhere

- Upstream auth, storage, or push-delivery provider limits go to the infra tracker. Never ship UI-only hiding as a substitute for server authorization.

## Cannot be verified from here

- Physical iOS/Android PWA installation, offline `@serwist/next` caching, and web-push delivery.
- Full Playwright E2E suite when local Postgres or seeded test accounts are unavailable.
- Real touch ergonomics and narrow-viewport rendering across physical mobile devices.

@AGENTS.md

# Plania Light

Read-only window onto Plania plus an ideas inbox, on Vercel. Plan and phases: `docs/PLAN.md` (summary of the project doc). Work one phase per session.

## Rules that must not break

- Light never connects to the Mac. Plania local pushes to `/api/sync`; pending ideas go back in that response.
- Light never wakes agents, approves, merges, pauses or creates projects. The only write is an idea (status `pending` until Plania picks it up).
- `src/contract/light-contract.ts` is a copy of Plania's contract: keep schemas `.strict()` and `SCHEMA_VERSION` in step with Plania. Never loosen it to make a payload pass.
- Each door has its own key: `/` email-and-password session (one user, `OWNER_EMAIL`, made by `pnpm owner:set`; no sign-up), `/api/sync` HMAC with `PLANIA_LIGHT_SECRET` only, `/api/mcp` OAuth tokens only.
- Error responses list field paths, never values.

## Commands

- `pnpm dev` / `pnpm build` / `pnpm lint` / `pnpm typecheck` / `pnpm test`
- `pnpm db:generate` then `pnpm db:migrate` (reads `DATABASE_URL` from `.env.local`)

Stack: Next.js 16 App Router, React 19, Tailwind 4, Drizzle + Neon HTTP driver, zod 4, vitest.

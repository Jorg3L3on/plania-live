@AGENTS.md

# Plania Light

Read-only window onto Plania plus an ideas inbox, on Vercel. Plan and phases: `docs/PLAN.md` (summary of the project doc). Work one phase per session.

## Rules that must not break

- Light never connects to the Mac. Plania local pushes to `/api/sync`; pending ideas go back in that response. The only outbound calls are web push to the browser push services on the allowlist in `src/server/push.ts`, carrying at most the title of what waits.
- Light never wakes agents, approves, merges, pauses or creates projects. The only thing it writes for Plania is an idea (status `pending` until Plania picks it up). Besides that the owner manages their own access to Light from Salud (close other sessions, revoke a Claude client, passkey and two-factor, notifications); none of it reaches Plania.
- `src/contract/light-contract.ts` is a copy of Plania's contract: keep schemas `.strict()` and `SCHEMA_VERSION` in step with Plania. Never loosen it to make a payload pass. Everything the screen shows beyond the snapshot is derived in `src/lib/insight.ts` from fields the contract already has.
- Each door has its own key: `/` and the owner-only routes under it (`/api/pulse`, `/api/jump`, `/api/push`, `/api/vitals`) the owner's session (one user, `OWNER_EMAIL`, made by `pnpm owner:set`; no sign-up; password, then TOTP if on, or a passkey), `/api/sync` HMAC with `PLANIA_LIGHT_SECRET` only (`PLANIA_LIGHT_SECRET_NEXT` is accepted too while rotating), `/api/mcp` OAuth tokens only.
- Error responses list field paths, never values. The audit log (`src/server/audit.ts`) stores kinds and short details, never secrets, tokens or payloads.
- The service worker (`public/sw.js`) caches the static shell only: never HTML, RSC payloads or `/api/`.
- Screen reads go through the cached `read*` functions in `src/server/screen-data.ts`; whatever writes must expire `SNAPSHOT_TAG` or `IDEAS_TAG` (`src/server/cache-tags.ts`).
- Look: Light's own «cristal ambiente» (glowing floor, glass cards, pill controls), night and day, set by `html[data-theme]` (`src/lib/theme.ts`: the system's choice unless the owner picks one). Tokens, primitives and the shell in `light.css`; each screen's rules in its own file (`corriente.css`, `orbitas.css` + `project.css`, `ideas.css`, `salud.css`, `door.css`). Colours only through the tokens. Amber only for what waits on the owner. Animate transform and opacity only; no UI kit, no icon package.

## Commands

- `pnpm dev` / `pnpm build` / `pnpm lint` / `pnpm typecheck` / `pnpm test` / `pnpm budget` (after a build)
- `pnpm db:generate` then `pnpm db:migrate` (reads `DATABASE_URL` from `.env.local`)

Stack: Next.js 16 App Router, React 19, Tailwind 4, Drizzle + Neon HTTP driver, zod 4, vitest.

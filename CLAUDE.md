@AGENTS.md

# Plania Light

Window onto Plania, on Vercel: what it last reported, an ideas inbox, and the owner's answers to what waits on them. Plan and phases: `docs/PLAN.md` (summary of the project doc). Work one phase per session.

## Rules that must not break

- Light never connects to the Mac. Plania local pushes to `/api/sync`; pending ideas and answers go back in that response. Two small doors sit beside it with the same key: `/api/photos` (the photos of the cards that wait) and `/api/pending` («does something wait for me?», every 30 s, answered from the cache without the database). The only outbound calls are web push to the browser push services on the allowlist in `src/server/push.ts`, carrying at most the title of what waits.
- Light decides nothing by itself: it never wakes agents, merges, publishes, pauses or creates projects. What it writes for Plania is an idea, an answer to a card (approve, ask for changes, choose, reply) or a comment on a task (`src/server/answers.ts`), each `pending` until Plania picks it up; Plania checks it again and says whether it applied it. An answer that decides something (approve, choose, reply) is stored only after the owner's passkey signs it. Publishing to `main` is never offered. Besides that the owner manages their own access to Light from Salud (close other sessions, revoke a Claude client, passkey and two-factor, notifications); none of it reaches Plania.
- `src/contract/light-contract.ts` is a copy of Plania's contract: keep schemas `.strict()` and `SCHEMA_VERSION` in step with Plania. Never loosen it to make a payload pass. Everything the screen shows beyond the snapshot is derived in `src/lib/insight.ts` from fields the contract already has.
- Each door has its own key: `/` and the owner-only routes under it (`/api/pulse`, `/api/jump`, `/api/push`, `/api/vitals`, `/api/photo`) the owner's session (one user, `OWNER_EMAIL`, made by `pnpm owner:set`; no sign-up; password, then TOTP if on, or a passkey), `/api/sync`, `/api/photos` and `/api/pending` HMAC with `PLANIA_LIGHT_SECRET` only (`PLANIA_LIGHT_SECRET_NEXT` is accepted too while rotating), `/api/mcp` OAuth tokens only, and it neither answers nor sees the cards.
- Error responses list field paths, never values. The audit log (`src/server/audit.ts`) stores kinds and short details, never secrets, tokens or payloads.
- The service worker (`public/sw.js`) caches the static shell only: never HTML, RSC payloads or `/api/`.
- Screen reads go through the cached `read*` functions in `src/server/screen-data.ts`; whatever writes must expire `SNAPSHOT_TAG`, `IDEAS_TAG` or `ANSWERS_TAG` (`src/server/cache-tags.ts`).
- Look: Light's own «cristal ambiente» (glowing floor, glass cards, pill controls), night and day, set by `html[data-theme]` (`src/lib/theme.ts`: the system's choice unless the owner picks one). Tokens, primitives and the shell in `light.css`; each screen's rules in its own file (`corriente.css`, `orbitas.css` + `project.css`, `responder.css`, `ideas.css`, `salud.css`, `door.css`). Colours only through the tokens. Amber only for what waits on the owner. Animate transform and opacity only; no UI kit, no icon package.

## Commands

- `pnpm dev` / `pnpm build` / `pnpm lint` / `pnpm typecheck` / `pnpm test` / `pnpm budget` (after a build)
- `pnpm db:generate` then `pnpm db:migrate` (reads `DATABASE_URL` from `.env.local`)

Stack: Next.js 16 App Router, React 19, Tailwind 4, Drizzle + Neon HTTP driver, zod 4, vitest.

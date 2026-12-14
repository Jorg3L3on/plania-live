# Plania Light

Ventana de solo lectura a Plania, publicada en Vercel, más una bandeja de ideas. Plan: [docs/PLAN.md](docs/PLAN.md).

## Desarrollo

```bash
pnpm install
cp .env.example .env.local   # DATABASE_URL, PLANIA_LIGHT_SECRET, Better Auth y GitHub
pnpm db:generate && pnpm db:migrate
pnpm dev
```

## Acceso a la pantalla

Solo GitHub, vía Better Auth (`src/lib/auth.ts`), y solo la cuenta cuyo ID numérico está en `ALLOWED_GITHUB_USER_ID`:

1. Crea una OAuth App en GitHub (una para local y otra para producción, o cambia la URL). *Authorization callback URL*: `<BETTER_AUTH_URL>/api/auth/callback/github`.
2. Pon `GITHUB_CLIENT_ID`, `GITHUB_CLIENT_SECRET`, `BETTER_AUTH_SECRET`, `BETTER_AUTH_URL` y `ALLOWED_GITHUB_USER_ID` en `.env.local` y en Vercel.
3. `pnpm db:migrate` crea las tablas `user`, `session`, `account`, `verification` y `rate_limit`.

Otra cuenta de GitHub no llega a crear usuario ni sesión (`user.validateUserInfo`) y ve «No tienes acceso»; además cada página vuelve a comprobar el ID en cada petición. La cookie es segura, `httpOnly`, `SameSite=Lax` y dura 30 días.

## `/api/sync`

Plania local hace `POST /api/sync` con el snapshot (`LightSnapshot`, ver `src/contract/light-contract.ts`) y dos cabeceras:

- `x-plania-timestamp`: hora en milisegundos (13 dígitos); se rechaza fuera de ±5 min o si no es posterior a la última aceptada.
- `x-plania-signature`: HMAC-SHA256 en hex de `` `${timestamp}.${cuerpo}` `` con `PLANIA_LIGHT_SECRET`.

Límite: 30 peticiones por minuto e IP (contador en Postgres, tabla `rate_limit`); al pasarlo, `429` con `retry-after`. Si llega otra `schema_version`, no se guarda nada del snapshot, solo la versión, para que la pantalla diga «Actualiza Plania Light».

Respuesta: `{ ok, schema_version, pending_ideas[] }`. Una idea se sigue devolviendo hasta que Plania la confirma en `idea_updates` (`received`, `accepted` con clave, o `discarded`).

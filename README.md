# Plania Light

Ventana de solo lectura a Plania, publicada en Vercel, más una bandeja de ideas. Plan: [docs/PLAN.md](docs/PLAN.md).

## Desarrollo

```bash
pnpm install
cp .env.example .env.local   # DATABASE_URL, PLANIA_LIGHT_SECRET, Better Auth y OWNER_EMAIL
pnpm db:migrate
pnpm owner:set               # crea el usuario dueño y pide su contraseña
pnpm dev
```

`DATABASE_URL` puede ser cualquier Postgres: un host `*.neon.tech` usa el driver HTTP de Neon (el de producción en Vercel) y cualquier otro, como un Postgres local (`postgres://postgres@localhost:5432/plania_light`), usa `pg` (`src/db/index.ts`).

## Acceso a la pantalla

Correo y contraseña vía Better Auth (`src/lib/auth.ts`), y solo para el usuario cuyo correo está en `OWNER_EMAIL`. No hay registro ni «olvidé mi contraseña» en la web:

1. Pon `BETTER_AUTH_SECRET`, `BETTER_AUTH_URL` y `OWNER_EMAIL` en `.env.local` y en Vercel.
2. `pnpm db:migrate` crea las tablas `user`, `session`, `account`, `verification` y `rate_limit`.
3. `pnpm owner:set` crea el usuario con ese correo y te pide la contraseña (mínimo 12 caracteres; se guarda solo su hash). Volver a correrlo cambia la contraseña y cierra todas las sesiones abiertas. Con `DATABASE_URL` de producción lo crea en producción.

Cada página vuelve a comprobar `OWNER_EMAIL` en cada petición: cualquier otro usuario ve «No tienes acceso». Los intentos de entrada están limitados a 5 cada 15 minutos por IP. La cookie es segura, `httpOnly`, `SameSite=Lax` y dura 30 días.

## `/api/sync`

Plania local hace `POST /api/sync` con el snapshot (`LightSnapshot`, ver `src/contract/light-contract.ts`) y dos cabeceras:

- `x-plania-timestamp`: hora en milisegundos (13 dígitos); se rechaza fuera de ±5 min o si no es posterior a la última aceptada.
- `x-plania-signature`: HMAC-SHA256 en hex de `` `${timestamp}.${cuerpo}` `` con `PLANIA_LIGHT_SECRET`.

Límite: 30 peticiones por minuto e IP (contador en Postgres, tabla `rate_limit`); al pasarlo, `429` con `retry-after`. Si llega otra `schema_version`, no se guarda nada del snapshot, solo la versión, para que la pantalla diga «Actualiza Plania Light».

Respuesta: `{ ok, schema_version, pending_ideas[] }`. Una idea se sigue devolviendo hasta que Plania la confirma en `idea_updates` (`received`, `accepted` con clave, o `discarded`).

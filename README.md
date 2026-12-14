# Plania Light

Ventana de solo lectura a Plania, publicada en Vercel, más una bandeja de ideas. Plan: [docs/PLAN.md](docs/PLAN.md).

## Desarrollo

```bash
pnpm install
cp .env.example .env.local   # DATABASE_URL y PLANIA_LIGHT_SECRET
pnpm db:generate && pnpm db:migrate
pnpm dev
```

## `/api/sync`

Plania local hace `POST /api/sync` con el snapshot (`LightSnapshot`, ver `src/contract/light-contract.ts`) y dos cabeceras:

- `x-plania-timestamp`: hora en milisegundos (13 dígitos); se rechaza fuera de ±5 min o si no es posterior a la última aceptada.
- `x-plania-signature`: HMAC-SHA256 en hex de `` `${timestamp}.${cuerpo}` `` con `PLANIA_LIGHT_SECRET`.

Respuesta: `{ ok, schema_version, pending_ideas[] }`. Una idea se sigue devolviendo hasta que Plania la confirma en `idea_updates` (`received`, `accepted` con clave, o `discarded`).

# Plania Light: plan del proyecto (resumen)

Fuente completa: <https://claude.ai/artifact/VHE45mJHGuqvBx1mnWQFuR>. Este resumen es la guía de trabajo en el repo; si algo choca, manda el doc.

## Alcance

Light es una **ventana** a Plania, en Vercel, con una **bandeja de ideas** y tus **respuestas** a lo que te espera (fase 7). Plania local es la única que decide, ejecuta y guarda secretos.

- **Sí:** lista de proyectos (titular, pausa, último cambio); por proyecto: iniciativas, ideas por etapa, PRs abiertos, Te toca; qué agente trabaja en qué clave; feed corto; dejar una idea (pantalla o MCP) y ver si Plania la tomó; aviso cuando Plania lleva tiempo sin sincronizar.
- **Sí, desde la fase 7:** ver la tarjeta de cada cosa que te espera con sus fotos, responderla (aprobar con passkey, pedir cambios, elegir, contestar) y comentar una tarea. Plania lo comprueba otra vez y lo aplica.
- **No:** despertar agentes, publicar, merge a `main`, pausar/reanudar, crear proyectos, Ajustes/tokens/máquinas/logs/Asistente. Light no guarda secretos de Plania ni puede conectarse a la Mac.

## Arquitectura

Toda conexión la abre Plania local hacia Light, nunca al revés (la Mac sigue en `127.0.0.1:3737`).

- **Plania local:** job `light-sync` en `src/jobs/` (repo de Plania), entrada opcional en `src/outbound.ts`.
- **Light (este repo):** Next.js con tres puertas: `/` (pantalla), `/api/sync`, `/api/mcp`.
- **Neon Postgres:** último snapshot por proyecto, feed, bandeja de ideas.
- **Claude:** se conecta a `/api/mcp` como custom connector (OAuth).

### Ciclo de sincronización

1. Plania junta cambios 15 s; sin cambios, latido cada 30 s mientras trabaja y cada 15, 30 y luego 60 min en reposo. Cada envío dice para cuándo llega el siguiente (`next_beat_by`, contrato v2); Light avisa «sin conexión» cuando esa hora pasa, más un margen (1 min con latido corto, 5 min con largo).
2. `buildLightSnapshot` lee solo columnas permitidas.
3. Valida contra el contrato y el escáner de secretos; si falla, no envía nada (Plomería).
4. `POST /api/sync` firmado con HMAC + hora.
5. Light verifica firma/hora, valida, guarda y responde con las ideas pendientes.
6. Plania pone cada idea en Te toca («Llegó de Plania Light»); al «Darle forma» llama a `createPoIdea` con origen «Plania Light».
7. En el siguiente envío Plania informa qué ideas recibió, con qué clave quedaron o cuáles se descartaron.

## Datos (Neon)

| Tabla | Qué guarda | Quién escribe |
| --- | --- | --- |
| `projects` | slug, title, headline, paused, changed_at, data (JSON), snapshot_at | Sync |
| `activity` | project_slug, at, kind, line (≤200); últimos 300 | Sync |
| `ideas` | id, project_slug, text (≤2000), source (screen/mcp), status (pending/delivered/accepted/discarded), plania_key | Pantalla y MCP crean; Sync actualiza |
| `answers` | respuestas y comentarios: project_slug, action, card, rev, key, text, status (pending/delivered/applied/refused), reason; los terminados se borran a los 90 días | Pantalla crea; Sync actualiza |
| `answer_challenge` | respuesta que espera la passkey, 5 min, un solo uso | Pantalla |
| `card_photo` | JPEG de las tarjetas que esperan; se borra con su tarjeta | `/api/photos`; Sync borra |
| `sync_state` | una fila: last_sync_at, last_ok, plania_version, schema_version, counts | Sync |
| sesión / OAuth | Better Auth | Autenticación |

Contrato: `src/contract/light-contract.ts` (`LightSnapshot`, `SCHEMA_VERSION = 1`). El original vive en Plania; aquí hay una copia con el mismo número de versión. Si llega otra versión, Light no guarda y la pantalla dice «Actualiza Plania Light».

## Lo que nunca sale de la Mac

`.env` y sus variables, tokens de agentes, TOTP, `owner-secret`, `settings`, `rules_text`, conexiones, app-secrets, `env_states`, rutas/pid/sesiones/prompts/logs/costos de corridas, Asistente, perfil, lecciones, skills y documentos completos. Desde el contrato v4 sí salen, limpios de secretos, el texto de lo que te espera y sus fotos (las fotos se apagan por proyecto). La regla es lista blanca: lo que no está en el contrato no sale.

## Autenticación

| Puerta | Quién | Cómo |
| --- | --- | --- |
| `/` | Solo tú | Correo y contraseña vía Better Auth; un solo usuario (`OWNER_EMAIL`), sin registro; cookie segura 30 días |
| `/api/sync` | Plania local | HMAC-SHA256 con `PLANIA_LIGHT_SECRET` + hora; ±5 min; sin repeticiones |
| `/api/mcp` | Claude | OAuth 2.1 + PKCE (Better Auth `mcp()` + `cimd()`), `mcp-handler`, `requireMcpAuth` |

Defensas: límite de peticiones en `/api/sync` y `/api/mcp`, `add_idea` ≤ 20/día, `robots.txt` que niega todo + `noindex`, cabeceras de seguridad.

## MCP

Lectura (`readOnlyHint`): `list_projects`, `get_project`, `whats_running`, `recent_activity`, `sync_status`, `list_ideas`. Escritura: `add_idea` (project, text; `source: mcp`). Toda respuesta incluye `snapshot_at`.

## Fases

1. **Contrato y prueba de fuga** (repo de Plania): contrato zod, `buildLightSnapshot`, limpieza, test de fuga, `pnpm light:preview`.
2. **MVP pantalla de solo lectura** (este repo): Neon (`projects`, `activity`, `sync_state`), `/api/sync` con HMAC, job `light-sync` en Plania, login, pantalla de inicio y página de proyecto. *Listo cuando* el teléfono muestra lo mismo que Plania local y aparece el aviso sin conexión a los 10 min.
3. **MCP de lectura**: Better Auth `mcp()`/`cimd()`, `/api/mcp`, seis herramientas.
4. **Bandeja de ideas**: tabla `ideas`, «Dejar idea», «Mis ideas», `add_idea`/`list_ideas`, ideas en la respuesta del sync, tarjeta en Te toca.
5. **Pulido**: feed por proyecto, límites de uso, límites gratuitos de Vercel/Neon.

## Estado de este repo

Hecho en la configuración inicial: app Next.js (React 19, Tailwind 4), esquema Drizzle de las cuatro tablas, copia del contrato, `/api/sync` (HMAC, ventana de 5 min, anti-repetición, validación estricta, respuesta con ideas pendientes), `robots.txt`, `noindex`, cabeceras, tests.

Fase 2 (rama `jl/phase2-screen-5fa607`):

- shadcn/ui (Radix) con tema oscuro de Plania: naranja `te-toca` para lo que espera al dueño, morado `in-progress` para lo que está en curso (`src/app/globals.css`).
- Better Auth en `src/lib/auth.ts`: correo y contraseña, sin registro, reset, cambio de correo ni borrado desde la web; el único usuario lo crea `pnpm owner:set` (`scripts/set-owner.ts`) y `OWNER_EMAIL` se comprueba en cada página (`src/server/viewer.ts`); 5 intentos de entrada cada 15 min por IP; cookie segura de 30 días; límite de peticiones de Better Auth en Postgres. Tablas `user`, `session`, `account`, `verification`, `rate_limit` (migración `0001`).
- Pantalla `/`: titular de dos líneas, totales, fila por proyecto con las siete columnas, «En pausa», «Te toca · N» con títulos y «Respóndela en Plania», «Foto de Plania hace X min» / «Plania local sin conexión desde las HH:MM» (a los 10 min), estado vacío, «Actualiza Plania Light», refresco cada 20 s. En el teléfono, tarjetas con la columna más avanzada.
- `/p/[slug]`: iniciativas abiertas, ideas por etapa, quién trabaja, PRs abiertos, Te toca.
- `/api/sync`: 30 peticiones/min por IP (Postgres) y registro de la versión del contrato cuando no coincide.

Fase 3 (rama `jl/phase3-mcp-07ed02`):

- Better Auth 1.7.30: `jwt()` + `mcp()` (`@better-auth/mcp`, que es el proveedor OAuth 2.1) + `cimd()` (`@better-auth/cimd`), en `src/lib/auth-options.ts` (compartido con los tests; `auth.ts` lo ata a la base de datos). Login en `/login` (correo y contraseña, el mismo usuario) y permiso en `/consent`. PKCE S256, tokens JWT con audiencia exactamente `<BETTER_AUTH_URL>/api/mcp`, refresh 30 días con `offline_access`. CIMD preferido; registro dinámico abierto solo como respaldo. Redirecciones permitidas: `https://claude.ai/api/mcp/auth_callback` (y claude.com) y `localhost`/`127.0.0.1` en cualquier puerto (`src/lib/auth-config.ts`).
- Ocho tablas OAuth nuevas (migración `0002_mcp_oauth`): `jwks`, `oauth_client`, `oauth_resource`, `oauth_client_resource`, `oauth_access_token`, `oauth_refresh_token`, `oauth_consent`, `oauth_client_assertion`. `authSchema` en `src/db/schema.ts` las pasa al adaptador.
- `/api/mcp` (solo POST): `mcp-handler` 2 (MCP 2026-07-28 y Streamable HTTP 2025 sin sesiones) detrás de `requireMcpAuth`; sin token responde 401 con `WWW-Authenticate: Bearer resource_metadata=".../.well-known/oauth-protected-resource/api/mcp"`. Después comprueba que el usuario del token es el dueño (`OWNER_EMAIL`). Límite 120/min por IP (`mcp:<ip>`).
- Descubrimiento: `/.well-known/oauth-protected-resource[/api/mcp]`, `/.well-known/oauth-authorization-server/api/auth`, `/.well-known/openid-configuration/api/auth` (`src/app/.well-known/`, reenvían a Better Auth).
- Cinco herramientas de lectura (`src/server/mcp/tools.ts`, `readOnlyHint`, todas con `snapshot_at`): `list_projects`, `get_project`, `whats_running`, `recent_activity`, `sync_status`. `list_ideas` y `add_idea` llegan en la fase 4.

Fase 4 (rama `jl/phase4-ideas-a6439a`):

- Bandeja de ideas en `src/server/ideas.ts` (reglas) sobre una interfaz `IdeaStore` (Neon en `ideas-db.ts`, memoria en `ideas-memory.ts` para tests). Texto recortado, vacío rechazado, ≤ 2.000 caracteres en el servidor; el proyecto debe estar en la última foto; máximo 20 ideas al día entre pantalla y MCP (contador `ideas:day` en `rate_limit`, ventana fija de 24 h; borrar una idea no devuelve el hueco).
- Pantalla `/`: barra «Dejar idea» (proyecto, texto, botón) con server action (`src/app/actions/ideas.ts`) que vuelve a comprobar al dueño; «Mis ideas» con el estado: «esperando tu toque» (pending/delivered), «en Plania como FIL-60 · etapa» (accepted) o «descartada». Una idea `pending` se puede borrar; una vez entregada, no. `/p/[slug]` muestra la barra y las ideas de ese proyecto, y marca «desde Light» en «Ideas por etapa» las claves que vinieron de Light.
- MCP: `list_ideas` (`readOnlyHint`) y `add_idea` (escritura, `source: mcp`, rechaza proyectos que no están en Light). Toda respuesta, también los errores de `add_idea`, lleva `snapshot_at`.
- `/api/sync` separado en `src/server/sync-route.ts` (`createSyncRoute`, mismas reglas) para probar el ida y vuelta de ideas con peticiones firmadas (`sync-ideas.test.ts`). Las transiciones de estado (`UPDATE_ALLOWED_FROM`) se comparten entre el SQL y el test.
- Sin migración nueva: la tabla `ideas` ya existía (`0000`).

Fase 5 (rama `jl/phase5-polish-d851f7`):

- Feed: «Actividad» en `/p/[slug]` (30 eventos, el más nuevo primero, «hace 3 min» que se actualiza solo y fecha exacta al pasar el cursor) y «Actividad reciente» (8) en `/` junto a «Mis ideas» (`src/components/screen/activity-feed.tsx`).
- `/uso`, solo el dueño (enlace «Uso» en la cabecera; `src/server/usage.ts`): syncs en total (`sync_state.sync_count`, migración `0003`) y en las últimas 24 h (contador `stat:syncs`), ideas de la ventana de 24 h sobre 20 y cuándo se reinicia, peticiones rechazadas en la ventana abierta de cada límite (sync, MCP, ideas), filas por tabla, tamaño de la base y holgura aproximada frente a Vercel Hobby y Neon Free.
- Límites gratuitos consultados el 2026-12-14 en vercel.com/docs/plans/hobby y neon.com/docs/introduction/plans (constante `FREE_TIERS`): Vercel Hobby 1 M invocaciones, 4 h de CPU activa y 100 GB de transferencia al mes, sin poder comprar más (al pasarse, la función se corta hasta 30 días); Neon Free 1 GB por proyecto, 100 CU-h y 5 GB de salida al mes, suspensión tras 5 min sin uso (al pasarse, se suspende el cómputo o se rechazan escrituras).
- Almacenamiento acotado: la actividad se reemplaza en cada sync (máximo 300 filas, también recortado en Light) y cada sync borra las filas de `rate_limit` cuya ventana acabó hace más de 24 h.
- «Mis ideas» muestra la fecha cuando la idea no es de hoy («12 dic, 14:05»).
- Pruebas con Postgres real: `@electric-sql/pglite` (dev) y `src/db/test-db.ts` aplican las migraciones de `drizzle/`; `src/server/db-queries.test.ts` ejecuta `applySnapshot`, la bandeja (`ideas-db.ts`), el limitador y `/uso`. `Db` es cualquier `PgDatabase` con el esquema y `runBatch` usa `batch` en Neon y una transacción en PGlite.
- Errores: `/api/sync` responde `503 storage_unavailable` si la base falla, sin repetir el error; «Dejar idea» y «Borrar» avisan en español y conservan el texto; 404 en español. `noindex` sigue en todas las páginas (metadata del layout y cabecera `X-Robots-Tag`).

Fase 6, «de 3 a 10» (rama `jl/tres-a-diez`): pantalla, movimiento, seguridad y teléfono. La propuesta completa, con los 50 cambios, está en el lienzo de diseño enlazado desde la conversación; aquí va lo que quedó en el repo.

- **Aspecto:** fuera shadcn/Radix, lucide y `tailwind-merge`. Todo son clases propias: `corriente.css` (copia de Plania) y `light.css` (`lt-*`), más `salud.css` (`sa-*`). Sin paquete de iconos (`src/components/screen/icons.tsx`).
- **Más información con el mismo contrato** (`src/lib/insight.ts`, puro y con tests): proyectos ordenados por lo que pide atención, «Te toca» de todos los proyectos junto, quién trabaja y desde cuándo (reloj en rojo a las 2 h), «Sin moverse» (iniciativa en espera ≥ 3 días, PR abierto ≥ 5), pulso de 24 h, embudo de ideas, cambios de hoy, tono de cada evento. Nada de esto está en el contrato: se deriva de lo que ya llega.
- **Pantallas:** `/` (titular, tres cifras, corriente con línea de datos y mini-gráfica, pulso, embudo, bandeja lateral), `/p/[slug]` (órbitas ya pintadas en el servidor, panel «Ahora», fases de cada iniciativa, ideas por etapa, actividad por día con filtros), `/ideas` (caja grande, cuota, recorrido de cada idea en 4 pasos, borrar con «Deshacer»), `/salud` (sustituye a `/uso`, que redirige: latido de 24 h, capas gratuitas, velocidad real, registro, sesiones, clientes de Claude, passkey, código de un solo uso, instalar y avisos).
- **En vivo sin recargar:** `/api/pulse` (solo el dueño, ETag, 304) cada 20 s, 5 s tras dejar una idea, 60 s con la foto vieja, parado con la pestaña oculta; la página solo se refresca cuando algo cambió. Título `(n)`, icono y distintivo de la app con lo que espera.
- **Teclado y teléfono:** paleta `Ctrl/⌘ K` (`/api/jump`), `g c`/`g i`/`g s`, `i`, `j`/`k`, `?`. En el teléfono, barra inferior, la caja de ideas como hoja y recibo con «Deshacer».
- **Lecturas en caché:** `read*` en `src/server/screen-data.ts` (`"use cache: remote"`, etiquetas en `cache-tags.ts`); el sync y las acciones de ideas las caducan.
- **Sync:** latido sin cambios por la vía corta (no reescribe proyectos), anti-repetición atómica, rotación de secreto (`PLANIA_LIGHT_SECRET_NEXT`), `sync_beat` para el latido de Salud, arranque rechazado en producción con secretos cortos (`src/server/env.ts`).
- **Seguridad:** CSP con nonce por petición (`src/proxy.ts`, `src/server/csp.ts`), HSTS con preload, COOP/CORP, Permissions-Policy. Passkey y código de un solo uso con códigos de respaldo, freno de intentos por cuenta (1, 2, 4… min, tope 60), caducidad absoluta de sesión a 90 días, caché de sesión en cookie 5 min, cerrar las demás sesiones, revocar clientes de Claude, registro de clientes OAuth limitado (5/h por IP, 20/día), `Clear-Site-Data` al salir, registro de auditoría (`audit_log`, sin secretos).
- **App instalable:** `manifest.ts`, iconos (`scripts/make-icons.mjs`), `public/sw.js` (solo la carcasa estática; nunca HTML, RSC ni `/api/`), página sin conexión, avisos push opcionales (`src/server/push.ts`, lista blanca de servicios push, como mucho el título de lo que espera).
- **Medición:** `web_vitals` (tus visitas, p75 en Salud), `pnpm budget` (JS propio de `/` ≤ 40 kB gzip; el motor de React y Next son ~131 kB aparte), CI en `.github/workflows/ci.yml` y Dependabot.
- **Migraciones nuevas:** `0004_light_housekeeping` (`audit_log`, `sync_beat`, `web_vitals`, `push_subscription`, `sync_state.waiting`) y `0005_auth_passkey_2fa` (`passkey`, `two_factor`, `user.two_factor_enabled`).

Fase 7, «Responder desde Light» (rama `jl/responder-desde-light`, PLA-I122): contrato v4 (tarjetas, `answer_updates`, `pending_answers`, `wanted_photos`), puertas `/api/photos` y `/api/pending`, passkey para lo que decide algo (`src/server/answers.ts`), pantallas `/p/[slug]/r/[card]`, `/p/[slug]/t/[key]` y `/respuestas`, migración `0007_answers`. El MCP no responde ni ve las tarjetas.

Decisiones con coste, para que no sorprendan:

- **CSP con nonce = sin carcasa prerenderizada.** Next solo puede poner el nonce en HTML que renderiza en la petición, así que el layout raíz espera a la petición (`connection()`, `instant = false`) y ninguna página se prerenderiza. Los datos siguen en caché y las páginas llegan en streaming tras su esqueleto. Si algún día se prefiere la carcasa estática, hay que cambiar a CSP por hashes (SRI, experimental en Next) y quitar esas dos líneas.
- **Caché de sesión en cookie (5 min):** cerrar una sesión tarda hasta 5 min en notarse en otro dispositivo, y un token de acceso de Claude ya emitido vive hasta 1 h tras revocar el cliente.
- **Fuera de esta fase:** contrato v2 (hay que cambiarlo a la vez en el repo de Plania) y fijar la región de las funciones de Vercel junto a la de Neon (depende de la región del proyecto de Neon).

Aviso de cómputo en Neon: Plania manda un latido cada 5 min y Neon Free se suspende tras 5 min sin uso, así que con Plania encendida todo el día la base casi no duerme: ~0,25 CU × 720 h ≈ 180 CU-h al mes, por encima de las 100 incluidas. `/salud` muestra esta cota. Si se acerca, subir el latido a 10 min o más en el job `light-sync` de Plania.

## Pendiente para el dueño

1. **Neon:** crear el proyecto (o la integración Vercel ↔ Neon) y correr `pnpm db:migrate` con `DATABASE_URL` en `.env.local`; aplica `0000`–`0007`.
2. **Dueño:** `pnpm owner:set` con `OWNER_EMAIL` y la `DATABASE_URL` de producción (pide la contraseña).
3. **Vercel:** variables `DATABASE_URL`, `PLANIA_LIGHT_SECRET`, `BETTER_AUTH_SECRET`, `BETTER_AUTH_URL` (dominio de producción, no de preview), `OWNER_EMAIL` (ver `.env.example`). Opcionales: `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY` y `VAPID_SUBJECT` para los avisos (`pnpm exec web-push generate-vapid-keys`). Poner la región de las funciones junto a la de Neon en los ajustes del proyecto.
4. **Plania local:** el mismo `PLANIA_LIGHT_SECRET` y la URL de Light en el job `light-sync`; tarjeta «Llegó de Plania Light» en Te toca.
5. **Claude:** añadir `<BETTER_AUTH_URL>/api/mcp` como custom connector en claude.ai y en Claude Code (pasos en `docs/MCP.md`).
6. **Probar en real:** login en el teléfono, que `/` y `/p/[slug]` muestren lo mismo que Plania local, el aviso sin conexión a los 10 min, una idea de ida y vuelta (pantalla y `add_idea`), y `/salud` tras un día de uso. De la fase 6, solo comprobable en real: añadir una passkey y entrar con ella, activar el código de un solo uso, instalar la app en el teléfono y recibir un aviso push, y que la caché remota de Vercel sirva las lecturas.

# Conectar Claude a Plania Light (MCP)

`/api/mcp` es un servidor MCP que solo lee (y deja ideas), protegido con OAuth 2.1. No responde ni enseña las tarjetas de «Te toca». Light es a la vez el
servidor de autorización (Better Auth `mcp()` + `cimd()`) y el recurso protegido.

## Puesta en marcha (una vez)

1. Despliega con `BETTER_AUTH_URL` = dominio de producción (sin barra final). La URL del conector
   es `<BETTER_AUTH_URL>/api/mcp` y los tokens solo valen para esa URL exacta.
2. `pnpm db:migrate` contra Neon (aplica `drizzle/0002_mcp_oauth.sql`: tablas OAuth y `jwks`).
3. Nada más: no hay que crear clientes OAuth. Claude se identifica con su documento de metadatos
   (CIMD) o, si no lo usa, se registra solo (registro dinámico, respaldo). Las claves de firma
   (`jwks`) se crean en la primera petición, cifradas con `BETTER_AUTH_SECRET`.

## claude.ai (web, escritorio, móvil)

Ajustes → Conectores → Añadir conector personalizado → URL `https://<tu-dominio>/api/mcp`
(sin Client ID ni secreto). Al conectar, Claude abre Light: entra con tu correo y contraseña (solo el usuario
de `OWNER_EMAIL`) y pulsa «Permitir». Callback usado:
`https://claude.ai/api/mcp/auth_callback`.

## Claude Code

```
claude mcp add --transport http plania-light https://<tu-dominio>/api/mcp
```

Después, dentro de Claude Code, `/mcp` → `plania-light` → autenticar. Abre el navegador con el
mismo login y permiso; el callback es `http://localhost:<puerto>/callback`.

## Qué comprueba cada petición

1. Límite: 120 peticiones/min por IP.
2. `Authorization: Bearer <token>`: JWT firmado por Light, emisor `<BETTER_AUTH_URL>/api/auth`,
   audiencia `<BETTER_AUTH_URL>/api/mcp`, sin caducar. Sin token → 401 con
   `WWW-Authenticate: Bearer resource_metadata="<BETTER_AUTH_URL>/.well-known/oauth-protected-resource/api/mcp"`.
   No se leen cookies ni el secreto HMAC de `/api/sync`.
3. El usuario del token sigue siendo el dueño (si cambias
   `OWNER_EMAIL`, los tokens viejos dejan de servir al momento).

Para cortar el acceso de Claude: quita el conector en Claude, o borra sus filas en
`oauth_refresh_token` / `oauth_consent`. Los tokens de acceso caducan en 1 hora.

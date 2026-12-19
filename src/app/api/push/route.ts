import { getDb } from "@/db";
import { lightOrigin } from "@/lib/auth-config";
import { recordAudit } from "@/server/audit";
import { createPushRoute, dbPushStore, pushConfig } from "@/server/push";
import { getViewer } from "@/server/viewer";

/**
 * The owner's devices ask here for a push when something starts waiting on them (handler in `src/server/push.ts`).
 * Session cookie only; writes also need `Origin` to be Light's own. Endpoints must belong to a known push service.
 * Bound per request, so nothing (env, database) is read while building.
 */
function route() {
  return createPushRoute({
    access: async () => (await getViewer()).access,
    origin: lightOrigin(),
    config: () => pushConfig(),
    store: () => dbPushStore(getDb()),
    audit: (kind, detail) => recordAudit(getDb(), kind, detail),
  });
}

export async function GET(request: Request) {
  return route().GET(request);
}

export async function POST(request: Request) {
  return route().POST(request);
}

export async function DELETE(request: Request) {
  return route().DELETE(request);
}

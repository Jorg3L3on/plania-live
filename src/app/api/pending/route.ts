import { readPending } from "@/server/screen-data";
import { createPendingRoute } from "@/server/signed-door";

/** Plania asks every 30 s whether an idea or an answer waits for it: the sync's own key, answered from the cache. */
export async function POST(request: Request) {
  return createPendingRoute({ secret: process.env.PLANIA_LIGHT_SECRET, secretNext: process.env.PLANIA_LIGHT_SECRET_NEXT, pending: readPending })(request);
}

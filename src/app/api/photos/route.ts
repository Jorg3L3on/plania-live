import { getDb } from "@/db";
import { putPhoto } from "@/server/answers";
import { clientIp, hitRateLimit, PHOTO_RATE_LIMIT } from "@/server/rate-limit";
import { createPhotoRoute } from "@/server/signed-door";

/** Plania's door for the photos Light asked for in the last sync: the sync's own key, one JPEG at a time. */
export async function POST(request: Request) {
  return createPhotoRoute({
    secret: process.env.PLANIA_LIGHT_SECRET,
    secretNext: process.env.PLANIA_LIGHT_SECRET_NEXT,
    rateLimit: (req) => hitRateLimit(getDb(), `photos:${clientIp(req)}`, PHOTO_RATE_LIMIT),
    put: (id, jpeg) => putPhoto(getDb(), id, jpeg),
  })(request);
}

import { toNextJsHandler } from "better-auth/next-js";
import { getAuth } from "@/lib/auth";

// Better Auth's own routes (GitHub sign-in, callback, session, sign-out). Separate from
// /api/sync, which never reads cookies.
export const { GET, POST } = toNextJsHandler((request) => getAuth().handler(request));

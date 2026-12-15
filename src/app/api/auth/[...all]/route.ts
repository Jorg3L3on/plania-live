import { toNextJsHandler } from "better-auth/next-js";
import { getAuth } from "@/lib/auth";

// Better Auth's own routes (email sign-in, session, sign-out, OAuth for /api/mcp). Separate from
// /api/sync, which never reads cookies.
export const { GET, POST } = toNextJsHandler((request) => getAuth().handler(request));

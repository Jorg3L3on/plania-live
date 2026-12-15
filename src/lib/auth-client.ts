"use client";

import { oauthProviderClient } from "@better-auth/oauth-provider/client";
import { createAuthClient } from "better-auth/react";

/**
 * `oauthProviderClient()` carries the signed `oauth_query` from the page URL into sign-in and
 * consent requests, so signing in on /login during a Claude connection resumes the OAuth flow.
 */
export const authClient = createAuthClient({ plugins: [oauthProviderClient()] });

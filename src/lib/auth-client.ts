"use client";

import { oauthProviderClient } from "@better-auth/oauth-provider/client";
import { passkeyClient } from "@better-auth/passkey/client";
import { twoFactorClient } from "better-auth/client/plugins";
import { createAuthClient } from "better-auth/react";

/**
 * `oauthProviderClient()` carries the signed `oauth_query` from the page URL into every POST (password sign-in,
 * the two-factor code, the passkey assertion, consent), so signing in on /login during a Claude connection resumes
 * the OAuth flow whichever way the owner signs in: the server answers `{ redirect: true, url }`, which the client
 * follows.
 *
 * `twoFactorClient()` without options: the sign-in form handles `twoFactorRedirect` in place (no separate page).
 */
export const authClient = createAuthClient({ plugins: [oauthProviderClient(), twoFactorClient(), passkeyClient()] });

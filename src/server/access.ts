/**
 * Who may open the screen: exactly one GitHub account, named by its numeric user id in
 * `ALLOWED_GITHUB_USER_ID`. Logins and emails can change hands; the numeric id cannot.
 * Pure functions so the rule is tested without Better Auth or a database.
 */

/** The allowed id, or null when the variable is missing or not a plain positive integer (then nobody gets in). */
export function parseAllowedGithubId(raw: string | undefined | null): string | null {
  const value = raw?.trim();
  if (!value || !/^[1-9]\d{0,19}$/.test(value)) return null;
  return value;
}

/** GitHub sends the id as a number; Better Auth stores it as a string in `account.account_id`. */
export function isAllowedGithubId(githubId: unknown, allowed: string | null): boolean {
  if (allowed === null) return false;
  if (typeof githubId === "number") {
    return Number.isSafeInteger(githubId) && githubId > 0 && String(githubId) === allowed;
  }
  return typeof githubId === "string" && githubId === allowed;
}

export type Access = "anonymous" | "denied" | "owner";

/**
 * `viewer` is null without a session; `githubId` is null when the session's user has no
 * GitHub account (it can't happen with GitHub-only sign-in, so it is denied).
 */
export function accessFor(viewer: { githubId: string | null } | null, allowed: string | null): Access {
  if (!viewer) return "anonymous";
  return isAllowedGithubId(viewer.githubId, allowed) ? "owner" : "denied";
}

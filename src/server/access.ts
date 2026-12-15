/**
 * Who may open the screen: exactly one user, signed in with email and password, whose email
 * is `OWNER_EMAIL`. Sign-up is off, so that user exists only because `pnpm owner:set` made it.
 * Pure functions so the rule is tested without Better Auth or a database.
 */

/** Lowercased and trimmed; Better Auth stores emails lowercased. */
export function normalizeEmail(raw: string): string {
  return raw.trim().toLowerCase();
}

/** The owner's email, or null when the variable is missing or not an email (then nobody gets in). */
export function parseOwnerEmail(raw: string | undefined | null): string | null {
  const value = raw ? normalizeEmail(raw) : "";
  if (!value || value.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)) return null;
  return value;
}

export function isOwnerEmail(email: unknown, owner: string | null): boolean {
  if (owner === null || typeof email !== "string") return false;
  return normalizeEmail(email) === owner;
}

/**
 * Absolute cap on a screen session, counted from sign-in. The cookie lasts 30 days and renews daily, so
 * without this an often-used session would never end. MCP is not affected: it uses OAuth tokens, and its
 * `offline_access` refresh tokens outlive the session they were approved in.
 */
export const SESSION_MAX_AGE_MS = 90 * 24 * 60 * 60 * 1000;

export function isSessionOverAge(createdAt: Date | string | number, now: number = Date.now()): boolean {
  const created = new Date(createdAt).getTime();
  // An unreadable date fails closed.
  return !Number.isFinite(created) || now - created >= SESSION_MAX_AGE_MS;
}

export type Access = "anonymous" | "denied" | "owner";

/** `viewer` is null without a session. A signed-in user whose email isn't `OWNER_EMAIL` is denied. */
export function accessFor(viewer: { email: string } | null, owner: string | null): Access {
  if (!viewer) return "anonymous";
  return isOwnerEmail(viewer.email, owner) ? "owner" : "denied";
}

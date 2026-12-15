import type { Auth } from "@/lib/auth-options";
import { MAX_PASSWORD_LENGTH, MIN_PASSWORD_LENGTH } from "@/lib/auth-options";
import { normalizeEmail, parseOwnerEmail } from "./access";

export type SetOwnerResult = "created" | "updated";

/**
 * Creates the owner's user (email and password), or sets a new password on it. The web has no
 * sign-up or reset, so this is the only way in. Goes through Better Auth's own adapter, so it
 * works on whatever database the auth instance is bound to, and hashes the way sign-in checks.
 * A new password ends every open session of that user (screen and MCP consent).
 */
export async function setOwnerPassword(auth: Auth, rawEmail: string, password: string): Promise<SetOwnerResult> {
  const email = parseOwnerEmail(rawEmail);
  if (!email) throw new Error("El correo no es válido.");
  // Checked before touching the database. Better Auth's own default maximum is 128.
  if (password.length < MIN_PASSWORD_LENGTH) throw new Error(`La contraseña debe tener al menos ${MIN_PASSWORD_LENGTH} caracteres.`);
  if (password.length > MAX_PASSWORD_LENGTH) throw new Error(`La contraseña admite como máximo ${MAX_PASSWORD_LENGTH} caracteres.`);

  const ctx = await auth.$context;
  const hash = await ctx.password.hash(password);
  const found = await ctx.internalAdapter.findUserByEmail(normalizeEmail(email), { includeAccounts: true });

  if (!found) {
    const user = await ctx.internalAdapter.createUser(
      { email, name: email.split("@")[0] ?? email, emailVerified: true },
      { method: "admin" },
    );
    await ctx.internalAdapter.linkAccount({ userId: user.id, providerId: "credential", accountId: user.id, password: hash });
    return "created";
  }

  const credential = found.accounts.find((a) => a.providerId === "credential");
  if (credential) await ctx.internalAdapter.updatePassword(found.user.id, hash);
  else await ctx.internalAdapter.linkAccount({ userId: found.user.id, providerId: "credential", accountId: found.user.id, password: hash });
  await ctx.internalAdapter.deleteUserSessions(found.user.id);
  return "updated";
}

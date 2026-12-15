/**
 * pnpm owner:set — creates the owner's user, or sets a new password on it (which signs out every
 * open session). Reads DATABASE_URL, BETTER_AUTH_SECRET and OWNER_EMAIL from the environment or
 * .env.local, and asks for the password without echoing it (or reads OWNER_PASSWORD when there
 * is no terminal). Point DATABASE_URL at production to set the deployed owner.
 */
import { config } from "dotenv";
import { createInterface } from "node:readline";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { getDb } from "@/db";
import { authSchema } from "@/db/schema";
import { buildAuth } from "@/lib/auth-options";
import { setOwnerPassword } from "@/server/owner-account";

config({ path: ".env.local", quiet: true });

function askHidden(question: string): Promise<string> {
  return new Promise((resolve) => {
    const rl = createInterface({ input: process.stdin, output: process.stdout, terminal: true });
    const write = (rl as unknown as { _writeToOutput: (s: string) => void })._writeToOutput;
    rl.question(question, (answer) => {
      rl.close();
      process.stdout.write("\n");
      resolve(answer);
    });
    // Show the prompt, then echo nothing while the password is typed.
    (rl as unknown as { _writeToOutput: (s: string) => void })._writeToOutput = (s: string) => {
      if (s.startsWith(question)) write.call(rl, question);
    };
  });
}

async function main() {
  const email = process.env.OWNER_EMAIL;
  if (!email) throw new Error("Falta OWNER_EMAIL (en el entorno o en .env.local).");
  if (!process.env.BETTER_AUTH_SECRET) throw new Error("Falta BETTER_AUTH_SECRET.");

  let password = process.env.OWNER_PASSWORD ?? "";
  if (!password && process.stdin.isTTY) {
    password = await askHidden(`Contraseña para ${email}: `);
    const again = await askHidden("Repítela: ");
    if (again !== password) throw new Error("Las contraseñas no coinciden.");
  }
  if (!password) throw new Error("Sin contraseña: escríbela en la terminal o pasa OWNER_PASSWORD.");

  const auth = buildAuth(drizzleAdapter(getDb(), { provider: "pg", schema: authSchema }));
  const result = await setOwnerPassword(auth, email, password);
  console.log(result === "created" ? `Usuario creado: ${email}` : `Contraseña cambiada para ${email}; sesiones cerradas.`);
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});

/**
 * Runs once when a Next.js server instance starts (node_modules/next/dist/docs/app/api-reference/file-conventions/
 * instrumentation.md: `register`, called before the server handles requests, in both runtimes; `NEXT_RUNTIME`
 * tells them apart).
 *
 * Validates the environment (`checkEnv`). In production a bad environment stops the server, naming the variables
 * (never their values), so a deploy fails closed instead of serving with a weak or missing secret. During
 * `next build` (`NEXT_PHASE === "phase-production-build"`) nothing is checked: the build has no secrets. In
 * development one warning line is logged.
 */
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  if (process.env.NEXT_PHASE === "phase-production-build") return;

  const { checkEnv, describeEnvProblems } = await import("./server/env");
  const problems = checkEnv(process.env);
  if (problems.length === 0) return;

  const message = `Plania Light: environment problems: ${describeEnvProblems(problems)}`;
  if (process.env.NODE_ENV === "production") throw new Error(message);
  console.warn(message);
}

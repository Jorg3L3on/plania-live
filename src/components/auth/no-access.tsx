import { Door } from "@/components/screen/door";
import { SignOutButton } from "./sign-out-button";

/** Signed in, but not as the owner. `bare` when the page already stands inside a door. */
export function NoAccess({ name, bare = false }: { name?: string | null; bare?: boolean }) {
  const body = (
    <>
      <h1>No tienes acceso</h1>
      <p className="cor-text">{name ? `${name}, esta` : "Esta"} cuenta no puede ver Plania Light.</p>
      <SignOutButton variant="outline" />
    </>
  );
  return bare ? body : <Door>{body}</Door>;
}

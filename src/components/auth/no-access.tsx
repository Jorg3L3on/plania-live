import { Door, DoorState, LockArt } from "@/components/screen/door";
import { SignOutButton } from "./sign-out-button";

/** Signed in, but not as the owner. `bare` when the page already stands inside a door. */
export function NoAccess({ name, bare = false }: { name?: string | null; bare?: boolean }) {
  const body = (
    <DoorState label="Otra cuenta" art={<LockArt />} title="No tienes acceso" action={<SignOutButton variant="pill" />}>
      <p className="lt-state-text">{name ? `${name}, esta` : "Esta"} cuenta no puede ver Plania Light.</p>
    </DoorState>
  );
  return bare ? body : <Door size="state">{body}</Door>;
}

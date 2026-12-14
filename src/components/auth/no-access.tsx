import { SignOutButton } from "./auth-buttons";

export function NoAccess({ name }: { name?: string | null }) {
  return (
    <div className="mx-auto flex max-w-sm flex-col items-center gap-3 py-24 text-center">
      <h1 className="text-2xl font-semibold">No tienes acceso</h1>
      <p className="text-sm text-muted-foreground">
        {name ? `${name}, esta` : "Esta"} cuenta de GitHub no puede ver Plania Light.
      </p>
      <SignOutButton variant="outline" />
    </div>
  );
}

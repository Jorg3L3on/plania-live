import Link from "next/link";
import { Door, DoorState, StateNumeral } from "@/components/screen/door";

export default function NotFound() {
  return (
    <Door size="state" home>
      <DoorState
        label="404"
        art={<StateNumeral>· · ·</StateNumeral>}
        title="No está en la última foto de Plania"
        action={
          <Link href="/" className="cor-btn primary">
            Volver a Corriente
          </Link>
        }
      >
        <p className="lt-state-text">Puede que el proyecto ya no exista o que Plania aún no lo haya enviado.</p>
      </DoorState>
    </Door>
  );
}

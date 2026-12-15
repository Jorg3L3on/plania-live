import Link from "next/link";
import { Door } from "@/components/screen/door";

export default function NotFound() {
  return (
    <Door>
      <h1>No está en la última foto de Plania</h1>
      <p className="cor-text">Puede que el proyecto ya no exista o que Plania aún no lo haya enviado.</p>
      <Link href="/" className="cor-btn secondary">
        Volver a la corriente
      </Link>
    </Door>
  );
}

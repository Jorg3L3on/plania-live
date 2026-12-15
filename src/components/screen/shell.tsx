import Link from "next/link";
import type { ReactNode } from "react";
import { SignOutButton } from "@/components/auth/auth-buttons";

export function Shell({ children }: { children: ReactNode }) {
  return (
    <div className="mx-auto flex w-full max-w-6xl flex-1 flex-col px-4 pb-16 sm:px-6">
      <header className="flex items-center justify-between py-4">
        <Link href="/" className="text-sm font-semibold tracking-tight">
          Plania <span className="text-muted-foreground">Light</span>
        </Link>
        <nav className="flex items-center gap-1">
          <Link href="/uso" className="px-2 text-sm text-muted-foreground hover:text-foreground">
            Uso
          </Link>
          <SignOutButton />
        </nav>
      </header>
      {children}
    </div>
  );
}

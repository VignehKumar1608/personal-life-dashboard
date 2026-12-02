"use client";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { api } from "@/lib/api";

const LINKS = [
  { href: "/", label: "Home" },
  { href: "/debts", label: "Debts" },
  { href: "/assistant", label: "Assistant" },
  { href: "/advisor", label: "Advisor" },
  { href: "/savings", label: "Savings" },
  { href: "/construction", label: "Construction" },
  { href: "/documents", label: "Documents" },
  { href: "/health", label: "Health" },
  { href: "/career", label: "Career" },
  { href: "/knowledge", label: "Knowledge" },
  { href: "/insurance", label: "Insurance" },
  { href: "/tasks", label: "Tasks" },
  { href: "/calendar", label: "Calendar" },
  { href: "/reminders", label: "Reminders" },
];

function toggleTheme() {
  const root = document.documentElement;
  const dark = root.dataset.theme ? root.dataset.theme === "dark" : window.matchMedia("(prefers-color-scheme: dark)").matches;
  const next = dark ? "light" : "dark";
  root.dataset.theme = next;
  try {
    localStorage.setItem("theme", next);
  } catch {
    /* private mode: theme just won't persist */
  }
}

export function Shell({ children }: { children: React.ReactNode }) {
  const path = usePathname();
  const router = useRouter();
  const logout = async () => {
    await api("/auth/logout", { method: "POST" }).catch(() => undefined);
    router.replace("/login");
  };
  return (
    <div className="shell">
      <nav className="nav" aria-label="Main">
        <div className="brand">Life Dashboard</div>
        {LINKS.map((l) => (
          <Link key={l.href} href={l.href} aria-current={(l.href === "/" ? path === "/" : path.startsWith(l.href)) ? "page" : undefined}>
            {l.label}
          </Link>
        ))}
        <div className="foot">
          <button className="link" onClick={toggleTheme} style={{ textAlign: "left", padding: "8px 12px" }}>Switch theme</button>
          <button className="link" onClick={logout} style={{ textAlign: "left", padding: "8px 12px" }}>Sign out</button>
        </div>
      </nav>
      <main className="main">{children}</main>
    </div>
  );
}

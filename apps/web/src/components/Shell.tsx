"use client";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { api } from "@/lib/api";
import { Icon, type IconName } from "./Icon";

const LINKS: { href: string; label: string; icon: IconName }[] = [
  { href: "/", label: "Home", icon: "home" },
  { href: "/debts", label: "Debts", icon: "debt" },
  { href: "/assistant", label: "Assistant", icon: "assistant" },
  { href: "/advisor", label: "Advisor", icon: "advisor" },
  { href: "/savings", label: "Savings", icon: "savings" },
  { href: "/construction", label: "Construction", icon: "construction" },
  { href: "/documents", label: "Documents", icon: "documents" },
  { href: "/health", label: "Health", icon: "health" },
  { href: "/career", label: "Career", icon: "career" },
  { href: "/knowledge", label: "Knowledge", icon: "knowledge" },
  { href: "/insurance", label: "Insurance", icon: "insurance" },
  { href: "/tasks", label: "Tasks", icon: "tasks" },
  { href: "/calendar", label: "Calendar", icon: "calendar" },
  { href: "/reminders", label: "Reminders", icon: "reminders" },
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
        <div className="brand"><span className="logo" aria-hidden="true"><Icon name="trendUp" size={18} /></span>Life Dashboard</div>
        {LINKS.map((l) => (
          <Link key={l.href} href={l.href} aria-current={(l.href === "/" ? path === "/" : path.startsWith(l.href)) ? "page" : undefined}>
            <Icon name={l.icon} size={19} />
            <span>{l.label}</span>
          </Link>
        ))}
        <div className="foot">
          <button className="navbtn" onClick={toggleTheme}><Icon name="moon" size={18} /><span>Switch theme</span></button>
          <button className="navbtn" onClick={logout}><Icon name="logout" size={18} /><span>Sign out</span></button>
        </div>
      </nav>
      <main className="main">{children}</main>
    </div>
  );
}

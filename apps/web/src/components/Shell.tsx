"use client";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { api, useApi } from "@/lib/api";
import { Icon, type IconName } from "./Icon";

interface Item { href: string; label: string; icon: IconName; hint?: string }
interface Group { id: string; label: string; icon: IconName; items: Item[] }
type Entry = Item | Group;

/** The main menu. A group with sub-items opens and closes; a plain item is a direct link. */
export const MENU: Entry[] = [
  { href: "/", label: "Dashboard", icon: "grid" },
  { id: "money", label: "Money", icon: "money", items: [
    { href: "/debts", label: "Debts", icon: "debt", hint: "Loans, EMIs, payoff" },
    { href: "/savings", label: "Savings", icon: "savings", hint: "Investments and goals" },
    { href: "/insurance", label: "Insurance", icon: "insurance", hint: "Policies and renewals" },
    { href: "/advisor", label: "Debt advisor", icon: "advisor", hint: "Payoff suggestions" },
  ] },
  { id: "home", label: "Home & records", icon: "construction", items: [
    { href: "/construction", label: "Construction", icon: "construction", hint: "Budget and stages" },
    { href: "/documents", label: "Documents", icon: "documents", hint: "Vault and search" },
  ] },
  { id: "life", label: "Life", icon: "health", items: [
    { href: "/health", label: "Health", icon: "health", hint: "Metrics and medicines" },
    { href: "/career", label: "Career", icon: "career", hint: "Applications, certificates" },
    { href: "/knowledge", label: "Knowledge", icon: "knowledge", hint: "Notes and links" },
  ] },
  { id: "planner", label: "Planner", icon: "calendar", items: [
    { href: "/tasks", label: "Tasks", icon: "tasks" },
    { href: "/calendar", label: "Calendar", icon: "calendar" },
    { href: "/reminders", label: "Reminders", icon: "reminders" },
  ] },
  { href: "/assistant", label: "AI assistant", icon: "assistant", hint: "Ask about your data" },
];

const isGroup = (e: Entry): e is Group => "items" in e;
const ALL_ITEMS: Item[] = MENU.flatMap((e) => (isGroup(e) ? e.items : [e]));
const active = (path: string, href: string) => (href === "/" ? path === "/" : path.startsWith(href));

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

function Menu({ path, onNavigate }: { path: string; onNavigate: () => void }) {
  const [open, setOpen] = useState<Record<string, boolean>>({});
  useEffect(() => {
    // Keep the group that holds the current page open.
    const g = MENU.find((e): e is Group => isGroup(e) && e.items.some((i) => active(path, i.href)));
    if (g) setOpen((o) => ({ ...o, [g.id]: true }));
  }, [path]);
  return (
    <>
      <div className="nav-label">Menu</div>
      {MENU.map((e) => {
        if (!isGroup(e)) {
          return (
            <Link key={e.href} href={e.href} className="nav-item" aria-current={active(path, e.href) ? "page" : undefined} onClick={onNavigate}>
              <Icon name={e.icon} size={19} /><span>{e.label}</span>{e.href === "/assistant" && <em className="nav-badge">AI</em>}
            </Link>
          );
        }
        const here = e.items.some((i) => active(path, i.href));
        const isOpen = !!open[e.id];
        return (
          <div key={e.id} className="nav-group">
            <button className={`nav-item ${here ? "has-active" : ""}`} aria-expanded={isOpen} aria-controls={`sub-${e.id}`} onClick={() => setOpen((o) => ({ ...o, [e.id]: !o[e.id] }))}>
              <Icon name={e.icon} size={19} /><span>{e.label}</span><Icon name="chevron" size={15} className={`chev ${isOpen ? "open" : ""}`} />
            </button>
            {isOpen && (
              <div className="sub" id={`sub-${e.id}`}>
                {e.items.map((i) => (
                  <Link key={i.href} href={i.href} aria-current={active(path, i.href) ? "page" : undefined} onClick={onNavigate}>
                    <Icon name={i.icon} size={16} /><span>{i.label}</span>
                  </Link>
                ))}
              </div>
            )}
          </div>
        );
      })}
    </>
  );
}

function SearchBox() {
  const router = useRouter();
  const [q, setQ] = useState("");
  const [focus, setFocus] = useState(false);
  const hits = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return needle ? ALL_ITEMS.filter((i) => i.label.toLowerCase().includes(needle) || (i.hint ?? "").toLowerCase().includes(needle)).slice(0, 6) : [];
  }, [q]);
  const go = (href: string) => {
    setQ("");
    router.push(href);
  };
  return (
    <div className="search">
      <Icon name="search" size={17} />
      <input aria-label="Jump to a page" placeholder="Jump to a page" value={q} onChange={(e) => setQ(e.target.value)}
        onFocus={() => setFocus(true)} onBlur={() => setTimeout(() => setFocus(false), 120)}
        onKeyDown={(e) => { if (e.key === "Enter" && hits[0]) go(hits[0].href); if (e.key === "Escape") setQ(""); }} />
      {focus && hits.length > 0 && (
        <ul className="search-results" role="listbox">
          {hits.map((h) => (
            <li key={h.href} role="option" aria-selected={false}><button onMouseDown={(e) => e.preventDefault()} onClick={() => go(h.href)}><Icon name={h.icon} size={16} /><span>{h.label}</span>{h.hint && <small>{h.hint}</small>}</button></li>
          ))}
        </ul>
      )}
    </div>
  );
}

export function Shell({ children }: { children: React.ReactNode }) {
  const path = usePathname();
  const router = useRouter();
  const [drawer, setDrawer] = useState(false);
  const { data: me } = useApi<{ displayName: string; email: string }>("/auth/me");
  useEffect(() => setDrawer(false), [path]);
  const logout = async () => {
    await api("/auth/logout", { method: "POST" }).catch(() => undefined);
    router.replace("/login");
  };
  const initials = (me?.displayName ?? "Me").split(/\s+/).map((w) => w[0]).slice(0, 2).join("").toUpperCase();
  const close = () => setDrawer(false);
  return (
    <div className="shell">
      {drawer && <div className="scrim" onClick={close} aria-hidden="true" />}
      <nav className={`nav ${drawer ? "open" : ""}`} aria-label="Main">
        <div className="brand"><span className="logo" aria-hidden="true"><Icon name="trendUp" size={18} /></span>Life Dashboard
          <button className="icon-btn nav-close" aria-label="Close menu" onClick={close}><Icon name="close" size={18} /></button></div>
        <Menu path={path} onNavigate={close} />
        <div className="nav-label" style={{ marginTop: 18 }}>General</div>
        <button className="nav-item" onClick={toggleTheme}><Icon name="moon" size={19} /><span>Switch theme</span></button>
        <button className="nav-item" onClick={logout}><Icon name="logout" size={19} /><span>Sign out</span></button>
      </nav>
      <div className="content">
        <header className="topbar">
          <button className="icon-btn menu-btn" aria-label="Open menu" onClick={() => setDrawer(true)}><Icon name="menu" size={20} /></button>
          <SearchBox />
          <div className="top-right">
            <Link href="/reminders" className="icon-btn" aria-label="Reminders"><Icon name="reminders" size={19} /></Link>
            <div className="who"><span className="avatar" aria-hidden="true">{initials}</span>
              <span className="who-text"><b>{me?.displayName ?? ""}</b><small>{me?.email ?? ""}</small></span></div>
          </div>
        </header>
        <main className="main">{children}</main>
      </div>
      <nav className="tabbar" aria-label="Quick links">
        {[ALL_ITEMS[0]!, ALL_ITEMS.find((i) => i.href === "/debts")!, ALL_ITEMS.find((i) => i.href === "/assistant")!, ALL_ITEMS.find((i) => i.href === "/tasks")!].map((i) => (
          <Link key={i.href} href={i.href} aria-current={active(path, i.href) ? "page" : undefined}><Icon name={i.icon} size={21} /><span>{i.label.replace("AI assistant", "Assistant")}</span></Link>
        ))}
        <button onClick={() => setDrawer(true)}><Icon name="menu" size={21} /><span>Menu</span></button>
      </nav>
    </div>
  );
}

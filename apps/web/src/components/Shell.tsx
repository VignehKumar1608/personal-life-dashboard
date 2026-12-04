"use client";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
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
    { href: "/commitments", label: "Commitments", icon: "wallet", hint: "Monthly bills and fees" },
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

const TABS = [
  { href: "/", label: "Dashboard" },
  { href: "/debts", label: "Debts" },
  { href: "/savings", label: "Savings" },
  { href: "/documents", label: "Documents" },
  { href: "/calendar", label: "Calendar" },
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
      <div className="nav-label">Home</div>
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
  const name = me?.displayName ?? "";
  const initials = (name || "Me").split(/\s+/).map((w) => w[0]).slice(0, 2).join("").toUpperCase();
  const close = () => setDrawer(false);
  return (
    <div className="shell">
      {drawer && <div className="scrim" onClick={close} aria-hidden="true" />}
      <nav className={`nav ${drawer ? "open" : ""}`} aria-label="Main">
        <div className="brand"><span className="logo" aria-hidden="true"><Icon name="trendUp" size={18} /></span>Life Dashboard
          <button className="icon-btn nav-close" aria-label="Close menu" onClick={close}><Icon name="close" size={18} /></button></div>
        <div className="welcome">
          <h2>Welcome Back,<br />{name || "there"}!</h2>
          <p>Your latest summary at a glance</p>
        </div>
        <Menu path={path} onNavigate={close} />
        <div className="nav-label" style={{ marginTop: 6 }}>General</div>
        <button className="nav-item" onClick={toggleTheme}><Icon name="moon" size={19} /><span>Switch theme</span></button>
        <button className="nav-item" onClick={logout}><Icon name="logout" size={19} /><span>Sign out</span></button>
        <div className="promo" style={{ marginTop: 18 }}>
          <b>Plan your<br />debt-free date</b>
          <small>Ask the advisor how to pay faster</small>
          <div className="promo-row"><Link className="chipbtn" href="/advisor" onClick={close}>Debt advisor</Link>
            <Link className="go" href="/advisor" aria-label="Open the debt advisor" onClick={close}><Icon name="arrowUR" size={16} /></Link></div>
        </div>
      </nav>
      <div className="content">
        <header className="topbar">
          <button className="icon-btn menu-btn" aria-label="Open menu" onClick={() => setDrawer(true)}><Icon name="menu" size={20} /></button>
          <div className="tabs" role="navigation" aria-label="Sections">
            {TABS.map((t) => (
              <Link key={t.href} href={t.href} className="tab" aria-current={active(path, t.href) ? "page" : undefined}>{t.label}</Link>
            ))}
          </div>
          <div className="top-right">
            <button className="icon-btn" aria-label="Switch theme" onClick={toggleTheme}><Icon name="settings" size={19} /></button>
            <Link href="/reminders" className="icon-btn" aria-label="Reminders"><Icon name="reminders" size={19} /></Link>
            <div className="who"><span className="avatar" aria-hidden="true">{initials}</span>
              <span className="who-text"><b>{name}</b><small>{me?.email ?? ""}</small></span></div>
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

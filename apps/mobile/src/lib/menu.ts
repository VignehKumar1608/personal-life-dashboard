import type { Href } from "expo-router";

export interface MenuItem { href: Href; title: string; note: string; icon: string; tone: "hot" | "cool" | "teal" | "gold" | "bad" }
export interface MenuGroup { title: string; items: MenuItem[] }

/** The More tab, grouped the same way as the web sidebar. */
export const MENU: MenuGroup[] = [
  { title: "Money", items: [
    { href: "/browse/commitments", title: "Monthly commitments", note: "EB bill, gas, fees, renewals", icon: "receipt", tone: "gold" },
    { href: "/browse/insurance", title: "Insurance", note: "Policies, renewals, premiums", icon: "shield-checkmark", tone: "cool" },
    { href: "/browse/savings", title: "Savings and investments", note: "Goals and holdings", icon: "wallet", tone: "teal" },
  ] },
  { title: "Home & records", items: [
    { href: "/browse/construction", title: "Construction", note: "Budget, stages, payments", icon: "home", tone: "gold" },
    { href: "/browse/documents", title: "Documents", note: "Files, expiry dates, search", icon: "document-text", tone: "cool" },
  ] },
  { title: "Life", items: [
    { href: "/browse/health", title: "Health and weight", note: "Weight journey, appointments, medicines", icon: "heart", tone: "hot" },
    { href: "/browse/career", title: "Career", note: "Applications and certifications", icon: "briefcase", tone: "gold" },
    { href: "/browse/knowledge", title: "Knowledge", note: "Your notes", icon: "book", tone: "cool" },
  ] },
  { title: "Planner", items: [
    { href: "/browse/tasks", title: "Tasks", note: "Open tasks, add and complete", icon: "checkbox", tone: "teal" },
  ] },
  { title: "AI", items: [
    { href: "/browse/assistant", title: "Assistant", note: "Ask about your debts, payments and savings", icon: "sparkles", tone: "cool" },
  ] },
];

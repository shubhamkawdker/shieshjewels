import Link from "next/link";
import { Avatar, Brand } from "./ui";
import { LogoutButton } from "./logout-button";
import { DashboardIcon, LeadsIcon, InboxIcon, FollowUpIcon, TeamIcon, ReportsIcon, IntegrationIcon } from "./icons";

export type ShellUser = { name: string; role: string };

const NAV = [
  { key: "dashboard", label: "Dashboard", href: "/dashboard", Icon: DashboardIcon },
  { key: "leads", label: "Leads & Customers", href: "/leads", Icon: LeadsIcon },
  { key: "chats", label: "Communication Inbox", href: "/chats", Icon: InboxIcon },
  { key: "followups", label: "Follow-ups", href: "/follow-ups", Icon: FollowUpIcon },
  { key: "team", label: "Sales Team", href: "/team", Icon: TeamIcon },
  { key: "reports", label: "Reports", href: "/reports", Icon: ReportsIcon },
  { key: "integrations", label: "Integration Readiness", href: "/integrations", Icon: IntegrationIcon },
] as const;

export function AppShell({
  active,
  user,
  title,
  actions,
  flush,
  children,
}: {
  active: (typeof NAV)[number]["key"];
  user: ShellUser;
  title: string;
  actions?: React.ReactNode;
  /** Drops the content area's padding/scroll, for a page (the chat inbox) that manages its own layout. */
  flush?: boolean;
  children: React.ReactNode;
}) {
  return (
    <div className="shell">
      <aside className="shell-side">
        <div className="shell-brand">
          <Brand />
        </div>
        <nav className="shell-nav">
          {NAV.map(({ key, label, href, Icon }) => (
            <Link key={key} href={href} className={"shell-link" + (key === active ? " active" : "")}>
              <Icon />
              {label}
            </Link>
          ))}
        </nav>
      </aside>
      <div className="shell-main">
        <header className="topbar">
          <h1>{title}</h1>
          <span className="grow" />
          {actions}
          <Avatar name={user.name} size={34} />
          <div className="who">
            <strong>{user.name}</strong>
            <div className="muted">{user.role === "ADMIN" ? "Admin" : "Sales"}</div>
          </div>
          <LogoutButton />
        </header>
        <div className={"shell-content" + (flush ? " flush" : "")}>{children}</div>
      </div>
    </div>
  );
}

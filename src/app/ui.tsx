// Small shared pieces of the interface.
const PALETTE = ["#0f766e", "#1d4ed8", "#7c3aed", "#be185d", "#b45309", "#15803d", "#475569"];

export function Avatar({ name, size = 40 }: { name: string; size?: number }) {
  const initials = name.trim().split(/\s+/).slice(0, 2).map((w) => w[0]).join("").toUpperCase();
  const hue = [...name].reduce((sum, c) => sum + c.charCodeAt(0), 0) % PALETTE.length;
  return (
    <span className="avatar" style={{ width: size, height: size, fontSize: size * 0.36, background: PALETTE[hue] }} aria-hidden>
      {initials || "?"}
    </span>
  );
}

export function Brand() {
  return (
    <span className="brand">
      <span className="logo" aria-hidden>
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinejoin="round">
          <path d="M4 5h16v11H9l-5 4z" />
        </svg>
      </span>
      Team Inbox
    </span>
  );
}

export const clock = (d: string) => new Date(d).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
export const day = (d: string) => new Date(d).toLocaleDateString([], { day: "numeric", month: "short", year: "numeric" });
export const money = (n: number) => "\u20b9" + Number(n || 0).toLocaleString("en-IN");

export const STATUSES = ["NEW", "QUALIFIED", "PROPOSAL", "FOLLOWUP", "WON", "LOST"] as const;
export const STATUS_LABEL: Record<string, string> = {
  NEW: "New",
  QUALIFIED: "Qualified",
  PROPOSAL: "Proposal",
  FOLLOWUP: "Follow-up",
  WON: "Won",
  LOST: "Lost",
};
export const OPEN_STATUSES = new Set(["NEW", "QUALIFIED", "PROPOSAL", "FOLLOWUP"]);

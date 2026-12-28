"use client";
import { call } from "@/lib/client";

export function LogoutButton() {
  return (
    <button className="ghost small" onClick={() => call("/api/logout", {}).then(() => (location.href = "/login"))}>
      Log out
    </button>
  );
}

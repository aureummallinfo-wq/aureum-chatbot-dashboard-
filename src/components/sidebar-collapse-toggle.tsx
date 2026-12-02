"use client";

import { useEffect, useRef, useState } from "react";

const STORAGE_KEY = "aureum.sidebarCollapsed";

export function SidebarCollapseToggle() {
  const [collapsed, setCollapsed] = useState(false);
  const buttonRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    let preferred = false;
    try {
      preferred = window.localStorage.getItem(STORAGE_KEY) === "true";
    } catch {
      // Storage can be unavailable in private browsing.
    }
    buttonRef.current?.closest(".dashboardShell")?.classList.toggle("sidebarCollapsed", preferred);
    const frame = window.requestAnimationFrame(() => setCollapsed(preferred));
    return () => window.cancelAnimationFrame(frame);
  }, []);

  function toggle() {
    const next = !collapsed;
    buttonRef.current?.closest(".dashboardShell")?.classList.toggle("sidebarCollapsed", next);
    setCollapsed(next);
    try {
      window.localStorage.setItem(STORAGE_KEY, String(next));
    } catch {
      // The control remains usable for this page even without storage.
    }
  }

  return (
    <button
      ref={buttonRef}
      type="button"
      className="sidebarCollapseToggle"
      aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
      aria-controls="desktop-sidebar-nav"
      aria-expanded={!collapsed}
      title={collapsed ? "Expand sidebar" : "Collapse sidebar"}
      onClick={toggle}
    >
      <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
        <path d="M4 4.5h16v15H4zM9 4.5v15" />
        <path d={collapsed ? "m13 9 3 3-3 3" : "m17 9-3 3 3 3"} />
      </svg>
    </button>
  );
}

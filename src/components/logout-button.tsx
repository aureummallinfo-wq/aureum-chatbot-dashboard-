"use client";

import { logout } from "@/app/actions/auth";

export function LogoutButton() {
  return (
    <button aria-label="Sign out" className="sidebarLink sidebarUtility logoutBtn" onClick={() => logout()} title="Sign out">
      <svg aria-hidden="true" className="icon" fill="none" height={18} viewBox="0 0 24 24" width={18} stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.65">
        <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9" />
      </svg>
      <span className="navLabel">Sign out</span>
    </button>
  );
}

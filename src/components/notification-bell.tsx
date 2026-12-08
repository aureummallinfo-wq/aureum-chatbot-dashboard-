"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Icon } from "./dashboard-primitives";

type Notification = {
  id: string;
  title: string;
  body: string;
  time: string;
  read: boolean;
};

export function NotificationBell() {
  const [open, setOpen] = useState(false);
  const [notifications, setNotifications] = useState<Notification[]>([]);
  const panelRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      try {
        const res = await fetch("/api/dashboard/notifications");
        if (res.ok) {
          const data = (await res.json()) as { notifications: Notification[] };
          if (!cancelled) setNotifications(data.notifications);
        }
      } catch {
        // Silently degrade - the bell simply stays empty.
      }
    }
    void load();
    const timer = setInterval(() => { void load(); }, 60_000);
    return () => { cancelled = true; clearInterval(timer); };
  }, []);

  useEffect(() => {
    if (!open) return;
    function onClick(e: MouseEvent) {
      if (panelRef.current && !panelRef.current.contains(e.target as Node)) setOpen(false);
    }
    document.addEventListener("mousedown", onClick);
    return () => document.removeEventListener("mousedown", onClick);
  }, [open]);

  const markAllRead = useCallback(() => {
    setNotifications((prev) => prev.map((n) => ({ ...n, read: true })));
    void fetch("/api/dashboard/notifications/read", { method: "POST" }).catch(() => {});
  }, []);

  const unreadCount = notifications.filter((n) => !n.read).length;

  return (
    <div className="notifBellWrap" ref={panelRef}>
      <button
        className="notifBellButton"
        onClick={() => setOpen((prev) => !prev)}
        aria-label={`Notifications${unreadCount > 0 ? `, ${unreadCount} unread` : ""}`}
        type="button"
      >
        <Icon name="bell" size={19} />
        {unreadCount > 0 && <span className="notifBadge">{unreadCount > 9 ? "9+" : unreadCount}</span>}
      </button>

      {open && (
        <div className="notifPanel">
          <div className="notifPanelHeader">
            <strong>Notifications</strong>
            {unreadCount > 0 && (
              <button className="notifMarkRead" onClick={markAllRead} type="button">Mark all read</button>
            )}
          </div>
          {notifications.length === 0 ? (
            <p className="notifEmpty">All caught up.</p>
          ) : (
            <div className="notifList">
              {notifications.map((n) => (
                <div key={n.id} className={`notifItem${n.read ? "" : " notifUnread"}`}>
                  <strong>{n.title}</strong>
                  <p>{n.body}</p>
                  <time>{n.time}</time>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}


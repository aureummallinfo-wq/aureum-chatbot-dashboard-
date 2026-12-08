"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Icon, type IconName } from "./dashboard-primitives";

type Command = {
  id: string;
  label: string;
  icon: IconName;
  href: string;
  section: string;
  keywords: string[];
};

const commands: Command[] = [
  { id: "overview", label: "Overview", icon: "overview", href: "/", section: "Navigate", keywords: ["home", "dashboard"] },
  { id: "conversations", label: "Conversations", icon: "conversation", href: "/conversations", section: "Navigate", keywords: ["inbox", "chat", "messages"] },
  { id: "studio", label: "AI Studio", icon: "studio", href: "/studio", section: "Navigate", keywords: ["prompt", "configure"] },
  { id: "knowledge", label: "Knowledge Base", icon: "knowledge", href: "/studio/knowledge", section: "Navigate", keywords: ["documents", "upload", "train"] },
  { id: "testlab", label: "Test Lab", icon: "test", href: "/studio/test-lab", section: "Navigate", keywords: ["validate", "qa"] },
  { id: "analytics", label: "Analytics", icon: "analytics", href: "/analytics", section: "Navigate", keywords: ["metrics", "stats", "data"] },
  { id: "widget", label: "Widget Settings", icon: "globe", href: "/settings/widget", section: "Settings", keywords: ["embed", "customize", "deploy"] },
  { id: "team", label: "Team Management", icon: "users", href: "/settings/team", section: "Settings", keywords: ["members", "invite", "roles"] },
  { id: "apikeys", label: "API Keys", icon: "key", href: "/settings/api-keys", section: "Settings", keywords: ["tokens", "access"] },
  { id: "systemprompt", label: "System Prompt", icon: "agent", href: "/studio/system-prompt", section: "Build", keywords: ["instructions", "behavior"] },
  { id: "workspace", label: "Workspace Settings", icon: "settings", href: "/settings/workspace", section: "Settings", keywords: ["name", "logo", "timezone", "delete"] },
];

export function CommandPalette() {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [selectedIndex, setSelectedIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const router = useRouter();

  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if ((e.metaKey || e.ctrlKey) && e.key === "k") {
        e.preventDefault();
        setOpen((prev) => !prev);
      }
      if (e.key === "Escape") setOpen(false);
    }
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, []);

  useEffect(() => {
    if (open) {
      setQuery("");
      setSelectedIndex(0);
      requestAnimationFrame(() => inputRef.current?.focus());
    }
  }, [open]);

  const filtered = useMemo(() => {
    if (!query.trim()) return commands;
    const q = query.toLowerCase();
    return commands.filter(
      (cmd) =>
        cmd.label.toLowerCase().includes(q) ||
        cmd.section.toLowerCase().includes(q) ||
        cmd.keywords.some((kw) => kw.includes(q)),
    );
  }, [query]);

  useEffect(() => {
    setSelectedIndex(0);
  }, [filtered]);

  const navigate = useCallback(
    (href: string) => {
      setOpen(false);
      router.push(href);
    },
    [router],
  );

  function handleKeyDown(e: React.KeyboardEvent) {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setSelectedIndex((i) => Math.min(i + 1, filtered.length - 1));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setSelectedIndex((i) => Math.max(i - 1, 0));
    } else if (e.key === "Enter" && filtered[selectedIndex]) {
      e.preventDefault();
      navigate(filtered[selectedIndex].href);
    }
  }

  useEffect(() => {
    const el = listRef.current?.children[selectedIndex] as HTMLElement | undefined;
    el?.scrollIntoView({ block: "nearest" });
  }, [selectedIndex]);

  if (!open) return null;

  const sections = new Map<string, Command[]>();
  for (const cmd of filtered) {
    const list = sections.get(cmd.section) ?? [];
    list.push(cmd);
    sections.set(cmd.section, list);
  }

  let globalIndex = 0;

  return (
    <div className="cmdOverlay" onClick={() => setOpen(false)}>
      <div className="cmdPalette" onClick={(e) => e.stopPropagation()} role="dialog" aria-label="Command palette">
        <div className="cmdInputWrap">
          <Icon name="analytics" size={18} />
          <input
            ref={inputRef}
            className="cmdInput"
            type="text"
            placeholder="Search pages..."
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={handleKeyDown}
            aria-label="Search commands"
            autoComplete="off"
            spellCheck={false}
          />
          <kbd className="cmdKbd">esc</kbd>
        </div>
        <div className="cmdResults" ref={listRef}>
          {filtered.length === 0 && (
            <p className="cmdEmpty">No results found.</p>
          )}
          {[...sections.entries()].map(([section, cmds]) => (
            <div key={section}>
              <p className="cmdSection">{section}</p>
              {cmds.map((cmd) => {
                const idx = globalIndex++;
                return (
                  <button
                    key={cmd.id}
                    className={`cmdItem${idx === selectedIndex ? " cmdItemActive" : ""}`}
                    onClick={() => navigate(cmd.href)}
                    onMouseEnter={() => setSelectedIndex(idx)}
                    type="button"
                  >
                    <Icon name={cmd.icon} size={18} />
                    <span>{cmd.label}</span>
                  </button>
                );
              })}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}


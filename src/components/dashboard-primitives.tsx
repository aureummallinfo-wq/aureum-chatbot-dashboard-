import type { ReactNode } from "react";

export type IconName =
  | "overview" | "studio" | "flow" | "knowledge" | "test" | "quality"
  | "analytics" | "deploy" | "settings" | "help" | "bell" | "document"
  | "integration" | "audit" | "agent" | "shield" | "globe" | "database"
  | "users" | "arrow" | "check" | "play" | "lock" | "conversation" | "voice"
  | "key" | "menu";

const iconPaths: Record<IconName, readonly string[]> = {
  overview: ["M4 4h6v6H4zM14 4h6v4h-6zM14 12h6v8h-6zM4 14h6v6H4z"],
  studio: ["m12 3 1.25 3.75L17 8l-3.75 1.25L12 13l-1.25-3.75L7 8l3.75-1.25L12 3Z", "m18 14 .75 2.25L21 17l-2.25.75L18 20l-.75-2.25L15 17l2.25-.75L18 14ZM5 13l.75 2.25L8 16l-2.25.75L5 19l-.75-2.25L2 16l2.25-.75L5 13Z"],
  flow: ["M8 5h3a3 3 0 0 1 3 3v1M8 19h3a3 3 0 0 0 3-3v-1M14 12h2", "M6 3a2 2 0 1 0 0 4 2 2 0 0 0 0-4ZM18 10a2 2 0 1 0 0 4 2 2 0 0 0 0-4ZM6 17a2 2 0 1 0 0 4 2 2 0 0 0 0-4Z"],
  knowledge: ["M4 5.5A2.5 2.5 0 0 1 6.5 3H11v16H6.5A2.5 2.5 0 0 0 4 21.5v-16ZM20 5.5A2.5 2.5 0 0 0 17.5 3H13v16h4.5a2.5 2.5 0 0 1 2.5 2.5v-16Z"],
  test: ["M9 3h6M10 3v5l-5.5 9.5A2.3 2.3 0 0 0 6.5 21h11a2.3 2.3 0 0 0 2-3.5L14 8V3M7.5 15h9"],
  quality: ["m12 3 2.6 2.4 3.5-.1.1 3.5 2.4 2.6-2.4 2.6-.1 3.5-3.5-.1L12 21l-2.6-2.4-3.5.1-.1-3.5-2.4-2.6L5.8 10l.1-3.5 3.5.1L12 3Z", "m8.5 12 2.2 2.2 4.8-4.8"],
  analytics: ["M4 20V10M10 20V4M16 20v-7M22 20H2"],
  deploy: ["M12 3v12M7 8l5-5 5 5M5 14v6h14v-6"],
  settings: ["M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8ZM4.9 6.2l2-2 2 1A8 8 0 0 1 11 4V2h2v2a8 8 0 0 1 2.1 1.2l2-1 2 2-1 2A8 8 0 0 1 20 11h2v2h-2a8 8 0 0 1-1.2 2.1l1 2-2 2-2-1A8 8 0 0 1 13 20v2h-2v-2a8 8 0 0 1-2.1-1.2l-2 1-2-2 1-2A8 8 0 0 1 4 13H2v-2h2a8 8 0 0 1 1.2-2.1l-1-2Z"],
  help: ["M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18ZM9.8 9a2.4 2.4 0 1 1 3.6 2.1c-.9.5-1.4 1-1.4 2M12 17h.01"],
  bell: ["M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9M10 21h4"],
  document: ["M6 3h8l4 4v14H6zM14 3v5h5M9 12h6M9 16h6"],
  integration: ["M8 4v4M5 6h6M16 16v4M13 18h6M8 8v2a8 8 0 0 0 8 8M16 16v-2a8 8 0 0 0-8-8"],
  audit: ["M5 3h14v18H5zM9 8h6M9 12h6M9 16h3"],
  agent: ["M4 7h16v12H4zM9 11h.01M15 11h.01M9 15h6M12 3v4"],
  shield: ["M12 3 4.5 6v5.5c0 4.5 3.1 7.8 7.5 9.5 4.4-1.7 7.5-5 7.5-9.5V6L12 3Zm-3.5 9 2.2 2.2 4.8-4.8"],
  globe: ["M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18ZM3 12h18M12 3a15 15 0 0 1 0 18M12 3a15 15 0 0 0 0 18"],
  database: ["M20 5c0 1.7-3.6 3-8 3S4 6.7 4 5s3.6-3 8-3 8 1.3 8 3ZM4 5v6c0 1.7 3.6 3 8 3s8-1.3 8-3V5M4 11v6c0 1.7 3.6 3 8 3s8-1.3 8-3v-6"],
  users: ["M9 11a3 3 0 1 0 0-6 3 3 0 0 0 0 6ZM3 21v-2a6 6 0 0 1 12 0v2M16 5.5a3 3 0 0 1 0 5.5M17 14a5 5 0 0 1 4 5v2"],
  arrow: ["M5 12h14M14 7l5 5-5 5"],
  check: ["m5 12 4 4L19 6"],
  play: ["M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18Zm-2-13 6 4-6 4V8Z"],
  lock: ["M5 10h14v11H5zM8 10V7a4 4 0 0 1 8 0v3"],
  conversation: ["M4 5h16v11H8l-4 4V5Z", "M8 9h8M8 12h5"],
  voice: ["M12 3a3 3 0 0 0-3 3v6a3 3 0 0 0 6 0V6a3 3 0 0 0-3-3Z", "M5 11v1a7 7 0 0 0 14 0v-1M12 19v3M8 22h8"],
  key: ["M21 2l-2 2m-7.61 7.61a5.5 5.5 0 1 1-7.78 7.78 5.5 5.5 0 0 1 7.78-7.78m0 0L15.5 7.5m0 0 3 3L22 7l-3-3m-3.5 3.5L19 4"],
  menu: ["M4 7h16M4 12h16M4 17h16"],
};

export function Icon({ name, size = 18 }: { name: IconName; size?: number }) {
  return (
    <svg aria-hidden="true" className="icon" fill="none" height={size} viewBox="0 0 24 24" width={size} stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.65">
      {iconPaths[name].map((path) => <path d={path} key={path} />)}
    </svg>
  );
}

export function PageEyebrow({ children }: { children: ReactNode }) {
  return <p className="pageEyebrow"><span />{children}</p>;
}

export function SectionHeading({ eyebrow, title, description, action, headingId }: { eyebrow?: string; title: string; description?: string; action?: ReactNode; headingId?: string }) {
  return <div className="sectionHeading"><div>{eyebrow ? <PageEyebrow>{eyebrow}</PageEyebrow> : null}<h2 id={headingId}>{title}</h2>{description ? <p>{description}</p> : null}</div>{action ? <div className="sectionAction">{action}</div> : null}</div>;
}

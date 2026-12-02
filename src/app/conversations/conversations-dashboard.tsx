"use client";

import { useCallback, useEffect, useRef, useState } from "react";

type ConversationSummary = {
  id: string;
  visitor_id: string;
  created_at: string;
  updated_at: string;
  message_count: number;
  last_message: string | null;
  last_message_role: string | null;
  first_user_message: string | null;
};

type Message = {
  id: string;
  role: "user" | "assistant";
  content: string;
  created_at: string;
};

function timeAgo(dateStr: string): string {
  const diff = Date.now() - new Date(dateStr).getTime();
  const mins = Math.floor(diff / 60000);
  if (mins < 1) return "Just now";
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  const days = Math.floor(hrs / 24);
  if (days < 7) return `${days}d ago`;
  return new Date(dateStr).toLocaleDateString();
}

function visitorLabel(visitorId: string): string {
  const short = visitorId.slice(0, 8);
  return `Visitor ${short}`;
}

function visitorInitial(visitorId: string): string {
  return visitorId.charAt(0).toUpperCase();
}

export function ConversationsDashboard() {
  const [conversations, setConversations] = useState<ConversationSummary[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [selectedConv, setSelectedConv] = useState<ConversationSummary | null>(null);
  const [messagesLoading, setMessagesLoading] = useState(false);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const searchTimeout = useRef<ReturnType<typeof setTimeout>>(undefined);

  const fetchConversations = useCallback(async (q = "") => {
    try {
      const params = new URLSearchParams({ limit: "50" });
      if (q) params.set("search", q);
      const res = await fetch(`/api/dashboard/conversations?${params}`);
      if (!res.ok) return;
      const data = await res.json();
      setConversations(data.conversations);
      setTotal(data.total);
    } catch {
      // silent
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const timeout = window.setTimeout(() => {
      void fetchConversations();
    }, 0);
    return () => window.clearTimeout(timeout);
  }, [fetchConversations]);

  function handleSearch(value: string) {
    setSearch(value);
    clearTimeout(searchTimeout.current);
    searchTimeout.current = setTimeout(() => fetchConversations(value), 300);
  }

  async function selectConversation(conv: ConversationSummary) {
    setSelectedId(conv.id);
    setSelectedConv(conv);
    setMessagesLoading(true);
    try {
      const res = await fetch(`/api/dashboard/conversations/${conv.id}`);
      if (!res.ok) return;
      const data = await res.json();
      setMessages(data.messages);
      setTimeout(() => messagesEndRef.current?.scrollIntoView({ behavior: "smooth" }), 100);
    } catch {
      // silent
    } finally {
      setMessagesLoading(false);
    }
  }

  return (
    <div style={styles.container}>
      {/* Left panel — Conversation list */}
      <div style={styles.listPanel}>
        <div style={styles.listHeader}>
          <div style={styles.listHeaderTop}>
            <h3 style={styles.listTitle}>Conversations</h3>
            <span style={styles.countBadge}>{total}</span>
          </div>
          <div style={styles.searchWrap}>
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{ color: "var(--text-muted, #9ca3af)", flexShrink: 0 }}>
              <circle cx="11" cy="11" r="8" /><path d="M21 21l-4.3-4.3" />
            </svg>
            <input
              type="text"
              value={search}
              onChange={(e) => handleSearch(e.target.value)}
              placeholder="Search conversations..."
              style={styles.searchInput}
            />
          </div>
        </div>

        <div style={styles.listBody}>
          {loading ? (
            <div style={styles.emptyState}>Loading conversations...</div>
          ) : conversations.length === 0 ? (
            <div style={styles.emptyState}>
              <svg width="40" height="40" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" style={{ color: "var(--text-muted, #d1d5db)", marginBottom: "12px" }}>
                <path d="M4 5h16v11H8l-4 4V5Z" /><path d="M8 9h8M8 12h5" />
              </svg>
              <strong style={{ fontSize: "14px", color: "var(--text, #374151)" }}>
                {search ? "No matching conversations" : "No conversations yet"}
              </strong>
              <span style={{ fontSize: "13px", color: "var(--text-muted, #6b7280)", marginTop: "4px" }}>
                {search ? "Try a different search term." : "Conversations will appear here when visitors chat with your widget."}
              </span>
            </div>
          ) : (
            conversations.map((conv) => (
              <button
                key={conv.id}
                onClick={() => selectConversation(conv)}
                style={{
                  ...styles.convItem,
                  background: selectedId === conv.id ? "var(--canvas-deep, #f3f4f6)" : "transparent",
                  borderLeft: selectedId === conv.id ? "3px solid var(--ink, #111827)" : "3px solid transparent",
                }}
              >
                <div style={styles.convAvatar}>
                  {visitorInitial(conv.visitor_id)}
                </div>
                <div style={styles.convContent}>
                  <div style={styles.convTopRow}>
                    <span style={styles.convName}>{visitorLabel(conv.visitor_id)}</span>
                    <span style={styles.convTime}>{timeAgo(conv.updated_at)}</span>
                  </div>
                  <div style={styles.convPreview}>
                    {conv.last_message
                      ? (conv.last_message.length > 80 ? conv.last_message.slice(0, 80) + "..." : conv.last_message)
                      : "No messages"}
                  </div>
                  <div style={styles.convMeta}>
                    <span style={styles.msgCount}>{conv.message_count} messages</span>
                  </div>
                </div>
              </button>
            ))
          )}
        </div>
      </div>

      {/* Right panel — Message thread */}
      <div style={styles.threadPanel}>
        {!selectedId ? (
          <div style={styles.threadEmpty}>
            <svg width="48" height="48" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" style={{ color: "var(--text-muted, #d1d5db)", marginBottom: "16px" }}>
              <path d="M4 5h16v11H8l-4 4V5Z" /><path d="M8 9h8M8 12h5" />
            </svg>
            <strong style={{ fontSize: "16px", color: "var(--text, #374151)" }}>Select a conversation</strong>
            <span style={{ fontSize: "14px", color: "var(--text-muted, #6b7280)", marginTop: "4px" }}>
              Choose a conversation from the left to view the full message history.
            </span>
          </div>
        ) : (
          <>
            {/* Thread header */}
            <div style={styles.threadHeader}>
              <div style={styles.threadHeaderAvatar}>
                {selectedConv ? visitorInitial(selectedConv.visitor_id) : "?"}
              </div>
              <div>
                <div style={styles.threadHeaderName}>
                  {selectedConv ? visitorLabel(selectedConv.visitor_id) : ""}
                </div>
                <div style={styles.threadHeaderMeta}>
                  {selectedConv && (
                    <>
                      Started {new Date(selectedConv.created_at).toLocaleDateString()} at{" "}
                      {new Date(selectedConv.created_at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
                      {" · "}
                      {selectedConv.message_count} messages
                    </>
                  )}
                </div>
              </div>
            </div>

            {/* Messages */}
            <div style={styles.threadBody}>
              {messagesLoading ? (
                <div style={styles.threadEmpty}>Loading messages...</div>
              ) : messages.length === 0 ? (
                <div style={styles.threadEmpty}>No messages in this conversation.</div>
              ) : (
                <>
                  {messages.map((msg) => (
                    <div
                      key={msg.id}
                      style={{
                        ...styles.messageBubbleWrap,
                        justifyContent: msg.role === "user" ? "flex-end" : "flex-start",
                      }}
                    >
                      {msg.role === "assistant" && (
                        <div style={styles.botAvatar}>AI</div>
                      )}
                      <div
                        style={{
                          ...styles.messageBubble,
                          background: msg.role === "user"
                            ? "var(--ink, #111827)"
                            : "var(--canvas-deep, #f3f4f6)",
                          color: msg.role === "user" ? "#fff" : "var(--text, #111827)",
                          borderBottomRightRadius: msg.role === "user" ? "4px" : "16px",
                          borderBottomLeftRadius: msg.role === "assistant" ? "4px" : "16px",
                        }}
                      >
                        <div style={styles.messageText}>{msg.content}</div>
                        <div
                          style={{
                            ...styles.messageTime,
                            color: msg.role === "user" ? "rgba(255,255,255,0.7)" : "var(--text-muted, #9ca3af)",
                          }}
                        >
                          {new Date(msg.created_at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
                        </div>
                      </div>
                    </div>
                  ))}
                  <div ref={messagesEndRef} />
                </>
              )}
            </div>
          </>
        )}
      </div>
    </div>
  );
}

const styles: Record<string, React.CSSProperties> = {
  container: {
    display: "flex",
    height: "calc(100vh - 120px)",
    border: "1px solid var(--border, #e5e7eb)",
    borderRadius: "12px",
    overflow: "hidden",
    background: "var(--surface, #fff)",
  },

  // Left panel
  listPanel: {
    width: "380px",
    minWidth: "320px",
    borderRight: "1px solid var(--border, #e5e7eb)",
    display: "flex",
    flexDirection: "column",
    background: "var(--surface, #fff)",
  },
  listHeader: {
    padding: "20px 20px 16px",
    borderBottom: "1px solid var(--border, #e5e7eb)",
  },
  listHeaderTop: {
    display: "flex",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: "14px",
  },
  listTitle: {
    fontSize: "15px",
    fontWeight: 700,
    color: "var(--text, #111827)",
    margin: 0,
  },
  countBadge: {
    fontSize: "12px",
    fontWeight: 600,
    color: "var(--ink, #111827)",
    background: "var(--canvas-deep, #f3f4f6)",
    padding: "2px 10px",
    borderRadius: "999px",
  },
  searchWrap: {
    display: "flex",
    alignItems: "center",
    gap: "8px",
    padding: "8px 12px",
    borderRadius: "8px",
    border: "1px solid var(--border, #e5e7eb)",
    background: "var(--surface, #f9fafb)",
  },
  searchInput: {
    border: "none",
    outline: "none",
    background: "transparent",
    fontSize: "13px",
    fontFamily: "inherit",
    color: "var(--text, #111827)",
    width: "100%",
  },

  listBody: {
    flex: 1,
    overflowY: "auto" as const,
  },
  emptyState: {
    display: "flex",
    flexDirection: "column" as const,
    alignItems: "center",
    justifyContent: "center",
    padding: "48px 24px",
    textAlign: "center" as const,
    color: "var(--text-muted, #6b7280)",
    fontSize: "13px",
  },

  convItem: {
    display: "flex",
    alignItems: "flex-start",
    gap: "12px",
    width: "100%",
    padding: "14px 20px",
    border: "none",
    borderBottom: "1px solid var(--border, #f3f4f6)",
    cursor: "pointer",
    textAlign: "left" as const,
    fontFamily: "inherit",
    transition: "background 0.1s",
  },
  convAvatar: {
    width: "38px",
    height: "38px",
    borderRadius: "50%",
    background: "var(--canvas-deep, #f3f4f6)",
    color: "var(--ink-soft, #374151)",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    fontWeight: 700,
    fontSize: "14px",
    flexShrink: 0,
  },
  convContent: {
    flex: 1,
    minWidth: 0,
  },
  convTopRow: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: "4px",
  },
  convName: {
    fontSize: "13px",
    fontWeight: 600,
    color: "var(--text, #111827)",
  },
  convTime: {
    fontSize: "11px",
    color: "var(--text-muted, #9ca3af)",
    flexShrink: 0,
  },
  convPreview: {
    fontSize: "12px",
    color: "var(--text-muted, #6b7280)",
    lineHeight: "1.4",
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap" as const,
  },
  convMeta: {
    marginTop: "4px",
    display: "flex",
    gap: "8px",
  },
  msgCount: {
    fontSize: "11px",
    color: "var(--text-muted, #9ca3af)",
    fontWeight: 500,
  },

  // Right panel
  threadPanel: {
    flex: 1,
    display: "flex",
    flexDirection: "column" as const,
    background: "var(--surface-bg, #fafbfc)",
  },
  threadEmpty: {
    display: "flex",
    flexDirection: "column" as const,
    alignItems: "center",
    justifyContent: "center",
    flex: 1,
    textAlign: "center" as const,
    color: "var(--text-muted, #6b7280)",
    padding: "48px",
  },
  threadHeader: {
    display: "flex",
    alignItems: "center",
    gap: "12px",
    padding: "16px 24px",
    borderBottom: "1px solid var(--border, #e5e7eb)",
    background: "var(--surface, #fff)",
  },
  threadHeaderAvatar: {
    width: "40px",
    height: "40px",
    borderRadius: "50%",
    background: "var(--canvas-deep, #f3f4f6)",
    color: "var(--ink-soft, #374151)",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    fontWeight: 700,
    fontSize: "15px",
    flexShrink: 0,
  },
  threadHeaderName: {
    fontSize: "14px",
    fontWeight: 600,
    color: "var(--text, #111827)",
  },
  threadHeaderMeta: {
    fontSize: "12px",
    color: "var(--text-muted, #6b7280)",
    marginTop: "2px",
  },
  threadBody: {
    flex: 1,
    overflowY: "auto" as const,
    padding: "24px",
    display: "flex",
    flexDirection: "column" as const,
    gap: "12px",
  },

  // Messages
  messageBubbleWrap: {
    display: "flex",
    alignItems: "flex-end",
    gap: "8px",
  },
  botAvatar: {
    width: "28px",
    height: "28px",
    borderRadius: "50%",
    background: "var(--ink, #111827)",
    color: "#fff",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    fontWeight: 700,
    fontSize: "10px",
    flexShrink: 0,
  },
  messageBubble: {
    maxWidth: "70%",
    padding: "10px 16px",
    borderRadius: "16px",
    lineHeight: "1.5",
  },
  messageText: {
    fontSize: "14px",
    whiteSpace: "pre-wrap" as const,
    wordBreak: "break-word" as const,
  },
  messageTime: {
    fontSize: "10px",
    marginTop: "4px",
    textAlign: "right" as const,
  },
};

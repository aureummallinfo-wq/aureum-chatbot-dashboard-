"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import styles from "./conversations-dashboard.module.css";

type ConversationSummary = {
  id: string;
  visitor_id: string;
  created_at: string;
  updated_at: string;
  message_count: number;
  last_message: string | null;
  last_message_role: "user" | "assistant" | null;
  first_user_message: string | null;
  crm_sync_status: CrmSyncStatus;
  crm_sync_attempts: number;
  crm_last_error_code: string | null;
};
type CrmSyncStatus = "pending" | "processing" | "succeeded" | "dead" | "unregistered" | "unavailable";

type Message = {
  id: string;
  role: "user" | "assistant";
  content: string;
  created_at: string;
};

type InboxSummary = {
  total: number;
  active24h: number;
  messages: number;
  visitorLast: number;
  crm: { pending: number; processing: number; succeeded: number; dead: number };
};

type ConversationListResponse = {
  conversations: ConversationSummary[];
  total: number;
  filteredTotal: number;
  generatedAt: string;
  summary: InboxSummary;
};

type LastRoleFilter = "all" | "user" | "assistant";
type CrmFilter = "all" | CrmSyncStatus;
type SortOrder = "recent" | "oldest";
type InboxIconName = "activity" | "back" | "bot" | "copy" | "download" | "inbox" | "messages" | "refresh" | "search" | "user";

const PAGE_SIZE = 40;

const iconPaths: Record<InboxIconName, readonly string[]> = {
  activity: ["M3 12h4l2-6 4 12 2-6h6"],
  back: ["M19 12H5M12 19l-7-7 7-7"],
  bot: ["M5 8h14v10H5zM9 12h.01M15 12h.01M9 15h6M12 4v4"],
  copy: ["M9 9h11v11H9zM4 4h11v3M4 4v11h3"],
  download: ["M12 3v12M7 10l5 5 5-5M5 21h14"],
  inbox: ["M4 5h16v14H4zM4 14h4l2 3h4l2-3h4"],
  messages: ["M4 5h16v11H8l-4 4V5ZM8 9h8M8 12h5"],
  refresh: ["M20 11a8 8 0 1 0-2.34 5.66M20 4v7h-7"],
  search: ["M21 21l-4.35-4.35M19 11a8 8 0 1 1-16 0 8 8 0 0 1 16 0Z"],
  user: ["M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8ZM4 21a8 8 0 0 1 16 0"],
};

function InboxIcon({ name, size = 18 }: { name: InboxIconName; size?: number }) {
  return (
    <svg aria-hidden="true" fill="none" height={size} viewBox="0 0 24 24" width={size} stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.7">
      {iconPaths[name].map((path) => <path d={path} key={path} />)}
    </svg>
  );
}

function safeDate(dateString: string) {
  const date = new Date(dateString);
  return Number.isNaN(date.getTime()) ? null : date;
}

function timeAgo(dateString: string): string {
  const date = safeDate(dateString);
  if (!date) return "Unknown";
  const minutes = Math.max(0, Math.floor((Date.now() - date.getTime()) / 60_000));
  if (minutes < 1) return "Just now";
  if (minutes < 60) return `${minutes}m`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h`;
  const days = Math.floor(hours / 24);
  if (days < 7) return `${days}d`;
  return new Intl.DateTimeFormat(undefined, { day: "numeric", month: "short" }).format(date);
}

function relativeTime(dateString: string): string {
  const value = timeAgo(dateString);
  return value === "Just now" || value === "Unknown" ? value : `${value} ago`;
}

function fullDateTime(dateString: string): string {
  const date = safeDate(dateString);
  if (!date) return "Unknown date";
  return new Intl.DateTimeFormat(undefined, {
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
    month: "short",
    year: "numeric",
  }).format(date);
}

function dateDivider(dateString: string): string {
  const date = safeDate(dateString);
  if (!date) return "Unknown date";
  const today = new Date();
  const yesterday = new Date(today);
  yesterday.setDate(today.getDate() - 1);
  const key = date.toDateString();
  if (key === today.toDateString()) return "Today";
  if (key === yesterday.toDateString()) return "Yesterday";
  return new Intl.DateTimeFormat(undefined, { day: "numeric", month: "long", year: "numeric" }).format(date);
}

function visitorLabel(visitorId: string): string {
  const clean = visitorId.replace(/[^a-zA-Z0-9]/g, "");
  return `Visitor ${clean.slice(0, 6).toUpperCase() || "Guest"}`;
}

function crmDelivery(status: CrmSyncStatus) {
  switch (status) {
    case "pending": return { label: "Queued", description: "Lead is saved and queued for CRM delivery." };
    case "processing": return { label: "Sending", description: "CRM delivery is in progress." };
    case "succeeded": return { label: "Synced", description: "CRM acknowledged this lead." };
    case "dead": return { label: "Needs review", description: "CRM delivery stopped after retries. Review the outbox before reprocessing." };
    case "unregistered": return { label: "Legacy chat", description: "This chat predates the lead registration flow and has no CRM handoff." };
    default: return { label: "Sync unavailable", description: "Lead registration exists, but its CRM delivery record is unavailable." };
  }
}

function previewText(value: string | null): string {
  if (!value) return "No messages yet";
  return value.replace(/\s+/g, " ").trim();
}

function activityState(updatedAt: string) {
  const date = safeDate(updatedAt);
  if (!date) return { label: "Idle", tone: "idle" as const };
  const minutes = Math.max(0, Math.floor((Date.now() - date.getTime()) / 60_000));
  if (minutes <= 15) return { label: "Active", tone: "active" as const };
  if (minutes <= 1_440) return { label: "Today", tone: "recent" as const };
  return { label: "Idle", tone: "idle" as const };
}

function transcriptText(conversation: ConversationSummary, messages: Message[]): string {
  const header = [
    "Aureum AI conversation transcript",
    visitorLabel(conversation.visitor_id),
    `Conversation ID: ${conversation.id}`,
    `Started: ${fullDateTime(conversation.created_at)}`,
    "",
  ];
  const transcript = messages.map((message) => {
    const speaker = message.role === "assistant" ? "Aureum AI" : "Visitor";
    return `[${fullDateTime(message.created_at)}] ${speaker}\n${message.content}`;
  });
  return [...header, ...transcript].join("\n\n");
}

function MetricCard({ icon, label, value, note, tone }: { icon: InboxIconName; label: string; value: number; note: string; tone: "blue" | "emerald" | "gold" | "violet" }) {
  return (
    <article className={styles.metricCard}>
      <span className={`${styles.metricIcon} ${styles[`metricIcon_${tone}`]}`}><InboxIcon name={icon} /></span>
      <div>
        <strong>{value.toLocaleString()}</strong>
        <span>{label}</span>
        <small>{note}</small>
      </div>
    </article>
  );
}

export function ConversationsDashboard() {
  const [conversations, setConversations] = useState<ConversationSummary[]>([]);
  const [summary, setSummary] = useState<InboxSummary>({ total: 0, active24h: 0, messages: 0, visitorLast: 0, crm: { pending: 0, processing: 0, succeeded: 0, dead: 0 } });
  const [filteredTotal, setFilteredTotal] = useState(0);
  const [search, setSearch] = useState("");
  const [query, setQuery] = useState("");
  const [lastRole, setLastRole] = useState<LastRoleFilter>("all");
  const [crmFilter, setCrmFilter] = useState<CrmFilter>("all");
  const [sortOrder, setSortOrder] = useState<SortOrder>("recent");
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [listError, setListError] = useState<string | null>(null);
  const [lastUpdated, setLastUpdated] = useState<string | null>(null);

  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [selectedConversation, setSelectedConversation] = useState<ConversationSummary | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [messagesLoading, setMessagesLoading] = useState(false);
  const [messageError, setMessageError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const hasLoaded = useRef(false);
  const listRequest = useRef(0);
  const messageRequest = useRef(0);
  const threadBodyRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const timeout = window.setTimeout(() => setQuery(search.trim()), 250);
    return () => window.clearTimeout(timeout);
  }, [search]);

  const loadConversations = useCallback(async (options: { append?: boolean; offset?: number; quiet?: boolean } = {}) => {
    const { append = false, offset = 0, quiet = false } = options;
    const requestId = ++listRequest.current;
    const initialRequest = !hasLoaded.current;
    if (!quiet) {
      if (append) setLoadingMore(true);
      else if (initialRequest) setLoading(true);
      else setRefreshing(true);
      setListError(null);
    }

    try {
      const params = new URLSearchParams({ limit: String(PAGE_SIZE), offset: String(offset), order: sortOrder });
      if (query) params.set("search", query);
      if (lastRole !== "all") params.set("lastRole", lastRole);
      if (crmFilter !== "all") params.set("crmStatus", crmFilter);
      const response = await fetch(`/api/dashboard/conversations?${params.toString()}`, { cache: "no-store" });
      if (!response.ok) throw new Error(response.status === 401 ? "Your session has expired. Sign in again to continue." : "The conversation inbox could not be loaded.");
      const data = await response.json() as ConversationListResponse;
      if (requestId !== listRequest.current) return;
      const rows = Array.isArray(data.conversations) ? data.conversations : [];
      setSelectedConversation((current) => current ? rows.find((row) => row.id === current.id) ?? current : null);
      setConversations((current) => {
        if (!append) return rows;
        const existing = new Set(current.map((conversation) => conversation.id));
        return [...current, ...rows.filter((conversation) => !existing.has(conversation.id))];
      });
      setFilteredTotal(Number(data.filteredTotal ?? data.total ?? rows.length));
      setSummary(data.summary ?? { total: Number(data.total ?? rows.length), active24h: 0, messages: 0, visitorLast: 0, crm: { pending: 0, processing: 0, succeeded: 0, dead: 0 } });
      setLastUpdated(data.generatedAt ?? new Date().toISOString());
      setListError(null);
      hasLoaded.current = true;
    } catch (error) {
      if (requestId !== listRequest.current || quiet) return;
      setListError(error instanceof Error ? error.message : "The conversation inbox could not be loaded.");
    } finally {
      if (requestId === listRequest.current) {
        setLoading(false);
        setRefreshing(false);
        setLoadingMore(false);
      }
    }
  }, [crmFilter, lastRole, query, sortOrder]);

  useEffect(() => {
    const initial = window.setTimeout(() => void loadConversations(), 0);
    const interval = window.setInterval(() => void loadConversations({ quiet: true }), 30_000);
    return () => {
      window.clearTimeout(initial);
      window.clearInterval(interval);
    };
  }, [loadConversations]);

  useEffect(() => {
    if (!messagesLoading && messages.length > 0 && threadBodyRef.current) {
      threadBodyRef.current.scrollTop = threadBodyRef.current.scrollHeight;
    }
  }, [messages, messagesLoading]);

  const selectConversation = useCallback(async (conversation: ConversationSummary) => {
    const requestId = ++messageRequest.current;
    setSelectedId(conversation.id);
    setSelectedConversation(conversation);
    setMessages([]);
    setMessageError(null);
    setMessagesLoading(true);
    setCopied(false);
    try {
      const response = await fetch(`/api/dashboard/conversations/${encodeURIComponent(conversation.id)}`, { cache: "no-store" });
      if (!response.ok) throw new Error(response.status === 404 ? "This conversation is no longer available." : "The transcript could not be loaded.");
      const data = await response.json() as { conversation?: ConversationSummary; messages?: Message[] };
      if (requestId !== messageRequest.current) return;
      setMessages(Array.isArray(data.messages) ? data.messages : []);
      if (data.conversation?.id === conversation.id) setSelectedConversation((current) => current?.id === conversation.id ? { ...current, ...data.conversation } : current);
    } catch (error) {
      if (requestId !== messageRequest.current) return;
      setMessageError(error instanceof Error ? error.message : "The transcript could not be loaded.");
    } finally {
      if (requestId === messageRequest.current) setMessagesLoading(false);
    }
  }, []);

  function closeMobileThread() {
    messageRequest.current += 1;
    setSelectedId(null);
    setSelectedConversation(null);
    setMessages([]);
    setMessageError(null);
  }

  async function copyTranscript() {
    if (!selectedConversation || messages.length === 0) return;
    try {
      await navigator.clipboard.writeText(transcriptText(selectedConversation, messages));
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1_800);
    } catch {
      setCopied(false);
    }
  }

  function downloadTranscript() {
    if (!selectedConversation || messages.length === 0) return;
    const blob = new Blob([transcriptText(selectedConversation, messages)], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `aureum-conversation-${selectedConversation.id.slice(0, 8)}.txt`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  }

  const resultLabel = query || lastRole !== "all" || crmFilter !== "all"
    ? `${filteredTotal.toLocaleString()} matching ${filteredTotal === 1 ? "conversation" : "conversations"}`
    : `${filteredTotal.toLocaleString()} ${filteredTotal === 1 ? "conversation" : "conversations"}`;

  return (
    <div className={styles.module}>
      <section aria-label="Conversation metrics" className={styles.metricGrid}>
        <MetricCard icon="inbox" label="Total conversations" value={summary.total} note="Website inbox" tone="blue" />
        <MetricCard icon="activity" label="Active in 24 hours" value={summary.active24h} note="Recent visitor activity" tone="emerald" />
        <MetricCard icon="messages" label="Messages" value={summary.messages} note="Across all transcripts" tone="violet" />
        <MetricCard icon="user" label="Visitor sent last" value={summary.visitorLast} note="Review recommended" tone="gold" />
      </section>

      <section aria-label="CRM lead delivery" className={styles.crmSummary}>
        <div><strong>CRM lead delivery</strong><span>Registration queues a lead; delivery is confirmed only after CRM acknowledges it.</span></div>
        <div className={styles.crmTotals}>
          <span><b>{(summary.crm?.pending ?? 0) + (summary.crm?.processing ?? 0)}</b> queued</span>
          <span><b>{summary.crm?.succeeded ?? 0}</b> synced</span>
          <span data-alert={(summary.crm?.dead ?? 0) > 0 ? "true" : "false"}><b>{summary.crm?.dead ?? 0}</b> needs review</span>
        </div>
      </section>

      <section aria-label="Conversation inbox controls" className={styles.toolbar}>
        <div aria-label="Filter by latest sender" className={styles.filterTabs} role="group">
          {([ ["all", "All"], ["user", "Visitor last"], ["assistant", "AI replied"] ] as const).map(([value, label]) => (
            <button aria-pressed={lastRole === value} className={styles.filterButton} key={value} onClick={() => setLastRole(value)} type="button">{label}</button>
          ))}
        </div>
        <div className={styles.toolbarActions}>
          <label className={styles.searchField}>
            <span className={styles.visuallyHidden}>Search conversation messages</span>
            <InboxIcon name="search" size={16} />
            <input onChange={(event) => setSearch(event.target.value)} placeholder="Search messages" type="search" value={search} />
          </label>
          <label className={styles.crmFilter}>
            <span className={styles.visuallyHidden}>Filter by CRM delivery status</span>
            <select onChange={(event) => setCrmFilter(event.target.value as CrmFilter)} value={crmFilter}>
              <option value="all">All CRM states</option>
              <option value="pending">Queued</option>
              <option value="processing">Sending</option>
              <option value="succeeded">Synced</option>
              <option value="dead">Needs review</option>
              <option value="unregistered">Legacy chat</option>
              <option value="unavailable">Sync unavailable</option>
            </select>
          </label>
          <label className={styles.sortField}>
            <span className={styles.visuallyHidden}>Sort conversations</span>
            <select onChange={(event) => setSortOrder(event.target.value as SortOrder)} value={sortOrder}>
              <option value="recent">Newest activity</option>
              <option value="oldest">Oldest activity</option>
            </select>
          </label>
          <button aria-label="Refresh conversations" className={styles.iconButton} disabled={refreshing} onClick={() => void loadConversations()} title="Refresh conversations" type="button">
            <span className={refreshing ? styles.spinning : undefined}><InboxIcon name="refresh" size={17} /></span>
          </button>
        </div>
      </section>

      <div className={styles.inboxStatus} role="status">
        <span>{resultLabel}</span>
        <span>{lastUpdated ? `Updated ${relativeTime(lastUpdated)}` : "Connecting to inbox"}</span>
      </div>

      <section className={styles.inboxShell} data-thread-open={selectedId ? "true" : "false"}>
        <div aria-label="Conversation list" className={styles.listPanel}>
          <div className={styles.listHeader}>
            <div><span className={styles.liveDot} aria-hidden="true" /><strong>Website inbox</strong></div>
            <span>{conversations.length.toLocaleString()} shown</span>
          </div>

          <div className={styles.listBody}>
            {loading ? (
              <div aria-label="Loading conversations" className={styles.skeletonList}>
                {Array.from({ length: 6 }, (_, index) => <div className={styles.skeletonRow} key={index}><span /><div><span /><span /><span /></div></div>)}
              </div>
            ) : listError ? (
              <div className={styles.emptyState}>
                <span className={`${styles.emptyIcon} ${styles.errorIcon}`}><InboxIcon name="refresh" size={24} /></span>
                <strong>Inbox unavailable</strong>
                <p>{listError}</p>
                <button className={styles.secondaryButton} onClick={() => void loadConversations()} type="button"><InboxIcon name="refresh" size={15} />Try again</button>
              </div>
            ) : conversations.length === 0 ? (
              <div className={styles.emptyState}>
                <span className={styles.emptyIcon}><InboxIcon name={query || lastRole !== "all" || crmFilter !== "all" ? "search" : "inbox"} size={25} /></span>
                <strong>{query || lastRole !== "all" || crmFilter !== "all" ? "No matching conversations" : "Your inbox is ready"}</strong>
                <p>{query || lastRole !== "all" || crmFilter !== "all" ? "Adjust the filters to see more results." : "New website conversations will appear here automatically."}</p>
                {query || lastRole !== "all" || crmFilter !== "all" ? <button className={styles.textButton} onClick={() => { setSearch(""); setLastRole("all"); setCrmFilter("all"); }} type="button">Clear filters</button> : null}
              </div>
            ) : (
              <div className={styles.conversationList}>
                {conversations.map((conversation) => {
                  const state = activityState(conversation.updated_at);
                  const isSelected = selectedId === conversation.id;
                  return (
                    <button
                      aria-label={`${visitorLabel(conversation.visitor_id)}, CRM ${crmDelivery(conversation.crm_sync_status).label}, ${conversation.message_count} messages, updated ${relativeTime(conversation.updated_at)}`}
                      aria-pressed={isSelected}
                      className={styles.conversationItem}
                      data-selected={isSelected ? "true" : "false"}
                      key={conversation.id}
                      onClick={() => void selectConversation(conversation)}
                      type="button"
                    >
                      <span className={styles.visitorAvatar}>V</span>
                      <span className={styles.conversationCopy}>
                        <span className={styles.conversationTopline}><strong>{visitorLabel(conversation.visitor_id)}</strong><time dateTime={conversation.updated_at}>{timeAgo(conversation.updated_at)}</time></span>
                        <span className={styles.conversationPreview}>{previewText(conversation.last_message)}</span>
                        <span className={styles.conversationMeta}>
                          <span className={`${styles.activityBadge} ${styles[`activityBadge_${state.tone}`]}`}><i aria-hidden="true" />{state.label}</span>
                          <span className={styles.crmBadge} data-status={conversation.crm_sync_status}>{crmDelivery(conversation.crm_sync_status).label}</span>
                          <span>{conversation.message_count} {conversation.message_count === 1 ? "message" : "messages"}</span>
                          <span>{conversation.last_message_role === "user" ? "Visitor last" : conversation.last_message_role === "assistant" ? "AI replied" : "No reply"}</span>
                        </span>
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {!loading && !listError && conversations.length > 0 ? (
            <div className={styles.listFooter}>
              <span>Showing {conversations.length} of {filteredTotal}</span>
              {conversations.length < filteredTotal ? <button disabled={loadingMore} onClick={() => void loadConversations({ append: true, offset: conversations.length })} type="button">{loadingMore ? "Loading…" : "Load more"}</button> : null}
            </div>
          ) : null}
        </div>

        <div aria-label="Conversation transcript" className={styles.threadPanel}>
          {!selectedConversation ? (
            <div className={styles.threadPlaceholder}>
              <span><InboxIcon name="messages" size={28} /></span>
              <strong>Select a conversation</strong>
              <p>Choose a visitor from the inbox to review the complete AI transcript.</p>
              <small>Read-only · AI replies only</small>
            </div>
          ) : (
            <>
              <header className={styles.threadHeader}>
                <button aria-label="Back to conversations" className={styles.mobileBackButton} onClick={closeMobileThread} type="button"><InboxIcon name="back" size={18} /></button>
                <span className={styles.threadAvatar}>V</span>
                <div className={styles.threadIdentity}><strong>{visitorLabel(selectedConversation.visitor_id)}</strong><span>Started {fullDateTime(selectedConversation.created_at)}</span></div>
                <div className={styles.threadActions}>
                  <button disabled={messages.length === 0} onClick={() => void copyTranscript()} title="Copy transcript" type="button"><InboxIcon name="copy" size={16} /><span>{copied ? "Copied" : "Copy"}</span></button>
                  <button disabled={messages.length === 0} onClick={downloadTranscript} title="Download transcript" type="button"><InboxIcon name="download" size={16} /><span>Download</span></button>
                </div>
              </header>

              <div className={styles.threadContext}>
                <span><i aria-hidden="true" />Website</span>
                <span>{selectedConversation.message_count} {selectedConversation.message_count === 1 ? "message" : "messages"}</span>
                <span className={styles.aiMode}><InboxIcon name="bot" size={14} />AI-only replies</span>
              </div>
              <div className={styles.crmDeliveryPanel} data-status={selectedConversation.crm_sync_status} role="status">
                <span className={styles.crmBadge} data-status={selectedConversation.crm_sync_status}>{crmDelivery(selectedConversation.crm_sync_status).label}</span>
                <span>{crmDelivery(selectedConversation.crm_sync_status).description}{selectedConversation.crm_sync_status === "dead" ? ` Attempts: ${selectedConversation.crm_sync_attempts}.${selectedConversation.crm_last_error_code ? ` Last error: ${selectedConversation.crm_last_error_code}.` : ""}` : ""}</span>
              </div>

              <div className={styles.threadBody} ref={threadBodyRef}>
                {messagesLoading ? (
                  <div aria-label="Loading transcript" className={styles.messageSkeletons}><span /><span /><span /><span /></div>
                ) : messageError ? (
                  <div className={styles.threadError}><strong>Transcript unavailable</strong><p>{messageError}</p><button className={styles.secondaryButton} onClick={() => void selectConversation(selectedConversation)} type="button"><InboxIcon name="refresh" size={15} />Try again</button></div>
                ) : messages.length === 0 ? (
                  <div className={styles.threadError}><strong>No messages yet</strong><p>This conversation was created but no transcript has been stored.</p></div>
                ) : (
                  messages.map((message, index) => {
                    const previous = index > 0 ? messages[index - 1] : null;
                    const showDivider = !previous || safeDate(previous.created_at)?.toDateString() !== safeDate(message.created_at)?.toDateString();
                    const fromAi = message.role === "assistant";
                    return (
                      <div className={styles.messageBlock} key={message.id}>
                        {showDivider ? <div className={styles.dateDivider}><span>{dateDivider(message.created_at)}</span></div> : null}
                        <div className={`${styles.messageRow} ${fromAi ? styles.messageRowAi : styles.messageRowVisitor}`}>
                          <span className={`${styles.messageAvatar} ${fromAi ? styles.messageAvatarAi : styles.messageAvatarVisitor}`}>{fromAi ? "AI" : "V"}</span>
                          <div className={`${styles.messageBubble} ${fromAi ? styles.messageBubbleAi : styles.messageBubbleVisitor}`}>
                            <div className={styles.messageByline}><strong>{fromAi ? "Aureum AI" : "Visitor"}</strong><time dateTime={message.created_at}>{fullDateTime(message.created_at)}</time></div>
                            <p>{message.content}</p>
                          </div>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>

              <footer className={styles.threadFooter}><span><i aria-hidden="true" />Read-only transcript</span><span>Inbox refreshes every 30 seconds</span></footer>
            </>
          )}
        </div>
      </section>
    </div>
  );
}

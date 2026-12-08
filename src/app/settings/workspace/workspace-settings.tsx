"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { PageEyebrow, SectionHeading } from "@/components/dashboard-primitives";
import { DashboardSkeleton } from "@/components/skeleton";
import { useToast } from "@/components/toast";
import styles from "./workspace.module.css";

type WorkspaceData = {
  id: string;
  name: string;
  slug: string;
  logo_url: string | null;
  timezone: string;
  created_at: string;
};

type WorkspaceResponse = {
  workspace: WorkspaceData;
  memberCount: number;
  currentRole: string;
};

const COMMON_TIMEZONES = [
  "UTC",
  "America/New_York",
  "America/Chicago",
  "America/Denver",
  "America/Los_Angeles",
  "America/Sao_Paulo",
  "Europe/London",
  "Europe/Berlin",
  "Europe/Paris",
  "Asia/Dubai",
  "Asia/Kolkata",
  "Asia/Karachi",
  "Asia/Shanghai",
  "Asia/Tokyo",
  "Australia/Sydney",
  "Pacific/Auckland",
];

export function WorkspaceSettings() {
  const [data, setData] = useState<WorkspaceResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [name, setName] = useState("");
  const [timezone, setTimezone] = useState("UTC");
  const [logoUrl, setLogoUrl] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [deleteConfirm, setDeleteConfirm] = useState("");
  const [deleting, setDeleting] = useState(false);
  const [showDangerZone, setShowDangerZone] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const toast = useToast();
  const router = useRouter();

  const isOwnerOrAdmin = data?.currentRole === "owner" || data?.currentRole === "admin";
  const isOwner = data?.currentRole === "owner";

  const loadWorkspace = useCallback(async () => {
    try {
      const res = await fetch("/api/dashboard/workspace");
      if (res.ok) {
        const result = (await res.json()) as WorkspaceResponse;
        setData(result);
        setName(result.workspace.name);
        setTimezone(result.workspace.timezone);
        setLogoUrl(result.workspace.logo_url);
      }
    } catch {
      toast("Failed to load workspace settings", "error");
    } finally {
      setLoading(false);
    }
  }, [toast]);

  useEffect(() => { void loadWorkspace(); }, [loadWorkspace]);

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    if (!isOwnerOrAdmin) return;
    setSaving(true);
    try {
      const res = await fetch("/api/dashboard/workspace", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: name.trim(), timezone }),
      });
      if (res.ok) {
        toast("Workspace updated");
        void loadWorkspace();
      } else {
        const err = await res.json().catch(() => ({}));
        toast((err as { error?: string }).error ?? "Failed to update", "error");
      }
    } finally {
      setSaving(false);
    }
  }

  async function handleLogoUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    try {
      const form = new FormData();
      form.append("logo", file);
      const res = await fetch("/api/dashboard/workspace/logo", { method: "POST", body: form });
      if (res.ok) {
        const result = (await res.json()) as { logoUrl: string };
        setLogoUrl(result.logoUrl);
        toast("Logo updated");
      } else {
        const err = await res.json().catch(() => ({}));
        toast((err as { error?: string }).error ?? "Failed to upload", "error");
      }
    } finally {
      setUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  }

  async function handleRemoveLogo() {
    setSaving(true);
    try {
      const res = await fetch("/api/dashboard/workspace", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ logoUrl: null }),
      });
      if (res.ok) { setLogoUrl(null); toast("Logo removed"); }
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete() {
    if (!isOwner || !data) return;
    if (deleteConfirm !== data.workspace.name) {
      toast("Please type the exact workspace name to confirm", "error");
      return;
    }
    setDeleting(true);
    try {
      const res = await fetch("/api/dashboard/workspace/delete", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ confirmName: deleteConfirm }),
      });
      if (res.ok) {
        toast("Workspace deleted");
        router.push("/login");
      } else {
        const err = await res.json().catch(() => ({}));
        toast((err as { error?: string }).error ?? "Failed to delete", "error");
      }
    } finally {
      setDeleting(false);
    }
  }

  if (loading) {
    return (
      <section className="pageHero">
        <div className="pageHeroCopy">
          <PageEyebrow>Settings</PageEyebrow>
          <h1>Workspace</h1>
        </div>
        <DashboardSkeleton cards={3} />
      </section>
    );
  }

  if (!data) {
    return (
      <section className="pageHero">
        <div className="pageHeroCopy">
          <PageEyebrow>Settings</PageEyebrow>
          <h1>Workspace</h1>
          <p>Could not load workspace settings.</p>
        </div>
      </section>
    );
  }

  return (
    <>
      <section className="pageHero">
        <div className="pageHeroCopy">
          <PageEyebrow>Settings</PageEyebrow>
          <h1>Workspace</h1>
          <p>Manage your workspace identity, timezone, and preferences.</p>
        </div>
      </section>

      <section className="contentSection">
        <SectionHeading eyebrow="Identity" title="Logo" description="Your workspace logo appears in the sidebar and on shared assets." />
        <div className={styles.logoSection}>
          <div className={styles.logoPreview}>
            {logoUrl ? (
              <img src={logoUrl} alt="Workspace logo" className={styles.logoImage} />
            ) : (
              <span className={styles.logoPlaceholder}>
                {data.workspace.name.charAt(0).toUpperCase()}
              </span>
            )}
          </div>
          <div className={styles.logoActions}>
            <input
              ref={fileInputRef}
              type="file"
              accept="image/png,image/jpeg,image/webp,image/svg+xml"
              onChange={handleLogoUpload}
              className={styles.fileInput}
              disabled={!isOwnerOrAdmin}
            />
            <button
              className="button buttonSecondary"
              onClick={() => fileInputRef.current?.click()}
              disabled={!isOwnerOrAdmin || uploading}
              type="button"
            >
              {uploading ? "Uploading..." : "Upload logo"}
            </button>
            {logoUrl && (
              <button
                className="button buttonSecondary"
                onClick={handleRemoveLogo}
                disabled={!isOwnerOrAdmin || saving}
                type="button"
              >
                Remove
              </button>
            )}
            <span className={styles.logoHint}>PNG, JPEG, WebP, or SVG. Max 2 MB.</span>
          </div>
        </div>
      </section>

      <section className="contentSection">
        <SectionHeading eyebrow="General" title="Workspace details" description="Update your workspace name and regional settings." />
        <form className={styles.settingsForm} onSubmit={handleSave}>
          <div className={styles.field}>
            <label htmlFor="ws-name">Workspace name</label>
            <input
              id="ws-name"
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              minLength={2}
              maxLength={100}
              disabled={!isOwnerOrAdmin}
              required
            />
          </div>

          <div className={styles.field}>
            <label htmlFor="ws-timezone">Timezone</label>
            <select
              id="ws-timezone"
              value={timezone}
              onChange={(e) => setTimezone(e.target.value)}
              disabled={!isOwnerOrAdmin}
            >
              {COMMON_TIMEZONES.map((tz) => (
                <option key={tz} value={tz}>{tz.replace(/_/g, " ")}</option>
              ))}
            </select>
          </div>

          <div className={styles.field}>
            <label>Workspace ID</label>
            <input type="text" value={data.workspace.id} disabled readOnly />
            <span className={styles.fieldHint}>Used for API integrations</span>
          </div>

          <div className={styles.field}>
            <label>Created</label>
            <input
              type="text"
              value={new Date(data.workspace.created_at).toLocaleDateString("en-US", {
                year: "numeric", month: "long", day: "numeric",
              })}
              disabled
              readOnly
            />
          </div>

          <div className={styles.field}>
            <label>Members</label>
            <input type="text" value={`${data.memberCount} member${data.memberCount === 1 ? "" : "s"}`} disabled readOnly />
          </div>

          {isOwnerOrAdmin && (
            <div className={styles.formActions}>
              <button className="button buttonPrimary" type="submit" disabled={saving}>
                {saving ? "Saving..." : "Save changes"}
              </button>
            </div>
          )}
        </form>
      </section>

      {isOwner && (
        <section className="contentSection">
          <SectionHeading eyebrow="Danger zone" title="Delete workspace" description="Permanently delete this workspace and all its data. This cannot be undone." />
          {!showDangerZone ? (
            <button
              className={styles.dangerToggle}
              onClick={() => setShowDangerZone(true)}
              type="button"
            >
              I want to delete this workspace
            </button>
          ) : (
            <div className={styles.dangerZone}>
              <p className={styles.dangerWarning}>
                This will permanently delete <strong>{data.workspace.name}</strong>, including all conversations, messages, knowledge documents, team members, and activity history.
              </p>
              <div className={styles.field}>
                <label htmlFor="delete-confirm">
                  Type <strong>{data.workspace.name}</strong> to confirm
                </label>
                <input
                  id="delete-confirm"
                  type="text"
                  value={deleteConfirm}
                  onChange={(e) => setDeleteConfirm(e.target.value)}
                  placeholder={data.workspace.name}
                  autoComplete="off"
                />
              </div>
              <div className={styles.dangerActions}>
                <button
                  className={styles.dangerButton}
                  onClick={handleDelete}
                  disabled={deleting || deleteConfirm !== data.workspace.name}
                  type="button"
                >
                  {deleting ? "Deleting..." : "Delete this workspace"}
                </button>
                <button
                  className="button buttonSecondary"
                  onClick={() => { setShowDangerZone(false); setDeleteConfirm(""); }}
                  type="button"
                >
                  Cancel
                </button>
              </div>
            </div>
          )}
        </section>
      )}
    </>
  );
}


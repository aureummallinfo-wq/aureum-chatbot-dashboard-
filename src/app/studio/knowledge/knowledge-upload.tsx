"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import styles from "./knowledge.module.css";

type ReviewStatus = "draft" | "in_review" | "published" | "rejected" | "withdrawn";
type Document = {
  id: string; title: string; category: string; file_name: string; file_type: string;
  chunk_count: number; status: "processing" | "ready" | "error";
  review_status: ReviewStatus; is_live: boolean; content?: string;
  uploaded_by: string | null; submitted_by: string | null; submitted_at: string | null;
  reviewed_by: string | null; reviewed_at: string | null; published_at: string | null;
  expires_at: string | null; review_note: string | null; created_at: string;
};
type ReviewEvent = { id: string; actor_user_id: string; action: string; note: string | null; created_at: string };
type Detail = { document: Document; events: ReviewEvent[] };
type Action = "submit" | "publish" | "reject" | "withdraw";
type Filter = "all" | "review" | "live" | "draft" | "expired" | "attention";

const categories = [
  ["general", "General"], ["real-estate", "Real Estate & Properties"],
  ["services", "Services & Amenities"], ["company", "Company & Brand"],
  ["policies", "Policies & Legal"], ["faq", "FAQs & Common Questions"],
  ["promotions", "Promotions & Offers"],
];
const extensions = new Set(["md", "txt", "pdf", "docx"]);
const categoryLabel = (value: string) => categories.find(([id]) => id === value)?.[1] ?? value;
const actorLabel = (i¶»§q«^
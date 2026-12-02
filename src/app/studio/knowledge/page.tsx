import { DashboardShell, Icon, type IconName, PageEyebrow, SectionHeading } from "@/components/dashboard-shell";
import { KnowledgeUpload } from "./knowledge-upload";

export const dynamic = "force-dynamic";

type KnowledgeCategory = {
  id: string;
  title: string;
  description: string;
  icon: IconName;
  tone: string;
  docCount: number;
  filePattern: string;
  examples: string[];
};

const categories: KnowledgeCategory[] = [
  {
    id: "real-estate",
    title: "Real Estate & Properties",
    description: "Property listings, floor plans, pricing sheets, payment plans, and unit availability for all Aureum developments.",
    icon: "overview",
    tone: "gold",
    docCount: 0,
    filePattern: "knowledge/real-estate/*.md",
    examples: ["Studio apartments", "Payment plans", "Floor plans", "Availability"],
  },
  {
    id: "services",
    title: "Services & Amenities",
    description: "Gym, spa, maintenance, concierge, parking, security, and all services available across Aureum properties.",
    icon: "shield",
    tone: "blue",
    docCount: 0,
    filePattern: "knowledge/services/*.md",
    examples: ["Gym access", "Maintenance requests", "Concierge", "Parking"],
  },
  {
    id: "company",
    title: "Company & Brand",
    description: "About Aureum, company history, mission, team, contact information, and brand guidelines.",
    icon: "globe",
    tone: "green",
    docCount: 0,
    filePattern: "knowledge/company/*.md",
    examples: ["About us", "Contact info", "Team", "Mission"],
  },
  {
    id: "policies",
    title: "Policies & Legal",
    description: "Terms of service, privacy policy, refund policies, booking terms, and compliance documents.",
    icon: "document",
    tone: "violet",
    docCount: 0,
    filePattern: "knowledge/policies/*.md",
    examples: ["Terms of service", "Privacy policy", "Refund policy"],
  },
  {
    id: "faq",
    title: "FAQs & Common Questions",
    description: "Frequently asked questions organized by topic — pre-sales, booking, payments, and after-sales support.",
    icon: "conversation",
    tone: "amber",
    docCount: 0,
    filePattern: "knowledge/faq/*.md",
    examples: ["Pre-sales FAQ", "Payment FAQ", "After-sales FAQ"],
  },
  {
    id: "promotions",
    title: "Promotions & Offers",
    description: "Current deals, seasonal promotions, referral programs, and limited-time offers with expiry dates.",
    icon: "bell",
    tone: "rose",
    docCount: 0,
    filePattern: "knowledge/promotions/*.md",
    examples: ["Current offers", "Referral program", "Seasonal deals"],
  },
];

const trainingSteps = [
  {
    title: "Create a Markdown file",
    description: "Each knowledge document is a .md (Markdown) file. Use clear headings, bullet points, and short paragraphs. Place it in the right category folder.",
    code: "knowledge/real-estate/studio-apartments.md",
  },
  {
    title: "Use frontmatter metadata",
    description: "Add a YAML header with title, category, last_updated, and owner fields. This helps the system track freshness and accountability.",
    code: "---\ntitle: Studio Apartments\ncategory: real-estate\nlast_updated: 2026-12-01\nowner: Sales Team\n---",
  },
  {
    title: "Write factual content",
    description: "Write clear, specific facts the chatbot should know. Avoid vague language. Include prices, dimensions, dates, and conditions exactly as they should be quoted.",
    code: null,
  },
  {
    title: "Upload or sync",
    description: "Upload your .md files through the OpenAI vector store, or sync via the Dify knowledge API. The chatbot will use retrieval-augmented generation (RAG) to find relevant facts.",
    code: null,
  },
];

const fileFormats = [
  { label: ".md (Markdown)", description: "Recommended for structured knowledge" },
  { label: ".txt (Plain text)", description: "Simple unstructured documents" },
  { label: ".pdf (PDF)", description: "Brochures, contracts, and reports" },
  { label: ".docx (Word)", description: "Existing team documents" },
];

export default function KnowledgePage() {
  const totalDocs = categories.reduce((sum, c) => sum + c.docCount, 0);

  return (
    <DashboardShell active="knowledge">
      <main id="main-content" className="pageContent" tabIndex={-1}>
        <section className="pageHero studioPageHero">
          <div className="pageHeroCopy">
            <PageEyebrow>Knowledge base</PageEyebrow>
            <h1>Train your chatbot with organized, traceable knowledge.</h1>
            <p>
              Organize facts by service category, keep them up to date with clear ownership,
              and let retrieval-augmented generation find the right answer every time.
            </p>
          </div>
          <div className="pageHeroActions">
            <span className="statusBadge statusGold"><span />{totalDocs} documents</span>
          </div>
        </section>

        <section className="securityBanner" aria-labelledby="knowledge-quality-heading">
          <span className="securityBannerIcon"><Icon name="knowledge" size={21} /></span>
          <div>
            <p>Knowledge quality</p>
            <h2 id="knowledge-quality-heading">The chatbot can only be as good as the knowledge you give it.</h2>
            <span>Organize documents by category, keep them current, and review regularly. Outdated or vague facts lead to wrong answers.</span>
          </div>
          <span className="statusBadge statusInfo"><span />{categories.length} categories</span>
        </section>

        <section className="contentSection" aria-labelledby="upload-heading">
          <SectionHeading
            eyebrow="Upload documents"
            title="Train your chatbot"
            description="Upload .md, .txt, .pdf, or .docx files. Documents are automatically chunked and indexed for retrieval-augmented generation."
            headingId="upload-heading"
          />
          <KnowledgeUpload />
        </section>

        <section className="metricGrid" aria-label="Knowledge overview metrics">
          <article className="metricCard">
            <span className="metricIcon metricIcon-gold"><Icon name="document" /></span>
            <strong className="metricValue">{categories.length}</strong>
            <h2>Categories</h2>
            <p>Organized knowledge domains for your Aureum services.</p>
          </article>
          <article className="metricCard">
            <span className="metricIcon metricIcon-emerald"><Icon name="knowledge" /></span>
            <strong className="metricValue">{totalDocs}</strong>
            <h2>Documents</h2>
            <p>Total training documents across all categories.</p>
          </article>
          <article className="metricCard">
            <span className="metricIcon metricIcon-blue"><Icon name="globe" /></span>
            <strong className="metricValue">3</strong>
            <h2>Languages</h2>
            <p>English, Roman Urdu, and Urdu content support.</p>
          </article>
          <article className="metricCard">
            <span className="metricIcon metricIcon-violet"><Icon name="check" /></span>
            <strong className="metricValue">RAG</strong>
            <h2>Retrieval method</h2>
            <p>Vector search finds relevant facts for every query.</p>
          </article>
        </section>

        <section className="contentSection" aria-labelledby="categories-heading">
          <SectionHeading
            eyebrow="Knowledge categories"
            title="Organize by service area"
            description="Each category is a folder of training documents. Add .md files to the matching folder to teach the chatbot about that topic."
            action={<span className="sectionMeta">{categories.length} active categories</span>}
            headingId="categories-heading"
          />
          <div className="knowledgeCategoryGrid">
            {categories.map((cat) => (
              <article className="knowledgeCategoryCard" key={cat.id}>
                <div className="knowledgeCategoryHeader">
                  <div style={{ display: "flex", alignItems: "center", gap: "0.75rem" }}>
                    <span className={`knowledgeCategoryIcon tone-${cat.tone}`}><Icon name={cat.icon} size={20} /></span>
                    <h3>{cat.title}</h3>
                  </div>
                  <span className={`statusBadge ${cat.docCount > 0 ? "statusSuccess" : "statusWarning"}`}>
                    <span />{cat.docCount > 0 ? `${cat.docCount} docs` : "Empty"}
                  </span>
                </div>
                <p>{cat.description}</p>
                <div className="knowledgeCategoryMeta">
                  <code style={{ fontSize: "0.6875rem", background: "var(--canvas-deep)", padding: "0.15rem 0.4rem", borderRadius: "3px" }}>{cat.filePattern}</code>
                </div>
                <div className="knowledgeCategoryMeta">
                  {cat.examples.map((ex) => (
                    <span key={ex} style={{ background: "var(--canvas-deep)", padding: "0.15rem 0.5rem", borderRadius: "4px", fontSize: "0.6875rem" }}>{ex}</span>
                  ))}
                </div>
              </article>
            ))}
          </div>
        </section>

        <section className="contentSection" aria-labelledby="training-guide-heading">
          <SectionHeading
            eyebrow="Training guide"
            title="How to add knowledge"
            description="Follow these steps to create and upload training documents for your chatbot."
            headingId="training-guide-heading"
          />
          <div className="trainingGuideGrid">
            {trainingSteps.map((step, i) => (
              <article className="trainingStep" data-step={String(i + 1).padStart(2, "0")} key={step.title}>
                <h3>{step.title}</h3>
                <p>{step.description}</p>
                {step.code && (
                  <code style={{ display: "block", marginTop: "0.75rem", fontSize: "0.6875rem", whiteSpace: "pre-wrap", background: "var(--canvas-deep)", padding: "0.5rem 0.75rem", borderRadius: "6px", lineHeight: 1.5 }}>
                    {step.code}
                  </code>
                )}
              </article>
            ))}
          </div>
        </section>

        <section className="contentSection" aria-labelledby="formats-heading">
          <SectionHeading
            eyebrow="Supported formats"
            title="Accepted file types"
            description="Upload these file types to your vector store or knowledge base."
            headingId="formats-heading"
          />
          <div className="fileFormatGrid">
            {fileFormats.map((f) => (
              <div className="fileFormatCard" key={f.label}>
                <strong>{f.label}</strong>
                <span>{f.description}</span>
              </div>
            ))}
          </div>
        </section>

        <section className="dashboardSplit contentSection" aria-label="Markdown template and tips">
          <div className="surfacePanel">
            <SectionHeading
              eyebrow="Document template"
              title="Markdown file structure"
              description="Use this template as a starting point for every knowledge document."
            />
            <pre style={{ background: "var(--canvas-deep)", padding: "1.25rem", borderRadius: "0.5rem", fontSize: "0.8125rem", lineHeight: 1.7, overflow: "auto", color: "var(--ink-soft)", margin: 0 }}>
{`---
title: Studio Apartments Overview
category: real-estate
last_updated: 2026-12-01
owner: Sales Team
status: active
---

# Studio Apartments

## Overview
Aureum offers premium studio apartments ranging
from 350 to 550 sq ft with modern finishes.

## Pricing
- Studio A (350 sq ft): PKR 85 Lac
- Studio B (450 sq ft): PKR 1.1 Crore
- Studio C (550 sq ft): PKR 1.35 Crore

## Payment Plan
- 30% down payment on booking
- 40% during construction (quarterly installments)
- 30% on possession

## Key Features
- Smart home ready
- Central air conditioning
- 24/7 security and concierge
- Underground parking included`}
            </pre>
          </div>

          <aside className="contractPanel">
            <div className="contractGlow" />
            <div className="contractHeader"><span className="panelIcon"><Icon name="knowledge" /></span><span className="statusBadge statusOnDark"><span />Best practices</span></div>
            <p className="contractLabel">Knowledge quality rules</p>
            <h2>Better documents, better answers.</h2>
            <dl className="detailList">
              <div><dt>Be specific</dt><dd>Write exact prices, dates, and dimensions</dd></div>
              <div><dt>Stay current</dt><dd>Update facts when prices or availability change</dd></div>
              <div><dt>One topic per file</dt><dd>Keep documents focused on a single subject</dd></div>
              <div><dt>Use headings</dt><dd>Structure with ## and ### for clear sections</dd></div>
              <div><dt>Add metadata</dt><dd>Frontmatter helps track ownership and freshness</dd></div>
              <div><dt>Review quarterly</dt><dd>Schedule reviews to catch outdated information</dd></div>
            </dl>
          </aside>
        </section>
      </main>
    </DashboardShell>
  );
}

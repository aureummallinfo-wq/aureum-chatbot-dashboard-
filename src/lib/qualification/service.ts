import "server-only";
import { createHash, randomUUID } from "node:crypto";
import { getSqlExecutor } from "@/lib/db/neon";
import { hashSessionToken } from "@/lib/sessions/service";
import {
  LEAD_QUALIFICATION_DISCLOSURE_VERSION,
  LEAD_QUALIFICATION_VERSION,
  PublicQualificationStateSchema,
  QualificationSettingsInputSchema,
  QualificationSettingsSchema,
  QUALIFICATION_QUESTIONS,
  WidgetQualificationActionSchema,
  type PublicQualificationState,
  type QualificationQuestion,
  type QualificationSettings,
  type WidgetQualificationAction,
} from "@/lib/qualification/contracts";

export class QualificationConflictError extends Error {
  constructor() {
    super("This qualification request conflicts with an earlier request.");
    this.name = "QualificationConflictError";
  }
}

export class QualificationEmailUnavailableError extends Error {
  constructor() {
    super("Email is unavailable because the registration did not include an email address.");
    this.name = "QualificationEmailUnavailableError";
  }
}

export class QualificationDisabledError extends Error {
  constructor() {
    super("Lead qualification is disabled for this workspace.");
    this.name = "QualificationDisabledError";
  }
}

type QualificationRow = {
  enabled: boolean;
  qualification_status: "collecting" | "completed" | null;
  disclosure_version: string | null;
  intent: string | null;
  budget_band: string | null;
  timeline: string | null;
  contact_preference: string | null;
  email_available: boolean;
};

function stateFromRow(row: QualificationRow): PublicQualificationState {
  const answeredQuestions = QUALIFICATION_QUESTIONS.filter((question) => {
    if (question === "budgetBand") return row.budget_band !== null;
    if (question === "contactPreference") return row.contact_preference !== null;
    return row[question] !== null;
  });
  const completed = row.qualification_status === "completed";
  const accepted = row.disclosure_version === LEAD_QUALIFICATION_DISCLOSURE_VERSION;
  const status = completed
    ? "completed"
    : !row.enabled
      ? "disabled"
      : accepted
        ? "collecting"
        : "not_started";
  const nextStep: "disclosure" | QualificationQuestion | null =
    status === "disabled" || completed
      ? null
      : !accepted
        ? "disclosure"
        : (QUALIFICATION_QUESTIONS.find(
            (question) => !answeredQuestions.includes(question),
          ) ?? null);
  return PublicQualificationStateSchema.parse({
    qualificationVersion: LEAD_QUALIFICATION_VERSION,
    status,
    disclosure: {
      version: LEAD_QUALIFICATION_DISCLOSURE_VERSION,
      accepted,
    },
    questions: QUALIFICATION_QUESTIONS,
    answeredQuestions,
    availableContactPreferences: row.email_available
      ? ["phone", "whatsapp", "email"]
      : ["phone", "whatsapp"],
    nextStep,
  });
}

const widgetStateSql = `
  SELECT COALESCE(settings.enabled, FALSE) AS enabled,
    qualification.status AS qualification_status,
    qualification.disclosure_version,
    qualification.intent,
    qualification.budget_band,
    qualification.timeline,
    qualification.contact_preference,
    COALESCE(
      qualification.registration_has_email,
      widget.registration_has_email
    ) AS email_available
  FROM chatbot_widget_conversations widget
  JOIN chatbot_workspaces workspace ON workspace.id = widget.workspace_id
  JOIN chatbot_conversations canonical ON canonical.id = widget.canonical_conversation_id
  LEFT JOIN chatbot_lead_qualification_settings settings
    ON settings.workspace_id = widget.workspace_id
  LEFT JOIN chatbot_lead_qualifications qualification
    ON qualification.workspace_id = widget.workspace_id
   AND qualification.widget_conversation_id = widget.id
  WHERE widget.id = $1::uuid
    AND workspace.public_key = $2
    AND canonical.session_token_hash = $3
    AND canonical.status = 'active'
    AND canonical.expires_at > clock_timestamp()
  LIMIT 1
`;

export async function getWidgetQualification(input: {
  workspaceKey: string;
  widgetConversationId: string;
  sessionToken: string;
}): Promise<PublicQualificationState | null> {
  const rows = await getSqlExecutor().query(widgetStateSql, [
    input.widgetConversationId,
    input.workspaceKey,
    hashSessionToken(input.sessionToken),
  ]) as QualificationRow[];
  return rows[0] ? stateFromRow(rows[0]) : null;
}

function actionFingerprint(action: WidgetQualificationAction) {
  return createHash("sha256").update(JSON.stringify(action)).digest("hex");
}

function qualificationError(error: unknown): never | null {
  const message = error instanceof Error ? error.message : "";
  if (message.includes("qualification_session_invalid")) return null;
  if (message.includes("qualification_disabled")) throw new QualificationDisabledError();
  if (message.includes("qualification_email_unavailable")) {
    throw new QualificationEmailUnavailableError();
  }
  if (message.includes("qualification_conflict")
    || message.includes("qualification_wrong_step")
    || message.includes("qualification_completed")
    || message.includes("qualification_registration_missing")) {
    throw new QualificationConflictError();
  }
  throw error;
}

export async function applyWidgetQualificationAction(input: {
  workspaceKey: string;
  widgetConversationId: string;
  sessionToken: string;
  action: WidgetQualificationAction;
}): Promise<PublicQualificationState | null> {
  const action = WidgetQualificationActionSchema.parse(input.action);
  try {
    await getSqlExecutor().query(
      `SELECT chatbot_apply_lead_qualification(
        $1, $2::uuid, $3, $4::uuid, $5, $6, $7, $8, $9, $10,
        $11::uuid, $12::uuid, clock_timestamp()
      )`,
      [
        input.workspaceKey,
        input.widgetConversationId,
        hashSessionToken(input.sessionToken),
        action.requestId,
        actionFingerprint(action),
        action.action,
        action.action === "accept_disclosure" ? action.disclosureVersion : null,
        action.action === "answer" ? action.question : null,
        action.action === "answer" ? action.answer : null,
        action.preferredLanguage,
        randomUUID(),
        randomUUID(),
      ],
    );
  } catch (error) {
    const mapped = qualificationError(error);
    if (mapped === null) return null;
  }
  return getWidgetQualification(input);
}

export async function getQualificationSettings(
  workspaceId: string,
): Promise<QualificationSettings | null> {
  const rows = await getSqlExecutor().query(
    `SELECT COALESCE(settings.enabled, FALSE) AS enabled,
       COALESCE(settings.sales_ready_threshold, 75) AS "salesReadyThreshold"
     FROM chatbot_workspaces workspace
     LEFT JOIN chatbot_lead_qualification_settings settings
       ON settings.workspace_id = workspace.id
     WHERE workspace.id = $1::uuid
     LIMIT 1`,
    [workspaceId],
  );
  return rows[0] ? QualificationSettingsSchema.parse(rows[0]) : null;
}

export async function updateQualificationSettings(input: {
  workspaceId: string;
  actorUserId: string;
  enabled: boolean;
  salesReadyThreshold: number;
}): Promise<QualificationSettings | null> {
  const settings = QualificationSettingsInputSchema.parse({
    enabled: input.enabled,
    salesReadyThreshold: input.salesReadyThreshold,
  });
  const rows = await getSqlExecutor().query(
    `WITH access AS MATERIALIZED (
       SELECT 1
       FROM chatbot_workspace_members
       WHERE workspace_id = $1::uuid
         AND user_id = $2::uuid
         AND role IN ('owner', 'admin')
     ), updated AS (
       INSERT INTO chatbot_lead_qualification_settings
         (workspace_id, enabled, sales_ready_threshold, updated_by, updated_at)
       SELECT $1::uuid, $3, $4, $2::uuid, clock_timestamp()
       FROM access
       ON CONFLICT (workspace_id) DO UPDATE
       SET enabled = EXCLUDED.enabled,
           sales_ready_threshold = EXCLUDED.sales_ready_threshold,
           updated_by = EXCLUDED.updated_by,
           updated_at = EXCLUDED.updated_at
       RETURNING workspace_id, enabled,
         sales_ready_threshold AS "salesReadyThreshold", updated_at
     ), activity AS (
       INSERT INTO chatbot_workspace_activity
         (id, workspace_id, actor_user_id, action, resource_type,
          resource_id, details, occurred_at)
       SELECT gen_random_uuid(), workspace_id, $2::uuid,
         'lead_qualification.settings.updated', 'workspace',
         workspace_id, '{}'::jsonb, updated_at
       FROM updated
       RETURNING id
     )
     SELECT enabled, "salesReadyThreshold"
     FROM updated
     WHERE EXISTS (SELECT 1 FROM activity)`,
    [input.workspaceId, input.actorUserId, settings.enabled, settings.salesReadyThreshold],
  );
  return rows[0] ? QualificationSettingsSchema.parse(rows[0]) : null;
}

import { beforeEach, describe, expect, it, vi } from "vitest";
import { getSqlExecutor } from "@/lib/db/neon";
import {
  QualificationConflictError,
  applyWidgetQualificationAction,
  getQualificationSettings,
  getWidgetQualification,
  updateQualificationSettings,
} from "./service";

vi.mock("@/lib/db/neon", () => ({ getSqlExecutor: vi.fn() }));
vi.mock("@/lib/sessions/service", () => ({ hashSessionToken: () => "digest" }));
const query = vi.fn();

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(getSqlExecutor).mockReturnValue({ query } as never);
});

describe("qualification service", () => {
  it("returns no public answer values, score, or timestamps", async () => {
    query.mockResolvedValueOnce([{
      enabled: true,
      qualification_status: "collecting",
      disclosure_version: "aureum-lead-qualification-disclosure-2026-12-03.v1",
      intent: "investment",
      budget_band: null,
      timeline: null,
      contact_preference: null,
      email_available: false,
    }]);
    const state = await getWidgetQualification({
      workspaceKey: "workspace_key",
      widgetConversationId: "11111111-1111-4111-8111-111111111111",
      sessionToken: "token",
    });
    expect(state?.answeredQuestions).toEqual(["intent"]);
    expect(state?.nextStep).toBe("budgetBand");
    expect(state?.availableContactPreferences).toEqual(["phone", "whatsapp"]);
    expect(state).not.toHaveProperty("answers");
    expect(state).not.toHaveProperty("score");
    expect(state).not.toHaveProperty("preferredLanguage");
    expect(state).not.toHaveProperty("crmSync");
  });

  it("maps a changed replay to a conflict and never performs a follow-up read", async () => {
    query.mockRejectedValueOnce(new Error("qualification_conflict"));
    await expect(applyWidgetQualificationAction({
      workspaceKey: "workspace_key",
      widgetConversationId: "11111111-1111-4111-8111-111111111111",
      sessionToken: "token",
      action: {
        action: "answer",
        requestId: "22222222-2222-4222-8222-222222222222",
        question: "intent",
        answer: "residential",
        preferredLanguage: "en",
      },
    })).rejects.toBeInstanceOf(QualificationConflictError);
    expect(query).toHaveBeenCalledTimes(1);
  });

  it("defaults settings off and updates only through a fresh owner/admin CTE", async () => {
    query.mockResolvedValueOnce([{ enabled: false, salesReadyThreshold: 75 }]);
    expect(await getQualificationSettings(
      "11111111-1111-4111-8111-111111111111",
    )).toEqual({ enabled: false, salesReadyThreshold: 75 });

    query.mockResolvedValueOnce([{ enabled: true, salesReadyThreshold: 80 }]);
    expect(await updateQualificationSettings({
      workspaceId: "11111111-1111-4111-8111-111111111111",
      actorUserId: "22222222-2222-4222-8222-222222222222",
      enabled: true,
      salesReadyThreshold: 80,
    })).toEqual({ enabled: true, salesReadyThreshold: 80 });
    const [sql] = query.mock.calls[1];
    expect(sql).toContain("role IN ('owner', 'admin')");
    expect(sql).toContain("lead_qualification.settings.updated");
  });
});

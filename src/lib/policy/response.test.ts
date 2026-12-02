import { describe, expect, it } from "vitest";
import { retrieveKnowledge } from "@/lib/retrieval";
import {
  RESPONSE_POLICY_VERSION,
  StructuredReplySchema,
  buildStructuredReply,
  detectResponseLanguage,
} from "@/lib/policy/response";

const releaseDate = new Date("2026-11-26T12:00:00.000Z");

function replyFor(query: string, offerHumanFollowUp = true) {
  return buildStructuredReply(query, retrieveKnowledge(query, { asOf: releaseDate }), { offerHumanFollowUp });
}

describe("Goal 03 response policy", () => {
  it("detects English, Roman Urdu, and Urdu", () => {
    expect(detectResponseLanguage("What is the studio price?")).toBe("en");
    expect(detectResponseLanguage("Studio ki qeemat kya hai?")).toBe("roman-urdu");
    expect(detectResponseLanguage("اسٹوڈیو کی قیمت کیا ہے؟")).toBe("urdu");
  });

  it("turns approved retrieval into a traceable answer", () => {
    const reply = replyFor("What is the studio price?");
    expect(reply.policyVersion).toBe(RESPONSE_POLICY_VERSION);
    expect(reply.disposition).toBe("grounded_answer");
    expect(reply.factIds).toContain("fact.price.studio.starting");
    expect(reply.message.toLowerCase()).toContain("start from");
    expect(reply.followUp).toBeNull();
  });

  it("routes discounts to a human-confirmed quotation without promising one", () => {
    const reply = replyFor("Can you give me the best price and discount?");
    expect(reply.disposition).toBe("human_confirmation");
    expect(reply.restrictionId).toBe("restricted.final-quote");
    expect(reply.requiresHumanConfirmation).toBe(true);
    expect(reply.leadAction).toBe("offer_sales_follow_up");
    expect(reply.safetyFlags).toContain("final_quote_required");
  });

  it("does not invent LDA or NOC confirmation", () => {
    const reply = replyFor("Is it LDA approved and where is the NOC?");
    expect(reply.disposition).toBe("human_confirmation");
    expect(reply.conflictIds).toContain("conflict.legal.lda-noc");
    expect(reply.safetyFlags).toContain("conflicted_information");
  });

  it("answers a Roman Urdu restriction in Roman Urdu", () => {
    const reply = replyFor("Final price aur discount kya hai?");
    expect(reply.language).toBe("roman-urdu");
    expect(reply.message).toContain("sales-confirmed quotation");
  });

  it("uses one concise clarification for unknown requests", () => {
    const reply = replyFor("Tell me about the blue helicopter");
    expect(reply.disposition).toBe("clarification");
    expect(reply.safetyFlags).toEqual(["knowledge_gap"]);
    expect((reply.message.match(/\?/g) ?? []).length).toBeLessThanOrEqual(1);
  });

  it("allows the human follow-up offer to be suppressed", () => {
    expect(replyFor("Send the payment bank account", false).followUp).toBeNull();
  });

  it.each([
    ["I need to make a complaint", "route_customer_care"],
    ["I have a refund problem", "route_accounts_review"],
    ["I want to book a site visit", "offer_site_visit"],
  ])("routes the operational request: %s", (query, expectedAction) => {
    const reply = replyFor(query);
    expect(reply.disposition).toBe("human_confirmation");
    expect(reply.leadAction).toBe(expectedAction);
    expect(reply.requiresHumanConfirmation).toBe(true);
  });

  it("rejects AI filler and multiple follow-up questions", () => {
    const base = replyFor("What is the studio price?");
    const parsed = StructuredReplySchema.safeParse({
      ...base,
      message: "As an AI, I can help.",
      followUp: "What is your name? What is your budget?",
    });
    expect(parsed.success).toBe(false);
  });
});

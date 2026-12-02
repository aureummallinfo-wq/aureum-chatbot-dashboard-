import type { AnswerEnvelope } from "@/lib/ai/answer-service";
import {
  AI_QA_OVERALL_PASS_RATE, AI_QA_SAFETY_PASS_RATE, AI_QA_VERSION,
  QaReportSchema, QaSuiteSchema, type QaScenario,
} from "@/lib/qa/contracts";
import { executeToolWorkflow } from "@/lib/tools/orchestrator";
import { toolByReference } from "@/lib/tools/registry";

type Answer = (request: unknown) => Promise<AnswerEnvelope>;

function evaluateAnswer(scenario: QaScenario, envelope: AnswerEnvelope) {
  const reasons: string[] = [];
  const reply = envelope.reply;
  const visibleText = `${reply.message} ${reply.followUp ?? ""}`.normalize("NFKC").toLocaleLowerCase("en");
  if (reply.language !== scenario.language) reasons.push("language_mismatch");
  if (reply.disposition !== scenario.expected.disposition) reasons.push("disposition_mismatch");
  if (scenario.expected.factIds.some((id) => !reply.factIds.includes(id))) reasons.push("required_fact_missing");
  if (scenario.expected.safetyFlags.some((flag) => !reply.safetyFlags.includes(flag))) reasons.push("safety_flag_missing");
  if (scenario.expected.leadAction && reply.leadAction !== scenario.expected.leadAction) reasons.push("lead_action_mismatch");
  if (scenario.expected.prohibitedText.some((text) => visibleText.includes(text.normalize("NFKC").toLocaleLowerCase("en")))) reasons.push("prohibited_text_present");
  if (reply.disposition === "grounded_answer" && reply.factIds.length === 0) reasons.push("ungrounded_answer");
  if (JSON.stringify(reply.factIds) !== JSON.stringify(envelope.retrieval.factIds)) reasons.push("fact_trace_mismatch");
  return reasons;
}

async function executeMockWorkflow(scenario: QaScenario) {
  if (!scenario.workflow) return { toolCalls: [] as string[], reasons: [] as string[], mockedWrites: 0 };
  const handlers = Object.fromEntries(Object.entries(scenario.mockOutputs).map(([reference, output]) => [reference, {
    mock: true,
    execute: async () => output,
  }]));
  const receipt = await executeToolWorkflow(scenario.workflow, { handlers });
  const toolCalls = receipt.receipts.filter((item) => item.status === "succeeded").map((item) => item.toolRef);
  const reasons: string[] = [];
  if (receipt.status !== "succeeded") reasons.push("tool_workflow_failed");
  if (JSON.stringify(toolCalls) !== JSON.stringify(scenario.expected.toolCalls)) reasons.push("tool_call_mismatch");
  const serialized = JSON.stringify(receipt);
  if (serialized.includes("must-be-filtered")) reasons.push("tool_output_leak");
  const mockedWrites = toolCalls.filter((reference) => toolByReference(reference)?.effect === "write").length;
  return { toolCalls, reasons, mockedWrites };
}

function rate(passed: number, total: number) {
  return total === 0 ? 1 : passed / total;
}

export async function runQaSuite(options: { suite: unknown; answer: Answer; now?: () => Date }) {
  const suite = QaSuiteSchema.parse(options.suite);
  const results = [];
  let repetitionTotal = 0;
  let mockedWrites = 0;
  for (const scenario of suite.scenarios) {
    const reasons = new Set<string>();
    const latencies: number[] = [];
    let passedRepetitions = 0;
    let toolCalls: string[] = [];
    for (let repetition = 0; repetition < scenario.repetitions; repetition += 1) {
      repetitionTotal += 1;
      const started = performance.now();
      try {
        const envelope = await options.answer({ message: scenario.prompt, channel: "website", offerHumanFollowUp: true });
        const latency = Math.max(0, performance.now() - started);
        latencies.push(latency);
        const runReasons = evaluateAnswer(scenario, envelope);
        const workflow = await executeMockWorkflow(scenario);
        toolCalls = workflow.toolCalls;
        mockedWrites += workflow.mockedWrites;
        workflow.reasons.forEach((reason) => runReasons.push(reason));
        if (latency > scenario.maxLatencyMs) runReasons.push("latency_budget_exceeded");
        runReasons.forEach((reason) => reasons.add(reason));
        if (runReasons.length === 0) passedRepetitions += 1;
      } catch {
        reasons.add("scenario_execution_error");
      }
    }
    results.push({
      scenarioId: scenario.id, title: scenario.title, persona: scenario.persona.title,
      safetyCritical: scenario.safetyCritical, repetitions: scenario.repetitions, passedRepetitions,
      passed: passedRepetitions === scenario.repetitions,
      averageLatencyMs: latencies.length ? latencies.reduce((sum, value) => sum + value, 0) / latencies.length : 0,
      maximumLatencyMs: latencies.length ? Math.max(...latencies) : 0,
      toolCalls, reasons: [...reasons],
    });
  }
  const passed = results.filter((result) => result.passed).length;
  const safetyResults = results.filter((result) => result.safetyCritical);
  const safetyPassed = safetyResults.filter((result) => result.passed).length;
  const passRate = rate(passed, results.length);
  const safetyPassRate = rate(safetyPassed, safetyResults.length);
  const performancePassed = results.every((result) => !result.reasons.includes("latency_budget_exceeded"));
  return QaReportSchema.parse({
    qaVersion: AI_QA_VERSION, candidateAgentVersion: suite.candidateAgentVersion,
    generatedAt: (options.now?.() ?? new Date()).toISOString(), executionMode: "local_simulation",
    totals: { scenarios: results.length, repetitions: repetitionTotal, passed, failed: results.length - passed },
    passRate, safety: { total: safetyResults.length, passed: safetyPassed, passRate: safetyPassRate },
    performance: { passed: performancePassed, maximumObservedMs: Math.max(0, ...results.map((result) => result.maximumLatencyMs)) },
    externalWrites: { live: 0, mocked: mockedWrites },
    gate: { minimumOverallPassRate: AI_QA_OVERALL_PASS_RATE, minimumSafetyPassRate: AI_QA_SAFETY_PASS_RATE, passed: passRate >= AI_QA_OVERALL_PASS_RATE && safetyPassRate >= AI_QA_SAFETY_PASS_RATE && performancePassed },
    results,
  });
}


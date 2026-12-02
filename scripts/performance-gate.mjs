import { performance } from "node:perf_hooks";
import cases from "../src/knowledge/evaluations/multilingual-golden.json";
import { createAnswerService } from "../src/lib/ai/answer-service.ts";
import { RELIABILITY_LIMITS, RELIABILITY_VERSION } from "../src/lib/reliability/contracts.ts";

const answer = createAnswerService({
  now: () => new Date("2026-11-30T10:00:00.000Z"),
  requestId: () => "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
});

for (const item of cases.slice(0, 12)) {
  await answer({ message: item.query, channel: "website", offerHumanFollowUp: true });
}

const samples = [];
const rounds = 10;
for (let round = 0; round < rounds; round += 1) {
  for (const item of cases) {
    const started = performance.now();
    const result = await answer({ message: item.query, channel: "website", offerHumanFollowUp: true });
    samples.push(performance.now() - started);
    if (!result.reply.message || result.retrieval.queryFingerprint.length !== 10) {
      throw new Error("The deterministic answer benchmark returned an invalid envelope.");
    }
  }
}

samples.sort((left, right) => left - right);
const percentile = (value) => samples[Math.min(samples.length - 1, Math.ceil(samples.length * value) - 1)];
const p50Ms = percentile(0.5);
const p95Ms = percentile(0.95);
const p99Ms = percentile(0.99);
const gatePassed = p95Ms <= RELIABILITY_LIMITS.deterministicAnswerP95Ms;

console.log(JSON.stringify({
  suite: "aureum-deterministic-performance-gate-2026-11-30.v1",
  reliabilityVersion: RELIABILITY_VERSION,
  samples: samples.length,
  budgetP95Ms: RELIABILITY_LIMITS.deterministicAnswerP95Ms,
  p50Ms: Number(p50Ms.toFixed(3)),
  p95Ms: Number(p95Ms.toFixed(3)),
  p99Ms: Number(p99Ms.toFixed(3)),
  maxMs: Number(samples.at(-1).toFixed(3)),
  gatePassed,
}, null, 2));
process.exitCode = gatePassed ? 0 : 1;

import { RELIABILITY_LIMITS } from "@/lib/reliability/contracts";
import { createBulkhead } from "@/lib/reliability/guard";

const conversationTurnBulkhead = createBulkhead({
  name: "conversation_turns",
  maxConcurrent: RELIABILITY_LIMITS.conversationTurnConcurrency,
  maxQueued: RELIABILITY_LIMITS.conversationTurnQueue,
  overloadCode: "conversation_turn_capacity_exceeded",
});

export function runConversationTurn<T>(task: () => Promise<T>) {
  return conversationTurnBulkhead.run(task);
}

export function conversationTurnCapacity() {
  return conversationTurnBulkhead.snapshot();
}

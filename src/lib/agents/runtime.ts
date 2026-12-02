import { AgentEnvironmentSchema, AgentRuntimePinSchema, type AgentRuntimePin } from "@/lib/agents/contracts";
import { getAgentStore } from "@/lib/agents/neon-store";
import type { Channel } from "@/lib/platform/contract";

export class AgentDeploymentUnavailableError extends Error {
  constructor() {
    super("No published agent version is deployed for this channel and environment.");
    this.name = "AgentDeploymentUnavailableError";
  }
}

export function agentEnvironment(environment: NodeJS.ProcessEnv = process.env) {
  return AgentEnvironmentSchema.parse(environment.CHATBOT_AGENT_ENVIRONMENT?.trim() || "production");
}

export async function resolveRuntimeAgent(channel: Channel, environment: NodeJS.ProcessEnv = process.env): Promise<AgentRuntimePin> {
  const deployment = await getAgentStore(environment).resolveDeployment(agentEnvironment(environment), channel);
  if (!deployment) throw new AgentDeploymentUnavailableError();
  return AgentRuntimePinSchema.parse(deployment);
}

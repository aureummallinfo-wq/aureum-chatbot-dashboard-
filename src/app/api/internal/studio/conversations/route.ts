import { ConversationControlFilterSchema, CONVERSATION_CONTROL_VERSION } from "@/lib/conversations/contracts";
import { getConversationControlStore } from "@/lib/conversations/neon-store";
import { createConversationControlService } from "@/lib/conversations/service";
import { authenticateStudioRequest } from "@/lib/studio/auth";
import { studioErrorResponse, studioResponse } from "@/lib/studio/http";
import { getStudioStore } from "@/lib/studio/neon-store";

export const dynamic = "force-dynamic";
export const maxDuration = 10;

export async function GET(request: Request) {
  try {
    const actor = await authenticateStudioRequest(request, "conversations.read", getStudioStore());
    const url = new URL(request.url);
    const filter = ConversationControlFilterSchema.parse({
      channel: url.searchParams.get("channel") || undefined,
      status: url.searchParams.get("status") || undefined,
      limit: url.searchParams.get("limit") || undefined,
    });
    const result = await createConversationControlService({ store: getConversationControlStore() }).list(actor, filter);
    return studioResponse({ ...result, conversationControlVersion: CONVERSATION_CONTROL_VERSION });
  } catch (error) {
    return studioErrorResponse(error);
  }
}

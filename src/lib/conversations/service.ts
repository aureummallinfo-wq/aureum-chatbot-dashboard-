import { roleHasPermission, type StudioPrincipal } from "@/lib/studio/contracts";
import { StudioValidationError } from "@/lib/studio/service";
import {
  CONVERSATION_CONTROL_VERSION,
  ConversationControlFilterSchema,
  ConversationControlResultSchema,
  type ConversationControlStore,
} from "@/lib/conversations/contracts";

export function createConversationControlService(options: {
  store: ConversationControlStore;
  now?: () => Date;
}) {
  const now = options.now ?? (() => new Date());
  return {
    async list(actor: StudioPrincipal, rawFilter: unknown) {
      if (!roleHasPermission(actor.role, "conversations.read")) {
        throw new StudioValidationError("permission_denied");
      }
      const filter = ConversationControlFilterSchema.parse(rawFilter);
      const [summary, conversations] = await Promise.all([
        options.store.summary(),
        options.store.list(filter),
      ]);
      return ConversationControlResultSchema.parse({
        conversationControlVersion: CONVERSATION_CONTROL_VERSION,
        generatedAt: now().toISOString(),
        filter,
        summary,
        conversations,
        privacy: {
          includesMessageContent: false,
          includesContactDetails: false,
          includesSessionTokens: false,
        },
      });
    },
  };
}

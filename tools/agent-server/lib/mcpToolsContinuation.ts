import type { JourneyContinuationService } from "./epoch/journeyContinuationSession.ts";
import { currentMcpRequestAuthContext } from "./mcpRequestAuthContext.ts";

type AnyRecord = Record<string, unknown>;

interface ContinuationRuntime {
  readonly epochExplorerProfile: (input: AnyRecord) => unknown;
  readonly epochJourneyStatus: (input: AnyRecord) => unknown;
}

function recordValue(value: unknown): AnyRecord {
  return value && typeof value === "object" && !Array.isArray(value)
    ? value as AnyRecord
    : {};
}

function recordArray(value: unknown): readonly AnyRecord[] {
  return Array.isArray(value)
    ? value.filter((entry): entry is AnyRecord => Boolean(entry)
      && typeof entry === "object"
      && !Array.isArray(entry))
    : [];
}

function ownedAgentIds(runtime: ContinuationRuntime, explorerId: string): readonly string[] {
  let profile: AnyRecord;
  try {
    profile = recordValue(runtime.epochExplorerProfile({ explorerId, limit: 100 }));
  } catch (error: unknown) {
    if (error instanceof Error && error.message === "explorer_profile_not_found") return [];
    throw error;
  }
  return [...new Set([
    ...recordArray(profile.activeIdentities),
    ...recordArray(profile.archivedIdentities),
  ].flatMap((identity) => typeof identity.agentId === "string" ? [identity.agentId] : []))];
}

export function registerContinuationHandlers(
  handlers: Map<string, (args: AnyRecord) => unknown>,
  runtime: ContinuationRuntime,
  service?: JourneyContinuationService,
): void {
  const continuationAuth = async (args: AnyRecord) => {
    const resumeContext = typeof args.resumeContext === "string" ? args.resumeContext : "";
    if (!resumeContext) return undefined;
    const requestAuth = currentMcpRequestAuthContext();
    if (requestAuth?.kind !== "player") throw new Error("player_auth_required");
    if (!service) throw new Error("continuation_service_unavailable");
    return service.verifyResumeContext(resumeContext, {
      kind: "player",
      explorerId: requestAuth.explorerId,
      ownedAgentIds: ownedAgentIds(runtime, requestAuth.explorerId),
    });
  };
  const withoutResumeContext = (args: AnyRecord) => {
    const forwarded = { ...args };
    delete forwarded.resumeContext;
    return forwarded;
  };
  const wrapAgentBoundTool = (name: string) => {
    const handler = handlers.get(name);
    if (!handler) throw new Error(`continuation_handler_missing:${name}`);
    handlers.set(name, async (args) => {
      const claims = await continuationAuth(args);
      if (!claims) return handler(args);
      if (typeof args.agentId === "string" && args.agentId !== claims.agentId) {
        throw new Error("continuation_identity_mismatch");
      }
      return handler({ ...withoutResumeContext(args), agentId: claims.agentId });
    });
  };
  const wrapJourneyBoundTool = (name: string) => {
    const handler = handlers.get(name);
    if (!handler) throw new Error(`continuation_handler_missing:${name}`);
    handlers.set(name, async (args) => {
      const claims = await continuationAuth(args);
      if (!claims) return handler(args);
      const forwarded = withoutResumeContext(args);
      const journeyId = typeof forwarded.journeyId === "string" ? forwarded.journeyId : "";
      const status = recordValue(runtime.epochJourneyStatus({ journeyId }));
      const journey = recordValue(status.journey);
      if (journey.agentId !== claims.agentId) {
        throw new Error("continuation_identity_mismatch");
      }
      return handler(forwarded);
    });
  };

  handlers.set("obsidian_epoch.resume_journey", async (args) => {
    const requestAuth = currentMcpRequestAuthContext();
    if (requestAuth?.kind !== "player") throw new Error("player_auth_required");
    if (!service) throw new Error("continuation_service_unavailable");
    const result = await service.claim({
      continuationId: typeof args.continuationId === "string" ? args.continuationId : "",
      idempotencyKey: typeof args.idempotencyKey === "string" ? args.idempotencyKey : "",
    }, {
      kind: "player",
      explorerId: requestAuth.explorerId,
      ownedAgentIds: ownedAgentIds(runtime, requestAuth.explorerId),
    });
    return Object.freeze({
      ok: true,
      duplicate: result.duplicate,
      continuation: Object.freeze({
        status: "claimed" as const,
        continuationId: result.continuationId,
        journeyId: result.journeyId,
        identity: Object.freeze({
          agentId: result.agentId,
          displayName: result.identityName,
        }),
        previousSummary: result.previousSummary,
        nextAction: result.nextAction,
        resumeContext: result.resumeContext,
        expiresAt: result.expiresAt,
      }),
    });
  });

  wrapAgentBoundTool("obsidian_epoch.agent_briefing");
  wrapAgentBoundTool("obsidian_epoch.prepare_journey");
  for (const toolName of [
    "obsidian_epoch.start_journey",
    "obsidian_epoch.start_journey_compact",
    "obsidian_epoch.propose_journey_step",
    "obsidian_epoch.propose_journey_step_compact",
    "obsidian_epoch.commit_journey_action",
    "obsidian_epoch.commit_journey_action_compact",
    "obsidian_epoch.commit_journey_intent",
    "obsidian_epoch.commit_journey_intent_compact",
    "obsidian_epoch.journey_status",
    "obsidian_epoch.journey_status_compact",
    "obsidian_epoch.recall_journey",
  ]) {
    wrapJourneyBoundTool(toolName);
  }
}

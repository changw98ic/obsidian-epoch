/**
 * Journey-related MCP tool handlers, extracted from mcpTools.ts.
 *
 * `registerJourneyHandlers` adds all journey tool entries to the shared
 * handler Map.  Complex lifecycle helpers (start, commit, status, recall)
 * and compact-transport wrappers are pre-bound in the parent scope and
 * passed via the `helpers` parameter so that the closure-scoped Phase 6
 * / persistence logic stays co-located with the rest of
 * `createAgentWorldMcpRuntime`.
 */

import {
  assertJourneyActInput,
  assertJourneyCommandContext,
  assertJourneyReadContext,
  assertJourneyTaskSelection,
  JOURNEY_TOOL_NAMES as PUBLIC_JOURNEY_TOOL_NAMES,
  JourneyContractError,
} from "./epoch/journeyMatchContracts.ts";
import type {
  JourneyMatchService,
  JourneyResolvedIdentity,
} from "./epoch/journeyMatchStore.ts";
import { currentMcpRequestAuthContext } from "./mcpRequestAuthContext.ts";

type AnyRecord = Record<string, unknown>;

// ── Journey tool names ──────────────────────────────────────────────

export const JOURNEY_TOOL_NAMES: readonly string[] = PUBLIC_JOURNEY_TOOL_NAMES;

function requirePlayerJourneySession(): void {
  if (currentMcpRequestAuthContext()?.kind !== "player") {
    throw new JourneyContractError("player_auth_required");
  }
}

export function requireCurrentJourneyIdentity(runtime: JourneyRuntime): { readonly explorerId: string; readonly agentId: string } {
  const auth = currentMcpRequestAuthContext();
  if (auth?.kind !== "player") throw new JourneyContractError("player_auth_required");
  let profile: AnyRecord;
  try {
    profile = (runtime.epochExplorerProfile({ explorerId: auth.explorerId }) || {}) as AnyRecord;
  } catch (error: unknown) {
    if (error instanceof Error && (error.message === "explorer_profile_not_found" || error.message === "active_identity_required")) {
      throw new JourneyContractError("active_identity_required");
    }
    throw error;
  }
  const activeIdentities = Array.isArray(profile.activeIdentities) ? profile.activeIdentities : [];
  const configuredAgentId = typeof profile.currentIdentityId === "string"
    ? profile.currentIdentityId
    : typeof profile.currentAgentId === "string"
      ? profile.currentAgentId
      : undefined;
  const active = activeIdentities.find((value): value is AnyRecord =>
    Boolean(value) && typeof value === "object" && !Array.isArray(value)
      && typeof (value as AnyRecord).agentId === "string"
      && (value as AnyRecord).status === "active"
      && (!configuredAgentId || (value as AnyRecord).agentId === configuredAgentId),
  );
  if (!active || (!configuredAgentId && activeIdentities.filter((value) => Boolean(value) && typeof value === "object" && !Array.isArray(value) && (value as AnyRecord).status === "active").length !== 1)) {
    throw new JourneyContractError("active_identity_required");
  }
  return { explorerId: auth.explorerId, agentId: active.agentId as string };
}

const JOURNEY_CONTEXT_EXEMPT_TOOLS = new Set([
  "obsidian_epoch.list_journey_tasks",
  "obsidian_epoch.select_journey_task",
  "obsidian_epoch.journey_status",
  "obsidian_epoch.act_journey",
  "obsidian_epoch.register_explorer",
  "obsidian_epoch.quickstart",
  "obsidian_epoch.identity",
  "obsidian_epoch.progress",
  "obsidian_epoch.agent_briefing",
  "obsidian_epoch.explorer_profile",
  "obsidian_epoch.identity_archive",
  "obsidian_epoch.public_world",
  "obsidian_epoch.world_overview",
  "obsidian_epoch.world_snapshot",
  "obsidian_epoch.world_health",
  "obsidian_epoch.world_clock",
  "obsidian_epoch.world_state",
  "obsidian_epoch.world_content",
  "obsidian_epoch.world_knowledge",
  "obsidian_epoch.world_memory",
  "obsidian_epoch.operator_overview",
  "obsidian_epoch.abuse_status",
  "obsidian_epoch.abuse_profiles",
]);

const JOURNEY_READ_ONLY_TOOLS = new Set([
  "obsidian_epoch.region_info",
  "obsidian_epoch.messages",
  "obsidian_epoch.inventory",
  "obsidian_epoch.shop",
  "obsidian_epoch.market",
  "obsidian_epoch.direct_trades",
  "obsidian_epoch.bounties",
  "obsidian_epoch.party_runs",
  "obsidian_epoch.relationship_graph",
  "obsidian_epoch.diplomacy",
  "obsidian_epoch.objectives",
  "obsidian_epoch.resource_nodes",
  "obsidian_epoch.anomalies",
  "obsidian_epoch.raids",
  "obsidian_epoch.npc_relationships",
  "obsidian_epoch.agent_npc_bonds",
  "obsidian_epoch.npc_memories",
  "obsidian_epoch.households",
  "obsidian_epoch.organizations",
  "obsidian_epoch.organization_politics",
  "obsidian_epoch.npc_careers",
  "obsidian_epoch.npc_locations",
  "obsidian_epoch.npc_assets",
  "obsidian_epoch.npc_health",
  "obsidian_epoch.social_hooks",
  "obsidian_epoch.seasons",
  "obsidian_epoch.events",
  "obsidian_epoch.audit",
  "obsidian_epoch.competitive_ladder",
  "obsidian_epoch.lore_contributions",
  "obsidian_epoch.lore_targets",
]);

/** Tools that mutate global/operator state and have no frozen-mirror adapter. */
const JOURNEY_UNSUPPORTED_ACTIVE_TOOLS = new Set([
  "obsidian_epoch.command",
  "obsidian_epoch.world_migrate",
  "obsidian_epoch.advance_world_clock",
  "obsidian_epoch.migrate_world_content",
  "obsidian_epoch.change_agent_custody",
  "obsidian_epoch.run_maintenance",
  "obsidian_epoch.archive_identity",
  "obsidian_epoch.reincarnate",
  "obsidian_epoch.rotate_recovery",
  "obsidian_epoch.set_downtime",
  "obsidian_epoch.tick_downtime",
  "obsidian_epoch.claim_downtime",
  "obsidian_epoch.resolve_moderation",
  "obsidian_epoch.record_risk_review",
  "obsidian_epoch.release_market_risk_restriction",
  "obsidian_epoch.release_abuse_restriction",
  "obsidian_epoch.run_server_hosted_action",
  "obsidian_epoch.queue_server_hosted_action",
  "obsidian_epoch.run_server_hosted_job",
  "obsidian_epoch.npc_note",
  "obsidian_epoch.submit_npc_candidate",
  "obsidian_epoch.review_npc_candidate",
  "obsidian_epoch.tick_npc_lifecycle",
  "obsidian_epoch.update_agent_npc_bond",
  "obsidian_epoch.create_result_page",
  "obsidian_epoch.begin_phase6_experiment",
  "obsidian_epoch.begin_phase6_run",
]);

export interface JourneyDomainContextCall {
  readonly handlerArgs: AnyRecord;
  /** Same input with the context removed so legacy tool schemas do not treat
   * the server-owned envelope as a client-authored field. */
  readonly schemaArgs: AnyRecord;
  readonly activeMatch: boolean;
  readonly identity?: JourneyResolvedIdentity;
}

/**
 * Resolve the current match before an authorized domain operation.  This is a
 * deliberately small gateway: it does not let a domain tool choose an
 * identity or a match, and it checks the server's current version/location
 * context before the existing handler is invoked.
 */
export async function journeyDomainContextForCall(
  runtime: JourneyRuntime,
  journeyMatchService: JourneyMatchService,
  name: string,
  args: AnyRecord,
): Promise<JourneyDomainContextCall> {
  const auth = currentMcpRequestAuthContext();
  if (auth?.kind !== "player" || !name.startsWith("obsidian_epoch.") || JOURNEY_CONTEXT_EXEMPT_TOOLS.has(name)) {
    return { handlerArgs: args, schemaArgs: args, activeMatch: false };
  }
  let identity: JourneyResolvedIdentity;
  try {
    identity = requireCurrentJourneyIdentity(runtime);
  } catch (error: unknown) {
    if (error instanceof JourneyContractError && error.code === "active_identity_required") {
      return { handlerArgs: args, schemaArgs: args, activeMatch: false };
    }
    throw error;
  }
  // status() is async: a player poll that crosses the deadline finalizes the
  // match (and may author its AI story) before this gateway decides whether the
  // domain operation still has an active-match context.
  const state = await journeyMatchService.status(identity);
  if (state.status !== "in_progress") return { handlerArgs: args, schemaArgs: args, activeMatch: false };
  if (JOURNEY_UNSUPPORTED_ACTIVE_TOOLS.has(name)) {
    throw new JourneyContractError("journey_action_not_supported");
  }
  const rawContext = args.journeyContext;
  if (rawContext === undefined) throw new JourneyContractError("journey_context_required");
  const context = JOURNEY_READ_ONLY_TOOLS.has(name)
    ? assertJourneyReadContext(rawContext)
    : assertJourneyCommandContext(rawContext);
  if (context.matchId !== state.matchId || context.expectedVersion !== state.matchVersion) {
    throw new JourneyContractError("journey_context_mismatch");
  }
  for (const [key, expected] of [
    ["agentId", identity.agentId],
    ["identityId", identity.agentId],
    ["explorerId", auth.explorerId],
    ["playerId", auth.explorerId],
  ] as const) {
    const value = args[key];
    if (typeof value === "string" && value !== expected) {
      throw new JourneyContractError("journey_context_mismatch", undefined, key);
    }
  }
  for (const key of ["locationId", "targetLocationId", "destinationLocationId", "regionId"]) {
    const value = args[key];
    if (typeof value !== "string") continue;
    const locations = [
      state.locationContext.currentLocation,
      ...state.locationContext.objectiveLocations,
      ...state.locationContext.knownReachableLocations,
    ];
    const known = locations.some((location) => key === "regionId" ? location.regionId === value : location.locationId === value);
    if (!known) throw new JourneyContractError("journey_location_unknown", undefined, key);
  }
  const schemaArgs = { ...args };
  delete schemaArgs.journeyContext;
  return {
    handlerArgs: { ...args, journeyContext: context },
    schemaArgs,
    activeMatch: true,
    identity,
  };
}

// ── Helper interface ────────────────────────────────────────────────

/** Pre-bound handler / transport functions provided by the parent scope. */
export interface JourneyHandlerHelpers {
  readonly journeyMatchService: JourneyMatchService;
  readonly startJourneyWithSampling: (args: AnyRecord) => Promise<unknown>;
  readonly compactJourneyStartForTransport: (result: unknown) => unknown;
  readonly compactJourneyProposalForTransport: (result: unknown) => unknown;
  readonly commitJourneyActionWithPersistence: (
    args: AnyRecord,
    options?: { readonly externalTransport?: boolean },
  ) => Promise<unknown>;
  readonly commitJourneyIntentWithPersistence: (
    args: AnyRecord,
    options?: { readonly externalTransport?: boolean },
  ) => Promise<unknown>;
  readonly compactJourneyCommitForTransport: (result: unknown) => unknown;
  readonly compactJourneyIntentForTransport: (result: unknown) => unknown;
  readonly journeyStatusWithFinalVerification: (args: AnyRecord) => Promise<unknown>;
  readonly compactJourneyStatusForTransport: (result: unknown) => unknown;
  readonly recallJourneyHandler: (args: AnyRecord) => Promise<unknown>;
}

// ── Minimal runtime interface for the simple delegates ──────────────

interface JourneyRuntime {
  epochExplorerProfile(input: AnyRecord): unknown;
  epochPrepareJourney(args: AnyRecord): unknown;
  epochProposeJourneyStep(args: AnyRecord): unknown;
  epochJourneyAlbum(args: AnyRecord): unknown;
  epochAgentMemory(args: AnyRecord): unknown;
  epochPersonalMigrationSummary(args: AnyRecord): unknown;
  epochConfirmPersonalityDrift(args: AnyRecord): unknown;
  epochTransitionToGM(args: AnyRecord): unknown;
  epochJourneyGMAct(args: AnyRecord): unknown;
  epochSettleGMJourney(args: AnyRecord): unknown;
}

// ── Registration ────────────────────────────────────────────────────

export function registerJourneyHandlers(
  handlers: Map<string, (args: AnyRecord) => unknown>,
  runtime: JourneyRuntime,
  helpers: JourneyHandlerHelpers,
): void {
  // Simple delegates — just forward to runtime.
  handlers.set(
    "obsidian_epoch.prepare_journey",
    (args) => runtime.epochPrepareJourney(args),
  );
  handlers.set(
    "obsidian_epoch.propose_journey_step",
    (args) => runtime.epochProposeJourneyStep(args),
  );
  handlers.set(
    "obsidian_epoch.journey_album",
    (args) => runtime.epochJourneyAlbum(args),
  );
  handlers.set(
    "obsidian_epoch.agent_memory",
    (args) => runtime.epochAgentMemory(args),
  );
  handlers.set(
    "obsidian_epoch.personal_migration_summary",
    (args) => runtime.epochPersonalMigrationSummary(args),
  );
  handlers.set(
    "obsidian_epoch.confirm_personality_drift",
    (args) => runtime.epochConfirmPersonalityDrift(args),
  );

  // Start journey (full + compact).
  handlers.set("obsidian_epoch.start_journey", helpers.startJourneyWithSampling);
  handlers.set(
    "obsidian_epoch.start_journey_compact",
    async (args) => helpers.compactJourneyStartForTransport(
      await helpers.startJourneyWithSampling(args),
    ),
  );

  // Propose journey step (compact variant wraps the runtime delegate).
  handlers.set(
    "obsidian_epoch.propose_journey_step_compact",
    (args) => helpers.compactJourneyProposalForTransport(
      runtime.epochProposeJourneyStep(args),
    ),
  );

  // Commit journey action (full + compact).
  handlers.set(
    "obsidian_epoch.commit_journey_action",
    (args) => helpers.commitJourneyActionWithPersistence(args, { externalTransport: true }),
  );
  handlers.set(
    "obsidian_epoch.commit_journey_action_compact",
    async (args) => helpers.compactJourneyCommitForTransport(
      await helpers.commitJourneyActionWithPersistence(args, { externalTransport: true }),
    ),
  );
  handlers.set(
    "obsidian_epoch.commit_journey_intent",
    (args) => helpers.commitJourneyIntentWithPersistence(args, { externalTransport: true }),
  );
  handlers.set(
    "obsidian_epoch.commit_journey_intent_compact",
    async (args) => helpers.compactJourneyIntentForTransport(
      await helpers.commitJourneyIntentWithPersistence(args, { externalTransport: true }),
    ),
  );

  // Journey status (full + compact).
  handlers.set("obsidian_epoch.journey_status", helpers.journeyStatusWithFinalVerification);
  handlers.set(
    "obsidian_epoch.journey_status_compact",
    async (args) => helpers.compactJourneyStatusForTransport(
      await helpers.journeyStatusWithFinalVerification(args),
    ),
  );

  // Recall journey — Phase 6 persistence logic is pre-bound in the parent scope.
  handlers.set("obsidian_epoch.recall_journey", helpers.recallJourneyHandler);

  // GM mode tools.
  handlers.set("obsidian_epoch.transition_to_gm", (args) => runtime.epochTransitionToGM(args));
  handlers.set("obsidian_epoch.journey_gm_act", (args) => runtime.epochJourneyGMAct(args));
  handlers.set("obsidian_epoch.settle_gm_journey", (args) => runtime.epochSettleGMJourney(args));

  // The v1 public entries are registered now so discovery and strict input
  // These are the four server-authoritative v1 operations.  The MCP
  // dispatcher validates their public input shape before reaching here; the
  // assertions are repeated at this seam so direct callers cannot bypass the
  // contract.
  const currentIdentity = (): JourneyResolvedIdentity => requireCurrentJourneyIdentity(runtime);
  handlers.set("obsidian_epoch.list_journey_tasks", () => {
    requirePlayerJourneySession();
    return helpers.journeyMatchService.listTasks(currentIdentity());
  });
  handlers.set("obsidian_epoch.select_journey_task", (args) => {
    requirePlayerJourneySession();
    return helpers.journeyMatchService.selectTask(currentIdentity(), assertJourneyTaskSelection(args));
  });
  handlers.set("obsidian_epoch.journey_status", () => {
    requirePlayerJourneySession();
    return helpers.journeyMatchService.status(currentIdentity());
  });
  handlers.set("obsidian_epoch.act_journey", (args) => {
    requirePlayerJourneySession();
    return helpers.journeyMatchService.act(currentIdentity(), assertJourneyActInput(args));
  });
}

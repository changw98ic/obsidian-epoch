import { createAgentHttpServer, disposeAgentHttpServerTransport } from "./lib/httpServer.ts";
import { epochMaintenanceConfigFromEnv, startEpochMaintenanceScheduler } from "./lib/maintenance.ts";
import { createAgentWorldRuntime } from "./lib/mcpRuntimeCore.ts";
import { ServerQuestAi, buildProviderChain, buildAiReplenishStrategy } from "./lib/epoch/serverQuestAi.ts";
import { createModelAdapterFromEnv } from "./lib/modelAdapter.ts";
import { createAgentPersistenceFromEnv } from "./lib/persistenceConfig.ts";
import { productionAgentServerConfigFromEnv } from "./lib/productionConfig.ts";
import { PlayerMcpAccessTokenStore } from "./lib/playerMcpAccessTokenStore.ts";
import { createEpochMutationCoordinator, createEpochPersistenceGuard } from "./lib/epochPersistence.ts";
import { maxJsonBodyBytesFromEnv } from "./lib/http/request.ts";
import { createWorldMemoryRuntime, worldMemoryRuntimeConfigFromEnv } from "./lib/worldMemoryRuntime.ts";
import { loadDefaultWorldContentRegistry } from "./lib/epoch/worldContentRegistry.ts";
import type { CausalAtomicCommitContext } from "./lib/epoch/causalIdempotencyRules.ts";
import type { CausalWorldEventV1 } from "./lib/epoch/causalContracts.ts";
import type { EpochEvent } from "./lib/epoch/events.ts";

const port = Number(process.env.AGENT_SERVER_PORT || 8787);
const host = process.env.AGENT_SERVER_HOST || "127.0.0.1";
const maxBodyBytes = maxJsonBodyBytesFromEnv(process.env.AGENT_SERVER_MAX_BODY_BYTES);
const DEFAULT_SHUTDOWN_TIMEOUT_MS = 10_000;
const MIN_SHUTDOWN_TIMEOUT_MS = 1_000;
const MAX_SHUTDOWN_TIMEOUT_MS = 120_000;

function shutdownTimeoutMsFromEnv(value: string | undefined) {
  const parsed = Number(value);
  if (!Number.isSafeInteger(parsed) || parsed <= 0) return DEFAULT_SHUTDOWN_TIMEOUT_MS;
  return Math.max(MIN_SHUTDOWN_TIMEOUT_MS, Math.min(parsed, MAX_SHUTDOWN_TIMEOUT_MS));
}

async function main() {
  const startupStartedAt = Date.now();
  const reportStartupStage = (stage: string) => {
    console.log(`agent-server startup stage=${stage} elapsedMs=${Date.now() - startupStartedAt}`);
  };
  const startupConfig = productionAgentServerConfigFromEnv(process.env);
  reportStartupStage("config_ready");
  const resolvedRuntimeEnv = {
    ...process.env,
    ...(startupConfig.operatorKey ? { AGENT_SERVER_OPERATOR_KEY: startupConfig.operatorKey } : {}),
  };
  let persistence: Awaited<ReturnType<typeof createAgentPersistenceFromEnv>> | undefined;
  try {
    persistence = await createAgentPersistenceFromEnv(process.env);
    reportStartupStage("persistence_ready");
    const playerMcpAccessTokens = startupConfig.mcpPlayerTokenJsonlPath
      ? await PlayerMcpAccessTokenStore.open({ jsonlPath: startupConfig.mcpPlayerTokenJsonlPath })
      : undefined;
    reportStartupStage("player_mcp_ready");
  // PR10: Non-blocking server AI warmup (does not block startup)
  const serverQuestAi = new ServerQuestAi({ providers: buildProviderChain() });
  let serverModelAdapter: ReturnType<typeof createModelAdapterFromEnv>;
  try {
    serverModelAdapter = createModelAdapterFromEnv(process.env);
  } catch (error: unknown) {
    serverModelAdapter = undefined;
    console.error(`[server-model] configuration unavailable; intent/narrative model calls will use server fallback: ${error instanceof Error ? error.message : String(error)}`);
  }
  serverQuestAi.startWarmup();
  serverQuestAi.awaitWarmup().then((state) => {
    console.log(`[PR10] ServerQuestAi warmup complete: state=${state}`);
  }).catch((err: unknown) => {
    console.error(`[PR10] ServerQuestAi warmup failed: ${err instanceof Error ? err.message : String(err)}`);
  });
  const aiReplenishStrategy = buildAiReplenishStrategy(serverQuestAi, {
    onError: (err: unknown) => {
      console.error(`[PR10] AI replenish error: ${err instanceof Error ? err.message : String(err)}`);
    },
  });
  const runtime = createAgentWorldRuntime({
    ...persistence.loadedOptions,
    infiniteWorld: {
      ...((persistence.loadedOptions as { infiniteWorld?: Record<string, unknown> }).infiniteWorld || {}),
      worldId: process.env.OBSIDIAN_EPOCH_WORLD_ID || process.env.AGENT_WORLD_ID || "obsidian_epoch_world_default",
      idempotencyStore: persistence.causalIdempotencyStore,
      atomicCommit: ({ atomic, epochEvents }: {
        readonly atomic?: CausalAtomicCommitContext;
        readonly event: CausalWorldEventV1;
        readonly epochEvents: readonly EpochEvent[];
      }) => {
        if (atomic?.appendJsonl) {
          atomic.appendJsonl("epoch-events.jsonl", { type: "epoch_event_batch", events: epochEvents });
          return;
        }
        return persistence!.persistEpochEventBatch(epochEvents);
      },
    },
    epoch: {
      ...((persistence.loadedOptions as { epoch?: Record<string, unknown> }).epoch || {}),
      attestedRunners: startupConfig.attestedRunners,
      operatorKey: startupConfig.operatorKey,
      registrationSecret: startupConfig.registrationSecret,
      phase6RunAssemblyRepository: persistence.receiptRepository,
      phase6JourneyContextStore: persistence.phase6JourneyContextStore,
      phase6ExperimentStore: persistence.phase6ExperimentStore,
      phase6CommittedResultStore: persistence.phase6CommittedResultStore,
      phase6RagTraceStore: persistence.phase6RagTraceStore,
      ...(serverModelAdapter ? { modelAdapter: serverModelAdapter } : {}),
    },
    journey: {
      ...((persistence.loadedOptions as { journey?: Record<string, unknown> }).journey || {}),
      replenishStrategy: aiReplenishStrategy,
    },
  });
  reportStartupStage("runtime_ready");
  // Journey mirror windows need materialized world history (worldMinute >= 45).
  // A fresh world starts below that, deadlocking the first journey, so bootstrap
  // enough history at startup. Uses the configured operator key when present;
  // otherwise the runtime treats an unconfigured operator as permissive. Best-effort:
  // a failure must not block server startup.
  try {
    const runtimeWithClock = runtime as {
      epochWorldClock(input: Record<string, unknown>): { readonly worldMinute?: number; readonly persistedWorldMinute?: number; readonly time?: { readonly minute?: number } };
      epochAdvanceWorldClockInternal(input: Record<string, unknown>): Promise<{ readonly events?: readonly EpochEvent[] }> | { readonly events?: readonly EpochEvent[] };
    };
    for (let i = 0; i < 12; i += 1) {
      const clock = runtimeWithClock.epochWorldClock({});
      const persisted = Number(clock.persistedWorldMinute ?? 0);
      if (Number.isFinite(persisted) && persisted >= 45) break;
      const advanced = await runtimeWithClock.epochAdvanceWorldClockInternal({
        idempotencyKey: `server-bootstrap-world-${i}`,
        reason: "server_startup_materialization",
        elapsedWorldMinutes: Math.max(1, 45 - persisted),
      });
      const advanceEvents = advanced.events ?? [];
      if (advanceEvents.length > 0) persistence.persistEpochEventBatch(advanceEvents);
    }
  } catch (bootstrapError) {
    console.error(`agent-server world history bootstrap skipped: ${bootstrapError instanceof Error ? bootstrapError.message : String(bootstrapError)}`);
  }
  const worldContentRegistry = loadDefaultWorldContentRegistry();
  reportStartupStage("content_ready");
  const worldMemory = persistence.sqlitePath
    ? createWorldMemoryRuntime(
        worldMemoryRuntimeConfigFromEnv(persistence.sqlitePath, process.env),
        { worldContentRegistry },
      )
    : undefined;
  reportStartupStage("world_memory_ready");
  const shutdownTimeoutMs = shutdownTimeoutMsFromEnv(process.env.AGENT_SERVER_SHUTDOWN_TIMEOUT_MS);
  let maintenance: ReturnType<typeof startEpochMaintenanceScheduler> | undefined;
  let server: ReturnType<typeof createAgentHttpServer> | undefined;
  let shutdownStarted = false;
  const closePersistence = () => persistence?.dispose();

  const shutdown = (reason: NodeJS.Signals | "PERSISTENCE_FAILURE", exitCode = 0) => {
    if (exitCode !== 0) process.exitCode = exitCode;
    maintenance?.stop();
    worldMemory?.stop();
    if (!server || shutdownStarted) {
      closePersistence();
      return;
    }
    shutdownStarted = true;
    const activeServer = server;
    console.log(`agent-server received ${reason}; draining connections for up to ${shutdownTimeoutMs}ms`);
    disposeAgentHttpServerTransport(activeServer);

    const forceExitTimer = setTimeout(() => {
      console.error(`agent-server graceful shutdown timed out after ${shutdownTimeoutMs}ms`);
      activeServer.closeAllConnections();
      process.exit(1);
    }, shutdownTimeoutMs);
    forceExitTimer.unref();
    const closeIdleConnectionsTimer = setInterval(() => activeServer.closeIdleConnections(), 100);
    closeIdleConnectionsTimer.unref();

    activeServer.close((error) => {
      void (async () => {
        if (error) throw error;
        await maintenance?.drain();
        await worldMemory?.drain();
        await mutationCoordinator.drain();
        console.log(`agent-server stopped after ${reason}`);
      })().catch((shutdownError: unknown) => {
        const message = shutdownError instanceof Error ? shutdownError.message : String(shutdownError);
        console.error(`agent-server shutdown failed after ${reason}: ${message}`);
        process.exitCode = 1;
      }).finally(() => {
        closePersistence();
        clearTimeout(forceExitTimer);
        clearInterval(closeIdleConnectionsTimer);
      });
    });
    activeServer.closeIdleConnections();
  };

  const persistenceGuard = createEpochPersistenceGuard((error) => {
    console.error(`agent-server fatal persistence failure: ${error.persistenceError}`);
    shutdown("PERSISTENCE_FAILURE", 1);
  });
  const mutationCoordinator = createEpochMutationCoordinator();

  maintenance = startEpochMaintenanceScheduler({
    runtime,
    persistJsonl: persistence.persistJsonl,
    persistEpochEventBatch: persistence.persistEpochEventBatch,
    persistenceGuard,
    mutationCoordinator,
    config: epochMaintenanceConfigFromEnv(resolvedRuntimeEnv),
    onError: (error) => {
      const message = error instanceof Error ? error.message : String(error);
      console.error(`epoch maintenance failed: ${message}`);
    },
  });
  reportStartupStage("maintenance_ready");
  server = createAgentHttpServer({
    runtime,
    allowedOrigins: startupConfig.allowedOrigins,
    canonicalPublicServerBase: startupConfig.publicServerBase,
    consoleAssetBaseUrl: startupConfig.consoleAssetBaseUrl,
    mcpBearerToken: startupConfig.mcpBearerToken,
    playerMcpAccessTokens,
    playerMcpTokenTtlMs: startupConfig.mcpPlayerTokenTtlMs,
    publicRegistrationProtection: startupConfig.publicRegistrationProtection,
    publicReleaseEvidenceStore: persistence.publicReleaseEvidenceStore,
    maxBodyBytes,
    persistJsonl: persistence.persistJsonl,
    persistEpochEventBatch: persistence.persistEpochEventBatch,
    persistenceGuard,
    mutationCoordinator,
    health: {
      store: {
        kind: persistence.storeKind,
        sqlitePath: persistence.sqlitePath,
      },
      maintenance,
      worldMemory,
      recovery: persistence.recoveryManifest,
      serverAi: {
        getState: () => serverQuestAi.getState(),
      },
    },
    worldMemorySearch: worldMemory?.search,
    worldKnowledgeSearch: worldMemory?.searchKnowledge,
    ...(serverModelAdapter ? { modelAdapter: serverModelAdapter } : {}),
  });
  reportStartupStage("http_ready");
  if (persistenceGuard.failed) {
    worldMemory?.stop();
    maintenance.stop();
    closePersistence();
    return;
  }
  worldMemory?.start();

  const onSigterm = () => shutdown("SIGTERM");
  const onSigint = () => shutdown("SIGINT");
  process.once("SIGTERM", onSigterm);
  process.once("SIGINT", onSigint);
  server.on("close", () => {
    maintenance.stop();
    worldMemory?.stop();
    if (!shutdownStarted) closePersistence();
    process.off("SIGTERM", onSigterm);
    process.off("SIGINT", onSigint);
  });

  server.listen(port, host, () => {
    console.log(`agent-server listening on http://${host}:${port}`);
    if (maintenance.enabled) console.log("epoch maintenance scheduler enabled");
  });
  } catch (error) {
    persistence?.dispose();
    throw error;
  }
}

main().catch((error: unknown) => {
  const message = error instanceof Error ? error.message : String(error);
  console.error(`agent-server failed: ${message}`);
  if (process.env.AGENT_SERVER_STARTUP_DEBUG === "1" && error instanceof Error && error.stack) {
    console.error(error.stack);
  }
  process.exitCode = 1;
});

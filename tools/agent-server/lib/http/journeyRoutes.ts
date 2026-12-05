import type { AgentWorldMcpRuntime } from "../mcpTools.ts";
import { runWithMcpRequestAuthContext } from "../mcpRequestAuthContext.ts";
import { JourneyContractError } from "../epoch/journeyMatchContracts.ts";
import { renderJourneyResultHtml } from "../epoch/journeyResultHtml.ts";
import {
  authenticatePlayerBearerRequest,
} from "./playerBearerPrincipal.ts";
import type { EpochHttpRouteContext } from "./httpRouteTypes.ts";

type JourneyRouteContext = EpochHttpRouteContext & {
  readonly mcpRuntime: AgentWorldMcpRuntime;
  readonly playerMcpAccessTokens?: Parameters<typeof authenticatePlayerBearerRequest>[1];
};

function decodedResultId(pathname: string): string {
  return decodeURIComponent(pathname.slice("/epoch/journey/result/".length));
}

function toolPayload(value: unknown): unknown {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new JourneyContractError("journey_action_not_supported");
  }
  const content = (value as { readonly content?: unknown }).content;
  if (!Array.isArray(content) || !content[0] || typeof content[0] !== "object" || Array.isArray(content[0])) {
    throw new JourneyContractError("journey_action_not_supported");
  }
  const text = (content[0] as { readonly text?: unknown }).text;
  if (typeof text !== "string") throw new JourneyContractError("journey_action_not_supported");
  try {
    return JSON.parse(text) as unknown;
  } catch {
    throw new JourneyContractError("journey_action_not_supported");
  }
}

function requirePlayer(context: JourneyRouteContext) {
  const authentication = authenticatePlayerBearerRequest(context.request, context.playerMcpAccessTokens);
  if (authentication.status !== "authenticated") throw new JourneyContractError("player_auth_required");
  return authentication.principal;
}

async function callPlayerTool(
  context: JourneyRouteContext,
  name: "obsidian_epoch.list_journey_tasks" | "obsidian_epoch.select_journey_task" | "obsidian_epoch.journey_status" | "obsidian_epoch.act_journey",
  args: Record<string, unknown>,
) {
  const principal = requirePlayer(context);
  const result = await runWithMcpRequestAuthContext(
    { kind: "player", explorerId: principal.explorerId, tokenId: principal.tokenId },
    () => context.mcpRuntime.callTool(name, args),
  );
  return toolPayload(result);
}

export async function handleEpochJourneyRoutes(context: JourneyRouteContext): Promise<boolean> {
  const { allowedOrigins, method, pathname, request, response } = context;

  if (method === "GET" && pathname === "/api/epoch/journey/tasks") {
    context.sendJson(request, response, 200, await callPlayerTool(context, "obsidian_epoch.list_journey_tasks", {}), allowedOrigins);
    return true;
  }

  if (method === "POST" && pathname === "/api/epoch/journey/tasks/select") {
    context.sendJson(request, response, 200, await callPlayerTool(context, "obsidian_epoch.select_journey_task", await context.readJsonBody(request, context.maxBodyBytes)), allowedOrigins);
    return true;
  }

  if (method === "GET" && pathname === "/api/epoch/journey/status") {
    context.sendJson(request, response, 200, await callPlayerTool(context, "obsidian_epoch.journey_status", {}), allowedOrigins);
    return true;
  }

  if (method === "POST" && pathname === "/api/epoch/journey/act") {
    context.sendJson(request, response, 200, await callPlayerTool(context, "obsidian_epoch.act_journey", await context.readJsonBody(request, context.maxBodyBytes)), allowedOrigins);
    return true;
  }

  if (method === "GET" && pathname.startsWith("/epoch/journey/result/")) {
    const accept = Array.isArray(request.headers.accept) ? request.headers.accept.join(",") : request.headers.accept || "";
    let result;
    try {
      result = context.mcpRuntime.journeyMatchService?.readPublicResult(decodedResultId(pathname));
    } catch (error: unknown) {
      if (!(error instanceof JourneyContractError) || error.code !== "public_result_not_found") throw error;
    }
    if (!result) {
      if (accept.includes("application/json")) context.sendJson(request, response, 404, { error: "public_result_not_found" }, allowedOrigins);
      else context.sendHtml(request, response, 404, "<!doctype html><meta charset=\"utf-8\"><title>Not found</title><p>Not found</p>", allowedOrigins);
      return true;
    }
    if (accept.includes("application/json")) {
      context.sendJson(request, response, 200, result, allowedOrigins);
    } else {
      const view = new URL(request.url || "/", "http://127.0.0.1").searchParams.get("view") === "audit"
        ? "audit"
        : "player";
      context.sendHtml(request, response, 200, renderJourneyResultHtml(result, view), allowedOrigins);
    }
    return true;
  }

  return false;
}

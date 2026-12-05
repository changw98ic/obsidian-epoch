/**
 * MCP prompt templates for the obsidian-epoch-agent-world server.
 * Exposes structured guidance via `prompts/list` and `prompts/get`.
 */

type JsonRecord = Record<string, unknown>;

export interface McpPromptMessage {
  readonly role: "user" | "assistant";
  readonly content: { readonly type: "text"; readonly text: string };
}

export interface McpPromptDefinition {
  readonly name: string;
  readonly description: string;
  readonly arguments?: readonly McpPromptArgument[];
}

export interface McpPromptArgument {
  readonly name: string;
  readonly description: string;
  readonly required?: boolean;
}

export interface McpPromptResult {
  readonly description: string;
  readonly messages: readonly McpPromptMessage[];
}

const QUICKSTART_PROMPT: McpPromptDefinition = {
  name: "quickstart",
  description: "Current player-token Journey flow for starting or continuing Obsidian Epoch through MCP.",
};

const PROMPT_REGISTRY: readonly McpPromptDefinition[] = [
  QUICKSTART_PROMPT,
];

function userMessage(text: string): McpPromptMessage {
  return { role: "user", content: { type: "text", text } };
}

const QUICKSTART_BODY = `Use the connected Obsidian Epoch MCP server to start or continue the player's current Journey. The server is the authority for identity, actions, outcomes, rewards, and world changes.

## Credential boundary
- The published stdio proxy manages the player bearer token and adopts the credential issued during first registration.
- Never ask the player to paste, display, save, or pass authentication material in model-visible text or tool arguments.
- Use only public gameplay fields and values returned by the server.

## Start or restore the identity
1. Call obsidian_epoch.quickstart once to read the current server policy and host guidance.
2. Inspect the available tools. If obsidian_epoch.agent_briefing is unavailable and only bootstrap tools are visible, call obsidian_epoch.register_explorer with a fresh idempotencyKey. Keep the returned explorerId and agentId; the proxy switches to the issued player session without exposing its credential.
3. Refresh the tool list after registration, then call obsidian_epoch.agent_briefing with the active agentId. If a Journey is already open, continue it instead of preparing a duplicate. If a returned Journey is waiting, present its server-authored story and verification page before starting another one.

## Start a new Journey
1. Call obsidian_epoch.prepare_journey with the active agentId, the user's destination, an explicit taskType, a concise mandate, a preset, and a fresh idempotencyKey.
2. Call obsidian_epoch.start_journey_compact with the returned journeyId, exact current expectedVersion, and a fresh idempotencyKey. Pass only optional modes that the current tool schema and user request require.

## Play loop
1. Call obsidian_epoch.journey_status_compact with journeyId to read the current status and version.
2. If the Journey is still active, call obsidian_epoch.propose_journey_step_compact with journeyId, the latest expectedVersion, and a fresh idempotencyKey.
3. Choose from the server-issued scene in the identity's interests. Call obsidian_epoch.commit_journey_intent_compact with the exact journeyId, sceneId, episodeId, expectedVersion, a concise natural-language intentText, and a fresh idempotencyKey.
4. Read obsidian_epoch.journey_status_compact again. Repeat until status is settled. On a version conflict, refresh status and use the new server version; never reuse a stale proposal.
5. Present the complete server-authored storyReport.narrative and finalVerification.page.urlPath. Do not reconstruct a grade, reward, or world effect from local prose.

## Operating rules
- Make one tool call at a time and wait for its result.
- Use a new idempotencyKey for each new mutation; reuse the same key only when retrying the exact same request after a transport failure.
- Keep server-issued identifiers, versions, bindings, and signatures unchanged.
- Never invent completion, rewards, identity facts, or world changes.`;

function resolvePrompt(name: string): McpPromptResult {
  switch (name) {
    case "quickstart":
      return {
        description: QUICKSTART_PROMPT.description,
        messages: [userMessage(QUICKSTART_BODY)],
      };
    default:
      throw new Error(`prompt_not_found:${name}`);
  }
}

export function listMcpPrompts(): readonly JsonRecord[] {
  return PROMPT_REGISTRY.map((prompt) => ({
    name: prompt.name,
    description: prompt.description,
    ...(prompt.arguments ? { arguments: prompt.arguments } : {}),
  }));
}

export function getMcpPrompt(name: string): McpPromptResult {
  return resolvePrompt(name);
}

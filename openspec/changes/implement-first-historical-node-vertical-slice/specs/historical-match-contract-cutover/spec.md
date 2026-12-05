## ADDED Requirements

### Requirement: One shared schema defines every historical-match surface
The server SHALL define one versioned schema package for task offers, match start, active match, action intent, action resolution, tactical state, auto-combat state, settlement progress, and fixed result. HTTP handlers, MCP tools, React types, server validation, tests, and packaged skill documentation MUST import or generate from that same package and MUST NOT maintain hand-copied variants.

#### Scenario: A response field changes during development
- **WHEN** a required active-match field is renamed or removed in the shared schema
- **THEN** server, MCP, UI, and contract tests fail until all callers use the single new name
- **THEN** no alias for the old application field is accepted

### Requirement: Public historical-match operations are fixed and minimal
The first slice SHALL expose exactly these player gameplay operations: `obsidian_epoch.historical_tasks`, `obsidian_epoch.start_historical_match`, `obsidian_epoch.historical_match_status`, `obsidian_epoch.act_historical_match`, and `obsidian_epoch.historical_match_result`. HTTP SHALL expose equivalent routes under `/api/epoch/historical-nodes` and `/api/epoch/historical-matches`. `CONCLUDE_MATCH` SHALL be a typed intent submitted through the existing act operation and MUST NOT create a sixth settle, finish, continuation, or resume method. Server scheduling MAY call the internal `MatchCore.tick`, but no player operation MAY choose elapsed real time, force a tick count, advance shared world time, or submit a result directly.

#### Scenario: Player reads status during auto combat
- **WHEN** the player calls historical-match status while the server scheduler owns an active ordinary battle
- **THEN** the response reports committed progress and next server state without creating a tick or changing time

#### Scenario: Client submits its own result
- **WHEN** a client attempts to call an unregistered settle, grade, reward, canon, or world-change method
- **THEN** the server returns method not found or explicit invalid operation
- **THEN** no authoritative event is appended

#### Scenario: Client concludes through the action operation
- **WHEN** a ready mission submits a typed `CONCLUDE_MATCH` through `obsidian_epoch.act_historical_match`
- **THEN** the request uses the same authentication, expected-version, idempotency, intent, and fact contracts as every other action
- **THEN** no separate continuation or direct-result endpoint is invoked

### Requirement: Authentication selects the acting identity server-side
Every private historical-match request SHALL resolve account, player/Agent, and current life identity from authenticated server context. The client MUST NOT choose an arbitrary `agentId`, `explorerId`, `lifeIdentityId`, beneficiary, NPC identity, or asset owner. Start and action authorization SHALL verify that the resolved identity owns the task offer, active match, admitted assets, and expected life version.

#### Scenario: Caller supplies another identity ID
- **WHEN** a request body attempts to override the authenticated current identity
- **THEN** strict schema validation rejects the unknown or forbidden field
- **THEN** the other identity and its matches remain unchanged

### Requirement: All writes use operation identity and expected version
Start and action requests SHALL require a client-generated operation-scoped idempotency key and the server-issued expected version. The server SHALL bind the key to authenticated actor, command type, match or offer aggregate, normalized input hash, and result event IDs. Reuse with different input or scope MUST fail with a stable conflict error; a technical retry with identical input SHALL return the original response.

#### Scenario: Same key is reused for another action
- **WHEN** an already accepted action key is submitted with different text, target, item, or match
- **THEN** the server rejects the request as an idempotency conflict
- **THEN** neither action is rerolled or duplicated

### Requirement: Error responses explain concrete non-mutating outcomes
The new contract SHALL use stable structured errors for at least: node not found, node sealed, node version stale, offer not found, offer not owned, selected task absent, entry power exceeded, entry state invalid, match version conflict, action illegal, insufficient time/resource, combat locked, mission not concludable, withdrawal unavailable, match settling, match ended, and result not found. `MISSION_NOT_CONCLUDABLE` SHALL identify either `IN_PROGRESS` readiness or an unsafe runtime state without converting the request into paid withdrawal. Every error SHALL declare whether any event committed; errors defined as non-mutating MUST leave all versions and balances unchanged.

#### Scenario: Entry power exceeds the node limit
- **WHEN** start fails with `ENTRY_POWER_EXCEEDED`
- **THEN** the response contains current power, maximum power, and the still-valid task-offer reference
- **THEN** it does not claim a match or slice was created

### Requirement: One-time migration preserves only facts valid under the new model
Before cutover, a one-time migration SHALL map current accounts, active life identities, source-backed knowledge, ordinary owned assets, equipment identity, balances, and world content references into the new canonical models when their source can be proven. Old Journey task progress, option state, GM branches, continuation tokens, real deadlines, old grades, generated stories, and mirror world-change claims MUST NOT become authoritative new facts. Every skipped or rejected record SHALL appear in a migration audit report with a reason.

#### Scenario: Old Journey result has prose but no source facts
- **WHEN** migration encounters a story that claims an NPC death without an authoritative source event
- **THEN** the death and prose are not imported into the new world, character, or match state
- **THEN** the audit report records the rejected legacy result and reason

### Requirement: Active old matches do not survive cutover as playable matches
The migration SHALL not transform an in-progress old Journey into an active new historical match because it lacks the required three-task offer, world slice, character slice, FactLedger, ruleset, and deterministic seeds. Before the maintenance window, operators SHALL either finish and settle an old match under the old deployment or close it as non-authoritative development data. After cutover, only newly created historical matches MAY be actionable.

#### Scenario: Old in-progress Journey row remains in backup
- **WHEN** the new server starts after migration
- **THEN** that row is not returned by new status or action operations
- **THEN** it cannot be resumed through an adapter, alias, hidden route, or feature flag

### Requirement: Cutover changes server, MCP, UI, scheduler, and data together
The release SHALL stop old writes, take a complete backup, run and verify the one-time migration, and then switch the database schema, server routes, MCP registry, packaged skill, React client, result pages, and scheduler in one maintenance operation. New public writes MUST remain disabled until every surface passes startup contract checks. The release MUST NOT run old and new Journey writers concurrently or mirror writes between them.

#### Scenario: MCP package still advertises an old method
- **WHEN** pre-cutover validation finds a removed Journey, GM, recall, resume, or continuation operation in the packaged tool registry
- **THEN** the new write surface remains disabled and cutover fails before player traffic is accepted

### Requirement: Old Journey application contracts are removed after cutover
After successful cutover, executable code, MCP tools, HTTP routes, React calls, package documentation, runtime prompts, tests, and source policy SHALL contain no supported old application path for one-to-six task offers, option turns, client-authored outcomes, GM branching, continuation, recall, resume, real-deadline settlement, immutable history, old result ordering, or duplicate combat settlement. A direct call to an old method SHALL fail rather than translate to the new contract.

#### Scenario: Legacy continuation endpoint is called
- **WHEN** a client requests a removed continuation or resume endpoint after cutover
- **THEN** the server returns `404`, method not found, or the new contract's explicit unsupported-operation error
- **THEN** it does not read old match state or create a new match

### Requirement: Old source files are deleted once their new owners pass acceptance
Existing `journey*`, `raid*`, `retaliation*`, `exploration*`, and legacy inventory paths MAY remain only while explicitly listed as migration inputs. Once a new capability has passed its contract and end-to-end tests, the corresponding old write rules, reducers, routes, adapters, and tests SHALL be removed rather than left dormant. Shared infrastructure such as HTTP transport, SQLite access, event storage, model providers, authentication, and generic UI primitives MAY be retained only after they depend on the new schema rather than old product objects.

#### Scenario: New ordinary combat passes but old raid settlement remains callable
- **WHEN** repository scanning finds an externally reachable old raid or retaliation combat write after the new combat path is accepted
- **THEN** cutover acceptance fails until the old path is removed

### Requirement: Runtime health reports each new settlement stage
Operational status SHALL expose counts and oldest age for active matches, due auto-combat ticks, matches in settlement, missing personal receipts, missing inflow records, canon pending, canon pending repair, missing canon-effect receipts, and story pending. It SHALL expose operation IDs and aggregate IDs for authorized diagnostics without leaking player secrets or random key material. A stuck later stage MUST be recoverable without replaying an earlier completed stage.

#### Scenario: Canon arbitration queue stops
- **WHEN** personal settlements continue committing but canon decisions stop
- **THEN** health reports the growing canon-pending count and oldest age
- **THEN** resuming the queue processes existing candidate IDs without issuing rewards again

### Requirement: Cutover acceptance uses real end-to-end sessions
The release SHALL not be considered accepted until a fresh authenticated identity completes: Greyport task offer; one selected task; at least one narrative action; one server-driven ordinary combat; one tactical action sequence; mission readiness without automatic terminal; continued play; accepted explicit conclusion or declared decisive-node terminal; personal settlement; external inflow; canon arbitration; and a story-first result. Separate fixtures SHALL also prove unresolved conclusion rejection, active withdrawal, death, timeout, equal-grade rejection, model fallback, restart recovery, Greyport S permanent world cost, and old-method rejection. Each run SHALL verify authoritative events and balances in addition to the UI response.

#### Scenario: Happy-path UI appears correct but inflow is missing
- **WHEN** the result page renders while the required external-inflow record is absent
- **THEN** acceptance fails and the result reports the actual pending stage
- **THEN** visual output alone cannot mark the release complete

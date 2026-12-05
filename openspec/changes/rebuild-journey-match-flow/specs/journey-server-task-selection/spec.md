## ADDED Requirements

### Requirement: The authenticated human is the player and the server resolves the identity
The system SHALL treat the player-token owner as the human player who directs an Agent through natural language. Every Journey operation SHALL resolve the player's one current server-issued identity from authenticated session state and MUST NOT accept a client-authored player ID, identity ID, identity ownership claim, origin, or destination as a substitute.

#### Scenario: Current identity is resolved
- **WHEN** a valid player-token session requests Journey tasks
- **THEN** the server resolves the same persisted current identity used by the rest of that player's game session
- **THEN** the request cannot select another identity through Journey input

#### Scenario: Authentication or current identity is missing
- **WHEN** the request has no valid player authentication or the player has no current playable identity
- **THEN** the server returns player_auth_required or active_identity_required as applicable
- **THEN** no task, match, or identity state changes

### Requirement: Only the server authors Journey tasks
The system SHALL expose obsidian_epoch.list_journey_tasks as the Journey task-discovery operation. Every task SHALL be derived from server-owned world state and task catalogs. Its public projection SHALL contain taskOfferId, title, whatToDo, successCondition, whyItMatters, startLocation, objectiveLocations, historicalSetting, difficulty, timeLimitGameDays, realTimeLimitSeconds, rewardPreview, expiresAt, and marketSnapshotVersion.

#### Scenario: Player receives available tasks
- **WHEN** an eligible player lists Journey tasks and at least one valid offer exists
- **THEN** the server returns between one and six concrete tasks ordered by server priority, expiry, and stable ID
- **THEN** every task explains the exact objective, success evidence, server-provided start and objective locations, historical setting, time limit, importance, and expected reward in ordinary language

#### Scenario: Fewer than three valid tasks exist
- **WHEN** only one or two valid tasks remain after bounded server replenishment
- **THEN** the server returns those valid tasks
- **THEN** it does not invent filler tasks or ask the player to write a task

#### Scenario: No valid task exists
- **WHEN** neither the current server market nor deterministic catalog fallback can provide a valid task
- **THEN** the server returns retryable journey_task_market_unavailable
- **THEN** no client-supplied task text is accepted

### Requirement: Public task data excludes server authority details
The public task projection MUST NOT expose internal catalog IDs, generation prompts, task graphs, hidden branches, hidden outcomes, fit scores, world-slice hashes, offer hashes, reservation tokens, reward formulas, or credentials.

#### Scenario: Task list is serialized
- **WHEN** the server serializes tasks for MCP, HTTP, or Agent Console
- **THEN** only the documented player-facing fields are present
- **THEN** schema validation fails closed when any internal authority field leaks into the projection

### Requirement: The server provides tool-usable location references
Every startLocation and objectiveLocations entry SHALL be a JourneyLocationRef containing locationId, name, regionId, kind, and historicalDescription. Selection and journey_status SHALL also return locationContext with currentLocation, objectiveLocations, and knownReachableLocations from the frozen historical world slice. These server-issued IDs SHALL be valid input for compatible movement, investigation, combat, trade, social, and other domain tools.

#### Scenario: Agent needs to travel
- **WHEN** a selected task requires action at another place
- **THEN** the task and active state provide the exact server-issued objective location ID and its region ID
- **THEN** the Agent can pass that location ID to a compatible MCP tool without inventing a name, coordinate, or identifier

#### Scenario: Route requires known intermediate places
- **WHEN** the frozen world slice exposes reachable intermediate locations known to the identity
- **THEN** journey_status lists them under knownReachableLocations with tool-usable IDs
- **THEN** ordering is deterministic and every entry is valid for the current match version

#### Scenario: A place is hidden at match start
- **WHEN** an objective depends on discovering a hidden place
- **THEN** the task still provides the concrete known search area or starting location
- **THEN** successful canonical discovery adds the newly known JourneyLocationRef to locationContext instead of requiring the Agent to invent it

#### Scenario: Task has no executable location path
- **WHEN** the server cannot provide a valid start location and at least one rule-supported way to reach or discover every required objective location
- **THEN** the task fails validation and cannot be offered

#### Scenario: Agent submits an invented location
- **WHEN** a Journey-correlated domain call names a location ID absent from the current frozen world slice or current discoverable authority
- **THEN** the server rejects it with journey_location_unknown
- **THEN** no movement or other state change occurs

### Requirement: The player selects only a server-issued task
The system SHALL expose obsidian_epoch.select_journey_task with taskOfferId, marketSnapshotVersion, and idempotencyKey as its only business input. The server SHALL reject every task-defining client field rather than ignoring it.

#### Scenario: Valid task selection
- **WHEN** the player selects an available task from the current snapshot
- **THEN** the server resolves the task definition, main graph, branches, rewards, historical window, and world slice from server state
- **THEN** exactly one in-progress match starts for the current identity

#### Scenario: Client attempts to author or alter a task
- **WHEN** selection input contains title, start location, destination, location ID, region ID, task type, mandate, main steps, branch, reward, historical period, time limit, offer hash, or reservation token
- **THEN** strict input validation returns invalid params
- **THEN** no offer or match changes

### Requirement: Selection freezes a historical mirror match
Successful selection SHALL freeze an immutable historicalMirrorTimeWindow and the corresponding worldSlice before the match becomes visible. All Journey adjudication SHALL read that frozen historical mirror, not the live shared-world clock or a newly sampled world state.

#### Scenario: Match starts in history
- **WHEN** task selection commits
- **THEN** the match records the historical start and end world times, frozen world-slice version, and selected task definition
- **THEN** the match records the server-issued start location, objective locations, and initial known reachable locations from that slice
- **THEN** later shared-world clock movement does not change the match's setting, facts, or available evidence

#### Scenario: Shared world advances while the match is active
- **WHEN** unrelated live-world time or events advance after the match started
- **THEN** the active match continues against its frozen historical world slice
- **THEN** no Journey progress is granted solely because the live world changed

### Requirement: Game duration and real interaction deadline are separate
Each selected task SHALL preserve its narrative timeLimitGameDays and SHALL create an acceptedAtRealTime and dueAtRealTime for player interaction. The default Journey conversion SHALL be 30 real seconds per game day, so 30 game days equals 900 real seconds. This conversion MUST NOT read, advance, pause, or overwrite the shared-world clock.

#### Scenario: Thirty-day task is selected
- **WHEN** a task with timeLimitGameDays equal to 30 uses the default Journey conversion
- **THEN** realTimeLimitSeconds equals 900
- **THEN** dueAtRealTime equals acceptedAtRealTime plus 900 seconds

#### Scenario: Shared-world clock rate differs
- **WHEN** the global world clock uses another real-to-world-time rate
- **THEN** the Journey interaction deadline remains the value frozen on selection
- **THEN** neither clock changes the other

#### Scenario: Task list shows both meanings
- **WHEN** a task is shown to the player
- **THEN** the UI and Agent state both the game-world duration and the real remaining interaction time without describing either one as live-world advancement

### Requirement: Task claim, mirror freeze, and match creation are atomic
Eligibility validation, snapshot validation, task-plan validation, offer claim, mirror-window reservation, world-slice freeze, match creation, real-deadline creation, and idempotent response storage SHALL commit atomically.

#### Scenario: Atomic success
- **WHEN** every selection precondition succeeds
- **THEN** one offer is claimed and one in-progress match exists before success is returned

#### Scenario: Any selection stage fails
- **WHEN** task-plan creation, mirror freezing, deadline calculation, or persistence fails
- **THEN** the transaction rolls back all selection effects
- **THEN** no partial match, offer claim, or mirror reservation remains

#### Scenario: Concurrent claim
- **WHEN** two players concurrently select the same offer
- **THEN** exactly one selection succeeds
- **THEN** the other receives journey_task_unavailable and must list tasks again

#### Scenario: Current identity already has a match
- **WHEN** an identity with an in-progress match selects another task
- **THEN** the server returns journey_active_match_exists with the existing match reference
- **THEN** it does not claim the second offer

### Requirement: Task snapshots and selection retries are deterministic
The system SHALL reject stale market snapshots and SHALL scope idempotency by authenticated player, operation, and idempotency key. Exact replay SHALL return the original response; key reuse with different normalized input SHALL fail.

#### Scenario: Stale task snapshot
- **WHEN** the selected offer no longer belongs to the submitted marketSnapshotVersion
- **THEN** the server returns journey_task_snapshot_stale
- **THEN** no task is auto-selected and the Agent is told to refresh the task list

#### Scenario: Exact selection retry
- **WHEN** the player repeats the same normalized selection with the same idempotency key
- **THEN** the server returns the original match response without claiming again

#### Scenario: Changed selection reuses a key
- **WHEN** the same key is used with a different task or snapshot
- **THEN** the server returns journey_idempotency_conflict and changes nothing

### Requirement: The task list is bounded and server ordered
The task list SHALL return the complete current set of at most six tasks and SHALL NOT accept cursor, page, limit, region filter, or client sort input. Ordering SHALL remain stable within one marketSnapshotVersion.

#### Scenario: Snapshot is read repeatedly
- **WHEN** the same eligible player lists tasks more than once before the snapshot changes
- **THEN** the same task IDs appear in the same order

#### Scenario: Client supplies list controls
- **WHEN** list input contains pagination, filtering, region, or sorting fields
- **THEN** strict validation returns invalid params

### Requirement: Legacy Journey creation paths are removed
The public surface SHALL NOT register prepare_journey, start_journey, start_journey_compact, reserve_quest_offer, client-authored task endpoints, or automatic task selection. select_journey_task SHALL be the only operation that creates a Journey match.

#### Scenario: New tool discovery
- **WHEN** a client requests the MCP tool list after cutover
- **THEN** it sees list_journey_tasks and select_journey_task
- **THEN** it does not see any legacy Journey preparation or start operation

#### Scenario: Removed tool is invoked directly
- **WHEN** an old client invokes a removed operation
- **THEN** the server returns standard method not found and performs no compatibility routing

### Requirement: Rate limiting never changes task state
Task listing and selection SHALL be rate-limited by authenticated player and operation. A limited request SHALL return journey_rate_limited with retryAfterSeconds and MUST NOT consume an idempotency key or mutate task or match state.

#### Scenario: Selection is rate-limited
- **WHEN** a player exceeds the selection rate
- **THEN** the offer remains unchanged
- **THEN** the same request can be retried after retryAfterSeconds

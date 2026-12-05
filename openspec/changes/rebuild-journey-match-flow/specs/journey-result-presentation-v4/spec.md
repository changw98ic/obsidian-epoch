## ADDED Requirements

### Requirement: Every ended match has one immutable canonical result
Each ended match SHALL have exactly one JourneyMatchResult with schemaVersion=1. The authoritative result SHALL contain matchId, publicResultId, resultUrl, endedAtRealTime, historicalMirrorTimeWindow, mainMission, endReason, endingDetails, mainProgress, identityOutcome, settlement, worldChanges, evaluation, extraObjectives, story, and actionReview in that semantic order.

#### Scenario: Result is built
- **WHEN** terminal settlement commits
- **THEN** one immutable result snapshot is stored from the same canonical event watermark
- **THEN** MCP, HTTP, Agent Console, album, and HTML read that snapshot rather than building competing versions

#### Scenario: Result generation is retried
- **WHEN** projection delivery retries after restart
- **THEN** the same publicResultId, URL, fields, order, and values are reproduced

### Requirement: The result URL is public to anyone who knows it
The server SHALL create a permanent read-only result URL containing an unguessable path identifier with at least 192 bits of randomness. Opening that URL SHALL require no login, player token, cookie, query-string share token, or ownership check. The result SHALL not be discoverable through a public index or predictable sequence.

#### Scenario: Another person opens the URL
- **WHEN** any person or browser requests an existing result URL
- **THEN** the server returns the same read-only result page without authentication
- **THEN** no private game-state API or mutation capability is granted

#### Scenario: URL is guessed or enumerated
- **WHEN** a request uses a nonexistent or malformed publicResultId
- **THEN** the server returns the same generic not-found response
- **THEN** it reveals no player, identity, match, or existence metadata

#### Scenario: Result owner logs out
- **WHEN** the original player session expires
- **THEN** the permanent result URL remains readable and unchanged

### Requirement: Public results are sanitized before persistence
The public result MUST NOT contain player tokens, account identifiers, private profile data, credentials, internal identity ownership IDs, prompts, hidden task graph data, world-slice hashes, source-event payload secrets, idempotency keys, internal scores, operator notes, or private MCP error details. In-world display names and facts intended by the result contract MAY be public.

#### Scenario: Canonical data contains private fields
- **WHEN** the result builder receives canonical records that include internal or private data
- **THEN** an allowlist serializer selects only documented public fields
- **THEN** result creation fails closed if forbidden fields remain

#### Scenario: Public HTML is rendered
- **WHEN** the result page embeds structured data
- **THEN** HTML escaping, script-safe serialization, content security policy, and URL handling prevent executable player or model text

### Requirement: The visible result page explains the match in ordinary language
The HTML page and Agent Console result panel SHALL make the match understandable without requiring protocol knowledge. The first screen SHALL state what the main mission was, where it began and took place, why it mattered, how the match ended, and the exact main progress. Labels such as event watermark, causal graph, projection, terminal code, solidification, or ledger SHALL not appear without a plain-language player label.

#### Scenario: Player opens a result
- **WHEN** the page loads at desktop or mobile width
- **THEN** the first visible content names the mission, objective, server-confirmed locations, importance, end reason in ordinary language, and completed versus total main requirements
- **THEN** the player can understand whether the mission was completed before reading the story

#### Scenario: Structured data has no custom prose
- **WHEN** generated result copy is unavailable
- **THEN** deterministic templates explain the same concrete facts in ordinary language
- **THEN** no empty or vague outcome section is shown

### Requirement: Result presentation uses one fixed priority order
The page and every textual projection SHALL use this order: main mission and why it mattered; ending and ending-specific explanation; main progress with completed and unfinished requirements; identity outcome; exact gains and losses; shared-world changes; evaluation; extra objectives; story; collapsed action review. Styling MUST NOT move a later section above an earlier one.

#### Scenario: Main is incomplete
- **WHEN** endReason is identity_killed, main_blocked, or timed_out
- **THEN** unfinished main requirements appear before rewards, extras, story, or action review

#### Scenario: Extra objective has dramatic consequences
- **WHEN** an extra objective produces a major story beat
- **THEN** it remains below main progress, identity outcome, settlement, and world changes

### Requirement: Ending details are specific to the end reason
endingDetails SHALL be a strict tagged union. main_completed SHALL name the final completed requirement and completion evidence. identity_killed SHALL name the lethal cause and last unfinished requirement. main_blocked SHALL name the blocking fact, source, and first unreachable requirement. timed_out SHALL name dueAtRealTime, accepted cutoff semantics, and unfinished requirement. Every variant SHALL also preserve lower-priority simultaneous facts in the appropriate consequence sections.

#### Scenario: Fatal main completion is displayed
- **WHEN** endReason is main_completed and identityOutcome is killed
- **THEN** the ending says the main mission was completed
- **THEN** the identity section separately explains the canonical death and its losses

#### Scenario: Match times out
- **WHEN** endReason is timed_out
- **THEN** the page states the real deadline reached and what counted main requirement remained
- **THEN** it does not imply that the shared world clock jumped forward by the task's game-day duration

### Requirement: Branch progress remains truthful in the result
The result SHALL include all frozen branch tasks. Selected-route tasks SHALL show completed or unfinished and countsTowardProgress=true. Unselected-route tasks SHALL show unfinished, routeState=unselected, and countsTowardProgress=false. Main progress summary SHALL count fixed requirement groups rather than raw alternative tasks.

#### Scenario: Unselected branch is visible
- **WHEN** route A was committed and the match ends
- **THEN** route B remains visible as an unselected unfinished route
- **THEN** route-B tasks do not change the displayed completed count, total count, or percent

#### Scenario: Branch group was never resolved
- **WHEN** the match ends before any route was committed
- **THEN** the unresolved branch group appears as one unfinished counted requirement
- **THEN** every alternative task is shown as unfinished and not selected

### Requirement: Settlement displays exact concrete changes
The result SHALL list every attributed gain and loss with item or resource name, amount or state transition, before value, after value, and reason. It SHALL list every promoted shared-world change with affected entity and before/after state, or explicitly state that the match produced no shared-world change.

#### Scenario: Player gained and spent the same resource
- **WHEN** separate canonical events add and remove that resource
- **THEN** the result shows both lines and the reproducible net state

#### Scenario: No world effect solidifies
- **WHEN** no match outcome qualifies for shared-world promotion
- **THEN** the world-change section says so plainly rather than omitting the section

### Requirement: Action review is bounded, read-only, and low priority
actionReview SHALL be collapsed by default and placed last. It SHALL contain at most 20 chronological factual records, each limited to attempted action, server-confirmed outcome, and main-progress effect. It MUST NOT use choice-menu language, display hidden reasoning, present options, invite another action, or control any authoritative result field.

#### Scenario: More than 20 actions exist
- **WHEN** an ended match contains more than 20 reviewable actions
- **THEN** deterministic compaction preserves the first action, terminal action, and the canonical action that completed each main requirement group
- **THEN** the required preserved set is at most 12 records because the main graph has at most ten requirement groups
- **THEN** remaining slots preserve branch-commitment actions first and then the most recent other actions
- **THEN** the page states how many lower-value records were omitted

#### Scenario: Player does not expand review
- **WHEN** the result page first loads
- **THEN** all main, ending, progress, identity, settlement, world, evaluation, extra, and story content is readable without opening actionReview

### Requirement: Story is bounded and subordinate to facts
story SHALL contain at most 12 ordered beats. It SHALL be generated only from public canonical facts, clearly distinguish attempts from confirmed outcomes, and never replace the main, ending, settlement, or world-change sections.

#### Scenario: More than 12 story beats exist
- **WHEN** story material exceeds the cap
- **THEN** deterministic compaction preserves one setup beat, one factual beat for every completed main requirement group, and one terminal beat
- **THEN** the required set fits within 12 beats because the main graph has at most ten requirement groups
- **THEN** any remaining capacity is filled with the earliest result-changing fact and then the most recent supported facts

#### Scenario: Story conflicts with facts
- **WHEN** a beat contradicts the canonical result
- **THEN** validation replaces it with a factual deterministic beat

### Requirement: Results contain no continuation or next action
JourneyMatchResult, its HTML, Agent Console, albums, MCP status, and prompts MUST NOT contain nextAction, continue, resume, continuation credentials, preselected next task, recommended next match, result-level action controls, or an automatic return to play.

#### Scenario: Result page finishes rendering
- **WHEN** a player reaches the bottom of the page
- **THEN** the page ends with read-only match history and result provenance appropriate for players
- **THEN** it offers no action that mutates this match or starts another one

#### Scenario: Old result field is requested
- **WHEN** a legacy client expects a continuation or V2/V3 field
- **THEN** the new result does not synthesize it or translate the request

### Requirement: The visible result is responsive and reproducible
The server SHALL provide a directly testable result page for every ending. Semantic heading order, keyboard operation of the action-review disclosure, visible focus, readable contrast, and no horizontal overflow SHALL hold at supported desktop and mobile widths.

#### Scenario: Browser verification runs
- **WHEN** test fixtures render each of the four endings and fatal main completion
- **THEN** automated assertions verify content order and exact values
- **THEN** desktop and mobile screenshots are retained as reproducible evidence

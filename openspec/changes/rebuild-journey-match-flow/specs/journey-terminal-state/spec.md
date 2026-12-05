## ADDED Requirements

### Requirement: A Journey has one public active state and one public ended state
The public match status SHALL be exactly in_progress or ended. Internal transaction phases MAY exist but MUST NOT appear as playable public states. Once ended is committed, the match can never return to in_progress.

#### Scenario: Match is active
- **WHEN** selection commits and no terminal condition exists
- **THEN** journey_status returns in_progress with the frozen mission, progress, historical setting, and real deadline

#### Scenario: Terminal projection is temporarily delayed
- **WHEN** the immutable terminal record exists but result-page projection needs retry
- **THEN** the match is still non-playable and treated as ended
- **THEN** no public response presents a resumable intermediate state

### Requirement: Journey actions have no server option menu
The public contract SHALL NOT contain get_journey_turn, choose_journey_action, optionId, turnId, option signature, exactly-two-choice rules, proposal/commit pairs, or a Journey GM mode. The system SHALL expose obsidian_epoch.act_journey as the generic natural-language action operation with intentText and journeyContext. journeyContext SHALL be a JourneyCommandContext containing matchId, expectedVersion, and idempotencyKey.

#### Scenario: Agent submits a free action
- **WHEN** an authenticated Agent submits a bounded concrete intent for the player's active match
- **THEN** the server evaluates the attempted action against the current identity, frozen historical world slice, game rules, resources, and mission evidence rules
- **THEN** the response states what was attempted, which server-issued location it affected, whether it was legal and successful, exact observed consequences, canonical changes, progress before and after, and the resulting match state or result URL

#### Scenario: Intent is only a claim
- **WHEN** intentText says that the player succeeded, owns an item, killed a target, or changed the world without rule-supported evidence
- **THEN** the server does not treat the wording as truth
- **THEN** only canonical facts emitted by adjudication may change the match

#### Scenario: Action is malformed or too large
- **WHEN** intentText is empty, exceeds the documented length bound, or expectedVersion is invalid
- **THEN** strict validation rejects the request before action acceptance
- **THEN** no event, idempotency record, or deadline effect is created

### Requirement: Any authorized domain operation uses the Journey context
While an identity has an in-progress Journey, every authorized Journey-relevant MCP domain operation for that identity SHALL resolve the active match and frozen historical context or be rejected as incompatible. Read operations SHALL require journeyContext as a JourneyReadContext containing matchId and expectedVersion and SHALL query the match's current mirror state rather than live shared-world state. State-changing operations SHALL require JourneyCommandContext, atomically record acceptedAt, and carry the match correlation ID through the same canonical event, progress, and terminal services as act_journey.

#### Scenario: Domain read supports planning
- **WHEN** the Agent reads nearby places, inventory, relationships, targets, or another fact needed for the active match
- **THEN** the response comes from the current frozen historical mirror and identifies the match version
- **THEN** it does not mix in later live shared-world state

#### Scenario: Journey context is missing
- **WHEN** an Agent invokes a Journey-relevant domain read or write for an identity with an active match without journeyContext
- **THEN** the server returns journey_context_required
- **THEN** it does not fall back to live shared-world state

#### Scenario: Journey context names another match
- **WHEN** journeyContext.matchId does not equal the authenticated identity's current active match
- **THEN** the server returns journey_context_mismatch without revealing another player's match
- **THEN** no read result, idempotency record, or mutation is produced

#### Scenario: Domain tool succeeds in the match
- **WHEN** the Agent uses an authorized movement, inventory, trade, social, investigation, combat, or other domain tool during the active match
- **THEN** its canonical events are attributed to that match and historical world slice
- **THEN** qualifying evidence advances the main mission through the common observer

#### Scenario: Tool cannot operate in a historical mirror
- **WHEN** an otherwise authorized tool has no safe historical-match implementation
- **THEN** the server rejects it with journey_action_not_supported
- **THEN** it does not silently mutate the live shared world

#### Scenario: Tool action needs a place
- **WHEN** a domain operation requires a target location
- **THEN** it resolves a JourneyLocationRef supplied by the active task or current locationContext
- **THEN** an unknown or client-invented location is rejected before any mutation

#### Scenario: Player attempts a simultaneous live-world action
- **WHEN** the current identity has an in-progress Journey
- **THEN** the server never interprets an ambiguous state-changing domain call as an unrelated live-world mutation
- **THEN** the operation is either correlated to the Journey or rejected

### Requirement: Action acceptance is versioned and idempotent
Every accepted act_journey or state-changing domain action SHALL use JourneyCommandContext and SHALL be fenced by player, identity, match, expected match version, tool operation, and idempotency key. Exact replay SHALL return the original outcome. Key reuse with different normalized input for the same operation SHALL fail, and concurrent actions from one version SHALL allow at most one state transition.

#### Scenario: Connection drops after commit
- **WHEN** the Agent repeats the exact accepted action with the same idempotency key
- **THEN** the original action resolution is returned without executing again

#### Scenario: Two actions race from one version
- **WHEN** two distinct actions submit the same expectedVersion concurrently
- **THEN** at most one is accepted
- **THEN** the other receives journey_version_conflict with a refreshed status reference

#### Scenario: Key is reused with changed intent
- **WHEN** intentText or another normalized business field changes under a prior key
- **THEN** the server returns journey_idempotency_conflict and changes nothing

#### Scenario: The same key string is used in a later match
- **WHEN** the same authenticated player starts a different match and reuses a prior command key string for the same tool operation
- **THEN** the new player, identity, match, tool-operation, and key scope is distinct from the old receipt
- **THEN** the command is evaluated normally instead of replaying or conflicting with the ended match

### Requirement: There are exactly four terminal reasons
Every ended match SHALL have exactly one endReason from main_completed, identity_killed, main_blocked, or timed_out. Voluntary recall, player stop, low score, return home, disconnect, administrative archive, story wording, or completion of an extra objective MUST NOT create another end reason.

#### Scenario: Player asks to stop
- **WHEN** the main remains reachable, the identity is alive, and time remains
- **THEN** the request does not end the match
- **THEN** the server returns the current main status or adjudicates a concrete in-world action if one was actually attempted

#### Scenario: Server must terminate an already started task
- **WHEN** a canonical server fact permanently removes every valid route after the match started
- **THEN** the match ends as main_blocked with that exact blocking fact

#### Scenario: Offer fails before selection commits
- **WHEN** an offer becomes invalid before match creation
- **THEN** no match or terminal record is created
- **THEN** the player must refresh the task list

### Requirement: Main completion is evaluated first
For facts produced by one accepted action or one serialized terminal evaluation point, precedence SHALL be main_completed, then identity_killed, then main_blocked, then timed_out. Lower-priority facts SHALL remain recorded as consequences even when they do not name the end reason.

#### Scenario: Fatal final success
- **WHEN** one accepted action completes the final main requirement and canonically kills the identity
- **THEN** endReason is main_completed
- **THEN** identityOutcome is killed and death losses remain in settlement

#### Scenario: Death and blocking are simultaneous
- **WHEN** one event batch kills the identity and makes the main impossible without completing it
- **THEN** endReason is identity_killed
- **THEN** the blocked fact remains in the unfinished-main explanation

#### Scenario: Completion and deadline coincide
- **WHEN** an action accepted before the deadline completes the main after its execution crosses dueAtRealTime
- **THEN** endReason is main_completed
- **THEN** timeout does not override that accepted action

### Requirement: Identity death requires a canonical killed cause
identity_killed SHALL require a canonical lethal event with cause=killed for the current match identity. Injury, low viability, disappearance, social defeat, unconsciousness, aging, administrative archive, or free text MUST NOT masquerade as a kill.

#### Scenario: Canonical lethal event occurs
- **WHEN** the active identity receives a current-match lethal event with cause=killed and the main is not complete
- **THEN** the terminal service records identity_killed

#### Scenario: Identity is injured but alive
- **WHEN** a severe injury leaves at least one main route reachable
- **THEN** the match remains in_progress

#### Scenario: Non-lethal condition makes success impossible
- **WHEN** a permanent non-lethal condition closes every route
- **THEN** main_blocked may apply only with explicit reachability evidence

### Requirement: Main blocking requires proof that every route is closed
main_blocked SHALL identify the first unfinished counted requirement and the canonical action, world fact, or server invalidation that permanently closed every route to it. Difficulty, inactivity, uncertainty, missing action suggestions, failed attempts, or extra-objective detours are not blocking evidence.

#### Scenario: Required target is permanently destroyed
- **WHEN** the frozen historical match records that the only valid required target was destroyed and no alternative route exists
- **THEN** main_blocked records the target, unfinished requirement, and source event

#### Scenario: A route remains reachable
- **WHEN** at least one lawful route to every unfinished main requirement remains
- **THEN** the match cannot end as main_blocked

#### Scenario: All branch alternatives close
- **WHEN** canonical facts permanently close every route in an unresolved branch group
- **THEN** that branch group is the named unfinished requirement for main_blocked

### Requirement: Timeout uses the frozen real interaction deadline only
timed_out SHALL be evaluated from the match's immutable dueAtRealTime and a server-recorded acceptedAtRealTime. It MUST NOT use live shared-world progress, the historical mirror end, client clocks, polling frequency, or generated timestamps.

#### Scenario: Action arrives before the deadline
- **WHEN** the server atomically records acceptedAtRealTime earlier than dueAtRealTime
- **THEN** the action is allowed to finish under its captured match version
- **THEN** post-action precedence is evaluated before timeout

#### Scenario: Action arrives at the deadline
- **WHEN** acceptedAtRealTime equals dueAtRealTime
- **THEN** the action is not accepted
- **THEN** the terminal service ends the match as timed_out unless a higher-priority fact was already committed

#### Scenario: Server was offline across the deadline
- **WHEN** startup recovery finds an in-progress match past dueAtRealTime
- **THEN** it runs the same terminal service and produces timed_out exactly once

### Requirement: Every terminal trigger reaches one serialized service
Status reads, act_journey, state-changing domain operations, post-action observers, lethal identity events, route invalidation, deadline maintenance, and startup recovery SHALL call one terminal service guarded by a match-level serialization fence.

#### Scenario: Timeout worker and lethal event race
- **WHEN** independent triggers evaluate the same active match concurrently
- **THEN** exactly one immutable terminal record is committed according to accepted facts and precedence
- **THEN** every caller receives the same ending and result reference

#### Scenario: Terminal settlement needs retry
- **WHEN** a crash occurs after the terminal fence but before every result projection is written
- **THEN** recovery resumes the same terminal transaction or deterministic projection
- **THEN** no action is reopened and no second ending is created

### Requirement: Ended matches reject all later mutations
After terminal commitment, act_journey and every Journey-correlated state-changing domain operation SHALL return journey_match_ended with the immutable end reason and result reference. An exact idempotent replay of the action that ended the match SHALL return its original successful response.

#### Scenario: New action follows an ending
- **WHEN** an Agent submits a new action after the terminal record exists
- **THEN** no game, progress, ledger, or world state changes
- **THEN** the response points to the existing result

#### Scenario: Terminal action is retried
- **WHEN** the exact terminal action is replayed with its original idempotency key
- **THEN** the server returns the original resolution and does not report it as a new post-terminal action

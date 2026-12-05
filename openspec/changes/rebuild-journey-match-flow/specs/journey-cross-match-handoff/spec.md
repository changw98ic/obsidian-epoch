## ADDED Requirements

### Requirement: An ending closes one complete match permanently
When a Journey reaches main_completed, identity_killed, main_blocked, or timed_out, that match SHALL be complete. No continuation, recall, resume, GM transition, follow-up action, or new task may be appended to the ended match.

#### Scenario: Player reads an ended match
- **WHEN** journey_status resolves the player's most recent ended match
- **THEN** it returns the immutable ending and result URL
- **THEN** it does not return a next step or resumable state

#### Scenario: Agent tries to extend the old match
- **WHEN** any old or new mutation references an ended match
- **THEN** the server returns journey_match_ended and the existing result reference
- **THEN** no new event is attributed to that match

### Requirement: A living current identity is recovered from server ownership
Across machines or Agent hosts, the player SHALL recover the same living current identity through player-token authentication and server state. Journey SHALL NOT issue, display, or accept a continuation credential, local secret, client-carried identity payload, or result-page credential.

#### Scenario: Same player changes Agent host
- **WHEN** the player authenticates on another valid client
- **THEN** the server resolves the same living current identity and its active match, if any
- **THEN** no continuation artifact is required

#### Scenario: Another player authenticates
- **WHEN** a different player token requests private identity or active-match state
- **THEN** the server cannot read, recover, or act for the first player's identity

### Requirement: A new match always starts from a fresh server task list
A living identity with no active match SHALL begin another Journey only by listing current server tasks and explicitly selecting one. The prior result, story, unfinished extra, location suggestion, or solidified consequence MUST NOT preselect, author, or automatically start the next task.

#### Scenario: Living identity finishes a match
- **WHEN** the ended match is main_completed, main_blocked, or timed_out and the identity remains playable
- **THEN** a later Journey begins at list_journey_tasks
- **THEN** the player chooses from the current server list

#### Scenario: Prior story suggests a follow-up
- **WHEN** result prose mentions an unresolved situation
- **THEN** it remains history only
- **THEN** it does not become an offer unless the current server task market independently publishes a valid task

### Requirement: A killed identity follows the server next-identity lifecycle
When identityOutcome is killed, the server SHALL archive the dead identity and use the existing server-owned next-identity issuance lifecycle before any future Journey. The player cannot revive, replace, or define an identity through Journey input.

#### Scenario: Main completed with fatal identity outcome
- **WHEN** endReason is main_completed and identityOutcome is killed
- **THEN** the result remains a completed mission
- **THEN** the next Journey is unavailable until the server issues a new current identity through the non-Journey identity lifecycle

#### Scenario: Dead identity lists tasks
- **WHEN** a request resolves only a killed or archived identity
- **THEN** task listing returns active_identity_required or the canonical next-identity status
- **THEN** no task is shown as playable by that identity

### Requirement: Historical mirror isolation persists across matches
Every new match SHALL freeze its own server-selected historicalMirrorTimeWindow and worldSlice. One active or ended match MUST NOT move the shared-world clock, overwrite another match's frozen history, or reuse a prior match's mutable runtime. Only canonical solidified consequences from completed new-contract matches may influence later server task generation or identity state.

#### Scenario: Two matches use different history windows
- **WHEN** separate task selections reserve different historical windows
- **THEN** each match continues against its own immutable world slice
- **THEN** action evaluation never reads another match's mutable mirror state

#### Scenario: Prior outcome solidifies
- **WHEN** a supported new-contract settlement changes shared canonical state
- **THEN** later task generation may read that new shared fact
- **THEN** the prior match still remains immutable and cannot be resumed

### Requirement: Public result access is the only cross-player exception
Private identity, active-match, task-market, action, ledger-source, and settlement-internal data SHALL remain player-authorized. The sanitized immutable result page SHALL be readable by anyone who knows its unguessable URL and SHALL grant no further access.

#### Scenario: Non-owner has the result URL
- **WHEN** the non-owner opens the exact public URL
- **THEN** the sanitized result page is returned
- **THEN** links or embedded data do not expose private status or mutation endpoints

#### Scenario: Non-owner has only a match ID
- **WHEN** the non-owner requests private match status or tries to act
- **THEN** the server denies access without revealing whether the match exists

### Requirement: All legacy Journey records and products are deleted
Cutover SHALL delete every pre-change Journey task offer and claim, draft, prepared or active match, ended match, action proposal, option, turn, episode, free-text GM state, action log, main-progress projection, result V2/V3, HTML page, album entry, continuation, resume credential, local-secret binding, returned-Journey memory, settlement, world-solidification record, outbox item, idempotency record, receipt, prompt cache, and Journey-specific canonical event. No old match is migrated into the new contract.

#### Scenario: Legacy match was active
- **WHEN** destructive cutover runs
- **THEN** the active legacy match is deleted rather than converted, blocked, timed out, or displayed as history
- **THEN** its identity has no active Journey afterward unless independently established by non-legacy state

#### Scenario: Legacy result URL is requested after cutover
- **WHEN** any old result or continuation URL is opened
- **THEN** the server returns the generic not-found response
- **THEN** it does not redirect, translate, or rebuild the result

### Requirement: Deletion includes the full causal closure of legacy Journey effects
The purge SHALL compute the transitive causal closure using journey ID, match ID, sourceEventId, correlation ID, settlement ID, public result ID, continuation ID, outbox lineage, projection lineage, and explicit dependency edges. Every canonical event or derived record that exists only because of a legacy Journey source SHALL be deleted, including downstream balances, identity changes, NPC changes, faction changes, region changes, memories, rewards, and world solidifications.

#### Scenario: Legacy reward changed a later balance
- **WHEN** a balance projection includes a reward sourced from an old Journey
- **THEN** the old reward event and its dependent contribution are removed
- **THEN** the balance is rebuilt from remaining non-legacy canonical events

#### Scenario: Downstream event depends on a legacy outcome
- **WHEN** a later event could not exist without a deleted legacy Journey fact
- **THEN** that later event joins the deletion closure even if its record type is not Journey-specific

#### Scenario: Projection mixes legacy and independent events
- **WHEN** a projection combines deleted Journey events with independent canonical events
- **THEN** the stored projection is discarded
- **THEN** only the independent remaining events are replayed into the replacement projection

### Requirement: Purge is preflighted, atomic, replay-verified, and irreversible after acceptance
The purge SHALL run only in a maintenance window with Journey and dependent writes stopped. It SHALL produce a read-only scope report, create one encrypted offline rollback snapshot, execute against a copy or transactional database, replay every affected projection from remaining canonical events, validate the replacement, and switch atomically. The rollback snapshot SHALL be inaccessible to runtime and SHALL be destroyed after the cutover acceptance window.

#### Scenario: Preflight finds unknown lineage
- **WHEN** a potentially Journey-derived record cannot be classified safely
- **THEN** cutover aborts before deletion
- **THEN** the record is investigated rather than preserved silently or deleted speculatively

#### Scenario: Replay validation fails
- **WHEN** referential integrity, balances, identities, world projections, or remaining-event replay do not match the replacement database
- **THEN** the replacement is not activated
- **THEN** production continues from the untouched pre-cutover database after maintenance recovery

#### Scenario: Validation passes
- **WHEN** the replacement database has zero legacy Journey records or references and every affected projection equals replay from remaining events
- **THEN** the replacement remains a candidate until the new runtime, routes, frontend, and packages have passed isolated pre-cutover verification
- **THEN** the replacement database and all new runtime surfaces become authoritative together in one maintenance cutover
- **THEN** old and new Journey formats are never served together

#### Scenario: Acceptance window ends
- **WHEN** operators accept the verified cutover while every real Journey and dependent write entry point is still closed
- **THEN** the temporary offline rollback snapshot is securely destroyed according to the runbook before writes reopen
- **THEN** no retained runtime or backup copy remains as a legacy Journey archive

#### Scenario: A defect appears before writes reopen
- **WHEN** post-cutover validation fails while only disposable or rollback-only fixture writes have occurred
- **THEN** the data pointer and runtime roll back together to the offline snapshot
- **THEN** no accepted real write is lost

#### Scenario: A defect appears after writes reopen
- **WHEN** a defect is discovered after the first real write is accepted under the new contract
- **THEN** operators close writes and repair forward from new canonical state
- **THEN** they MUST NOT restore the old Journey snapshot or old runtime format

### Requirement: No compatibility path survives cutover
Runtime code, schemas, tables, indexes, prompts, packages, documentation, generated registries, frontend clients, routes, environment variables, and tests SHALL use only the new contract. Legacy names MAY appear only in purge fixtures and explicit forbidden-name assertions.

#### Scenario: Repository and runtime are scanned
- **WHEN** cutover verification scans active source, generated artifacts, package content, database schema, HTTP routes, and MCP tools
- **THEN** no old Journey action-option, proposal, GM, recall, continuation, V2/V3 result, or migration-read path remains

#### Scenario: Old client invokes a legacy method
- **WHEN** an old client calls a removed method after cutover
- **THEN** it receives standard method not found
- **THEN** no compatibility adapter reads old data or creates new state

## ADDED Requirements

### Requirement: Product state has exactly three authoritative owners
The system SHALL assign every authoritative gameplay object to exactly one of the game world, game character, or game match modules. Event storage, projections, authentication, scheduling, protocol validation, and deterministic random support SHALL remain technical mechanisms and MUST NOT become a fourth product-state owner.

#### Scenario: Ownership inventory is validated
- **WHEN** the target data model is scanned
- **THEN** every gameplay record names one authoritative owner module
- **THEN** no mutable gameplay field is authoritative in more than one module

### Requirement: Modules expose small decision interfaces
Each product module SHALL hide its internal rules behind a bounded decision interface that accepts immutable requests and returns events or immutable decisions. A caller MUST NOT reach into another module's internal tables, rules, random generators, or mutable objects to calculate a gameplay outcome.

#### Scenario: Match needs a character entry state
- **WHEN** a match is about to start
- **THEN** the application coordinator asks the character module for one CharacterMatchSlice
- **THEN** the match module does not reconstruct attributes, equipment legality, skills, relations, or knowledge from character-internal records

### Requirement: Match creation freezes world and character slices
Starting a match SHALL require a server-issued historical node, one selected server task, a WorldMatchSlice, a CharacterMatchSlice, one ruleset version, and deterministic seed references. The committed MatchSnapshot SHALL be immutable for the life of that match. It SHALL reference the two slice IDs and hashes but MUST NOT duplicate `sourceWorldRevisionId`, `sourceLifeIdentityId`, or `sourceLifeVersion`; those source pointers remain authoritative only inside their respective slices.

#### Scenario: Shared world advances during a match
- **WHEN** the four-o'clock world process publishes a later WorldRevision while the match is active
- **THEN** all later match actions continue reading the frozen WorldMatchSlice
- **THEN** newly granted experience, equipment, items, relationships, or world facts cannot alter the active MatchSnapshot

### Requirement: Active matches do not lock shared NPC versions

A `MatchNpcSnapshot` SHALL retain its `sourceNpcId + sourceNpcVersionId`, frozen knowledge hash and policy snapshot for the entire match. The world core MAY publish later migration, injury, death, archive, faction or knowledge versions for that same stable NPC while the match remains active; it SHALL NOT queue or delay those world changes behind the match. Match settlement SHALL validate that the source version existed in the frozen `WorldMatchSlice`, not that the NPC remains alive in the current world. If the candidate becomes canon, the world core SHALL reconcile the accepted historical outcome with later current-world versions through the normal historical-inertia plan. Failure to find a legal reconciliation SHALL leave canon pending without changing match facts or personal settlement.

#### Scenario: A source NPC dies while its historical match is active

- **WHEN** annual advancement publishes the NPC's death after the match froze an earlier living version
- **THEN** the match continues using the living snapshot and its local facts
- **THEN** the current world keeps the later death version without waiting for the match
- **THEN** canon arbitration does not reject the candidate merely because the NPC is now dead

#### Scenario: Accepted history conflicts with the later world

- **WHEN** an otherwise valid higher-grade candidate requires reconciliation with a later NPC version
- **THEN** the world applies a legal historical-inertia replacement or enters recoverable canon failure
- **THEN** personal settlement remains committed in either case

### Requirement: Intent never equals fact
Player text, Agent text, model output, UI state, and story prose SHALL express attempted action only. Only the match module's validated and persisted FactLedger events MAY establish action success, failure, costs, damage, death, ownership, task progress, evaluation evidence, or candidate history.

#### Scenario: Agent claims an unsupported victory
- **WHEN** an intent says that a target was killed but the frozen state, abilities, resources, and adjudication produce no lethal fact
- **THEN** the target remains alive
- **THEN** no task, reward, evaluation, legend, or world state advances from the wording

### Requirement: Personal settlement precedes canon arbitration
An ended match SHALL first produce one immutable PersonalSettlement and one CandidateHistory from the same frozen FactLedger. The character module SHALL commit PersonalSettlement idempotently. The coordinator SHALL then register each actually applied historical carry-out as one idempotent `ExternalInflowRecord` keyed by source type, settlement ID and line number before the world module arbitrates CandidateHistory. A later inflow-registration or canon-arbitration failure MUST NOT undo or duplicate the committed personal settlement.

#### Scenario: Canon arbitration temporarily fails
- **WHEN** personal items, currency, experience, knowledge, durability, and death effects have committed but the world write fails
- **THEN** the result reports that canon arbitration is pending
- **THEN** retry processes only CandidateHistory with the same candidate ID
- **THEN** no personal gain, loss, experience payment, item, or death event is applied twice

### Requirement: Cross-core services use one frozen decision and matched transfer lines

Learning, work, manufacturing, repair, market trade, transport, housing and permits that touch both world and character state SHALL use a versioned `WorldServiceOffer`, a character reservation, a world reservation, one immutable `WorldServiceDecision`, stable `ServiceTransferLine` rows, one character receipt and one world completion. Each side SHALL apply the same `serviceSettlementId + lineIndex`. Before acceptance either reservation MAY be released; after acceptance recovery SHALL continue the original decision and MUST NOT create a second owner or a second sale.

#### Scenario: Character application commits before world completion

- **WHEN** the character receipt applies a transfer and the process stops before world completion
- **THEN** recovery resumes the same service settlement and transfer lines
- **THEN** it does not refund, resell, duplicate or remap the transferred asset

### Requirement: Canon-bound character effects follow the current canon
Legend, canon-recognized relationships, positions, permissions, signatures, and other canon-bound identity effects SHALL be applied through a canon decision ID. When a strictly higher evaluation replaces that canon, the old effects SHALL be invalidated or recomputed from the new canon without changing personal memories, ordinary carried-out items, equipment, currency, or experience.

#### Scenario: A-rated canon replaces a C-rated canon
- **WHEN** the world module accepts the A-rated CandidateHistory as the node's current canon
- **THEN** character effects sourced only from the C-rated canon cease to be current
- **THEN** character effects supported by the A-rated canon are applied once
- **THEN** both participants retain their own immutable match memories and personal settlements

### Requirement: Four-o'clock processing uses one cutoff and independent idempotent branches
Every Asia/Shanghai four-o'clock cycle SHALL use a technical cutoff coordinator to freeze one immutable cutoff containing the current world revision, accepted canon sequence, effective eligibility-removal events and identities whose sealed-node income has reached `firstEligibleCutoffRealDate`. The first eligible cutoff SHALL be the first 04:00 strictly later than entitlement creation, not merely the same calendar day's cutoff. The coordinator SHALL own no gameplay rule: the world module decides entitlements and annual advancement, and the character module applies signed entitlement decisions. Both branches SHALL read that same cutoff but SHALL use separate operation identifiers, transactions and retries. A successful branch MUST NOT be rolled back or replayed because the other branch fails.

#### Scenario: Entitlement succeeds and annual advancement fails
- **WHEN** daily sealed-node rewards commit but the annual branch cannot produce a valid next revision
- **THEN** those rewards remain committed exactly once
- **THEN** the current world year remains unchanged
- **THEN** retrying the annual branch does not issue another reward

#### Scenario: Annual simulation fails three times
- **WHEN** the same world tick cannot produce a valid complete next revision after three deterministic attempts
- **THEN** no partial WorldRevision, node batch, resource delta, or year increase becomes authoritative
- **THEN** the world remains on the pre-tick revision and publishes a system failure notice

#### Scenario: A living beneficiary dies in the simulated year
- **WHEN** the identity was eligible at the cutoff and the annual branch later produces its natural death
- **THEN** it keeps the reward established at this cutoff
- **THEN** the character module classifies the published world-life-change decision for that identity version
- **THEN** only the accepted `LifeTerminalDecision` removes eligibility from the next cutoff even if an older active match snapshot still contains the living identity

#### Scenario: Entitlement is created exactly at 04:00:00

- **WHEN** the sealing transaction commits at the cutoff boundary
- **THEN** that entitlement is excluded from the current cutoff
- **THEN** its first possible reward is the next day's cutoff

### Requirement: Only a character-classified irreversible terminal ends a life
An atomically committed source for the active `LifeIdentity` SHALL end the life only after the character module accepts it as a `LifeTerminalDecision` for the exact identity version. The source MUST declare `ENDS_LIFE_IDENTITY` and either prove physical death or prove that no legal same-identity recovery path exists; temporary injury, unconsciousness, imprisonment, control or other recoverable loss of action MUST return `NotTerminal`. An accepted decision SHALL end an active match when applicable, create or merge one `DeathTransaction`, freeze one matching `TerminatingIdentityReceipt` and `EstateReferenceSnapshot`, and then terminate and archive that life. Match-acquired ordinary items and currency not already carried out SHALL be lost, all sealed-node income rights of that life SHALL stop producing new rewards, and the next life SHALL receive only the complete knowledge inheritance permitted by the character module.

#### Scenario: Character dies after learning a secret
- **WHEN** the FactLedger contains a valid knowledge-acquisition fact followed by the identity's killed fact
- **THEN** the old life is archived and cannot act again
- **THEN** uncarried ordinary loot is not granted
- **THEN** the CharacterLine retains the learned knowledge for the next life
- **THEN** no level, attribute, current experience, item, equipment, currency, position, relationship, or legend is copied into the new life

#### Scenario: Character is unconscious but recoverable

- **WHEN** a committed fact removes current actions but treatment or time can restore the same identity
- **THEN** character classification returns `NotTerminal`
- **THEN** no DeathTransaction, entitlement invalidation, estate settlement or next life is created

### Requirement: All randomness is replayable and non-refreshable
Task selection, simulation, NPC decisions, combat, loot, evaluation random inputs, equipment damage, crafting, and reforging SHALL use server-owned deterministic seed references bound to normalized input versions and stable entity IDs. Each reference SHALL retain a seed-key version and commitment; key rotation MUST keep old key versions available for authoritative replay. Replaying the same operation SHALL reproduce the same outcome; cancellation, disconnection, refresh, or idempotent retry MUST NOT reroll it.

#### Scenario: Reforge request is retried after disconnect
- **WHEN** the same accepted reforge operation is retried with its operation ID and frozen inputs
- **THEN** it resolves to the same core, quality, affix, material-loss, and naming random results
- **THEN** it does not consume another copy of the submitted equipment or materials

### Requirement: One writer serializes contested state
The first implementation SHALL use one authoritative write coordinator. WorldRevision publication, canon arbitration per HistoricalNode, LifeIdentity mutation, MatchRuntime version changes, unique item ownership, and settlement IDs SHALL be serialized or version-fenced before events are appended.

#### Scenario: Two equal-rated candidates race
- **WHEN** two A-rated candidates for the same currently B-rated node are received concurrently
- **THEN** the server processes them in accepted order
- **THEN** the first A may become canon
- **THEN** the second A cannot replace the first because equal ratings never overwrite

### Requirement: Read models and stories are disposable projections
World pages, character pages, active-match pages, result pages, search indexes, and generated stories SHALL be derived from authoritative events and immutable result snapshots. They MAY be rebuilt or regenerated but MUST NOT create or repair authoritative gameplay state.

#### Scenario: Generated story contradicts settlement
- **WHEN** generated prose names an item, death, reward, or world change absent from the immutable result
- **THEN** validation rejects or replaces the prose
- **THEN** the authoritative settlement and world state remain unchanged

### Requirement: Cutover leaves one application contract
The new architecture SHALL replace the old Agent MMO, client-authored Journey, one-to-six task, option-turn, GM, continuation, real-deadline, immutable-history, and duplicate combat paths. Cutover MUST NOT leave dual reads, dual writes, aliases, adapters, or feature flags whose purpose is preserving the old application version.

#### Scenario: Old Journey method is called after cutover
- **WHEN** a client calls a removed prepare, option, proposal, GM, recall, resume, or continuation method
- **THEN** the server returns method not found or the new contract's explicit invalid-operation error
- **THEN** no old state is read and no new state is created through a compatibility path

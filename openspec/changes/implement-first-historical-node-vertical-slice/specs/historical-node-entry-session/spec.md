## ADDED Requirements

### Requirement: Greyport invasion is a published historical node version
The world core SHALL publish `greyport-rifteye-invasion-autumn-15` as an immutable `HistoricalNodeVersion` compiled from the canonical source `06_事件剧情/黑曜历15年秋·灰港裂瞳民入侵.md`. The first ruleset SHALL freeze source `content_version=1`, `NodeTier=3`, `Impact=600`, `ImpactTier=3`, `frozenTaskOpportunityPoolSize=10`, `DefaultHeroCombatPower=1000`, `MaxEntryPower=1500`, `MaxGrade=S`, `MapNodeCount=10`, `timeBudgetMinutes=28800`, and a B-grade default current canon. The published version SHALL retain the canonical source version and content hash. Changing any frozen value or authored contract MUST create a new node version and MUST NOT edit an existing version.

#### Scenario: Greyport node is loaded for the first time
- **WHEN** the world core loads the first-slice content package
- **THEN** it validates and publishes exactly one Greyport node version with the frozen values above
- **THEN** the current canon pointer belongs to that node version and references the B-grade default history

#### Scenario: Content author changes the task pool
- **WHEN** a later content package changes one Greyport task opportunity or another frozen field
- **THEN** the world core creates a new immutable node version with a new content hash
- **THEN** existing task offers and active matches continue referencing the old version

### Requirement: A published node has a complete default-history opportunity pool
The Greyport node version SHALL contain exactly the ten distinct default-history task opportunities authored in the canonical content source: hold the breakwater, evacuate two hundred west-harbor civilians, sever Rift-Eye high command, retune the tide bell, trace the missing medicine, rescue old-salt-pier workers, secure salt and cold iron, contact the Rift-Eye defector, control the low-tide canal, and recover the underharbor records. Every opportunity MUST declare a stable ID, objective family, issuer or discoverable entrance, beneficiaries, affected entities, success predicate, legal alternative predicates, explicit failure predicate, personal failure penalties, canon-bound consequences, reward source, score evidence rules, story-thread references, and required world facts. The world core MUST reject publication if the declared pool size differs from the actual count or if fewer than three opportunities remain legal for any supported first-slice identity profile.

#### Scenario: One task lacks a failure predicate
- **WHEN** content validation encounters a Greyport opportunity without an explicit failure predicate and frozen penalty mapping
- **THEN** the node version is rejected before it can issue task offers
- **THEN** no partial node or task pool becomes available to players

### Requirement: Greyport authored references are complete before publication
The content compiler SHALL resolve exactly three principal factions, nine named foreground NPCs, ten map locations, fourteen ordinary bidirectional connections, one discoverable hidden connection, two ordinary encounter definitions, one radius-four elite battlefield, four shared story threads, one world-owned tide-bell key item, one B-grade default canon, three representative A-grade canon variants, and one fact-derived S-grade sealing outcome from the canonical source. It SHALL also resolve the six-month warning, fourteen-day ultimatum, third-bell sabotage, prophecy-observation boundary, the tower/civic/underharbor anchor responsibilities and executable voluntary-action policies, the irreversible `fused_underharbor_seal` transition, and `world_rule_gh_postseal_navigation_loss` with west-berth closure and `harborThroughputBp=6500`. Every task, predicate, reward, evidence item, NPC policy, map edge, encounter, canon consequence, local rule, and story-thread update MUST reference an object published in the same content version or an explicitly versioned external definition. The tide-bell key item, three calibration slates, and old-name evidence MUST NOT occur in a character reward pool or permanent inventory transfer.

#### Scenario: A Greyport reference is unresolved
- **WHEN** the compiler finds a task that names an unknown location, NPC, evidence object, reward pool, encounter, predicate, or story thread
- **THEN** it rejects the entire node version and reports the unresolved stable ID
- **THEN** no task offer or world slice can reference the rejected content

#### Scenario: A key story object is placed in a portable reward pool
- **WHEN** publication validation finds the tide-bell heart spring, a calibration slate, or the old-name evidence in a single-match or sealed-daily reward pool
- **THEN** it rejects the entire node version before any match can start

#### Scenario: Greyport S has no permanent world cost
- **WHEN** the content package declares an S path but omits irreversible heart-spring fusion, west deep-water berth closure, or the exact `6500` throughput rule
- **THEN** publication rejects the entire node version as content-incomplete
- **THEN** runtime cannot supply a generic lossless S ending or infer a replacement cost

#### Scenario: Counterphase can be executed by one controlling actor
- **WHEN** an authored S path allows one player or controlled NPC to submit all three anchor responses, or permits a precomputed sequence without fresh measurements
- **THEN** publication rejects the S path as violating the three-independent-voluntary-anchor contract

### Requirement: Character profile controls task fit without reading current power
The character core SHALL create a signed `CharacterTaskProfile` from the current `LifeIdentity` version, identity access, relationships, retained knowledge, current-life knowledge, and current-canon deed themes. Task profiling and selection MUST NOT read current attributes, health, combat power, equipped items, carried load, skill loadout, or item loadout. A dominant deed theme SHALL guarantee at least one matching legal task when the pool contains one, but SHALL NOT require all three tasks to match that theme.

#### Scenario: Guardian character removes all equipment
- **WHEN** the same life identity requests tasks again after removing equipment and lowering combat power
- **THEN** the server returns the same persisted three tasks in the same order
- **THEN** no task weight or seed input changes because of the equipment change

### Requirement: Every offer contains exactly three persisted distinct tasks
The match core SHALL filter the ten frozen opportunities by immutable identity qualifications, calculate fit using the signed task profile, and deterministically draw exactly three distinct tasks without replacement across at least two objective families. It SHALL persist one `MatchOfferSet` keyed by node version, task-pool version, life identity ID, and life version. Refresh, disconnect, equipment changes, technical retry, or repeated reads MUST return that same offer set; only a new node/task-pool version or a new life identity version MAY create a different offer set.

#### Scenario: Guardian baseline identity requests Greyport tasks
- **WHEN** the fixture identity with a dominant guardian deed theme requests tasks for the Greyport node
- **THEN** the persisted offer contains exactly “加入守备军抵御入侵”, “引导民众前往避难所”, and “斩杀裂瞳民高层”
- **THEN** the three entries refer to three different task opportunities from the same node and time point

#### Scenario: Client attempts to invent a fourth task
- **WHEN** a start request names a task that is not one of the three signed offer entries
- **THEN** the server rejects the request without creating a match, slice, cost, or new offer

### Requirement: Selecting one task permanently removes the other two from the match
A start request SHALL select exactly one task from the signed offer set. The match core SHALL freeze only the selected task as the `MissionContract`; the two unselected tasks MUST NOT remain as side objectives, hidden missions, continuation options, or later rewards in that match.

#### Scenario: Player selects civilian evacuation
- **WHEN** the player starts the match with the evacuation task ID
- **THEN** the mission contract contains the evacuation success, alternative, failure, penalty, score, and story predicates
- **THEN** the defense and assassination offers cannot be completed or rewarded inside that match
- **THEN** their underlying NPCs and world problems may still react to the player's actions without becoming additional mission contracts or independent reward paths

### Requirement: Entry power is checked before slices and charges are committed
After task selection, the character core SHALL derive the entry combat power from the current equipped state and the world core SHALL compare it with the frozen node limit. A power value at or below `1500` SHALL be legal; a value above `1500` MUST return `ENTRY_POWER_EXCEEDED` with the current and maximum values, release the entry lock, and create no world slice, character slice, match, charge, consumption, or random reroll. The server MUST NOT automatically remove equipment.

#### Scenario: Character enters at the exact limit
- **WHEN** the derived entry combat power is `1500`
- **THEN** the entry check succeeds and slice construction may continue

#### Scenario: Character enters one point over the limit
- **WHEN** the derived entry combat power is `1501`
- **THEN** the server returns `ENTRY_POWER_EXCEEDED(currentPower=1501,maxEntryPower=1500)`
- **THEN** the original three-task offer remains valid for a later retry after the player changes equipment outside the match

### Requirement: Character entry slice freezes only the admitted loadout
The character core SHALL create an immutable `CharacterMatchSlice` containing the exact life identity and version, six attributes, derived physical combat profile inputs, life, stamina, focus, equipped weapon and armor instances, equipment durability and core states, up to three equipped skills, carried consumable stacks, knowledge view, relationships needed by the mission, load ratio, prior positive coin-extraction records for this node, and auto-use policies. The first Greyport fixture SHALL include at least one active skill and one ordinary consumable. No additional equipment instance MAY enter as backup equipment, and no later character gain or loadout change MAY penetrate the active slice.

#### Scenario: Daily entitlement grants equipment during an active match
- **WHEN** the outside identity receives a new equipment item after the character slice is committed
- **THEN** the active match does not see, equip, consume, or use that item
- **THEN** a later match may include it through a new character slice

#### Scenario: Character attempts to carry a spare weapon
- **WHEN** the proposed character slice contains an unequipped weapon or armor instance as backup equipment
- **THEN** entry is rejected before the match snapshot is committed

### Requirement: World entry slice freezes node-local shared facts
The world core SHALL create an immutable `WorldMatchSlice` containing its authoritative `sourceWorldRevisionId`, the selected historical node version, Greyport region and connections, relevant NPC and faction versions, local rules, resource sources, key-item references, default-history facts, current canon pointer, story-thread references, and the selected mission's valid map inputs. It SHALL freeze each foreground NPC as a source NPC/version reference plus knowledge hash and policy snapshot. The slice MUST NOT transfer ownership of shared NPCs, world resources, or key items to the match.

#### Scenario: Shared world NPC later dies
- **WHEN** a later world revision records the death of an NPC that was alive in the frozen world slice
- **THEN** the active match continues using the frozen living NPC snapshot
- **THEN** the shared world does not wait for or lock behind the active match

### Requirement: Match snapshot references slices without duplicating source authority
The match core SHALL atomically commit one immutable `MatchSnapshot` containing the selected mission, world-slice ID and hash, character-slice ID and hash, ruleset version, deterministic root seed reference, generated ten-node Greyport map, and initial time budget. `sourceWorldRevisionId` MUST remain authoritative only in `WorldMatchSlice`; `sourceLifeIdentityId + sourceLifeVersion` MUST remain authoritative only in `CharacterMatchSlice`. The snapshot top level SHALL store only slice IDs and hashes for consistency checking.

#### Scenario: Snapshot is reloaded after server restart
- **WHEN** the server restores an active match from storage
- **THEN** it verifies both slice hashes and resumes the same mission, map, ruleset, seed references, and remaining time
- **THEN** it does not rebuild either slice from current world or character state

### Requirement: Entry creation is atomic and idempotent
Task offer, entry lock, slice creation, and match creation SHALL use stable operation IDs and expected versions. Retrying the same accepted start operation with the same normalized input SHALL return the same match ID and snapshot. Reusing the operation ID with different task, node, identity, or input hash MUST be rejected. Any failure before the full event batch commits MUST leave no active entry lock or partial match object.

#### Scenario: Connection drops after match commit
- **WHEN** the client retries the same start operation after the server committed the match but before the response arrived
- **THEN** the server returns the already-created match and does not create another snapshot or consume another resource

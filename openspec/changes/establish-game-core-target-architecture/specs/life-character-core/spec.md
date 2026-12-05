## ADDED Requirements

### Requirement: Account roster growth has no hard character limit

Each account SHALL begin with one playable `CharacterLine` and MAY obtain unlimited additional lines through completed gameplay. The proposed account progression SHALL grant non-tradable chronicle marks from each node's best account grade and charge an ever-increasing mark cost for each additional line; daily sealed rewards SHALL grant no marks.

#### Scenario: Repeating the same best grade

- **WHEN** an account repeats a node without exceeding its recorded best mark value
- **THEN** it gains no additional chronicle marks
- **AND** no hard roster-size check prevents saving toward a later line

### Requirement: Character line and life identity are separate authorities

A `CharacterLine` SHALL own generation order, archived-life references, accumulated knowledge and personal story references. A `LifeIdentity` SHALL own body, level, experience, attributes, usable skills, power resources, inventory, equipment, money, relationships, jobs, offices, property and legend. The world SHALL own each long-lived `SealedEntitlement`, which SHALL immutably reference its beneficiary `identityId + lifeVersion`; the character side only applies daily entitlement decisions and keeps rebuildable qualification references. The line MUST NOT act as an account-wide wallet or asset owner.

#### Scenario: One life receives equipment

- **WHEN** settlement grants an equipment instance to a surviving identity
- **THEN** that identity owns the equipment
- **AND** sibling character lines and later lives do not receive it

### Requirement: A new life is generated from the current real world

Reincarnation SHALL create a new world identity with a traceable birth, constructed body or other lawful origin, family or institutional context, location and pre-awakening history. At the `宿慧觉醒时间点`, control begins at level 1 with zero current experience, while pre-awakening attributes, relationships, training, work and property MUST have current-world sources. Creation SHALL be deterministic and non-rerollable after commitment.

#### Scenario: No legal identity source exists

- **WHEN** the current world has no valid population, body or institutional source for a new identity
- **THEN** the line enters `awaiting_population`
- **AND** the system does not invent a source-free adult

### Requirement: Knowledge is the only cross-life progression

On death, the character line SHALL retain all acquired memories, world facts, routes, social knowledge, creature knowledge, recipes, skill procedures and story clues with source and historical-version pointers. Level, current experience, attributes, body, equipment, ordinary items, coin, relationships, licenses, profession, office, legend, debts, property and sealed income rights SHALL NOT transfer to the new identity.

#### Scenario: Canon later replaces a remembered match

- **WHEN** a later higher grade changes current canon
- **THEN** the line still remembers its actually experienced version and its source pointer
- **AND** that memory cannot restore old canon, ownership, relationship or authority

### Requirement: Knowledge remains permanent but can become unusable

Knowledge SHALL have no forgetting mechanic or capacity limit. Each record SHALL retain its original proposition and source while current usability is derived from confidence, elapsed world years, changed dependencies and supporting or contradicting checks. A zero-usability record SHALL remain searchable as history but SHALL NOT directly satisfy a current action requirement.

#### Scenario: A remembered route no longer exists

- **WHEN** current world connections contradict an inherited route record
- **THEN** the route knowledge remains in the line
- **AND** it offers verification or discrepancy investigation rather than movement through a nonexistent connection

### Requirement: Raw attributes grow without a hard cap and derive fixed-point effective values

The six raw attributes SHALL be positive integers without a hard maximum. Each level SHALL grant one allocatable raw-attribute point for the current life. Nonlinear consumers SHALL use `EffectiveAttribute100(A) = round(1000 * sqrt(A/10))`, where the stored integer represents hundredths of an effective attribute; ordinary death SHALL remove all allocated points from the next life.

#### Scenario: A raw attribute reaches 160

- **WHEN** the effective value is derived
- **THEN** `EffectiveAttribute100` equals 4000
- **AND** progression remains positive but has lower marginal gain than early points

### Requirement: Experience stores only the current level remainder

Level SHALL begin at 1 with no hard cap. The required experience from level `L` to `L+1` SHALL be `100 + 40*(L-1) + 10*(L-1)^2`. An experience transaction MAY hold temporary pending input, but after settlement it MUST satisfy `0 <= xpRemainder < XPNext(level)` and MUST NOT preserve a spendable lifetime total. Every grant, skill payment, level consumption or delayed sealed reward SHALL append one immutable `ExperienceLedgerEntry` with a real source. An `ARCHIVED_HISTORY_ONLY` entry records late experience for a terminated identity but MUST NOT alter level, remainder, skills or a later life.

#### Scenario: One grant crosses multiple levels

- **WHEN** incoming experience exceeds successive thresholds
- **THEN** the character gains one attribute point for each completed level
- **AND** only the final current-level remainder is stored

#### Scenario: A sealed reward is applied after its beneficiary terminated

- **WHEN** the reward was fixed by an earlier eligible cutoff but reaches the character module after that identity terminated
- **THEN** experience appends one `ARCHIVED_HISTORY_ONLY` ledger entry for the old identity version
- **AND** no old-life level, skill or next-life experience changes

### Requirement: All experience uses one unlock-before-level algorithm

Every match, task and sealed-node experience grant SHALL first process the ordered inherited-skill unlock queue. The head MAY be paid only when its prerequisites are met, the current level's full interval can contain its fixed cost, and current pending experience covers that cost. An unpayable head SHALL not be skipped; if a level threshold is available, the system SHALL level first and retry the head in the new interval.

#### Scenario: A tier-two skill is queued at level one

- **WHEN** the identity receives 100 experience but the fixed skill cost is 120
- **THEN** it cannot spend that level-one interval on the skill
- **AND** it advances to level two with zero remainder

### Requirement: Cross-life skill restoration uses fixed tier costs

Inherited skill knowledge SHALL begin locked. Tier 1 through 10 restoration costs SHALL be exactly 50, 120, 250, 400, 650, 1000, 1400, 2200, 3200 and 4300 experience. Payment SHALL restore the preserved proficiency once, taking the maximum of independently relearned current-life proficiency and preserved proficiency rather than adding them.

#### Scenario: A skill is relearned before restoration

- **WHEN** current-life proficiency is 300 and preserved proficiency is 420 at payment
- **THEN** restored proficiency becomes 420
- **AND** the two values are not summed

### Requirement: Legitimate repeated matches do not reduce experience

Historical nodes SHALL freeze experience scale from `DefaultHeroLevel`, and valid action facts and mission results SHALL grant the full configured experience on every legitimate repeat. Within one match, an unrepeated fact key MAY settle only once; empty casts, stationary loops and repeated text without a new result SHALL create no reward fact. Experience MUST NOT use the repeated-coin debuff.

#### Scenario: A character repeats the same real rescue in a later match

- **WHEN** the later fact ledger independently proves the rescue again
- **THEN** its configured experience is granted at full value
- **AND** only carried coin MAY be reduced by repetition

### Requirement: Skill acquisition and proficiency require real practice

A newly learned skill SHALL require its tier-based training hours, distinct valid practice facts, prerequisites and assessment. Proficiency SHALL range from 0 to 1000 and grow only from effective uses or time- and resource-backed training, subject to per-match and per-day limits. Empty or invalid use SHALL produce no proficiency.

#### Scenario: A player repeats a zero-effect cast

- **WHEN** the target is invalid or no new legal effect occurs
- **THEN** the skill gains zero proficiency
- **AND** any resource consumption follows the action's registered cost timing

### Requirement: Skills are available by state rather than equipment slots

The system SHALL have no skill-equipment bar as an authority rule. A learned and unlocked skill MAY be used whenever its target, range, line of sight, resource, cooldown, body, equipment and world-rule conditions are satisfied. Up to three compatible skills MAY combine according to a registered combination rule, while each component pays its own resource costs.

#### Scenario: A learned skill is not shown in a shortcut bar

- **WHEN** all authoritative use conditions are satisfied
- **THEN** the skill remains a legal action

### Requirement: States and ordinary item effects share typed atomic actions

Every state SHALL define source, target, strength, duration unit, stacking rule, resistance channel, removal and persistence. Every ordinary item SHALL define at least one possible use with target, range, cost timing, effect and failure behavior; all ordinary items MAY be actively used in combat when their conditions are met. Item consumption and effect SHALL commit under the same operation identifier.

#### Scenario: A thrown item misses after leaving the hand

- **WHEN** its definition consumes at action start
- **THEN** the item remains consumed despite the miss
- **AND** the miss cannot trigger a technical refund

### Requirement: Inventory enforces both mass and volume without double movement penalties

Carrying capacity SHALL use real item mass, container volume and current effective strength and physique. The authority calculation SHALL use integer grams: `MassCapacityGram = 10000 + roundHalfUp(2500*EffectiveStrength100/100) + roundHalfUp(1500*EffectivePhysique100/100) + ContainerSupportGram`, with no intermediate one-decimal kilogram rounding. `LoadRatioBp = floor(carriedMassGram*10000/MassCapacityGram)` above 10000 SHALL prevent voluntary movement or entry. Travel-time, movement-speed and stamina multipliers SHALL be calculated once from `LoadRatioBp` in basis points. The character core SHALL return base movement and `LoadRatioBp`; each movement context MUST apply the modifiers exactly once.

#### Scenario: A loaded entry snapshot is used in a match

- **WHEN** the character slice includes `LoadRatioBp = 8000`
- **THEN** the match derives one effective movement modifier from that ratio
- **AND** it does not apply a character-precomputed load penalty a second time

### Requirement: Loadout rules exclude backup equipment but permit found equipment

One identity SHALL have seven armor or accessory positions plus an independent two-hand weapon area. Two one-handed weapons MAY be dual-wielded; one two-handed weapon occupies both hands. Match entry SHALL include only currently equipped gear and ordinary carried items, never stored backup equipment. Equipment obtained inside the match MAY be carried or worn if mass, volume, slots and ownership allow it.

#### Scenario: The player unequips a powerful sword before entry

- **WHEN** the sword is stored at admission time
- **THEN** it is absent from the match inventory
- **AND** the player cannot retrieve it from outside the snapshot

### Requirement: Equipment durability and core failure use one lifecycle

Every weapon, armor piece and accessory SHALL have durability. A durability affix SHALL halve that item's loss using a persisted fractional remainder. When durability crosses from positive to zero, each core SHALL receive one independent 50-percent damage check. If all cores survive, the item MAY be repaired; if any core is damaged, the item SHALL be usable only as a reforge input.

#### Scenario: A three-core item reaches zero durability

- **WHEN** the zero crossing commits
- **THEN** exactly three independent core checks are recorded
- **AND** retrying the event does not reroll or repeat them

### Requirement: Ordinary repair consumes real proportional inputs

An item whose cores all survived MAY be repaired to maximum durability in one atomic operation. Each replenishable material cost SHALL equal that equipment's full-repair recipe multiplied by its missing-durability ratio under an explicit quantity rounding rule; coin SHALL pay only real labor, facility, transport and service charges and MUST NOT replace unavailable material. Ordinary repair MUST NOT consume intact embedded cores.

#### Scenario: An in-match repair is attempted in combat

- **WHEN** the identity is in ordinary, elite or Boss combat or lacks a real repair-capable location
- **THEN** the repair is rejected before material or coin is consumed

#### Scenario: One required material is unavailable

- **WHEN** every other material and the service fee are available but one recipe input is not
- **THEN** the entire repair is rejected atomically
- **AND** the system does not convert the missing material into extra coin cost

### Requirement: Reforging destroys the old instance and creates a traceable successor

An accepted reforge that the player does not cancel SHALL always succeed, while quality, affixes, material loss and core degradation follow the frozen deterministic plan. Submission SHALL freeze `plannedQualityAttemptCount`, stable base-then-expansion core-slot order and a `CoreReplacementPlan`. Each new core SHALL target exactly one damaged old slot or legal expansion slot; a scrapped blueprint-required slot SHALL be replaced one-for-one, while a scrapped expansion slot MAY be abandoned. It SHALL destroy the old equipment identity, produce a newly named equipment identity, preserve a predecessor pointer and inherit exactly one old affix by value-weighted random selection across all old affixes. The ruleset SHALL derive `BaseValueScore` from versioned positive effect budgets minus drawback budgets, derive `RollQualityScore` from the current numeric roll and its declared better direction, calculate `AffixValueScore = ROUND_HALF_UP(7000*BaseValueScore + 3000*RollQualityScore, 10000)`, and calculate `AffixValueTier = clamp(1 + floor(AffixValueScore/200), 1, 5)`. Tier 1 is lowest, tier 5 is highest, and inheritance weights SHALL be `25,16,9,4,1`. An affix definition missing effect budgets, effect directions, numeric bounds or better direction MUST block content publication. An affixless old item SHALL inherit durability. Old quality SHALL be the minimum result quality. Cancellation SHALL return neither old equipment nor materials and SHALL produce no replacement equipment.

#### Scenario: An out-of-match reforge is submitted

- **WHEN** all equipment, materials, cores, service capacity and fee are reserved
- **THEN** the operation locks its world and rule versions and completes after ten real seconds even while the player is offline
- **AND** a technical retry uses the same result rather than consuming inputs again

#### Scenario: Cancellation races the due completion worker

- **WHEN** cancellation and ten-second completion target the same accepted out-of-match reforge
- **THEN** both serialize on the same ReforgeOperation
- **AND** whichever commits first determines the final state
- **AND** a completed operation cannot be cancelled, while a cancelled operation produces no equipment and returns no input

#### Scenario: An in-match reforge lacks enough time

- **WHEN** remaining match time is less than the computed equipment-, artisan- and material-based duration
- **THEN** the operation is rejected before consumption
- **AND** an accepted in-match reforge completes immediately after deducting its full match time and cannot be cancelled

#### Scenario: A required base core is scrapped

- **WHEN** preview marks a blueprint-required old core as scrapped
- **THEN** submission is rejected unless one frozen replacement line maps one real new core to that slot
- **AND** the damaged old core is consumed only as auxiliary material
- **AND** the mapping cannot be changed after the result is known

#### Scenario: A high-value affix is weighted for inheritance

- **WHEN** an old affix has `BaseValueScore=800` and its current roll yields `RollQualityScore=1000`
- **THEN** its value score is 860 and its value tier is 5
- **AND** its inheritance weight is 1 regardless of equipment quality or market price

### Requirement: Irrecoverable equipment has an explicit terminal path

Reforging SHALL remain the only way to make core-damaged equipment usable again. A player MAY instead retire it irreversibly, producing no recovery, or dismantle it through a real versioned service and recipe. Dismantling MAY return only recipe-declared non-core material and detachable intact cores; damaged or scrapped cores SHALL produce no fragments. A retired or dismantled equipment identity SHALL never become usable equipment again.

#### Scenario: A required-core blueprint cannot be refilled

- **WHEN** every required core is scrapped and the identity supplies no legal new core
- **THEN** reforge is rejected before consumption
- **AND** the item may remain stored, be retired, or be dismantled only through a real eligible service

### Requirement: The seven power systems share adjudication but not resource bars

An action MAY use the common competence, force, resistance, margin and loss-of-control result structure, but the seven systems SHALL retain distinct real resources and consequences: innate homeostasis and lineage strain, cultivation qi and meridian strain, arcane aether, media and contract debt, divine authority and oath burden, eldritch resonance, rational-engineering energy, compute and device wear, and cyber charge, heat, wear and permission. Recovery in one system MUST NOT refill another without a registered lossy conversion event.

#### Scenario: An arcane user rests without supplies

- **WHEN** it lacks actual aether and media stock
- **THEN** rest alone does not restore arcane casting resources
- **AND** knowledge of the spell does not create the missing goods

### Requirement: Relationships and legend are sourced canon effects

NPC, region and faction relations SHALL use separate typed facts rather than one universal score. Legend SHALL be the sum and thematic projection of current-canon deeds actually performed by that identity; speech, witnesses, publicity and unexecuted intent SHALL grant no legend. When source canon is replaced, its relation and legend facts SHALL be invalidated or re-sourced through historical inertia and recomputed.

#### Scenario: A former hero's deed is replaced

- **WHEN** new canon states that another actor performed the deed
- **THEN** the former actor loses that deed's current legend contribution
- **AND** personal memory and ordinary settlement remain unchanged

### Requirement: Annual life changes respect active match snapshots

At the daily cutoff, a living identity SHALL receive that day's sealed rewards before annual aging and natural-death results are applied. An idle identity SHALL apply annual changes immediately; an identity in a match SHALL queue them without modifying its snapshot. A queued world-life-change decision SHALL remove eligibility from future reward cutoffs only after the character core accepts its `LifeTerminalDecision`, and it SHALL merge with any accepted match terminal into one death transaction after personal settlement.

#### Scenario: An active identity naturally dies in the new world year

- **WHEN** its match is still using an older living snapshot
- **THEN** the match may finish against that immutable snapshot
- **AND** no later daily sealed reward is issued to the world-dead identity
- **AND** the pending death is applied before its next world action

### Requirement: Character core alone classifies an irreversible life terminal

Only the character core SHALL create a `LifeTerminalDecision`. Its source MUST be an atomically committed match fact or a published world-life-change decision for the exact `identityId + lifeVersion`, MUST explicitly declare `ENDS_LIFE_IDENTITY`, and MUST leave no legal path by waiting, treatment, release, cleansing or another action for the same identity to regain player agency. An accepted decision SHALL classify only as `PHYSICAL_DEATH` or `IRREVERSIBLE_IDENTITY_END`. Unconsciousness, sleep, imprisonment, control, curable petrification, injury, disarmament, office loss, an active match or a temporary resource lock SHALL return `NotTerminal` and MUST NOT stop future entitlement, process estate, archive the life or create a next life.

#### Scenario: A living identity is imprisoned indefinitely but can lawfully be released

- **WHEN** a committed fact removes current action access but a same-identity release path remains legal
- **THEN** character classification returns `NotTerminal(RECOVERY_PATH_EXISTS)`
- **AND** no death transaction, estate operation, entitlement invalidation or reincarnation begins

#### Scenario: A world life-change permanently ends a nonphysical identity

- **WHEN** a published decision declares `ENDS_LIFE_IDENTITY` and proves that the same identity can never regain agency
- **THEN** character classification creates one idempotent `IRREVERSIBLE_IDENTITY_END` decision
- **AND** the normal terminal freeze, estate and succession closure applies

### Requirement: Death leaves assets and social identity in the world

Death SHALL first freeze the identity into `TERMINATING`, revoke new match, trade, service, repair, reforge, skill-unlock and voluntary-transfer authority, and persist one `TerminatingIdentityReceipt` with an immutable `EstateReferenceSnapshot`. It SHALL then stop future sealed income, record cause and location, settle obligations and estate law, terminate and archive the life, retain knowledge on the line and begin deterministic next-life generation. One `DeathTransaction` SHALL be the sole cause authority, and the immutable `LifeTerminationRecord` SHALL reference that transaction without duplicating a cause or a mutable next-identity field. If a lawful next identity is generated later, the character core SHALL append exactly one immutable `LifeSuccessionLink` from the termination record and previous identity to that next identity. Property SHALL remain with its world location, co-owner, creditor, will, heir or custodian; the next identity SHALL not be an automatic heir and MAY reacquire old assets only through normal world actions.

#### Scenario: A new life remembers an old vault

- **WHEN** it travels to the vault with inherited knowledge
- **THEN** current ownership, locks, law and occupants determine access
- **AND** shared `CharacterLine` identity alone grants no control

#### Scenario: The world has no lawful next-life source yet

- **WHEN** the old life has been terminated but the current world cannot supply a lawful population, body or institutional origin
- **THEN** the line remains `awaiting_population` and the immutable termination record is not modified
- **AND** the eventual next identity creates one `LifeSuccessionLink` after lawful generation

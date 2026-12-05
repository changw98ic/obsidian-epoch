## ADDED Requirements

### Requirement: One canonical snapshot drives ending, settlement, solidification, and result
The terminal service SHALL read one immutable ordered snapshot of task definition, frozen historical world slice, accepted canonical events, main progress, extra progress, identity facts, and attributed ledger entries. The terminal record, settlement, shared-world solidification facts, immutable result snapshot, and projection outbox SHALL be derived from that snapshot and committed as one logical transaction.

#### Scenario: Terminal commit succeeds
- **WHEN** a terminal reason is accepted
- **THEN** exactly one terminal record, settlement, result snapshot, and settlement-keyed solidification batch exist
- **THEN** all of them cite the same event watermark and match version

#### Scenario: Commit fails before completion
- **WHEN** any authoritative part of the terminal transaction cannot be persisted
- **THEN** no partial reward, loss, world fact, settlement, or public result is exposed
- **THEN** retry uses the same frozen event snapshot or fails closed for operator recovery

### Requirement: Historical actions do not mutate the shared world before settlement
All in-match action consequences SHALL first exist inside the match's frozen historical context. They MUST NOT directly advance the live shared-world clock or write unreviewed narrative claims into shared-world state. Only the terminal solidification decision may promote supported canonical outcomes.

#### Scenario: Action changes the mirror
- **WHEN** an accepted action changes a resource, relationship, location, target, or identity fact in the historical match
- **THEN** that change is visible to later actions in the same match
- **THEN** the corresponding shared-world projection remains unchanged until terminal settlement

#### Scenario: Narrative claims a world change
- **WHEN** generated prose says a faction fell or a region changed but no canonical event supports it
- **THEN** no shared-world fact is created
- **THEN** the result either omits the claim or labels the attempted outcome as unconfirmed

### Requirement: Solidification is evidence-based and causally valid
Every promoted shared-world change SHALL cite its source match events, rule, affected entity, before value, delta or transition, and after value. The solidifier SHALL reject unsupported, contradictory, duplicate, or historically impossible promotion. A historical outcome may affect the present only through an explicit supported causal rule.

#### Scenario: Supported historical consequence is promoted
- **WHEN** canonical match events satisfy a solidification rule
- **THEN** the settlement records the exact present-world entity and change
- **THEN** the shared canonical event is keyed by settlement ID and source event IDs

#### Scenario: Historical outcome has no present-world effect
- **WHEN** an in-match fact is real inside the historical mirror but no solidification rule maps it to the shared world
- **THEN** it remains part of the match history and result explanation
- **THEN** worldChanges explicitly says that it produced no shared-world change

#### Scenario: Delivery is retried
- **WHEN** a projection consumer receives the same settlement outbox item more than once
- **THEN** the settlement key makes delivery idempotent
- **THEN** no resource, relationship, region, or identity change is duplicated

### Requirement: Settlement uses a closed attributed ledger
The settlement SHALL enumerate every match-attributed resource, currency, item, progression, identity, NPC, faction, region, and reward change. For numeric values, before plus delta SHALL equal after. For state transitions, before, cause, and after SHALL be explicit. A category with no change SHALL state no change rather than disappearing when the absence matters.

#### Scenario: Costs and rewards coexist
- **WHEN** a completed mission consumed supplies and earned a reward
- **THEN** both losses and gains appear as separate ledger lines with source events
- **THEN** the net total is reproducible from those lines

#### Scenario: Unrelated event occurs concurrently
- **WHEN** another match or live-world process changes the same projection outside this match attribution
- **THEN** the Journey settlement includes only its own source-event closure
- **THEN** projection application uses version checks without stealing unrelated changes

#### Scenario: Duplicate source appears
- **WHEN** two projections reference the same canonical source event
- **THEN** the closed ledger counts it once

### Requirement: Main-completed settlement grants only earned outcomes
For main_completed, settlement SHALL preserve all committed costs and consequences, grant the configured main reward once, grant only completed extra rewards, evaluate conduct separately, and solidify only supported world changes. Evaluation MUST NOT revoke the main completion fact.

#### Scenario: Ordinary main completion
- **WHEN** every main requirement group is complete and the identity survives
- **THEN** the configured main reward is granted once
- **THEN** completed extras and all costs are listed separately

#### Scenario: Fatal final completion
- **WHEN** the final accepted action completes the main and kills the identity
- **THEN** main rewards and eligible extra rewards are granted according to the frozen task rules
- **THEN** death losses and identityOutcome=killed are also applied and listed
- **THEN** endReason remains main_completed

### Requirement: Non-completion endings never grant an unearned main reward
For identity_killed, main_blocked, and timed_out, settlement SHALL preserve already committed action outcomes and completed extra rewards but SHALL NOT grant the main-completion reward. Only an explicit frozen server-withdrawal compensation rule may grant compensation for main_blocked, and it SHALL be labeled compensation rather than success reward.

#### Scenario: Identity is killed before completion
- **WHEN** endReason is identity_killed
- **THEN** no main reward is granted
- **THEN** committed gains, costs, completed extras, death losses, and supported world changes remain

#### Scenario: Main is forcibly blocked
- **WHEN** endReason is main_blocked
- **THEN** the result names the blocking fact and unfinished requirement
- **THEN** only configured withdrawal compensation, if any, is granted

#### Scenario: Real interaction time expires
- **WHEN** endReason is timed_out
- **THEN** no main reward or invented completion is granted
- **THEN** all outcomes committed before the deadline remain in the ledger

### Requirement: Extra objectives settle independently
Each extra objective SHALL record completed or unfinished, supporting events, reward rule, granted reward or explicit no-reward reason, and any supported consequence. Extra settlement MUST NOT change endReason or main progress.

#### Scenario: Extra completes before main failure
- **WHEN** an extra objective completed before the identity was killed, the main was blocked, or time expired
- **THEN** its configured earned reward is preserved unless a frozen rule explicitly makes it survival-contingent
- **THEN** the main still ends under the applicable non-completion reason

### Requirement: Result prose cannot control settlement
Story generation, evaluation wording, HTML, Agent summaries, and action-review text SHALL read authoritative settlement data but MUST NOT create, remove, rename, or recalculate any gain, loss, identity outcome, world change, progress value, or end reason.

#### Scenario: Story generation fails
- **WHEN** narrative generation times out or returns invalid content
- **THEN** terminal settlement and solidification still commit from structured facts
- **THEN** the result uses a deterministic factual fallback story

#### Scenario: Story contradicts the ledger
- **WHEN** generated prose conflicts with a canonical amount or outcome
- **THEN** validation rejects the prose and uses the structured factual fallback

### Requirement: Settlement and solidification survive restart exactly once
Terminal recovery SHALL detect incomplete projection delivery by settlement ID and resume it without rerunning action rules, changing the event watermark, or producing a second result.

#### Scenario: Process stops after canonical commit
- **WHEN** the process crashes after authoritative settlement commits but before HTML or another projection acknowledges delivery
- **THEN** startup recovery republishes the same outbox records
- **THEN** the public result URL and authoritative values remain unchanged

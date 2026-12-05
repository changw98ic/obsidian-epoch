## ADDED Requirements

### Requirement: Result material is assembled only from committed records
The result projection SHALL assemble one immutable story material package from the frozen MatchResult, ordered FactLedger, final mission outcome, actual terminal reason, MatchEvaluation, PersonalSettlementReceipt, external-inflow receipts, CanonDecision, canon-bound effect receipts, and resulting world revision references. It SHALL distinguish a prior `MissionReadiness` display from the accepted conclusion or other event that actually ended the match. Every material entry SHALL retain stable source references, entity IDs, exact quantities, temporal order, visibility, and causal links. Uncommitted intents, model reasoning, hidden facts not learned in the match, client text, and projected prose MUST NOT enter the material package as outcomes.

#### Scenario: Canon arbitration is still pending
- **WHEN** personal settlement is complete but no CanonDecision exists
- **THEN** the material package includes the personal result and an explicit canon-pending state
- **THEN** it contains no assumed world change, seal, legend, relationship, or key-item outcome

### Requirement: Story highlights are selected by causal significance
The story builder SHALL score committed candidate highlights from causal centrality, stakes, irreversibility, character choice, and novelty using the versioned integer formula. It SHALL choose at most twelve highlights in causal order. If at least four qualified highlights exist, it SHALL use at least four; if fewer exist, it SHALL use only the available qualified facts and MUST NOT invent filler. Repeated facts with the same causal role SHALL be merged or omitted without changing their meaning.

#### Scenario: Match has eight meaningful and forty routine facts
- **WHEN** the material package is ranked
- **THEN** the story plan contains the meaningful causal sequence rather than a chronological dump of all routine ticks
- **THEN** no more than twelve highlights are selected

#### Scenario: Early terminal has only three meaningful facts
- **WHEN** death ends the match before a fourth qualified highlight exists
- **THEN** the story uses those three facts and does not fabricate another event

### Requirement: Generated story cannot create or alter gameplay facts
A narrative model MAY transform the selected material into readable Chinese prose, but every named person, place, faction, item, quantity, action result, injury, death, mission result, grade, reward, canon state, seal, and world change SHALL match the material package. The validator SHALL reject prose that adds, removes, reverses, merges, or changes any authoritative fact. Rejected prose MUST NOT modify the match result, settlement, canon decision, world version, or any future model prompt.

#### Scenario: Model invents a legendary sword reward
- **WHEN** generated prose names a legendary sword absent from PersonalSettlementReceipt
- **THEN** validation rejects that story version
- **THEN** no sword is created and the authoritative result remains unchanged

#### Scenario: Model changes 180 rescued civilians to 200
- **WHEN** the material records `180/200` rescued but prose says all `200` survived
- **THEN** validation rejects the numerical contradiction

#### Scenario: Model says the 180th rescue automatically ended the match
- **WHEN** the ledger shows `SUCCESS_READY` at `180/200`, later continued actions, and an accepted `CONCLUDE_MATCH`
- **THEN** validation rejects prose that says crossing `180` automatically ended the match
- **THEN** valid prose distinguishes task readiness, continued play, and the later explicit conclusion

#### Scenario: Model turns Greyport S into a lossless ending
- **WHEN** accepted S material contains three voluntary anchor intents, `fused_underharbor_seal`, west deep-water berth closure, and `harborThroughputBp=6500`
- **THEN** validation rejects prose that leaves the old tide bell fully usable, keeps all berths open, or says Greyport paid no permanent cost
- **THEN** the fallback story states the irreversible navigation loss from the authoritative world effects

### Requirement: Deterministic fallback story always exists
If the model is unavailable, times out, returns empty text, leaks forbidden internal fields, or fails validation, the server SHALL generate a deterministic Chinese fallback from the same selected highlights. The fallback SHALL state the historical situation, the player's decisive actions, their consequences, and the terminal outcome without internal IDs or unsupported decoration. Story generation failure MUST NOT block settlement completion or result availability.

#### Scenario: Narrative provider is offline
- **WHEN** the result reaches story generation and the provider call fails
- **THEN** the server stores or renders the deterministic fallback story
- **THEN** the result URL remains available and all authoritative stages keep their committed status

### Requirement: Player result uses a fixed story-first order
The default player result SHALL display sections in this exact order: historical-match story; evaluation and terminal outcome; canon, rejection, pending, or seal state; personal gains and losses; accepted or pending world changes; collapsed audit details. The story SHALL be the primary reading experience and MUST NOT be preceded by raw event logs, internal validation, task requirement groups, debug scores, schema names, or implementation phases.

#### Scenario: Player opens an A-grade Greyport result
- **WHEN** the public result page loads
- **THEN** the first gameplay content is the coherent Greyport story
- **THEN** the A grade, canon replacement, personal rewards, and world changes appear afterward in the fixed order

### Requirement: Result distinguishes personal outcome from shared history outcome
The result model SHALL separately state what happened to the character, what the character permanently gained or lost, whether CandidateHistory was accepted, rejected, pending, or pending repair, and which shared-world effects actually committed. A personal success MUST NOT be described as canon when arbitration rejected it; a canon failure MUST NOT be described as loss of already committed personal rewards.

#### Scenario: C-grade resource run cannot replace A canon
- **WHEN** the character survives and carries rewards but CanonDecision rejects the lower-grade candidate
- **THEN** the result states that personal rewards were retained and shared history did not change
- **THEN** it does not call the candidate the new canon

### Requirement: Public and owner views expose only authorized data
The owner view SHALL include exact personal settlement lines, known facts, discovered entities, and actionable post-match state. A public result MAY expose the story, grade, canon state, and explicitly public world consequences, but MUST NOT expose hidden NPC policy, undiscovered facts, private knowledge, seed material, authentication data, unrevealed key-item custody, or private inventory details. Both views SHALL reference the same immutable result ID and authoritative hashes.

#### Scenario: Public reader opens an assassination result
- **WHEN** the result contains a still-secret accomplice known only to the character
- **THEN** the public view omits the accomplice identity unless a committed public-revelation fact exists
- **THEN** the owner view may show the learned secret with its source

### Requirement: Audit view preserves complete traceability without becoming the default story
An authorized audit view SHALL expose ordered intents, resolutions, costs, outcome facts, random commitments, mission predicates, derived readiness transitions, accepted conclusion or other terminal source, evaluation evidence, settlement lines, external-inflow records, canon comparison, inertia plan, and stage receipts. Every displayed summary value SHALL link to its source records. The audit view MUST NOT be used as the default player narrative and MUST NOT offer a way to edit or replay authoritative facts.

#### Scenario: Reviewer investigates an S grade
- **WHEN** an authorized reviewer opens audit mode
- **THEN** the reviewer can trace every score dimension and S eligibility condition to committed fact IDs
- **THEN** changing browser fields cannot alter the stored evaluation or canon decision

### Requirement: Read projections and stories are disposable
Active-match views, fixed-result views, story text, search documents, and public pages SHALL be rebuildable from authoritative events and immutable result snapshots. Deleting and rebuilding projections MUST reproduce the same structured result, stage state, entities, numbers, and fallback story. Regenerating optional prose MAY create a new validated presentation version but MUST NOT replace source facts or change gameplay state.

#### Scenario: Result projections are deleted
- **WHEN** operators rebuild all result and story projections from authoritative storage
- **THEN** the same result ID, grade, terminal, settlement, canon state, and world references reappear
- **THEN** no gameplay event or reward is appended by the rebuild

### Requirement: Final results do not resume ended matches
An ended result SHALL be permanently read-only. The player interface MAY offer a new current-world task request, but it MUST NOT offer or accept continuation, recall, resume, branch reopening, extra action, or a hidden old-match mutation. A new match SHALL obtain a new task offer and fresh world and character slices.

#### Scenario: Player requests another action from the result page
- **WHEN** the ended match ID is submitted to an action endpoint
- **THEN** the server returns `MATCH_ENDED`
- **THEN** the result, facts, settlement, canon state, and story remain unchanged

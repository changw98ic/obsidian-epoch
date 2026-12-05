## ADDED Requirements

### Requirement: The main mission is the first and authoritative layer
Every active and ended Journey projection SHALL present the main mission before time, extra objectives, story, action history, or evaluation. The main mission SHALL include title, objective, successCondition, whyItMatters, historicalSetting, server-issued start and objective location references, and a server-owned acyclic requirement graph. The graph SHALL contain between one and ten requirement groups. Each branch group SHALL contain two to four routes, each route SHALL contain one to six child tasks, and the complete graph SHALL contain no more than 24 branch child tasks across all routes.

#### Scenario: Agent asks what the player is doing
- **WHEN** an Agent reads journey_status or briefing during a match
- **THEN** the first substantive section identifies the main mission, exact success condition, current main requirement, and progress
- **THEN** extra objectives and narrative context are presented later and explicitly labeled secondary

#### Scenario: Main definition is invalid
- **WHEN** a generated task lacks a concrete objective, verifiable success condition, importance, reachable first requirement, or valid branch graph
- **THEN** it cannot be offered or selected

#### Scenario: Main graph exceeds a public result bound
- **WHEN** a generated task has more than ten requirement groups, more than four routes in one branch, more than six child tasks in one route, or more than 24 branch child tasks in total
- **THEN** task validation rejects it before publication
- **THEN** result compaction never has to discard a completed main requirement

### Requirement: Main progress uses fixed requirement groups
At match creation, the server SHALL freeze a stable ordered list of main requirement groups. A linear requirement is one group. A branch group is one group regardless of how many child tasks each route contains. mainProgress SHALL report completedRequirementCount, totalRequirementCount, percent, completedRequirements, currentRequirement, and unfinishedRequirements. Percent SHALL equal floor(100 multiplied by completedRequirementCount divided by totalRequirementCount).

#### Scenario: Linear progress is calculated
- **WHEN** two of five frozen main requirement groups are complete
- **THEN** the state reports 2 of 5 and 40 percent

#### Scenario: Branch route lengths differ
- **WHEN** one branch contains two child tasks and another contains four
- **THEN** the containing branch group still contributes exactly one unit to totalRequirementCount
- **THEN** route length cannot inflate or reduce the main progress denominator

#### Scenario: No main requirement exists
- **WHEN** task validation encounters an empty main graph
- **THEN** selection fails rather than constructing zero-denominator or automatically complete progress

### Requirement: Branch tasks remain visible with truthful counting state
Every branch child task SHALL expose status as completed or unfinished, routeState as pending, selected, or unselected, and countsTowardProgress. Before a route is committed, all alternative child tasks SHALL be pending and not count individually. The route selector SHALL sort qualifying candidates by acceptedActionSequence, canonicalEventSequence, and frozen routeOrder and atomically select the unique lowest candidate. Selected child tasks SHALL have countsTowardProgress=true; unselected child tasks SHALL remain status=unfinished and countsTowardProgress=false.

#### Scenario: One route is selected
- **WHEN** a canonical action result commits route A
- **THEN** every route-A child task is marked selected and participates in deciding whether its branch group is complete
- **THEN** every route-B child task is displayed as unfinished and unselected with countsTowardProgress=false

#### Scenario: One event batch qualifies multiple routes
- **WHEN** one accepted action batch contains facts that qualify more than one pending route
- **THEN** the earliest canonicalEventSequence wins
- **THEN** if the same canonical event qualifies multiple routes, the lowest frozen routeOrder wins
- **THEN** exactly one route is selected and the decision cannot later switch

#### Scenario: Qualifying events replay out of delivery order
- **WHEN** an observer receives qualifying canonical events in a different delivery order during recovery
- **THEN** it sorts by acceptedActionSequence, canonicalEventSequence, and routeOrder before projection
- **THEN** it reconstructs the same selected route

#### Scenario: Unselected task is displayed in the result
- **WHEN** a match ends after route A was selected
- **THEN** route-B tasks remain visible under unselected tasks as unfinished
- **THEN** none of them appears in the progress numerator or denominator

#### Scenario: Match ends before a route is selected
- **WHEN** death, blocking, or timeout occurs while a branch group is unresolved
- **THEN** the branch group remains one unfinished counted requirement
- **THEN** all child routes are shown as unfinished and not selected, with an explanation that no route was committed

#### Scenario: Branch group completes
- **WHEN** every required child task on the selected route has server-confirmed completion evidence
- **THEN** the branch group contributes one completed requirement
- **THEN** sibling unselected tasks remain unfinished and uncounted

### Requirement: Only canonical server facts advance the main mission
The main progress projector SHALL consume only idempotent canonical events produced or confirmed by authoritative game rules in the frozen match context. Player prose, Agent claims, generated narrative, result copy, UI state, and model confidence MUST NOT directly complete a requirement.

#### Scenario: Free-form action succeeds
- **WHEN** act_journey resolves a natural-language intent into canonical facts that satisfy a current requirement
- **THEN** the Journey event observer attributes those facts to the active match and advances progress once

#### Scenario: A domain MCP tool supplies evidence
- **WHEN** an authorized inventory, movement, social, combat, trade, investigation, or other domain operation emits a canonical fact for the current identity in the active historical match
- **THEN** the same observer evaluates it against the frozen main graph
- **THEN** progress handling is identical to evidence from act_journey

#### Scenario: Agent says the task is complete without evidence
- **WHEN** an intent or narrative asserts success but adjudication emits no qualifying canonical fact
- **THEN** main progress does not change
- **THEN** the response explains what was attempted and what verifiable condition remains unmet

#### Scenario: Evidence is delivered twice
- **WHEN** the same source event is observed more than once
- **THEN** it can complete a requirement at most once

### Requirement: Main completion has the highest product priority
main_completed SHALL become eligible only when every frozen main requirement group is complete. Scores, story quality, extra objectives, optional discoveries, return location, or evaluation MUST NOT replace a missing main requirement and MUST NOT reverse a completed main mission.

#### Scenario: Every main group is complete
- **WHEN** the final qualifying canonical event completes the last main requirement group
- **THEN** progress becomes 100 percent
- **THEN** terminal evaluation considers main_completed before every competing end reason

#### Scenario: Extras are complete but main is not
- **WHEN** all extra objectives are complete and at least one main requirement group remains unfinished
- **THEN** the main mission remains incomplete
- **THEN** extra completion does not change main progress

#### Scenario: Evaluation is low after success
- **WHEN** all main requirements are complete but costs or conduct produce a low evaluation
- **THEN** the end reason remains main_completed
- **THEN** the low evaluation appears only as an assessment and consequence

### Requirement: Extra objectives are isolated and secondary
Extra objectives SHALL use a separate definition, event stream, progress summary, reward rule, and display section. Each extra objective SHALL say why it exists and whether it was completed. Its completion, score, and reward MUST NOT count toward main progress or directly choose an end reason. Canonical lethal, permanently blocking, or deadline facts produced while pursuing an extra objective SHALL still enter the common terminal service.

#### Scenario: Extra objective changes state
- **WHEN** canonical evidence completes an extra objective
- **THEN** only extra-objective progress and eligible extra reward change
- **THEN** main counts and percent remain unchanged

#### Scenario: Identity is killed while pursuing an extra
- **WHEN** an action aimed only at an extra objective emits a canonical killed event for the current identity
- **THEN** the extra completion state itself does not choose the ending
- **THEN** the killed event still ends the unfinished match as identity_killed

#### Scenario: Extra action blocks the main
- **WHEN** an action aimed at an extra objective emits canonical facts that permanently close every main route
- **THEN** those blocking facts still make main_blocked eligible
- **THEN** the extra's score or reward remains irrelevant to the end reason

#### Scenario: Status is serialized
- **WHEN** active state is returned
- **THEN** mainMission and mainProgress precede extraObjectives
- **THEN** the response contains no combined mission percentage

### Requirement: Active status tells the player the current requirement without prescribing an option
journey_status SHALL show the first reachable unfinished main requirement, concrete known obstacles, currentLocation, objectiveLocations, knownReachableLocations, real time remaining, game-world duration, completed and unfinished requirements, all branch tasks with their counting state, and secondary objectives. Every location SHALL use a server-issued tool-usable reference. It SHALL NOT generate action options, a nextAction field, an option list, or a claim that only one method is allowed.

journey_status SHALL accept no client identity or arbitrary match selector. The server SHALL resolve the current active match from authentication. Its active response SHALL contain schemaVersion, matchId, matchVersion, status, mainMission, mainProgress, locationContext, historicalMirrorTimeWindow, timeLimitGameDays, realTimeLimitSeconds, dueAtRealTime, remainingRealSeconds, extraObjectives, and boundedRecentConsequences. With no active match it SHALL return noActiveMatch=true and, when present, only the current identity's most recent ended match ID, end reason, and result URL.

#### Scenario: Player asks what to do now
- **WHEN** the Agent renders active status
- **THEN** it first states the concrete current main requirement and success evidence still needed
- **THEN** it includes the current and relevant objective location IDs needed by the Agent's available MCP tools
- **THEN** it explains that the Agent may attempt any lawful method through available MCP capabilities

#### Scenario: No known method exists yet
- **WHEN** the current requirement is reachable but the server has no prescribed action
- **THEN** status describes the goal and obstacle truthfully
- **THEN** it does not invent menu choices or declare the main blocked

#### Scenario: No match is active
- **WHEN** an authenticated current identity has no in-progress Journey
- **THEN** journey_status returns noActiveMatch=true
- **THEN** it does not accept a client match ID to read another private match
- **THEN** it may return only that identity's most recent ended result reference

### Requirement: Main-first ordering is enforced across every projection
MCP responses, HTTP responses, Agent Console, server HTML, albums, briefings, and published examples SHALL preserve the same main-first semantic order. A lower section MUST NOT visually or textually outrank the main mission, ending, or settlement.

#### Scenario: Desktop and mobile rendering
- **WHEN** active or ended state is rendered at supported desktop or mobile widths
- **THEN** heading order and document order put main content first
- **THEN** extra objectives and action review remain secondary even if styling fails

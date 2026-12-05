import type {
  JourneyGradeEvidence,
  JourneyGradeObjectiveEvidence,
} from "../../lib/epoch/journeySettlementRules.ts";

export interface CompleteJourneyGradeEvidenceInput {
  readonly mainObjectiveIds?: readonly string[];
  readonly unlockedMainObjectiveIds?: readonly string[];
  readonly sideObjectiveIds?: readonly string[];
  readonly mainCompleted?: boolean;
  readonly sideCompleted?: boolean;
  readonly actionIds?: readonly string[];
  readonly risk?: "low" | "medium" | "high";
  readonly actionsSucceeded?: boolean;
  readonly exceptionalSuccess?: boolean;
  readonly executionQualityBps?: number;
}

function objectiveEvidence(
  objectiveIds: readonly string[],
  kind: JourneyGradeObjectiveEvidence["kind"],
  completed: boolean,
): readonly JourneyGradeObjectiveEvidence[] {
  return objectiveIds.map((objectiveId) => ({
    objectiveId,
    kind,
    applicable: true,
    completed,
    evidenceRefs: [`evidence:objective:${objectiveId}`],
  }));
}

export function makeCompleteJourneyGradeEvidence(
  input: CompleteJourneyGradeEvidenceInput = {},
): JourneyGradeEvidence {
  const mainCompleted = input.mainCompleted ?? true;
  const sideCompleted = input.sideCompleted ?? true;
  const actionIds = input.actionIds ?? ["evt_action_001"];
  return {
    executionQualityBps: input.executionQualityBps ?? 10_000,
    objectives: [
      ...objectiveEvidence(input.mainObjectiveIds ?? ["main_001"], "main", mainCompleted),
      ...objectiveEvidence(input.unlockedMainObjectiveIds ?? [], "unlocked_main", mainCompleted),
      ...objectiveEvidence(input.sideObjectiveIds ?? [], "side", sideCompleted),
    ],
    actions: actionIds.map((actionId) => ({
      actionId,
      risk: input.risk ?? "high",
      succeeded: input.actionsSucceeded ?? true,
      exceptionalSuccess: input.exceptionalSuccess ?? true,
      evidenceRefs: [`evidence:action:${actionId}`],
    })),
    majorWorldImpact: {
      achieved: false,
      evidenceRefs: [],
    },
  };
}

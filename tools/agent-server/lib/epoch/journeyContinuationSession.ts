import {
  createHash,
  createHmac,
  timingSafeEqual,
} from "node:crypto";

export type JourneyContinuationStatus = "ready" | "claimed" | "expired" | "revoked";

export const DEFAULT_JOURNEY_CONTINUATION_SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1_000;

export interface JourneyContinuationNextAction {
  readonly label: string;
  readonly instruction: string;
}

export interface PublicJourneyContinuation {
  readonly continuationId: string;
  readonly identityName: string;
  readonly previousSummary: string;
  readonly nextAction: JourneyContinuationNextAction;
  readonly status: JourneyContinuationStatus;
  readonly expiresAt: string;
}

export interface JourneyContinuationPlayerAuth {
  readonly kind: "player" | "bootstrap";
  readonly explorerId?: string;
  readonly ownedAgentIds?: readonly string[];
}

export interface JourneyContinuationClaimResult {
  readonly claimId: string;
  readonly continuationId: string;
  readonly journeyId: string;
  readonly agentId: string;
  readonly identityName: string;
  readonly previousSummary: string;
  readonly nextAction: JourneyContinuationNextAction;
  readonly resumeContext: string;
  readonly expiresAt: string;
  readonly duplicate: boolean;
}

export interface PrepareJourneyContinuationInput {
  readonly journeyId: string;
  readonly agentId: string;
  readonly ownerExplorerId: string;
  readonly identityName: string;
  readonly previousSummary: string;
  readonly nextAction: JourneyContinuationNextAction;
  readonly expiresAt: string;
}

export interface CreateJourneyContinuationInput extends PrepareJourneyContinuationInput {
  readonly resultPageId: string;
}

/**
 * Private staging value. Preparing it allocates public data but performs no
 * store mutation, so a result-page draft cannot leave an orphaned session.
 */
export interface PreparedJourneyContinuation extends PrepareJourneyContinuationInput {
  readonly continuationId: string;
  readonly createdAt: string;
}

/** @internal Persisted private record; never return this shape from public adapters. */
export interface StoredJourneyContinuation extends PreparedJourneyContinuation {
  readonly resultPageId: string;
  readonly status: JourneyContinuationStatus;
  readonly claimedAt?: string;
  readonly claimId?: string;
  readonly claimIdempotencyKey?: string;
  readonly claimSubjectHash?: string;
  readonly signedResumeContext?: string;
  readonly revokedAt?: string;
}

/** @internal Persisted claim replay record; contains the signed private result. */
export interface StoredJourneyContinuationClaim {
  readonly continuationId: string;
  readonly subjectHash: string;
  readonly result: JourneyContinuationClaimResult;
}

export interface JourneyContinuationStoreTransaction {
  readonly get: (continuationId: string) => StoredJourneyContinuation | undefined;
  readonly getByJourneyId: (journeyId: string) => StoredJourneyContinuation | undefined;
  readonly getClaim: (idempotencyKey: string) => StoredJourneyContinuationClaim | undefined;
  readonly insert: (record: StoredJourneyContinuation) => void;
  readonly update: (record: StoredJourneyContinuation) => void;
  readonly saveClaim: (idempotencyKey: string, claim: StoredJourneyContinuationClaim) => void;
}

export interface JourneyContinuationStore {
  readonly transaction: <T>(operation: (transaction: JourneyContinuationStoreTransaction) => T) => T;
}

export interface JourneyContinuationService {
  readonly prepareSession: (input: PrepareJourneyContinuationInput) => PreparedJourneyContinuation;
  readonly createPreparedSession: (
    prepared: PreparedJourneyContinuation,
    resultPageId: string,
  ) => PublicJourneyContinuation;
  readonly createSession: (input: CreateJourneyContinuationInput) => Promise<PublicJourneyContinuation>;
  readonly readPublic: (continuationId: string) => Promise<PublicJourneyContinuation>;
  readonly claim: (
    input: { readonly continuationId: string; readonly idempotencyKey: string },
    auth?: JourneyContinuationPlayerAuth,
  ) => Promise<JourneyContinuationClaimResult>;
  readonly revoke: (continuationId: string) => Promise<void>;
  readonly verifyResumeContext: (
    resumeContext: string,
    auth?: JourneyContinuationPlayerAuth,
  ) => Promise<{
    readonly continuationId: string;
    readonly journeyId: string;
    readonly agentId: string;
    readonly claimId: string;
  }>;
}

export interface JourneyContinuationServiceOptions {
  readonly store: JourneyContinuationStore;
  readonly signingKey: {
    readonly keyId: string;
    readonly secret: string;
  };
  readonly now: () => string;
  readonly publicIdFactory: () => string;
  readonly claimIdFactory: () => string;
  readonly logger?: (entry: Readonly<Record<string, unknown>>) => void;
}

interface ResumeContextClaims {
  readonly kind: "journey_continuation_resume";
  readonly version: 1;
  readonly keyId: string;
  readonly continuationId: string;
  readonly journeyId: string;
  readonly agentId: string;
  readonly claimId: string;
  readonly contextHash: `sha256:${string}`;
  readonly issuedAt: string;
  readonly expiresAt: string;
}

function continuationError(code: string): never {
  throw new Error(code);
}

function requiredText(value: unknown, field: string, maxLength: number): string {
  if (typeof value !== "string" || !value.trim() || value.trim().length > maxLength) {
    continuationError(`continuation_${field}_invalid`);
  }
  return value.trim();
}

function canonicalIso(value: unknown, field: string): string {
  const text = requiredText(value, field, 40);
  const timestamp = Date.parse(text);
  if (!Number.isFinite(timestamp)) continuationError(`continuation_${field}_invalid`);
  return new Date(timestamp).toISOString();
}

function publicId(value: unknown): string {
  const id = requiredText(value, "request", 200);
  if (!/^[A-Za-z0-9_-]{16,200}$/u.test(id)) continuationError("continuation_request_invalid");
  return id;
}

function stableJson(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(stableJson).join(",")}]`;
  if (value && typeof value === "object") {
    return `{${Object.entries(value as Record<string, unknown>)
      .sort(([left], [right]) => left.localeCompare(right))
      .map(([key, entry]) => `${JSON.stringify(key)}:${stableJson(entry)}`)
      .join(",")}}`;
  }
  return JSON.stringify(value);
}

function sha256(value: string): `sha256:${string}` {
  return `sha256:${createHash("sha256").update(value).digest("hex")}`;
}

function shortHash(value: string): string {
  return createHash("sha256").update(value).digest("hex").slice(0, 12);
}

function publicView(record: StoredJourneyContinuation): PublicJourneyContinuation {
  return Object.freeze({
    continuationId: record.continuationId,
    identityName: record.identityName,
    previousSummary: record.previousSummary,
    nextAction: record.nextAction,
    status: record.status,
    expiresAt: record.expiresAt,
  });
}

function normalizedPrepared(
  input: PrepareJourneyContinuationInput,
  continuationId: string,
  createdAt: string,
): PreparedJourneyContinuation {
  const expiresAt = canonicalIso(input.expiresAt, "expires_at");
  return Object.freeze({
    continuationId: publicId(continuationId),
    journeyId: requiredText(input.journeyId, "request", 200),
    agentId: requiredText(input.agentId, "request", 200),
    ownerExplorerId: requiredText(input.ownerExplorerId, "request", 200),
    identityName: requiredText(input.identityName, "request", 160),
    previousSummary: requiredText(input.previousSummary, "request", 1_000),
    nextAction: Object.freeze({
      label: requiredText(input.nextAction?.label, "request", 240),
      instruction: requiredText(input.nextAction?.instruction, "request", 1_000),
    }),
    createdAt: canonicalIso(createdAt, "created_at"),
    expiresAt,
  });
}

function samePreparedRecord(
  existing: StoredJourneyContinuation,
  prepared: PreparedJourneyContinuation,
  resultPageId: string,
): boolean {
  return stableJson({
    continuationId: existing.continuationId,
    journeyId: existing.journeyId,
    resultPageId: existing.resultPageId,
    agentId: existing.agentId,
    ownerExplorerId: existing.ownerExplorerId,
    identityName: existing.identityName,
    previousSummary: existing.previousSummary,
    nextAction: existing.nextAction,
    createdAt: existing.createdAt,
    expiresAt: existing.expiresAt,
  }) === stableJson({ ...prepared, resultPageId });
}

function assertPlayerOwnership(
  record: StoredJourneyContinuation,
  auth?: JourneyContinuationPlayerAuth,
): asserts auth is JourneyContinuationPlayerAuth & {
  readonly kind: "player";
  readonly explorerId: string;
  readonly ownedAgentIds: readonly string[];
} {
  if (!auth || auth.kind !== "player" || !auth.explorerId || !Array.isArray(auth.ownedAgentIds)) {
    continuationError("player_auth_required");
  }
  if (auth.explorerId !== record.ownerExplorerId || !auth.ownedAgentIds.includes(record.agentId)) {
    continuationError("continuation_identity_mismatch");
  }
}

function encode(value: string | Uint8Array): string {
  return Buffer.from(value).toString("base64url");
}

function decode(value: string): string {
  return Buffer.from(value, "base64url").toString("utf8");
}

export function createInMemoryJourneyContinuationStore(): JourneyContinuationStore {
  let records = new Map<string, StoredJourneyContinuation>();
  let continuationIdByJourney = new Map<string, string>();
  let claims = new Map<string, StoredJourneyContinuationClaim>();

  return {
    transaction<T>(operation: (transaction: JourneyContinuationStoreTransaction) => T): T {
      const stagedRecords = new Map(records);
      const stagedJourneyIds = new Map(continuationIdByJourney);
      const stagedClaims = new Map(claims);
      const transaction: JourneyContinuationStoreTransaction = {
        get: (continuationId) => stagedRecords.get(continuationId),
        getByJourneyId: (journeyId) => {
          const continuationId = stagedJourneyIds.get(journeyId);
          return continuationId ? stagedRecords.get(continuationId) : undefined;
        },
        getClaim: (idempotencyKey) => stagedClaims.get(idempotencyKey),
        insert: (record) => {
          if (stagedRecords.has(record.continuationId)) continuationError("continuation_id_conflict");
          if (stagedJourneyIds.has(record.journeyId)) continuationError("continuation_journey_conflict");
          stagedRecords.set(record.continuationId, record);
          stagedJourneyIds.set(record.journeyId, record.continuationId);
        },
        update: (record) => {
          if (!stagedRecords.has(record.continuationId)) continuationError("continuation_not_found");
          stagedRecords.set(record.continuationId, record);
        },
        saveClaim: (idempotencyKey, claim) => {
          stagedClaims.set(idempotencyKey, claim);
        },
      };
      const result = operation(transaction);
      records = stagedRecords;
      continuationIdByJourney = stagedJourneyIds;
      claims = stagedClaims;
      return result;
    },
  };
}

export function createJourneyContinuationService(
  options: JourneyContinuationServiceOptions,
): JourneyContinuationService {
  const keyId = requiredText(options.signingKey?.keyId, "signing_key", 120);
  const secret = Buffer.from(requiredText(options.signingKey?.secret, "signing_key", 4_096), "utf8");
  if (secret.length < 32) continuationError("continuation_signing_key_invalid");

  const now = () => canonicalIso(options.now(), "clock");
  const log = (event: string, input: { readonly claimId?: string; readonly sensitiveId?: string } = {}) => {
    options.logger?.(Object.freeze({
      event,
      ...(input.claimId ? { claimId: input.claimId } : {}),
      ...(input.sensitiveId ? { subjectHash: shortHash(input.sensitiveId) } : {}),
    }));
  };
  const sign = (encodedClaims: string) => encode(
    createHmac("sha256", secret).update(encodedClaims).digest(),
  );

  function prepareSession(input: PrepareJourneyContinuationInput): PreparedJourneyContinuation {
    return normalizedPrepared(input, options.publicIdFactory(), now());
  }

  function createPreparedSession(
    prepared: PreparedJourneyContinuation,
    resultPageIdValue: string,
  ): PublicJourneyContinuation {
    const resultPageId = requiredText(resultPageIdValue, "request", 200);
    const normalized = normalizedPrepared(prepared, prepared.continuationId, prepared.createdAt);
    return options.store.transaction((transaction) => {
      const existing = transaction.getByJourneyId(normalized.journeyId);
      if (existing) {
        if (!samePreparedRecord(existing, normalized, resultPageId)) {
          continuationError("continuation_journey_conflict");
        }
        return publicView(existing);
      }
      const record: StoredJourneyContinuation = Object.freeze({
        ...normalized,
        resultPageId,
        status: "ready",
      });
      transaction.insert(record);
      log("continuation_created", { sensitiveId: record.continuationId });
      return publicView(record);
    });
  }

  function liveRecord(
    transaction: JourneyContinuationStoreTransaction,
    continuationIdValue: string,
  ): StoredJourneyContinuation | undefined {
    const continuationId = publicId(continuationIdValue);
    const record = transaction.get(continuationId);
    if (!record) continuationError("continuation_not_found");
    if (record.status === "revoked") continuationError("continuation_revoked");
    if (record.status === "expired" || Date.parse(now()) >= Date.parse(record.expiresAt)) {
      if (record.status !== "expired") transaction.update(Object.freeze({ ...record, status: "expired" }));
      log("continuation_expired", { sensitiveId: continuationId });
      return undefined;
    }
    return record;
  }

  function claimsFor(
    record: StoredJourneyContinuation,
    claimId: string,
    issuedAt: string,
  ): ResumeContextClaims {
    const contextHash = sha256(stableJson({
      continuationId: record.continuationId,
      journeyId: record.journeyId,
      agentId: record.agentId,
      claimId,
      identityName: record.identityName,
      previousSummary: record.previousSummary,
      nextAction: record.nextAction,
    }));
    return {
      kind: "journey_continuation_resume",
      version: 1,
      keyId,
      continuationId: record.continuationId,
      journeyId: record.journeyId,
      agentId: record.agentId,
      claimId,
      contextHash,
      issuedAt,
      expiresAt: record.expiresAt,
    };
  }

  function issueResumeContext(claims: ResumeContextClaims): string {
    const encodedClaims = encode(stableJson(claims));
    return `jcs1.${encodedClaims}.${sign(encodedClaims)}`;
  }

  function parseResumeContext(value: unknown): ResumeContextClaims {
    if (typeof value !== "string") continuationError("continuation_resume_signature_invalid");
    const parts = value.split(".");
    if (parts.length !== 3 || parts[0] !== "jcs1" || !parts[1] || !parts[2]) {
      continuationError("continuation_resume_signature_invalid");
    }
    const expected = Buffer.from(sign(parts[1]), "utf8");
    const actual = Buffer.from(parts[2], "utf8");
    if (expected.length !== actual.length || !timingSafeEqual(expected, actual)) {
      continuationError("continuation_resume_signature_invalid");
    }
    let parsed: unknown;
    try {
      parsed = JSON.parse(decode(parts[1]));
    } catch {
      continuationError("continuation_resume_signature_invalid");
    }
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      continuationError("continuation_resume_signature_invalid");
    }
    const claims = parsed as Record<string, unknown>;
    if (claims.kind !== "journey_continuation_resume" || claims.version !== 1 || claims.keyId !== keyId
      || typeof claims.contextHash !== "string" || !/^sha256:[0-9a-f]{64}$/u.test(claims.contextHash)) {
      continuationError("continuation_resume_signature_invalid");
    }
    return {
      kind: "journey_continuation_resume",
      version: 1,
      keyId,
      continuationId: publicId(claims.continuationId),
      journeyId: requiredText(claims.journeyId, "resume_signature", 200),
      agentId: requiredText(claims.agentId, "resume_signature", 200),
      claimId: requiredText(claims.claimId, "resume_signature", 200),
      contextHash: claims.contextHash as `sha256:${string}`,
      issuedAt: canonicalIso(claims.issuedAt, "resume_signature"),
      expiresAt: canonicalIso(claims.expiresAt, "resume_signature"),
    };
  }

  return {
    prepareSession,
    createPreparedSession,
    createSession: async (input) => createPreparedSession(prepareSession(input), input.resultPageId),
    readPublic: async (continuationId) => {
      const result = options.store.transaction((transaction) => {
        const record = liveRecord(transaction, continuationId);
        return record ? publicView(record) : undefined;
      });
      if (!result) continuationError("continuation_expired");
      return result;
    },
    claim: async (input, auth) => {
      const result = options.store.transaction((transaction) => {
        const continuationId = publicId(input?.continuationId);
        const idempotencyKey = requiredText(input?.idempotencyKey, "request", 240);
        const record = liveRecord(transaction, continuationId);
        if (!record) return undefined;
        assertPlayerOwnership(record, auth);
        const requestBodyHash = sha256(stableJson({ continuationId, idempotencyKey }));
        const subjectHash = sha256(stableJson({
          requestBodyHash,
          explorerId: auth.explorerId,
          agentId: record.agentId,
        }));
        const existingClaim = transaction.getClaim(idempotencyKey);
        if (existingClaim) {
          if (existingClaim.continuationId !== continuationId
            || existingClaim.subjectHash !== subjectHash) {
            continuationError("continuation_idempotency_conflict");
          }
          log("continuation_claim_replayed", {
            claimId: existingClaim.result.claimId,
            sensitiveId: continuationId,
          });
          return Object.freeze({ ...existingClaim.result, duplicate: true });
        }
        if (record.status === "claimed") continuationError("continuation_already_claimed");
        if (record.status !== "ready") continuationError(`continuation_${record.status}`);

        const claimId = requiredText(options.claimIdFactory(), "claim_id", 200);
        const claimedAt = now();
        const resumeContext = issueResumeContext(claimsFor(record, claimId, claimedAt));
        const claimResult: JourneyContinuationClaimResult = Object.freeze({
          claimId,
          continuationId,
          journeyId: record.journeyId,
          agentId: record.agentId,
          identityName: record.identityName,
          previousSummary: record.previousSummary,
          nextAction: record.nextAction,
          resumeContext,
          expiresAt: record.expiresAt,
          duplicate: false,
        });
        const claimedRecord: StoredJourneyContinuation = Object.freeze({
          ...record,
          status: "claimed",
          claimedAt,
          claimId,
          claimIdempotencyKey: idempotencyKey,
          claimSubjectHash: subjectHash,
          signedResumeContext: resumeContext,
        });
        transaction.update(claimedRecord);
        transaction.saveClaim(idempotencyKey, {
          continuationId,
          subjectHash,
          result: claimResult,
        });
        log("continuation_claimed", { claimId, sensitiveId: continuationId });
        return claimResult;
      });
      if (!result) continuationError("continuation_expired");
      return result;
    },
    revoke: async (continuationIdValue) => options.store.transaction((transaction) => {
      const continuationId = publicId(continuationIdValue);
      const record = transaction.get(continuationId);
      if (!record) continuationError("continuation_not_found");
      if (record.status === "revoked") return;
      transaction.update(Object.freeze({ ...record, status: "revoked", revokedAt: now() }));
      log("continuation_revoked", { sensitiveId: continuationId });
    }),
    verifyResumeContext: async (resumeContext, auth) => {
      const claims = parseResumeContext(resumeContext);
      const result = options.store.transaction((transaction) => {
        const record = liveRecord(transaction, claims.continuationId);
        if (!record) return undefined;
        assertPlayerOwnership(record, auth);
        if (record.status !== "claimed"
          || record.journeyId !== claims.journeyId
          || record.agentId !== claims.agentId
          || record.claimId !== claims.claimId
          || record.signedResumeContext !== resumeContext) {
          continuationError("continuation_resume_signature_invalid");
        }
        const expectedClaims = claimsFor(record, claims.claimId, claims.issuedAt);
        if (stableJson(expectedClaims) !== stableJson(claims)) {
          continuationError("continuation_resume_signature_invalid");
        }
        log("continuation_resume_verified", {
          claimId: claims.claimId,
          sensitiveId: claims.continuationId,
        });
        return Object.freeze({
          continuationId: claims.continuationId,
          journeyId: claims.journeyId,
          agentId: claims.agentId,
          claimId: claims.claimId,
        });
      });
      if (!result) continuationError("continuation_expired");
      return result;
    },
  };
}

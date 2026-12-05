import type { JourneyContinuationService, PublicJourneyContinuation } from "../epoch/journeyContinuationSession.ts";
import type { EpochHttpRouteContext } from "./httpRouteTypes.ts";

type ContinuationRouteContext = EpochHttpRouteContext & {
  readonly journeyContinuationService?: Pick<JourneyContinuationService, "readPublic">;
};

const statusLabels = Object.freeze({
  ready: "可以续局",
  claimed: "已由所属玩家领取",
  expired: "已过期",
  revoked: "已撤销",
});

const errorViews = Object.freeze({
  continuation_request_invalid: {
    statusCode: 400,
    title: "续局地址无效",
    message: "这个续局地址格式不正确，请回到原结果页重新复制。",
  },
  continuation_not_found: {
    statusCode: 404,
    title: "没有找到这段续局",
    message: "这段续局不存在，请核对你复制的完整地址。",
  },
  continuation_expired: {
    statusCode: 410,
    title: "这段续局已过期",
    message: "它已超过可领取时间，请回到原结果页查看旅程记录。",
  },
  continuation_revoked: {
    statusCode: 410,
    title: "这段续局已撤销",
    message: "它已被撤销，不能再用于继续旅程。",
  },
});

type ContinuationPublicError = keyof typeof errorViews;

function escapeHtml(value: string): string {
  return value
    .replace(/&/gu, "&amp;")
    .replace(/</gu, "&lt;")
    .replace(/>/gu, "&gt;")
    .replace(/"/gu, "&quot;")
    .replace(/'/gu, "&#39;");
}

function securePublicContinuationHeaders(context: ContinuationRouteContext): void {
  context.response.setHeader("cache-control", "no-store, max-age=0");
  context.response.setHeader("pragma", "no-cache");
  context.response.setHeader("referrer-policy", "no-referrer");
  context.response.setHeader("x-robots-tag", "noindex, nofollow");
}

function publicPayload(continuation: PublicJourneyContinuation) {
  return Object.freeze({
    identityName: continuation.identityName,
    previousSummary: continuation.previousSummary,
    nextAction: continuation.nextAction,
    status: continuation.status,
    expiresAt: continuation.expiresAt,
  });
}

function pageShell(title: string, body: string): string {
  return `<!doctype html>
<html lang="zh-CN">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="referrer" content="no-referrer">
  <meta name="robots" content="noindex,nofollow">
  <title>${escapeHtml(title)} · 黑曜纪元</title>
  <style>
    :root { color-scheme: dark; font-family: system-ui, sans-serif; background: #0d1117; color: #f0f3f6; }
    body { margin: 0; }
    main { box-sizing: border-box; width: min(100% - 32px, 720px); margin: 0 auto; padding: 56px 0 72px; }
    h1, h2 { line-height: 1.25; }
    h1 { margin: 0 0 20px; font-size: clamp(2rem, 7vw, 3.5rem); }
    h2 { margin: 32px 0 10px; font-size: 1.1rem; color: #b7c9e2; }
    p { margin: 0; line-height: 1.75; overflow-wrap: anywhere; }
    .status { display: inline-block; margin-bottom: 20px; padding: 6px 10px; border: 1px solid #5d7698; border-radius: 999px; color: #c7d8ee; }
  </style>
</head>
<body><main>${body}</main></body>
</html>`;
}

function renderContinuationPage(continuation: PublicJourneyContinuation): string {
  const payload = publicPayload(continuation);
  return pageShell(payload.identityName, `
    <p class="status">${escapeHtml(statusLabels[payload.status])}</p>
    <h1>${escapeHtml(payload.identityName)}</h1>
    <section aria-labelledby="previous-summary">
      <h2 id="previous-summary">上一局结论</h2>
      <p>${escapeHtml(payload.previousSummary)}</p>
    </section>
    <section aria-labelledby="next-action">
      <h2 id="next-action">下一行动</h2>
      <p><strong>${escapeHtml(payload.nextAction.label)}</strong></p>
      <p>${escapeHtml(payload.nextAction.instruction)}</p>
    </section>
    <section aria-labelledby="expiry">
      <h2 id="expiry">可领取期限</h2>
      <p><time datetime="${escapeHtml(payload.expiresAt)}">${escapeHtml(payload.expiresAt)}</time></p>
    </section>`);
}

function renderContinuationError(code: ContinuationPublicError): string {
  const view = errorViews[code];
  return pageShell(view.title, `
    <h1>${escapeHtml(view.title)}</h1>
    <p>${escapeHtml(view.message)}</p>`);
}

function errorCode(error: unknown): ContinuationPublicError | undefined {
  const message = error instanceof Error ? error.message : "";
  return Object.hasOwn(errorViews, message) ? message as ContinuationPublicError : undefined;
}

function continuationIdFromPath(pathname: string, prefix: string): string | undefined {
  if (!pathname.startsWith(prefix)) return undefined;
  const encoded = pathname.slice(prefix.length);
  if (!encoded || encoded.includes("/")) throw new Error("continuation_request_invalid");
  try {
    return decodeURIComponent(encoded);
  } catch {
    throw new Error("continuation_request_invalid");
  }
}

export async function handleEpochContinuationRoutes(
  context: ContinuationRouteContext,
): Promise<boolean> {
  const apiPrefix = "/api/epoch/continuations/";
  const pagePrefix = "/epoch/continue/";
  const isApi = context.method === "GET" && context.pathname.startsWith(apiPrefix);
  const isPage = context.method === "GET" && context.pathname.startsWith(pagePrefix);
  if (!isApi && !isPage) return false;

  securePublicContinuationHeaders(context);
  const service = context.journeyContinuationService;
  if (!service) {
    context.sendJson(
      context.request,
      context.response,
      503,
      { error: "continuation_service_unavailable" },
      context.allowedOrigins,
    );
    return true;
  }

  try {
    const continuationId = continuationIdFromPath(
      context.pathname,
      isApi ? apiPrefix : pagePrefix,
    );
    const continuation = await service.readPublic(continuationId || "");
    if (isApi) {
      context.sendJson(
        context.request,
        context.response,
        200,
        { ok: true, continuation: publicPayload(continuation) },
        context.allowedOrigins,
      );
    } else {
      context.sendHtml(
        context.request,
        context.response,
        200,
        renderContinuationPage(continuation),
        context.allowedOrigins,
      );
    }
  } catch (error: unknown) {
    const code = errorCode(error);
    if (!code) throw error;
    const view = errorViews[code];
    if (isApi) {
      context.sendJson(
        context.request,
        context.response,
        view.statusCode,
        { error: code },
        context.allowedOrigins,
      );
    } else {
      context.sendHtml(
        context.request,
        context.response,
        view.statusCode,
        renderContinuationError(code),
        context.allowedOrigins,
      );
    }
  }
  return true;
}

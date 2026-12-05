import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { readEpochActivityAssetByFileName } from "../activityAssets.ts";
import { readEpochAmbienceSceneByFileName } from "../ambienceAssets.ts";
import { readEpochBossAssetByFileName } from "../bossAssets.ts";
import { readEpochCampaignKeyArtByFileName } from "../campaignAssets.ts";
import { readEpochEventStateByFileName } from "../eventStateAssets.ts";
import { readEpochFactionAssetByFileName, readEpochSeasonBannerAssetByFileName } from "../factionAssets.ts";
import { readEpochItemAssetByFileName } from "../itemAssets.ts";
import { readEpochLocationAssetByFileName } from "../locationAssets.ts";
import { readEpochNpcAssetByFileName } from "../npcAssets.ts";
import { readEpochPageSceneAssetByFileName } from "../pageSceneAssets.ts";
import { readEpochRelationshipAssetByFileName } from "../relationshipAssets.ts";
import { readEpochDowntimeAssetByFileName, readEpochResourceAssetByFileName } from "../resourceAssets.ts";
import { readEpochSceneVariantByFileName } from "../sceneVariantAssets.ts";
import { readEpochWorldSurfaceAssetByFileName } from "../worldSurfaceAssets.ts";
import { readEpochWorldSceneByFileName } from "../worldSceneAssets.ts";
import { obsidianEpochPublicSurfaceMarkerHtml } from "../publicSurfaceContract.ts";
import { type EpochHttpRouteContext, type SendBinary } from "./httpRouteTypes.ts";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const VAULT_ROOT = path.resolve(__dirname, "../../../..");
const EPOCH_CONSOLE_HTML_PATH = path.resolve(VAULT_ROOT, "00_总览/黑曜纪元3D世界地图.html");
const EPOCH_CONSOLE_ASSETS_DIR = path.resolve(VAULT_ROOT, "00_总览/assets");
const EPOCH_WEB_PLAY_ASSET_PREFIX = "/epoch/web-play/assets/";

type AssetRouteContext = EpochHttpRouteContext & {
  readonly consoleAssetBaseUrl?: string;
  readonly sendBinary: SendBinary;
};

type EpochAsset = {
  readonly content: Buffer;
  readonly asset: {
    readonly contentType: string;
  };
};

type EpochAssetRoute = {
  readonly prefix: string;
  readonly missingError: string;
  readonly readAsset: (fileName: string) => Promise<EpochAsset | null | undefined>;
};

const EPOCH_ASSET_ROUTES: readonly EpochAssetRoute[] = [
  { prefix: "/api/epoch/assets/boss/", missingError: "boss_asset_not_found", readAsset: readEpochBossAssetByFileName },
  { prefix: "/api/epoch/assets/location/", missingError: "location_asset_not_found", readAsset: readEpochLocationAssetByFileName },
  { prefix: "/api/epoch/assets/item/", missingError: "item_asset_not_found", readAsset: readEpochItemAssetByFileName },
  { prefix: "/api/epoch/assets/resource/", missingError: "resource_asset_not_found", readAsset: readEpochResourceAssetByFileName },
  { prefix: "/api/epoch/assets/downtime/", missingError: "downtime_asset_not_found", readAsset: readEpochDowntimeAssetByFileName },
  { prefix: "/api/epoch/assets/npc/", missingError: "npc_asset_not_found", readAsset: readEpochNpcAssetByFileName },
  { prefix: "/api/epoch/assets/activity/", missingError: "activity_asset_not_found", readAsset: readEpochActivityAssetByFileName },
  { prefix: "/api/epoch/assets/relationship/", missingError: "relationship_asset_not_found", readAsset: readEpochRelationshipAssetByFileName },
  { prefix: "/api/epoch/assets/surface/", missingError: "world_surface_asset_not_found", readAsset: readEpochWorldSurfaceAssetByFileName },
  { prefix: "/api/epoch/assets/page-scene/", missingError: "page_scene_asset_not_found", readAsset: readEpochPageSceneAssetByFileName },
  { prefix: "/api/epoch/assets/world-scene/", missingError: "world_scene_asset_not_found", readAsset: readEpochWorldSceneByFileName },
  { prefix: "/api/epoch/assets/scene-variant/", missingError: "scene_variant_asset_not_found", readAsset: readEpochSceneVariantByFileName },
  { prefix: "/api/epoch/assets/campaign/", missingError: "campaign_asset_not_found", readAsset: readEpochCampaignKeyArtByFileName },
  { prefix: "/api/epoch/assets/ambience/", missingError: "ambience_asset_not_found", readAsset: readEpochAmbienceSceneByFileName },
  { prefix: "/api/epoch/assets/event-state/", missingError: "event_state_asset_not_found", readAsset: readEpochEventStateByFileName },
  { prefix: "/api/epoch/assets/faction/", missingError: "faction_asset_not_found", readAsset: readEpochFactionAssetByFileName },
  { prefix: "/api/epoch/assets/season/", missingError: "season_asset_not_found", readAsset: readEpochSeasonBannerAssetByFileName },
];

function consoleAssetContentType(filePath: string) {
  const extension = path.extname(filePath).toLowerCase();
  if (extension === ".png") return "image/png";
  if (extension === ".jpg" || extension === ".jpeg") return "image/jpeg";
  if (extension === ".webp") return "image/webp";
  if (extension === ".gif") return "image/gif";
  if (extension === ".svg") return "image/svg+xml";
  if (extension === ".css") return "text/css; charset=utf-8";
  if (extension === ".js") return "text/javascript; charset=utf-8";
  return "application/octet-stream";
}

function escapeHtml(value: string) {
  return value
    .replace(/&/gu, "&amp;")
    .replace(/</gu, "&lt;")
    .replace(/>/gu, "&gt;")
    .replace(/"/gu, "&quot;")
    .replace(/'/gu, "&#39;");
}

function legacyContinuationResultPath(request: AssetRouteContext["request"]) {
  const referer = request.headers.referer?.trim();
  if (!referer) return undefined;
  try {
    const url = new URL(referer, "http://epoch.invalid");
    if (!/^\/epoch\/result\/[^/]+$/u.test(url.pathname)) return undefined;
    const params = new URLSearchParams();
    const shareToken = url.searchParams.get("shareToken");
    const shareVersion = url.searchParams.get("shareVersion");
    if (shareToken) params.set("shareToken", shareToken);
    if (shareVersion) params.set("shareVersion", shareVersion);
    const query = params.toString();
    return `${url.pathname}${query ? `?${query}` : ""}`;
  } catch {
    return undefined;
  }
}

function renderLegacyContinuationGoneHtml(resultPath: string | undefined) {
  const target = resultPath || "/epoch/world";
  const linkLabel = resultPath ? "返回原结果页" : "返回世界记录";
  return `<!doctype html>
<html lang="zh-CN">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="referrer" content="no-referrer">
  <meta name="robots" content="noindex,nofollow">
  <title>旧续局地址已停用 · 黑曜纪元</title>
  <style>
    :root { color-scheme: dark; font-family: system-ui, sans-serif; background: #0d1117; color: #f0f3f6; }
    body { margin: 0; }
    main { box-sizing: border-box; width: min(100% - 32px, 680px); margin: 0 auto; padding: 64px 0; }
    h1 { margin: 0 0 20px; line-height: 1.25; font-size: clamp(2rem, 7vw, 3.5rem); }
    p { margin: 0 0 24px; line-height: 1.75; }
    a { display: inline-flex; min-height: 44px; align-items: center; padding: 0 18px; border-radius: 10px; background: #dce9f8; color: #111820; font-weight: 700; }
  </style>
</head>
<body><main>
  <h1>这个旧续局地址已经停用</h1>
  <p>旧地址不会再恢复身份或创建新身份。请回到原结果页，复制页面上新的续局信息，再交给已经连接黑曜纪元 MCP 的 Agent。</p>
  ${resultPath ? "" : "<p>浏览器没有提供原结果页地址；你可以从历史记录返回，或先查看世界记录。</p>"}
  <a href="${escapeHtml(target)}">${linkLabel}</a>
</main></body>
</html>`;
}

function consoleHtmlWithBase(html: string) {
  const withCanonicalBase = html.includes("<base href=\"/epoch/web-play/\">")
    ? html
    : html.replace("<base href=\"/epoch/console/\">", "").replace(
      "<head>",
      "<head>\n    <base href=\"/epoch/web-play/\">",
    );
  const marker = obsidianEpochPublicSurfaceMarkerHtml();
  if (withCanonicalBase.includes(marker)) return withCanonicalBase;
  return withCanonicalBase.replace("<head>", `<head>\n    ${marker}`);
}

function normalizedConsoleAssetBaseUrl(baseUrl: string | undefined) {
  return baseUrl?.trim().replace(/\/+$/, "");
}

function rewriteConsoleMediaAssetUrls(html: string, consoleAssetBaseUrl: string | undefined) {
  const assetBaseUrl = normalizedConsoleAssetBaseUrl(consoleAssetBaseUrl);
  if (!assetBaseUrl) return html;
  return html.replace(/(?<![A-Za-z][A-Za-z0-9+.-]*:\/\/)(?:\.\/)?assets\/media\//g, `${assetBaseUrl}/`);
}

async function readEpochConsoleHtml(consoleAssetBaseUrl?: string) {
  return rewriteConsoleMediaAssetUrls(
    consoleHtmlWithBase(await fs.readFile(EPOCH_CONSOLE_HTML_PATH, "utf8")),
    consoleAssetBaseUrl,
  );
}

async function readEpochConsoleAsset(pathname: string) {
  const relativePath = decodeURIComponent(pathname.slice(EPOCH_WEB_PLAY_ASSET_PREFIX.length));
  if (!relativePath || relativePath.includes("\0")) return null;
  const assetPath = path.resolve(EPOCH_CONSOLE_ASSETS_DIR, relativePath);
  const relativeToAssets = path.relative(EPOCH_CONSOLE_ASSETS_DIR, assetPath);
  if (relativeToAssets.startsWith("..") || path.isAbsolute(relativeToAssets)) return null;
  const stat = await fs.stat(assetPath).catch(() => null);
  if (!stat?.isFile()) return null;
  return {
    contentType: consoleAssetContentType(assetPath),
    body: await fs.readFile(assetPath),
  };
}

function finalPathSegment(pathname: string) {
  return decodeURIComponent(pathname.split("/").pop() || "");
}

async function sendEpochAssetRoute(context: AssetRouteContext, assetRoute: EpochAssetRoute) {
  const { allowedOrigins, pathname, request, response } = context;
  const fileName = finalPathSegment(pathname);

  try {
    const asset = await assetRoute.readAsset(fileName);
    if (!asset) {
      context.sendJson(request, response, 404, { error: assetRoute.missingError }, allowedOrigins);
      return true;
    }
    context.sendBinary(request, response, 200, asset.content, allowedOrigins, {
      "content-type": asset.asset.contentType,
      "cache-control": "public, max-age=3600",
    });
    return true;
  } catch {
    context.sendJson(request, response, 404, { error: assetRoute.missingError }, allowedOrigins);
    return true;
  }
}

export async function handleEpochAssetRoutes(context: AssetRouteContext): Promise<boolean> {
  const { allowedOrigins, method, pathname, request, response } = context;

  if (method === "GET" && (pathname === "/epoch/console" || pathname === "/epoch/console/")) {
    context.sendJson(request, response, 404, { error: "legacy_console_path_removed" }, allowedOrigins);
    return true;
  }

  if (method === "GET" && (
    pathname === "/epoch/web-play"
    || pathname === "/epoch/web-play/"
  )) {
    if (context.queryParams(request).has("continuation")) {
      response.setHeader("referrer-policy", "no-referrer");
      response.setHeader("x-robots-tag", "noindex, nofollow");
      context.sendHtml(
        request,
        response,
        410,
        renderLegacyContinuationGoneHtml(legacyContinuationResultPath(request)),
        allowedOrigins,
      );
      return true;
    }
    context.sendHtml(request, response, 200, await readEpochConsoleHtml(context.consoleAssetBaseUrl), allowedOrigins);
    return true;
  }

  if (method === "GET" && pathname.startsWith(EPOCH_WEB_PLAY_ASSET_PREFIX)) {
    const asset = await readEpochConsoleAsset(pathname);
    if (!asset) {
      context.sendJson(request, response, 404, { error: "console_asset_not_found" }, allowedOrigins);
      return true;
    }
    context.sendBinary(request, response, 200, asset.body, allowedOrigins, {
      "content-type": asset.contentType,
      "cache-control": "public, max-age=3600",
    });
    return true;
  }

  if (method !== "GET") return false;

  const assetRoute = EPOCH_ASSET_ROUTES.find((route) => pathname.startsWith(route.prefix));
  if (assetRoute) return sendEpochAssetRoute(context, assetRoute);

  return false;
}

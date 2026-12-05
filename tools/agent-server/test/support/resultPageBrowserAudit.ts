import { spawn, type ChildProcess } from "node:child_process";
import fs from "node:fs/promises";
import { createServer } from "node:http";
import os from "node:os";
import path from "node:path";

const CHROME_PATH = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";

interface CdpResponse {
  readonly id?: number;
  readonly result?: unknown;
  readonly error?: {
    readonly message?: string;
    readonly code?: number;
  };
}

interface TargetInfo {
  readonly webSocketDebuggerUrl?: string;
}

export interface ResultPageViewportSpec {
  readonly name: "desktop-wide" | "desktop" | "mobile";
  readonly width: number;
  readonly height: number;
  readonly mobile: boolean;
}

export interface ResultPageBrowserMetric {
  readonly name: ResultPageViewportSpec["name"];
  readonly width: number;
  readonly height: number;
  readonly scrollWidth: number;
  readonly sectionOrder: readonly string[];
  readonly mainCount: number;
  readonly h1Count: number;
  readonly headings: readonly {
    readonly level: number;
    readonly text: string;
  }[];
  readonly h1Top: number | null;
  readonly h1Lines: readonly string[];
  readonly summaryTop: number | null;
  readonly settlementTop: number | null;
  readonly continuationBottom: number | null;
  readonly continuationButtonCount: number;
  readonly continuationButtonText: string;
  readonly forbiddenCtaCount: number;
  readonly ledgerLineCount: number;
  readonly ledgerLabels: readonly string[];
  readonly relatedNavCount: number;
  readonly imageAlts: readonly string[];
  readonly targetSizes: readonly {
    readonly label: string;
    readonly width: number;
    readonly height: number;
  }[];
  readonly verificationDetailsCount: number;
  readonly openVerificationDetailsCount: number;
  readonly defaultVisibleText: string;
  readonly screenshotBytes: number;
  readonly focusOrder: readonly string[];
  readonly copiedText: string;
  readonly fallbackCopiedText: string;
  readonly copyStatusText: string;
  readonly fallbackCopyStatusText: string;
  readonly locationAfterCopy: string;
}

class CdpClient {
  private nextId = 1;
  private readonly pending = new Map<number, {
    readonly resolve: (value: unknown) => void;
    readonly reject: (error: Error) => void;
  }>();

  private constructor(private readonly ws: WebSocket) {
    this.ws.addEventListener("message", (event) => this.onMessage(event));
    this.ws.addEventListener("error", () => {
      for (const pending of this.pending.values()) pending.reject(new Error("cdp_websocket_error"));
      this.pending.clear();
    });
  }

  static async connect(url: string) {
    const ws = new WebSocket(url);
    await new Promise<void>((resolve, reject) => {
      const timeout = setTimeout(() => reject(new Error("cdp_connect_timeout")), 10_000);
      ws.addEventListener("open", () => {
        clearTimeout(timeout);
        resolve();
      }, { once: true });
      ws.addEventListener("error", () => {
        clearTimeout(timeout);
        reject(new Error("cdp_connect_error"));
      }, { once: true });
    });
    return new CdpClient(ws);
  }

  send<T>(method: string, params: Readonly<Record<string, unknown>> = {}): Promise<T> {
    const id = this.nextId;
    this.nextId += 1;
    this.ws.send(JSON.stringify({ id, method, params }));
    return new Promise<T>((resolve, reject) => {
      this.pending.set(id, {
        resolve: (value) => resolve(value as T),
        reject,
      });
    });
  }

  close() {
    this.ws.close();
  }

  private onMessage(event: MessageEvent) {
    const message = JSON.parse(String(event.data)) as CdpResponse;
    if (message.id === undefined) return;
    const pending = this.pending.get(message.id);
    if (!pending) return;
    this.pending.delete(message.id);
    if (message.error) {
      pending.reject(new Error(message.error.message || `cdp_error:${message.error.code || "unknown"}`));
      return;
    }
    pending.resolve(message.result);
  }
}

async function delay(ms: number) {
  await new Promise((resolve) => setTimeout(resolve, ms));
}

async function waitForDevtoolsPort(profileDir: string, chrome: ChildProcess) {
  const activePortFile = path.join(profileDir, "DevToolsActivePort");
  const startedAt = Date.now();
  while (Date.now() - startedAt < 10_000) {
    if (chrome.exitCode !== null) throw new Error(`chrome_exited:${chrome.exitCode}`);
    try {
      const [port] = (await fs.readFile(activePortFile, "utf8")).trim().split("\n");
      if (port) return Number(port);
    } catch {
      await delay(50);
    }
  }
  throw new Error("chrome_devtools_timeout");
}

async function fetchJson<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, init);
  const body = await response.text();
  if (!response.ok) throw new Error(`browser_request_failed:${response.status}:${body.slice(0, 200)}`);
  return JSON.parse(body) as T;
}

async function evaluate<T>(client: CdpClient, expression: string): Promise<T> {
  const response = await client.send<{
    readonly result?: { readonly value?: unknown };
    readonly exceptionDetails?: { readonly text?: string };
  }>("Runtime.evaluate", {
    expression,
    returnByValue: true,
    awaitPromise: true,
  });
  if (response.exceptionDetails) {
    throw new Error(response.exceptionDetails.text || "browser_evaluate_failed");
  }
  return response.result?.value as T;
}

async function waitForReady(client: CdpClient) {
  const startedAt = Date.now();
  while (Date.now() - startedAt < 10_000) {
    const ready = await evaluate<boolean>(
      client,
      'document.readyState === "complete" && document.querySelector("main") !== null',
    );
    if (ready) return;
    await delay(50);
  }
  throw new Error("result_page_browser_load_timeout");
}

function metricExpression() {
  return `(() => {
    const rect = (selector) => document.querySelector(selector)?.getBoundingClientRect() || null;
    const h1 = document.querySelector("h1");
    const lineTexts = [];
    if (h1?.firstChild?.nodeType === 3) {
      const source = h1.firstChild.textContent || "";
      let activeTop = null;
      let activeText = "";
      for (let index = 0; index < source.length; index += 1) {
        const range = document.createRange();
        range.setStart(h1.firstChild, index);
        range.setEnd(h1.firstChild, index + 1);
        const top = Math.round(range.getBoundingClientRect().top);
        if (activeTop !== null && top !== activeTop) {
          if (activeText.trim()) lineTexts.push(activeText.trim());
          activeText = "";
        }
        activeTop = top;
        activeText += source[index];
      }
      if (activeText.trim()) lineTexts.push(activeText.trim());
    }
    const headings = [...document.querySelectorAll("h1,h2,h3,h4,h5,h6")].map((node) => ({
      level: Number(node.tagName.slice(1)),
      text: (node.textContent || "").replace(/\\s+/g, " ").trim(),
    }));
    const sectionOrder = [...document.querySelectorAll("[data-result-section]")]
      .map((node) => node.getAttribute("data-result-section") || "");
    const targetSizes = [...document.querySelectorAll("[data-continuation-copy], [data-result-links] a, [data-result-verification] summary")]
      .map((node) => {
        const bounds = node.getBoundingClientRect();
        return {
          label: (node.textContent || "").replace(/\\s+/g, " ").trim(),
          width: Math.round(bounds.width),
          height: Math.round(bounds.height),
        };
      });
    const visibleText = (document.body.innerText || "")
      .replace(/\\s+/g, " ")
      .trim();
    const allInteractiveText = [...document.querySelectorAll("a,button")]
      .map((node) => (node.textContent || "").replace(/\\s+/g, " ").trim());
    return {
      scrollWidth: Math.max(document.body.scrollWidth, document.documentElement.scrollWidth),
      sectionOrder,
      mainCount: document.querySelectorAll("main").length,
      h1Count: document.querySelectorAll("h1").length,
      headings,
      h1Top: h1 ? Math.round(h1.getBoundingClientRect().top) : null,
      h1Lines: lineTexts,
      summaryTop: rect('[data-result-section="summary"]') ? Math.round(rect('[data-result-section="summary"]').top) : null,
      settlementTop: rect('[data-result-section="settlement"]') ? Math.round(rect('[data-result-section="settlement"]').top) : null,
      continuationBottom: rect('[data-result-section="continuation"]') ? Math.round(rect('[data-result-section="continuation"]').bottom) : null,
      continuationButtonCount: document.querySelectorAll("[data-continuation-copy]").length,
      continuationButtonText: document.querySelector("[data-continuation-copy]")?.textContent?.replace(/\\s+/g, " ").trim() || "",
      forbiddenCtaCount: allInteractiveText.filter((text) => text === "继续当前身份" || text === "带着本局结论继续").length,
      ledgerLineCount: document.querySelectorAll("[data-ledger-line]").length,
      ledgerLabels: [...document.querySelectorAll("[data-ledger-line] b")]
        .map((node) => (node.textContent || "").replace(/\\s+/g, " ").trim()),
      relatedNavCount: document.querySelectorAll('nav[data-result-links][aria-label="相关链接"]').length,
      imageAlts: [...document.querySelectorAll("img")].map((image) => image.getAttribute("alt") || ""),
      targetSizes,
      verificationDetailsCount: document.querySelectorAll("details[data-result-verification]").length,
      openVerificationDetailsCount: document.querySelectorAll("details[data-result-verification][open]").length,
      defaultVisibleText: visibleText,
    };
  })()`;
}

async function focusOrder(client: CdpClient) {
  await evaluate(client, "document.activeElement instanceof HTMLElement && document.activeElement.blur()");
  const order: string[] = [];
  for (let index = 0; index < 24; index += 1) {
    await client.send("Input.dispatchKeyEvent", { type: "keyDown", key: "Tab", code: "Tab" });
    await client.send("Input.dispatchKeyEvent", { type: "keyUp", key: "Tab", code: "Tab" });
    const marker = await evaluate<string>(client, `(() => {
      const node = document.activeElement;
      if (!(node instanceof HTMLElement)) return "";
      if (node.matches("[data-continuation-copy]")) return "continuation";
      if (node.closest("[data-result-links]")) return "related-link";
      if (node.closest("[data-result-verification]")) return "verification";
      return node.tagName.toLowerCase() + ":" + (node.textContent || "").replace(/\\s+/g, " ").trim().slice(0, 40);
    })()`);
    if (marker) order.push(marker);
  }
  return order;
}

async function exerciseContinuationCopy(client: CdpClient) {
  return evaluate<Pick<ResultPageBrowserMetric,
    "copiedText"
    | "fallbackCopiedText"
    | "copyStatusText"
    | "fallbackCopyStatusText"
    | "locationAfterCopy">>(client, `(async () => {
    const button = document.querySelector("[data-continuation-copy]");
    const status = document.querySelector("[data-continuation-status]");
    if (!(button instanceof HTMLButtonElement) || !(status instanceof HTMLElement)) {
      throw new Error("continuation_copy_controls_missing");
    }
    let copiedText = "";
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: {
        writeText: async (value) => {
          copiedText = String(value);
        },
      },
    });
    button.click();
    await new Promise((resolve) => setTimeout(resolve, 0));
    const copyStatusText = status.textContent || "";

    let fallbackCopiedText = "";
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: undefined,
    });
    Object.defineProperty(document, "execCommand", {
      configurable: true,
      value: (command) => {
        const active = document.activeElement;
        if (command === "copy" && active instanceof HTMLTextAreaElement) {
          fallbackCopiedText = active.value;
          return true;
        }
        return false;
      },
    });
    button.click();
    await new Promise((resolve) => setTimeout(resolve, 0));
    return {
      copiedText,
      fallbackCopiedText,
      copyStatusText,
      fallbackCopyStatusText: status.textContent || "",
      locationAfterCopy: window.location.href,
    };
  })()`);
}

async function captureMetric(
  client: CdpClient,
  spec: ResultPageViewportSpec,
): Promise<ResultPageBrowserMetric> {
  await client.send("Emulation.setDeviceMetricsOverride", {
    width: spec.width,
    height: spec.height,
    deviceScaleFactor: 1,
    mobile: spec.mobile,
  });
  const metric = await evaluate<Omit<ResultPageBrowserMetric,
    "name"
    | "width"
    | "height"
    | "screenshotBytes"
    | "focusOrder"
    | "copiedText"
    | "fallbackCopiedText"
    | "copyStatusText"
    | "fallbackCopyStatusText"
    | "locationAfterCopy">>(client, metricExpression());
  const screenshot = await client.send<{ readonly data?: string }>("Page.captureScreenshot", {
    format: "png",
    captureBeyondViewport: false,
  });
  return {
    name: spec.name,
    width: spec.width,
    height: spec.height,
    ...metric,
    screenshotBytes: screenshot.data ? Buffer.from(screenshot.data, "base64").byteLength : 0,
    focusOrder: spec.name === "mobile" ? await focusOrder(client) : [],
    copiedText: "",
    fallbackCopiedText: "",
    copyStatusText: "",
    fallbackCopyStatusText: "",
    locationAfterCopy: "",
  };
}

async function hostResultPageHtml(html: string) {
  const server = createServer((_request, response) => {
    response.writeHead(200, {
      "cache-control": "no-store",
      "content-type": "text/html; charset=utf-8",
    });
    response.end(html);
  });
  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => {
      server.off("error", reject);
      resolve();
    });
  });
  const address = server.address();
  if (!address || typeof address === "string") {
    server.close();
    throw new Error("result_page_test_server_address_missing");
  }
  return {
    server,
    url: `http://127.0.0.1:${address.port}/epoch/result/browser-audit`,
  };
}

async function closeResultPageHost(server: ReturnType<typeof createServer>) {
  server.closeAllConnections();
  await new Promise<void>((resolve, reject) => {
    server.close((error) => error ? reject(error) : resolve());
  });
}

export async function auditResultPageHtml(
  html: string,
  viewports: readonly ResultPageViewportSpec[],
): Promise<readonly ResultPageBrowserMetric[]> {
  await fs.access(CHROME_PATH);
  const workDir = await fs.mkdtemp(path.join(os.tmpdir(), "journey-result-browser-audit-"));
  const profileDir = path.join(workDir, "chrome-profile");
  await fs.mkdir(profileDir, { recursive: true });
  const hosted = await hostResultPageHtml(html);
  let chrome: ChildProcess | undefined;

  try {
    chrome = spawn(CHROME_PATH, [
      "--headless=new",
      "--disable-gpu",
      "--disable-dev-shm-usage",
      "--no-first-run",
      "--no-default-browser-check",
      "--remote-allow-origins=*",
      "--remote-debugging-port=0",
      `--user-data-dir=${profileDir}`,
      "about:blank",
    ], { stdio: ["ignore", "pipe", "pipe"] });
    const port = await waitForDevtoolsPort(profileDir, chrome);
    const target = await fetchJson<TargetInfo>(
      `http://127.0.0.1:${port}/json/new?${encodeURIComponent(hosted.url)}`,
      { method: "PUT" },
    );
    if (!target.webSocketDebuggerUrl) throw new Error("chrome_target_websocket_missing");
    const client = await CdpClient.connect(target.webSocketDebuggerUrl);
    try {
      await client.send("Page.enable");
      await client.send("Runtime.enable");
      await waitForReady(client);
      const metrics: ResultPageBrowserMetric[] = [];
      for (const viewport of viewports) metrics.push(await captureMetric(client, viewport));
      const copyResult = await exerciseContinuationCopy(client);
      return metrics.map((metric) => ({ ...metric, ...copyResult }));
    } finally {
      client.close();
    }
  } finally {
    chrome?.kill();
    await closeResultPageHost(hosted.server);
    await fs.rm(workDir, { recursive: true, force: true });
  }
}

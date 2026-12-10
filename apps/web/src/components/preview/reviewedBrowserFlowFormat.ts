export const REVIEWED_BROWSER_FLOW_FILENAME = "browser-flow.json";
export const REVIEWED_BROWSER_FLOW_MAX_STEPS = 20;
export const REVIEWED_BROWSER_FLOW_MAX_NAME = 200;

export const REVIEWED_BROWSER_TARGETS = {
  clickButton: { action: "click", role: "button", label: "Click button" },
  clickLink: { action: "click", role: "link", label: "Click link" },
  checkHeading: { action: "expect-visible", role: "heading", label: "Check heading" },
  checkButton: { action: "expect-visible", role: "button", label: "Check button" },
  checkLink: { action: "expect-visible", role: "link", label: "Check link" },
} as const;

const LOOPBACK_HOSTS = new Set(["127.0.0.1", "[::1]", "localhost"]);

type Targets = typeof REVIEWED_BROWSER_TARGETS;
export type ReviewedBrowserTarget = keyof Targets;
type TargetStep = {
  [Key in ReviewedBrowserTarget]: Pick<Targets[Key], "action" | "role"> & { readonly name: string };
}[ReviewedBrowserTarget];
export type ReviewedBrowserStep =
  | TargetStep
  | { readonly action: "expect-url"; readonly path: string };

export function reviewedBrowserPage(value: string) {
  const url = URL.parse(value);
  if (!url || !["http:", "https:"].includes(url.protocol) || !LOOPBACK_HOSTS.has(url.hostname)) {
    return null;
  }
  if (url.href !== url.origin + url.pathname || url.pathname.startsWith("//")) return null;
  return { origin: url.origin, path: url.pathname };
}

export function reviewedBrowserFlowJson(steps: readonly ReviewedBrowserStep[]) {
  const last = steps.at(-1);
  if (!last || last.action === "click" || steps.length > REVIEWED_BROWSER_FLOW_MAX_STEPS) {
    return null;
  }
  return JSON.stringify({ version: 1, steps }, null, 2) + "\n";
}

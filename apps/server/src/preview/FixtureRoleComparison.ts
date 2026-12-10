// @effect-diagnostics nodeBuiltinImport:off -- an in-memory Playwright context is scoped to each fixture role.
import * as NodeCrypto from "node:crypto";
import {
  PRICING_FIXTURE_ROLES,
  pricingFixtureBindingError,
  type PreviewRoleComparisonInput,
  type PreviewRoleComparisonResult,
  type PricingFixtureFlow,
  type PricingFixtureRole,
  type PricingFixtureRoleResult,
} from "@t3tools/contracts";
import { isLoopbackHost } from "@t3tools/shared/preview";
import type { BrowserContext, Page, Route } from "playwright-core";

export function fixtureRoleComparisonAvailable(devUrl: URL | undefined): boolean {
  return devUrl !== undefined && isLoopbackHost(devUrl.hostname);
}

const ORIGIN = "http://127.0.0.1";
const TITLE = "Pricing fixture";
const TIMEOUT = 3_000;

const HOME = `<main><h1>Home</h1><button type="button" aria-controls="menu">Open menu</button>
<nav id="menu" hidden><a href="/pricing">Pricing</a></nav></main><script>
document.querySelector('button').addEventListener('click', () => document.querySelector('nav').hidden = false);
</script>`;

function pricing(role: PricingFixtureRole) {
  const adminLink = role === "admin" ? '<a href="/admin/pricing">Manage pricing</a>' : "";
  return `<main><p>Fixture profile: ${role}</p><h1>Pricing</h1>
<button type="button">Show details</button><section hidden><h2>Plan details</h2>${adminLink}</section></main>
<script>document.querySelector('button').addEventListener('click', () => document.querySelector('section').hidden = false);</script>`;
}

async function reply(route: Route, status: number, body: string) {
  await route.fulfill({
    status,
    contentType: "text/html",
    body: `<!doctype html><title>${TITLE}</title>${body}`,
  });
}

async function fixtureRoute(route: Route) {
  const request = route.request();
  const url = new URL(request.url());
  if (url.origin !== ORIGIN || request.method() !== "GET") return route.abort();
  const cookie = (await request.headerValue("cookie")) ?? "";
  const role = /(?:^|; )fixture_role=(visitor|member|admin)(?:;|$)/u.exec(cookie)?.[1];
  if (role !== "visitor" && role !== "member" && role !== "admin") return reply(route, 403, "");
  if (url.pathname === "/") return reply(route, 200, HOME);
  if (url.pathname === "/pricing") return reply(route, 200, pricing(role));
  if (url.pathname === "/admin/pricing" && role === "admin") {
    return reply(route, 200, "<main><h1>Manage pricing</h1></main>");
  }
  return reply(route, 403, "<main><h1>Access declined</h1></main>");
}

async function replayStep(page: Page, step: PricingFixtureFlow["steps"][number]) {
  if (step.action === "expect-url") {
    await page.waitForURL(ORIGIN + step.path, { timeout: TIMEOUT });
    return;
  }
  const target = page.getByRole(step.role, { name: step.name, exact: true });
  if (step.action === "click") {
    await target.click({ timeout: TIMEOUT });
  } else {
    await target.waitFor({ state: "visible", timeout: TIMEOUT });
  }
}

async function compareRole(
  context: BrowserContext,
  role: PricingFixtureRole,
  flow: PricingFixtureFlow,
  signal: AbortSignal,
): Promise<PricingFixtureRoleResult> {
  await context.route("**/*", fixtureRoute);
  await context.addCookies([{ name: "fixture_role", value: role, url: ORIGIN, httpOnly: true }]);
  const page = await context.newPage();
  await page.goto(ORIGIN, { timeout: TIMEOUT });
  for (const step of flow.steps) {
    signal.throwIfAborted();
    await replayStep(page, step);
  }
  await page.getByText(`Fixture profile: ${role}`, { exact: true }).waitFor({
    state: "visible",
    timeout: TIMEOUT,
  });
  const managePricingVisible = await page
    .getByRole("link", {
      name: "Manage pricing",
      exact: true,
    })
    .isVisible();
  const management = await page.goto(ORIGIN + "/admin/pricing", { timeout: TIMEOUT });
  const managementStatus = management?.status();
  const allowed = role === "admin";
  if (managePricingVisible !== allowed || managementStatus !== (allowed ? 200 : 403)) {
    throw new Error(`Fixture role ${role} returned unexpected pricing access.`);
  }
  return { role, completed: flow.steps.length, managePricingVisible, managementStatus };
}

export async function runFixtureRoleComparison(
  contextFor: (profileId: string, isolationKey: string) => Promise<BrowserContext>,
  input: PreviewRoleComparisonInput,
  signal: AbortSignal,
): Promise<PreviewRoleComparisonResult> {
  const bindingProblem = pricingFixtureBindingError(input.profiles);
  if (bindingProblem) throw new Error(bindingProblem);
  const isolationKey = NodeCrypto.randomUUID();

  async function run(role: PricingFixtureRole) {
    signal.throwIfAborted();
    const context = await contextFor(`fixture-${input.profiles[role]}`, isolationKey);
    const stop = () => {
      void context.close().catch(() => undefined);
    };
    signal.addEventListener("abort", stop, { once: true });
    try {
      signal.throwIfAborted();
      return await compareRole(context, role, input.flow, signal);
    } finally {
      signal.removeEventListener("abort", stop);
      await context.close();
    }
  }

  // Settle every role before releasing the run slot, including on an assertion failure.
  const completed = await Promise.allSettled([
    run(PRICING_FIXTURE_ROLES[0]),
    run(PRICING_FIXTURE_ROLES[1]),
    run(PRICING_FIXTURE_ROLES[2]),
  ]);
  const [visitor, member, admin] = completed;
  if (visitor.status === "rejected") throw visitor.reason;
  if (member.status === "rejected") throw member.reason;
  if (admin.status === "rejected") throw admin.reason;
  return { rows: [visitor.value, member.value, admin.value] };
}

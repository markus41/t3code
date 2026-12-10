import { PricingFixtureFlow, type PricingFixtureProfiles } from "@t3tools/contracts";
import * as Schema from "effect/Schema";
import { expect, it, vi } from "vite-plus/test";
import { runFixtureRoleComparison } from "./FixtureRoleComparison.ts";

const decodeFlow = Schema.decodeUnknownSync(PricingFixtureFlow);
const flow = decodeFlow({
  version: 1,
  steps: [
    { action: "click", role: "button", name: "Open menu" },
    { action: "click", role: "link", name: "Pricing" },
    { action: "expect-url", path: "/pricing" },
    { action: "expect-visible", role: "heading", name: "Pricing" },
    { action: "click", role: "button", name: "Show details" },
    { action: "expect-visible", role: "heading", name: "Plan details" },
  ],
});

it.each([
  [{ visitor: "visitor", member: "visitor", admin: "admin" }, "three different"],
  [{ visitor: "member", member: "visitor", admin: "admin" }, "matching fixture profile"],
] as const)(
  "rejects invalid fixture assignments before opening Chromium (%j)",
  async (profiles, issue) => {
    const contextFor = vi.fn();
    const outcome = await runFixtureRoleComparison(
      contextFor,
      { profiles: profiles satisfies PricingFixtureProfiles, flow },
      new AbortController().signal,
    ).catch((error: unknown) => error);
    expect(contextFor).not.toHaveBeenCalled();
    expect(outcome).toBeInstanceOf(Error);
    expect(outcome).toHaveProperty("message", expect.stringContaining(issue));
  },
);

it("rejects a different interaction under the reviewed-flow format", () => {
  const other = {
    ...flow,
    steps: [{ action: "click", role: "button", name: "Sign out" }, ...flow.steps.slice(1)],
  };
  expect(() => decodeFlow(other)).toThrow();
});

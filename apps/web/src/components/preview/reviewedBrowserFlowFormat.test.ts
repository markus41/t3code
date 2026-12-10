import { describe, expect, it } from "vite-plus/test";

import { reviewedBrowserFlowJson, reviewedBrowserPage } from "./reviewedBrowserFlowFormat";

describe("reviewed browser export", () => {
  it("uses the loopback origin as scope and exports only its exact path", () => {
    expect(reviewedBrowserPage("http://127.0.0.1:4173/pricing")).toEqual({
      origin: "http://127.0.0.1:4173",
      path: "/pricing",
    });
  });

  it.each([
    "https://example.com/pricing",
    "http://test@localhost/pricing",
    "http://localhost/pricing?",
    "http://localhost/pricing?demo=fixture",
    "http://localhost/pricing#plans",
    "http://localhost//other.example/pricing",
  ])("rejects the out-of-scope URL %s", (url) => {
    expect(reviewedBrowserPage(url)).toBeNull();
  });

  it("requires a final check and preserves the runner's step format", () => {
    const click = { action: "click", role: "link", name: "Pricing" } as const;
    const assertion = { action: "expect-url", path: "/pricing" } as const;
    expect(reviewedBrowserFlowJson([])).toBeNull();
    expect(reviewedBrowserFlowJson([click])).toBeNull();
    expect(reviewedBrowserFlowJson(Array.from({ length: 21 }, () => assertion))).toBeNull();
    expect(JSON.parse(reviewedBrowserFlowJson([click, assertion]) ?? "")).toEqual({
      version: 1,
      steps: [click, assertion],
    });
  });
});

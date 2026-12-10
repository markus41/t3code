import { expect, it } from "vite-plus/test";
import {
  assertMatchingCapture,
  comparisonPage,
  type ComparisonCapture,
} from "./previewRenderComparison";

const baseline: ComparisonCapture = {
  page: { origin: "http://127.0.0.1:5555", route: "/pricing" },
  profile: { id: "incognito", name: "Incognito" },
  role: "Visitor",
  build: "main",
  size: [800, 600],
  capturedAt: "2026-12-10T20:00:00.000Z",
  png: "data:image/png;base64,iVBORw0KGgo=",
};

it("limits comparison to plain local test routes", () => {
  expect(comparisonPage("http://127.0.0.1:5555/pricing")).toEqual(baseline.page);
  expect(comparisonPage("http://127.0.0.1:5555/pricing?group=demo")).toBeNull();
  expect(comparisonPage("https://example.test/pricing")).toBeNull();
});

it("compares matching builds across local servers and rejects mismatched page context", () => {
  expect(() =>
    assertMatchingCapture(baseline, {
      ...baseline,
      page: { ...baseline.page, origin: "http://127.0.0.1:5556" },
    }),
  ).not.toThrow();
  const mismatches: ReadonlyArray<[Partial<ComparisonCapture>, string]> = [
    [{ page: { ...baseline.page, route: "/account" } }, "/pricing"],
    [{ role: "Member" }, "Visitor role"],
    [{ profile: { id: "default", name: "Default" } }, "Incognito profile"],
    [{ size: [800, 599] }, "800 × 600"],
  ];
  for (const [patch, message] of mismatches) {
    expect(() => assertMatchingCapture(baseline, { ...baseline, ...patch })).toThrow(message);
  }
});

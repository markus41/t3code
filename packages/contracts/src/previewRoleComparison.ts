import * as Schema from "effect/Schema";

export const PRICING_FIXTURE_ROLES = ["visitor", "member", "admin"] as const;
export const PricingFixtureRole = Schema.Literals(PRICING_FIXTURE_ROLES);
export type PricingFixtureRole = typeof PricingFixtureRole.Type;

const FixtureProfiles = Schema.Struct({
  visitor: PricingFixtureRole,
  member: PricingFixtureRole,
  admin: PricingFixtureRole,
});
export type PricingFixtureProfiles = typeof FixtureProfiles.Type;

export function pricingFixtureBindingError(profiles: PricingFixtureProfiles): string | null {
  const values = PRICING_FIXTURE_ROLES.map((role) => profiles[role]);
  if (new Set(values).size !== values.length) return "Choose three different fixture profiles.";
  if (PRICING_FIXTURE_ROLES.some((role) => profiles[role] !== role)) {
    return "Each role must use its matching fixture profile.";
  }
  return null;
}

const click = <Role extends "button" | "link", Name extends string>(role: Role, name: Name) =>
  Schema.Struct({
    action: Schema.Literal("click"),
    role: Schema.Literal(role),
    name: Schema.Literal(name),
  });
const heading = <Name extends string>(name: Name) =>
  Schema.Struct({
    action: Schema.Literal("expect-visible"),
    role: Schema.Literal("heading"),
    name: Schema.Literal(name),
  });

// Version 1 of the six-step Pricing fixture exported by Review browser flow.
export const PricingFixtureFlow = Schema.Struct({
  version: Schema.Literal(1),
  steps: Schema.Tuple([
    click("button", "Open menu"),
    click("link", "Pricing"),
    Schema.Struct({ action: Schema.Literal("expect-url"), path: Schema.Literal("/pricing") }),
    heading("Pricing"),
    click("button", "Show details"),
    heading("Plan details"),
  ]),
});
export type PricingFixtureFlow = typeof PricingFixtureFlow.Type;

export const PreviewRoleComparisonInput = Schema.Struct({
  profiles: FixtureProfiles,
  flow: PricingFixtureFlow,
});
export type PreviewRoleComparisonInput = typeof PreviewRoleComparisonInput.Type;

const PricingFixtureRoleResult = Schema.Struct({
  role: PricingFixtureRole,
  completed: Schema.Int,
  managePricingVisible: Schema.Boolean,
  managementStatus: Schema.Literals([200, 403]),
});
export type PricingFixtureRoleResult = typeof PricingFixtureRoleResult.Type;

export const PreviewRoleComparisonResult = Schema.Struct({
  rows: Schema.Tuple([
    PricingFixtureRoleResult,
    PricingFixtureRoleResult,
    PricingFixtureRoleResult,
  ]),
});
export type PreviewRoleComparisonResult = typeof PreviewRoleComparisonResult.Type;

export class PreviewRoleComparisonError extends Schema.TaggedError<PreviewRoleComparisonError>()(
  "PreviewRoleComparisonError",
  { message: Schema.String },
) {}

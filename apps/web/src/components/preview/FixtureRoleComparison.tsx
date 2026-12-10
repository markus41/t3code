import {
  AuthPreviewOperateScope,
  PRICING_FIXTURE_ROLES,
  PricingFixtureFlow,
  pricingFixtureBindingError,
  type EnvironmentId,
  type PreviewRoleComparisonResult,
  type PricingFixtureProfiles,
  type PricingFixtureRole,
} from "@t3tools/contracts";
import * as Schema from "effect/Schema";
import { squashAtomCommandFailure } from "@t3tools/client-runtime/state/runtime";
import { useId, useState } from "react";
import { Button } from "~/components/ui/button";
import {
  Dialog,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogPopup,
  DialogTitle,
} from "~/components/ui/dialog";
import { Input } from "~/components/ui/input";
import { Label } from "~/components/ui/label";
import {
  Select,
  SelectItem,
  SelectPopup,
  SelectTrigger,
  SelectValue,
} from "~/components/ui/select";
import { useEnvironment } from "~/state/environments";
import { previewEnvironment } from "~/state/preview";
import { useEnvironmentScope } from "~/state/session";
import { useAtomCommand } from "~/state/use-atom-command";

const LABEL = { visitor: "Visitor", member: "Member", admin: "Admin" } as const;
const readPricingFlow = Schema.decodeUnknownSync(PricingFixtureFlow);

async function loadFixtureFlow(file: File) {
  if (file.size > 4096) throw new Error("Choose the six-step Pricing browser-flow.json.");
  return readPricingFlow(JSON.parse(await file.text()));
}

function ProfileSelect({
  role,
  value,
  choose,
  disabled,
}: {
  readonly role: PricingFixtureRole;
  readonly value: PricingFixtureRole | null;
  readonly choose: (value: PricingFixtureRole | null) => void;
  readonly disabled: boolean;
}) {
  const label = `${LABEL[role]} profile`;
  return (
    <div className="grid grid-cols-[6.5rem_minmax(0,1fr)] items-center gap-2">
      <Label>{LABEL[role]}</Label>
      <Select value={value} onValueChange={choose} disabled={disabled}>
        <SelectTrigger aria-label={label}>
          <SelectValue>{value ? `${LABEL[value]} fixture` : "Choose a profile"}</SelectValue>
        </SelectTrigger>
        <SelectPopup>
          {PRICING_FIXTURE_ROLES.map((profile) => (
            <SelectItem key={profile} value={profile}>
              {LABEL[profile]} fixture
            </SelectItem>
          ))}
        </SelectPopup>
      </Select>
    </div>
  );
}

function PricingRoleResults({ result }: { readonly result: PreviewRoleComparisonResult }) {
  return (
    <div className="px-6 pb-4" role="region" aria-label="Role comparison results">
      <table className="w-full table-fixed border-collapse text-left text-sm">
        <thead className="text-xs text-muted-foreground">
          <tr>
            <th scope="col" className="w-[24%] pb-2 font-medium">
              Role
            </th>
            <th scope="col" className="w-[18%] pb-2 font-medium">
              Steps
            </th>
            <th scope="col" className="w-[36%] pb-2 font-medium">
              Manage pricing
            </th>
            <th scope="col" className="pb-2 font-medium">
              HTTP
            </th>
          </tr>
        </thead>
        <tbody>
          {result.rows.map((row) => (
            <tr key={row.role} className="border-t">
              <th scope="row" className="py-3 font-medium">
                {LABEL[row.role]}
              </th>
              <td className="py-3 tabular-nums">{row.completed}/6</td>
              <td className="py-3">{row.managePricingVisible ? "Visible" : "Hidden"}</td>
              <td className="py-3 tabular-nums">{row.managementStatus}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function RoleComparisonForm({
  environmentId,
  close,
}: {
  readonly environmentId: EnvironmentId;
  readonly close: () => void;
}) {
  const uploadId = useId();
  const compare = useAtomCommand(previewEnvironment.compareFixtureRoles, { reportFailure: false });
  const [profiles, setProfiles] = useState<Partial<PricingFixtureProfiles>>({});
  const [file, setFile] = useState<File | null>(null);
  const [result, setResult] = useState<PreviewRoleComparisonResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [running, setRunning] = useState(false);
  const { visitor, member, admin } = profiles;
  const selection = visitor && member && admin ? { visitor, member, admin } : null;
  const bindingProblem = selection ? pricingFixtureBindingError(selection) : null;

  async function run() {
    if (!file || !selection || bindingProblem || running) return;
    setRunning(true);
    setError(null);
    const flow = await loadFixtureFlow(file).catch(() => null);
    if (!flow) {
      setError("Choose the six-step Pricing browser-flow.json.");
      setRunning(false);
      return;
    }
    const comparison = await compare({ environmentId, input: { profiles: selection, flow } });
    if (comparison._tag === "Success") {
      setResult(comparison.value);
    } else {
      const failure = squashAtomCommandFailure(comparison);
      setError(
        failure instanceof Error ? failure.message : "The role comparison could not finish.",
      );
    }
    setRunning(false);
  }

  if (result) {
    return (
      <>
        <PricingRoleResults result={result} />
        <DialogFooter>
          <Button type="button" variant="outline" onClick={() => setResult(null)}>
            Compare again
          </Button>
          <Button type="button" onClick={close}>
            Done
          </Button>
        </DialogFooter>
      </>
    );
  }

  return (
    <form
      className="min-h-0 overflow-y-auto"
      onSubmit={(event) => {
        event.preventDefault();
        void run();
      }}
    >
      <div className="grid gap-3 px-6 pb-4">
        {PRICING_FIXTURE_ROLES.map((role) => (
          <ProfileSelect
            key={role}
            role={role}
            value={profiles[role] ?? null}
            disabled={running}
            choose={(value) => {
              if (!value) return;
              setProfiles((current) => ({ ...current, [role]: value }));
              setError(null);
            }}
          />
        ))}
        <div className="grid gap-2 pt-1">
          <Label htmlFor={uploadId}>Reviewed flow</Label>
          <Input
            id={uploadId}
            type="file"
            accept=".json,application/json"
            disabled={running}
            onChange={(event) => {
              setFile(event.target.files?.item(0) ?? null);
              setError(null);
            }}
          />
        </div>
        {bindingProblem || error ? (
          <p role="alert" className="text-sm text-destructive">
            {bindingProblem ?? error}
          </p>
        ) : null}
      </div>
      <DialogFooter>
        <Button type="button" variant="outline" onClick={close}>
          Close
        </Button>
        <Button type="submit" disabled={running || !file || !selection || bindingProblem !== null}>
          {running ? "Comparing roles…" : "Run comparison"}
        </Button>
      </DialogFooter>
    </form>
  );
}

export function useFixtureRoleComparison(environmentId: EnvironmentId, serverBrowser: boolean) {
  const environment = useEnvironment(environmentId);
  const canOperate = useEnvironmentScope(environmentId, AuthPreviewOperateScope);
  const available =
    serverBrowser &&
    canOperate &&
    environment?.serverConfig?.environment.capabilities.fixtureRoleComparison === true;
  const [open, setOpen] = useState(false);
  return {
    start: available ? () => setOpen(true) : undefined,
    panel: available ? (
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogPopup className="overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Compare fixture roles</DialogTitle>
            <DialogDescription>
              Choose three temporary profiles and the reviewed Pricing flow.
            </DialogDescription>
          </DialogHeader>
          {open ? (
            <RoleComparisonForm environmentId={environmentId} close={() => setOpen(false)} />
          ) : null}
        </DialogPopup>
      </Dialog>
    ) : null,
  };
}

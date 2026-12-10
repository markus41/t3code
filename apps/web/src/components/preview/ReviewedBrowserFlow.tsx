import { DownloadIcon, Undo2Icon, XIcon } from "lucide-react";
import { useId, useRef, useState, type FormEvent } from "react";

import { Button } from "~/components/ui/button";
import { Input } from "~/components/ui/input";
import {
  Select,
  SelectItem,
  SelectPopup,
  SelectTrigger,
  SelectValue,
} from "~/components/ui/select";

import {
  REVIEWED_BROWSER_FLOW_FILENAME,
  REVIEWED_BROWSER_FLOW_MAX_NAME,
  REVIEWED_BROWSER_FLOW_MAX_STEPS,
  REVIEWED_BROWSER_TARGETS,
  reviewedBrowserFlowJson,
  reviewedBrowserPage,
  type ReviewedBrowserStep,
  type ReviewedBrowserTarget,
} from "./reviewedBrowserFlowFormat";

function downloadFlow(json: string) {
  const url = URL.createObjectURL(new Blob([json], { type: "application/json" }));
  setTimeout(() => URL.revokeObjectURL(url), 30_000);
  const link = document.createElement("a");
  link.href = url;
  link.download = REVIEWED_BROWSER_FLOW_FILENAME;
  link.click();
}

function StepDescription({ step }: { step: ReviewedBrowserStep }) {
  if (step.action === "expect-url")
    return (
      <>
        Check path <code>{step.path}</code>
      </>
    );
  return (
    <>
      {step.action === "click" ? "Click" : "Check"} {step.role}{" "}
      <strong className="font-medium">{step.name}</strong>
    </>
  );
}

function AddReviewedStep({
  path,
  full,
  onAdd,
}: {
  path: string | null;
  full: boolean;
  onAdd: (step: ReviewedBrowserStep) => void;
}) {
  const [target, setTarget] = useState<ReviewedBrowserTarget>("clickButton");
  const [name, setName] = useState("");
  const disabled = full || path === null;

  function addTarget(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (disabled || !name.trim() || name.length > REVIEWED_BROWSER_FLOW_MAX_NAME) return;
    const { label: _label, ...step } = REVIEWED_BROWSER_TARGETS[target];
    onAdd({ ...step, name });
    setName("");
  }

  return (
    <div className="space-y-2">
      <form className="flex flex-wrap items-center gap-2" onSubmit={addTarget}>
        <div className="min-w-32">
          <Select
            value={target}
            onValueChange={(value) => {
              if (value !== null) setTarget(value);
            }}
            disabled={disabled}
          >
            <SelectTrigger aria-label="Step type" size="sm">
              <SelectValue>{REVIEWED_BROWSER_TARGETS[target].label}</SelectValue>
            </SelectTrigger>
            <SelectPopup>
              {Object.entries(REVIEWED_BROWSER_TARGETS).map(([value, { label }]) => (
                <SelectItem key={value} value={value}>
                  {label}
                </SelectItem>
              ))}
            </SelectPopup>
          </Select>
        </div>
        <div className="min-w-32 flex-1">
          <Input
            aria-label="Exact element name"
            placeholder="Exact element name"
            size="sm"
            value={name}
            maxLength={REVIEWED_BROWSER_FLOW_MAX_NAME}
            onChange={(event) => setName(event.target.value)}
            disabled={disabled}
          />
        </div>
        <Button size="sm" variant="outline" type="submit" disabled={disabled || !name.trim()}>
          Add step
        </Button>
      </form>
      <Button
        size="xs"
        variant="ghost"
        type="button"
        disabled={disabled}
        onClick={() => path !== null && onAdd({ action: "expect-url", path })}
      >
        Add current path check
      </Button>
    </div>
  );
}

function ReviewedBrowserFlow({ path, onDiscard }: { path: string | null; onDiscard: () => void }) {
  const titleId = useId();
  const nextRow = useRef(0);
  const [rows, setRows] = useState<readonly { id: number; step: ReviewedBrowserStep }[]>([]);
  const json = reviewedBrowserFlowJson(rows.map(({ step }) => step));
  const full = rows.length === REVIEWED_BROWSER_FLOW_MAX_STEPS;
  function addStep(step: ReviewedBrowserStep) {
    const row = { step, id: nextRow.current++ };
    setRows((current) =>
      current.length < REVIEWED_BROWSER_FLOW_MAX_STEPS ? [...current, row] : current,
    );
  }
  return (
    <section
      aria-labelledby={titleId}
      className="max-h-[min(48vh,24rem)] shrink-0 space-y-3 overflow-y-auto border-b border-border bg-background p-3"
    >
      <header className="flex items-start justify-between gap-2">
        <div className="space-y-1">
          <h2 id={titleId} className="text-sm font-medium">
            Review browser flow
          </h2>
          <p className="text-xs text-muted-foreground">
            Add clicks and checks from this test page. Review the list before downloading{" "}
            <code>{REVIEWED_BROWSER_FLOW_FILENAME}</code>.
          </p>
        </div>
        <Button
          type="button"
          size="icon-xs"
          variant="ghost"
          onClick={onDiscard}
          aria-label="Discard flow"
        >
          <XIcon />
        </Button>
      </header>
      <AddReviewedStep path={path} full={full} onAdd={addStep} />
      {rows.length > 0 ? (
        <ol className="list-decimal space-y-1 ps-6 text-xs" aria-label="Steps to export">
          {rows.map(({ id, step }) => (
            <li key={id} className="wrap-anywhere ps-1">
              <StepDescription step={step} />
            </li>
          ))}
        </ol>
      ) : null}
      <footer className="flex flex-wrap items-center gap-2">
        <Button
          type="button"
          size="sm"
          disabled={json === null || path === null}
          onClick={() => json !== null && downloadFlow(json)}
        >
          <DownloadIcon /> Approve and download
        </Button>
        <Button
          type="button"
          size="sm"
          variant="ghost"
          disabled={rows.length === 0}
          onClick={() => setRows((current) => current.slice(0, -1))}
        >
          <Undo2Icon /> Undo last step
        </Button>
        {json === null ? <p className="text-xs text-muted-foreground">End with a check.</p> : null}
      </footer>
    </section>
  );
}

export function useReviewedBrowserFlow({
  runtimeTabId,
  url,
  available,
  ready,
}: {
  runtimeTabId: string | null;
  url: string;
  available: boolean;
  ready: boolean;
}) {
  const page = available ? reviewedBrowserPage(url) : null;
  const scope = page && runtimeTabId ? JSON.stringify([runtimeTabId, page.origin]) : null;
  const [openScope, setOpenScope] = useState<string | null>(null);
  if (openScope !== null && openScope !== scope) setOpenScope(null);
  const open = scope !== null && scope === openScope;
  return {
    start: scope !== null && ready && !open ? () => setOpenScope(scope) : undefined,
    panel: open ? (
      <ReviewedBrowserFlow
        key={scope}
        path={ready ? (page?.path ?? null) : null}
        onDiscard={() => setOpenScope(null)}
      />
    ) : null,
  };
}

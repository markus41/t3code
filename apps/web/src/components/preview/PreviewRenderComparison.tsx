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
import { toastManager } from "~/components/ui/toast";
import {
  assertMatchingCapture,
  captureComparisonFrame,
  comparisonPage,
  downloadComparison,
  type ComparisonCapture,
} from "./previewRenderComparison";

function ComparisonImages({
  baseline,
  candidate,
}: {
  readonly baseline: ComparisonCapture;
  readonly candidate: ComparisonCapture;
}) {
  return (
    <div className="grid grid-cols-2 gap-3 sm:gap-4">
      {[
        { label: "Baseline", image: baseline },
        { label: "Candidate", image: candidate },
      ].map(({ label, image }) => (
        <figure key={label} className="min-w-0 space-y-2">
          <figcaption className="text-sm font-medium wrap-anywhere">
            {label} · {image.build}
          </figcaption>
          <img className="w-full rounded-md border" src={image.png} alt={`${label} page capture`} />
        </figure>
      ))}
    </div>
  );
}

function CaptureDetails({
  issue,
  resolve,
  cancel,
  clear,
  baseline,
}: {
  readonly issue: string | null;
  readonly resolve: (build: string, role: string) => void;
  readonly cancel: () => void;
  readonly clear: () => void;
  readonly baseline: ComparisonCapture | null;
}) {
  const id = useId();
  const [build, setBuild] = useState("");
  const [role, setRole] = useState("");
  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        if (build.trim() && role.trim()) resolve(build.trim(), role.trim());
      }}
    >
      <div className="grid gap-4 px-6 pb-4">
        <div className="grid gap-2">
          <Label htmlFor={`${id}-build`}>Build</Label>
          <Input
            id={`${id}-build`}
            required
            maxLength={120}
            value={build}
            onChange={(event) => setBuild(event.target.value)}
          />
        </div>
        <div className="grid gap-2">
          <Label htmlFor={`${id}-role`}>Page role</Label>
          <Input
            id={`${id}-role`}
            required
            maxLength={80}
            value={role}
            onChange={(event) => setRole(event.target.value)}
          />
          <p className="text-xs text-muted-foreground">Enter the role shown by the test page.</p>
        </div>
        {issue ? (
          <p role="alert" className="text-sm text-destructive">
            {issue}
          </p>
        ) : null}
      </div>
      <DialogFooter>
        <Button type="button" variant="outline" onClick={cancel}>
          Back to page
        </Button>
        {baseline ? (
          <Button type="button" variant="ghost" onClick={clear}>
            Clear baseline
          </Button>
        ) : null}
        <Button type="submit" disabled={!build.trim() || !role.trim()}>
          {baseline ? "Capture candidate" : "Capture baseline"}
        </Button>
      </DialogFooter>
    </form>
  );
}

function ComparisonDownload({
  baseline,
  candidate,
  clear,
}: {
  readonly baseline: ComparisonCapture;
  readonly candidate: ComparisonCapture;
  readonly clear: () => void;
}) {
  const [downloading, setDownloading] = useState(false);
  const [issue, setIssue] = useState<string | null>(null);
  const save = () => {
    setDownloading(true);
    setIssue(null);
    void downloadComparison(baseline, candidate).then(
      () => setDownloading(false),
      () => {
        setIssue("The comparison could not be downloaded. Try again.");
        setDownloading(false);
      },
    );
  };
  return (
    <>
      <div className="grid gap-4 px-6 pb-4">
        <ComparisonImages baseline={baseline} candidate={candidate} />
        {issue ? (
          <p role="alert" className="text-sm text-destructive">
            {issue}
          </p>
        ) : null}
      </div>
      <DialogFooter>
        <Button type="button" variant="outline" onClick={clear}>
          Clear comparison
        </Button>
        <Button type="button" onClick={save} disabled={downloading}>
          {downloading ? "Preparing download…" : "Download comparison"}
        </Button>
      </DialogFooter>
    </>
  );
}

function ComparisonDialog({
  page,
  profile,
  captureCanvas,
  open,
  setOpen,
}: {
  readonly page: ReturnType<typeof comparisonPage>;
  readonly profile: ComparisonCapture["profile"];
  readonly captureCanvas: () => HTMLCanvasElement | null;
  readonly open: boolean;
  readonly setOpen: (open: boolean) => void;
}) {
  const [baseline, setBaseline] = useState<ComparisonCapture | null>(null);
  const [candidate, setCandidate] = useState<ComparisonCapture | null>(null);
  const [issue, setIssue] = useState<string | null>(null);
  function capture(build: string, role: string) {
    if (!page) {
      setIssue("Open a local test page and wait for it to load.");
      return;
    }
    try {
      const image = captureComparisonFrame(captureCanvas(), { page, profile, build, role });
      if (baseline) {
        assertMatchingCapture(baseline, image);
        setCandidate(image);
      } else {
        setBaseline(image);
        setOpen(false);
        toastManager.add({
          title: "Baseline saved",
          description: "Load the changed page, then open Compare page captures again.",
        });
      }
      setIssue(null);
    } catch (reason) {
      setIssue(reason instanceof Error ? reason.message : "The page could not be captured.");
    }
  }
  function clear() {
    setBaseline(null);
    setCandidate(null);
    setIssue(null);
    setOpen(false);
  }
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogPopup className="overflow-y-auto sm:max-w-3xl">
        <DialogHeader>
          <DialogTitle>Compare page captures</DialogTitle>
          <DialogDescription className="wrap-anywhere">
            {baseline
              ? `${baseline.page.route} · ${baseline.role} · ${baseline.size.join(" × ")} px`
              : "Save a baseline, then capture the changed page in this tab."}
          </DialogDescription>
        </DialogHeader>
        {baseline && candidate ? (
          <ComparisonDownload baseline={baseline} candidate={candidate} clear={clear} />
        ) : open ? (
          <CaptureDetails
            key={baseline ? "candidate" : "baseline"}
            baseline={baseline}
            issue={issue}
            resolve={capture}
            cancel={() => setOpen(false)}
            clear={clear}
          />
        ) : null}
      </DialogPopup>
    </Dialog>
  );
}

export function usePreviewRenderComparison(input: {
  readonly tab: string | null;
  readonly available: boolean;
  readonly url: string;
  readonly ready: boolean;
  readonly profile: ComparisonCapture["profile"];
  readonly captureCanvas: () => HTMLCanvasElement | null;
}) {
  const { tab, available, url, ready, profile, captureCanvas } = input;
  const page = available && ready ? comparisonPage(url) : null;
  const [openTab, setOpenTab] = useState<string | null>(null);
  return {
    start: tab && page ? () => setOpenTab(tab) : undefined,
    panel:
      tab && available ? (
        <ComparisonDialog
          key={tab}
          page={page}
          profile={profile}
          captureCanvas={captureCanvas}
          open={openTab === tab}
          setOpen={(open) => setOpenTab(open ? tab : null)}
        />
      ) : null,
  };
}

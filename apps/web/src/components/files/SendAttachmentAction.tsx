import {
  AuthFilesystemWriteScope,
  AuthOrchestrationOperateScope,
  PROVIDER_SEND_TURN_MAX_FILE_BYTES,
  type EnvironmentId,
} from "@t3tools/contracts";
import { settlePromise, squashAtomCommandFailure } from "@t3tools/client-runtime/state/runtime";
import { SendIcon } from "lucide-react";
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
import { sendLinkedAttachment } from "~/lib/sendLinkedAttachment";
import { useEnvironments } from "~/state/environments";
import { useProjects } from "~/state/entities";
import { useEnvironmentsWithScope } from "~/state/session";
import { FileSurfaceAction } from "./fileSurfaceChrome";

type AttachmentSource = Parameters<typeof sendLinkedAttachment>[0]["source"];

function useDestinations(sourceEnvironmentId: EnvironmentId) {
  const { environments } = useEnvironments();
  const projects = useProjects();
  const upload = useEnvironmentsWithScope(environments, AuthOrchestrationOperateScope);
  const write = useEnvironmentsWithScope(environments, AuthFilesystemWriteScope);
  const connected = new Map(
    environments
      .filter(
        ({ environmentId, connection, serverConfig }) =>
          environmentId !== sourceEnvironmentId &&
          connection.phase === "connected" &&
          serverConfig?.environment.capabilities.workspaceAttachmentReceive === true &&
          upload.has(environmentId) &&
          write.has(environmentId),
      )
      .map(({ environmentId, label }) => [environmentId, label]),
  );
  return projects.flatMap((project) => {
    const machine = connected.get(project.environmentId);
    if (!machine || project.isScratch || project.archivedAt) return [];
    return [
      {
        key: JSON.stringify([project.environmentId, project.id]),
        machine,
        label: `${machine} · ${project.title}`,
        environmentId: project.environmentId,
        cwd: project.workspaceRoot,
      },
    ];
  });
}

type Destination = ReturnType<typeof useDestinations>[number];

function DestinationPicker({
  options,
  destination,
  selected,
  onSelect,
  disabled,
}: {
  readonly options: ReadonlyArray<Destination>;
  readonly destination: Destination | undefined;
  readonly selected: string | null;
  readonly onSelect: (value: string | null) => void;
  readonly disabled: boolean;
}) {
  const id = useId();
  const missing = selected !== null && !destination;
  return (
    <div className="grid gap-2">
      <Label id={id}>Destination project</Label>
      <Select value={selected} onValueChange={onSelect} disabled={disabled || options.length === 0}>
        <SelectTrigger aria-labelledby={id}>
          <SelectValue>{destination?.label ?? "Choose a linked project"}</SelectValue>
        </SelectTrigger>
        <SelectPopup>
          {options.map((option) => (
            <SelectItem key={option.key} value={option.key}>
              {option.label}
            </SelectItem>
          ))}
        </SelectPopup>
      </Select>
      {missing ? (
        <p role="alert" className="text-sm text-destructive">
          The selected machine disconnected or lost write access. Choose another project.
        </p>
      ) : options.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          Connect a machine with a writable project to send this file.
        </p>
      ) : null}
    </div>
  );
}

function describeFailure(reason: unknown): string {
  if (
    typeof reason === "object" &&
    reason !== null &&
    "reason" in reason &&
    reason.reason === "destination-exists"
  ) {
    return "A file already exists at that path. Choose a different name.";
  }
  return "The file could not be sent. Check the connection and destination folder, then try again.";
}

function SendAttachmentForm({
  source,
  sourceEnvironmentId,
  onClose,
  onBusyChange,
}: {
  readonly source: AttachmentSource;
  readonly sourceEnvironmentId: EnvironmentId;
  readonly onClose: () => void;
  readonly onBusyChange: (busy: boolean) => void;
}) {
  const id = useId();
  const options = useDestinations(sourceEnvironmentId);
  const [selected, setSelected] = useState<string | null>(null);
  const [path, setPath] = useState(source.name);
  const [state, setState] = useState<
    | { readonly kind: "choosing" }
    | { readonly kind: "sending" }
    | { readonly kind: "failed"; readonly message: string }
    | { readonly kind: "saved"; readonly machine: string; readonly path: string }
  >({ kind: "choosing" });
  const destination = options.find((option) => option.key === selected);
  const sending = state.kind === "sending";

  async function send() {
    const relativePath = path.trim();
    if (sending || state.kind === "saved" || !destination || !relativePath) return;
    onBusyChange(true);
    setState({ kind: "sending" });
    const result = await settlePromise(() =>
      sendLinkedAttachment({
        source,
        destination: {
          environmentId: destination.environmentId,
          cwd: destination.cwd,
          relativePath,
        },
      }),
    );
    setState(
      result._tag === "Success"
        ? { kind: "saved", machine: destination.machine, path: result.value.relativePath }
        : { kind: "failed", message: describeFailure(squashAtomCommandFailure(result)) },
    );
    onBusyChange(false);
  }

  return (
    <form
      className="min-h-0 overflow-y-auto"
      onSubmit={(event) => {
        event.preventDefault();
        void send();
      }}
    >
      <DialogHeader>
        <DialogTitle>Send to a linked machine</DialogTitle>
        <DialogDescription className="break-words">{source.name}</DialogDescription>
      </DialogHeader>
      <div className="grid gap-4 px-6 pb-4">
        {state.kind === "saved" ? (
          <p role="status" className="break-words text-sm">
            Saved {state.path} on {state.machine}.
          </p>
        ) : (
          <>
            <DestinationPicker
              options={options}
              destination={destination}
              selected={selected}
              onSelect={setSelected}
              disabled={sending}
            />
            <div className="grid gap-2">
              <Label htmlFor={`${id}-path`}>Destination path</Label>
              <Input
                id={`${id}-path`}
                value={path}
                onChange={(event) => setPath(event.target.value)}
                aria-describedby={destination ? `${id}-folder` : undefined}
                disabled={sending}
                required
              />
              {destination ? (
                <p id={`${id}-folder`} className="break-words text-sm text-muted-foreground">
                  Inside {destination.cwd}
                </p>
              ) : null}
            </div>
            {state.kind === "failed" ? (
              <p role="alert" className="text-sm text-destructive">
                {state.message}
              </p>
            ) : null}
          </>
        )}
      </div>
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onClose} disabled={sending}>
          {state.kind === "saved" ? "Done" : "Cancel"}
        </Button>
        {state.kind !== "saved" ? (
          <Button type="submit" disabled={sending || !destination || path.trim() === ""}>
            {sending ? "Sending…" : "Send file"}
          </Button>
        ) : null}
      </DialogFooter>
    </form>
  );
}

export function SendAttachmentAction({
  source,
  sourceEnvironmentId,
  attachmentId,
  localFile,
}: {
  readonly source: AttachmentSource;
  readonly sourceEnvironmentId: EnvironmentId | undefined;
  readonly attachmentId: string | undefined;
  readonly localFile: Blob | null | undefined;
}) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  if (
    !sourceEnvironmentId ||
    !attachmentId ||
    localFile ||
    source.sizeBytes < 1 ||
    source.sizeBytes > PROVIDER_SEND_TURN_MAX_FILE_BYTES
  ) {
    return null;
  }
  return (
    <>
      <FileSurfaceAction label="Send to a linked machine" onPress={() => setOpen(true)}>
        <SendIcon className="size-3.5" />
      </FileSurfaceAction>
      <Dialog
        open={open}
        onOpenChange={(value) => {
          if (!busy) setOpen(value);
        }}
      >
        <DialogPopup showCloseButton={!busy}>
          {open ? (
            <SendAttachmentForm
              source={source}
              sourceEnvironmentId={sourceEnvironmentId}
              onClose={() => setOpen(false)}
              onBusyChange={setBusy}
            />
          ) : null}
        </DialogPopup>
      </Dialog>
    </>
  );
}

import { scopedThreadKey } from "@t3tools/client-runtime/environment";
import { isAtomCommandInterrupted } from "@t3tools/client-runtime/state/runtime";
import type { PreviewNavStatus, ScopedThreadRef } from "@t3tools/contracts";
import { msg, T, useGT, useMessages } from "gt-react";
import { Bookmark, BookmarkCheck, CircleAlert } from "lucide-react";
import { useRef, useState } from "react";

import {
  browserCheckpointMatch,
  captureBrowserCheckpoint,
  type BrowserCheckpoint,
  useBrowserCheckpoints,
} from "~/browser/browserCheckpoint";
import { resolveBrowserDefaults, useBrowserDefaults } from "~/browser/browserDefaults";
import { Button } from "~/components/ui/button";
import { Popover, PopoverPopup, PopoverTitle, PopoverTrigger } from "~/components/ui/popover";
import { toastManager } from "~/components/ui/toast";
import { useRightPanelStore } from "~/rightPanelStore";
import { previewEnvironment } from "~/state/preview";
import { useAtomCommand } from "~/state/use-atom-command";

import { openPreviewSession } from "./openPreviewSession";

interface Props {
  readonly threadRef: ScopedThreadRef;
  readonly tabId: string | null;
  readonly profileId: string;
  readonly navStatus: PreviewNavStatus;
}

type Match = ReturnType<typeof browserCheckpointMatch>;

const matchIcons = { checking: Bookmark, matched: BookmarkCheck, mismatch: CircleAlert };
const matchMessages = {
  checking: msg("Checking the saved page…"),
  matched: msg("URL and tab title match"),
  mismatch: msg("This page differs from the checkpoint. Check whether you’re signed in."),
};

function CheckpointSummary({
  title,
  profile,
  match,
}: {
  readonly title: string;
  readonly profile: string | undefined;
  readonly match: Match | null;
}) {
  const messages = useMessages();
  return (
    <div className="min-w-0 text-sm">
      <p className="wrap-anywhere">{title}</p>
      {profile && <p className="truncate text-muted-foreground">{profile}</p>}
      {match && (
        <p role="status" className="text-muted-foreground">
          {messages(matchMessages[match])}
        </p>
      )}
    </div>
  );
}

function CheckpointActions({
  checkpoint,
  candidate,
  canResume,
  pending,
  onResume,
  onRemove,
}: {
  readonly checkpoint: BrowserCheckpoint | undefined;
  readonly candidate: BrowserCheckpoint | null;
  readonly canResume: boolean;
  readonly pending: boolean;
  readonly onResume: () => void;
  readonly onRemove: () => void;
}) {
  const gt = useGT();
  return (
    <div className="flex flex-wrap gap-1">
      {checkpoint && (
        <Button type="button" size="sm" disabled={pending || !canResume} onClick={onResume}>
          {pending ? gt`Opening…` : gt`Resume`}
        </Button>
      )}
      {candidate && (
        <Button
          type="button"
          variant={checkpoint ? "ghost" : "default"}
          size="sm"
          disabled={pending}
          onClick={() => useBrowserCheckpoints.getState().save(candidate)}
        >
          {checkpoint ? gt`Replace` : gt`Save current page`}
        </Button>
      )}
      {checkpoint && (
        <Button type="button" variant="ghost" size="sm" disabled={pending} onClick={onRemove}>
          <T>Remove</T>
        </Button>
      )}
    </div>
  );
}

export function BrowserCheckpointControls({ threadRef, tabId, profileId, navStatus }: Props) {
  const gt = useGT();
  const threadKey = scopedThreadKey(threadRef);
  const entry = useBrowserCheckpoints((state) =>
    state.entries.find(({ checkpoint }) => scopedThreadKey(checkpoint.threadRef) === threadKey),
  );
  const defaults = useBrowserDefaults();
  const open = useAtomCommand(previewEnvironment.open);
  const [pending, setPending] = useState(false);
  const resuming = useRef(false);
  const checkpoint = entry?.checkpoint;
  const candidate = captureBrowserCheckpoint({ threadRef, profileId, navStatus });
  const profile = defaults.profiles.find(({ id }) => id === checkpoint?.profileId);
  const match =
    checkpoint && tabId && entry.resumedTabId === tabId
      ? browserCheckpointMatch({ checkpoint, profileId, navStatus })
      : null;

  const resume = async () => {
    if (!checkpoint || resuming.current) return;
    resuming.current = true;
    setPending(true);
    const current = await resolveBrowserDefaults().catch(() => null);
    if (current?.profiles.some(({ id }) => id === checkpoint.profileId)) {
      const result = await openPreviewSession({
        openPreview: open,
        threadRef,
        url: checkpoint.url,
        profileId: checkpoint.profileId,
      }).catch(() => null);
      if (result?._tag === "Success") {
        useBrowserCheckpoints.getState().markResumed(threadKey, result.value.tabId);
        useRightPanelStore.getState().openBrowser(threadRef, result.value.tabId);
      } else if (!result || !isAtomCommandInterrupted(result)) {
        toastManager.add({ type: "error", title: gt`Could not reopen the saved page` });
      }
    } else {
      toastManager.add({
        type: "error",
        title: current
          ? gt`Saved browser profile is unavailable`
          : gt`Could not load browser profiles`,
      });
    }
    resuming.current = false;
    setPending(false);
  };

  const shown = checkpoint ?? candidate;
  if (!shown) return null;
  const Icon = match ? matchIcons[match] : Bookmark;

  return (
    <Popover>
      <PopoverTrigger
        render={
          <Button
            type="button"
            variant="ghost"
            size="icon-xs"
            aria-label={gt`Browser checkpoint`}
          />
        }
      >
        <Icon />
      </PopoverTrigger>
      <PopoverPopup align="end" width="sm" padding="compact">
        <div className="flex flex-col gap-2">
          <PopoverTitle>
            <T>Browser checkpoint</T>
          </PopoverTitle>
          <CheckpointSummary
            title={shown.title}
            profile={checkpoint ? (profile?.name ?? gt`Removed profile`) : undefined}
            match={match}
          />
          <CheckpointActions
            checkpoint={checkpoint}
            candidate={candidate}
            pending={pending}
            canResume={Boolean(profile)}
            onResume={() => void resume()}
            onRemove={() => useBrowserCheckpoints.getState().remove(threadKey)}
          />
        </div>
      </PopoverPopup>
    </Popover>
  );
}

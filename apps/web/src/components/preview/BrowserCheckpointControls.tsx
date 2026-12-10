import { scopedThreadKey } from "@t3tools/client-runtime/environment";
import { isAtomCommandInterrupted } from "@t3tools/client-runtime/state/runtime";
import type { PreviewNavStatus, ScopedThreadRef } from "@t3tools/contracts";
import { msg, T, useGT, useMessages, Var } from "gt-react";
import { Bookmark, BookmarkCheck, CircleAlert, MoreHorizontal } from "lucide-react";
import { useRef, useState } from "react";

import {
  browserCheckpointMatch,
  captureBrowserCheckpoint,
  type BrowserCheckpoint,
  useBrowserCheckpoints,
} from "~/browser/browserCheckpoint";
import { resolveBrowserDefaults, useBrowserDefaults } from "~/browser/browserDefaults";
import { Button } from "~/components/ui/button";
import { Menu, MenuItem, MenuPopup, MenuTrigger } from "~/components/ui/menu";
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
  checkpoint,
  profile,
  match,
}: {
  readonly checkpoint: BrowserCheckpoint;
  readonly profile: string;
  readonly match: Match | null;
}) {
  const messages = useMessages();
  const destination = new URL(checkpoint.url);
  return (
    <div className="min-w-0 text-sm">
      <p className="wrap-anywhere font-medium">{checkpoint.title}</p>
      <p className="wrap-anywhere text-xs text-muted-foreground">
        {destination.host}
        {destination.pathname}
      </p>
      <p className="mt-1 text-xs text-muted-foreground">
        <T>
          Browser profile <Var>{profile}</Var>
        </T>
      </p>
      {match && (
        <p role="status" className="mt-2 text-xs text-muted-foreground">
          {messages(matchMessages[match])}
        </p>
      )}
    </div>
  );
}

function ManageCheckpoint({
  candidate,
  pending,
  onRemove,
}: {
  readonly candidate: BrowserCheckpoint | null;
  readonly pending: boolean;
  readonly onRemove: () => void;
}) {
  const gt = useGT();
  return (
    <Menu>
      <MenuTrigger
        render={
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            disabled={pending}
            aria-label={gt`Manage checkpoint`}
          />
        }
      >
        <MoreHorizontal />
      </MenuTrigger>
      <MenuPopup align="end">
        {candidate && (
          <MenuItem onClick={() => useBrowserCheckpoints.getState().save(candidate)}>
            <T>Save this page instead</T>
          </MenuItem>
        )}
        <MenuItem onClick={onRemove}>
          <T>Remove checkpoint</T>
        </MenuItem>
      </MenuPopup>
    </Menu>
  );
}

function useCheckpointResume(threadRef: ScopedThreadRef) {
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
  const profileName = (id: string) => defaults.profiles.find((profile) => profile.id === id)?.name;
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

  return {
    entry,
    profileName,
    pending,
    resume,
    remove: () => useBrowserCheckpoints.getState().remove(threadKey),
  };
}

export function ResumeBrowserCheckpoint({ threadRef }: { readonly threadRef: ScopedThreadRef }) {
  const gt = useGT();
  const { entry, profileName, pending, resume } = useCheckpointResume(threadRef);
  if (!entry) return null;
  const { checkpoint } = entry;
  const profile = profileName(checkpoint.profileId);
  return (
    <section
      aria-label={gt`Saved browser page`}
      className="mb-5 flex items-center gap-2 border-b border-border/60 pb-4"
    >
      <Bookmark aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-medium">{checkpoint.title}</p>
        <p className="truncate text-xs text-muted-foreground">{profile ?? gt`Removed profile`}</p>
      </div>
      <Button
        type="button"
        size="sm"
        aria-label={gt`Resume saved browser page`}
        disabled={pending || !profile}
        onClick={() => void resume()}
      >
        {pending ? gt`Opening…` : gt`Resume`}
      </Button>
    </section>
  );
}

export function BrowserCheckpointControls({ threadRef, tabId, profileId, navStatus }: Props) {
  const gt = useGT();
  const { entry, profileName, pending, resume, remove } = useCheckpointResume(threadRef);
  const checkpoint = entry?.checkpoint;
  const candidate = captureBrowserCheckpoint({ threadRef, profileId, navStatus });
  const pageMatch = checkpoint
    ? browserCheckpointMatch({ checkpoint, profileId, navStatus })
    : null;
  const match = tabId && entry?.resumedTabId === tabId ? pageMatch : null;

  const shown = checkpoint ?? candidate;
  if (!shown) return null;
  const Icon = match ? matchIcons[match] : Bookmark;
  const profile = profileName(shown.profileId);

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
            checkpoint={shown}
            profile={profile ?? gt`Removed profile`}
            match={match}
          />
          <div className="flex items-center justify-between gap-2 border-t border-border/60 pt-2">
            {checkpoint ? (
              <>
                <Button
                  type="button"
                  size="sm"
                  disabled={pending || !profile}
                  onClick={() => void resume()}
                >
                  {pending ? gt`Opening…` : gt`Resume`}
                </Button>
                <ManageCheckpoint
                  candidate={pageMatch === "matched" ? null : candidate}
                  pending={pending}
                  onRemove={remove}
                />
              </>
            ) : (
              <Button
                type="button"
                size="sm"
                onClick={() => useBrowserCheckpoints.getState().save(shown)}
              >
                <T>Save current page</T>
              </Button>
            )}
          </div>
        </div>
      </PopoverPopup>
    </Popover>
  );
}

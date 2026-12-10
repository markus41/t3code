import { scopedThreadKey } from "@t3tools/client-runtime/environment";
import {
  BrowserProfileId,
  INCOGNITO_BROWSER_PROFILE_ID,
  type PreviewNavStatus,
  ScopedThreadRef,
} from "@t3tools/contracts";
import * as Schema from "effect/Schema";
import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";

import { resolveStorage } from "~/lib/storage";

function isCheckpointUrl(input: string): boolean {
  const url = URL.parse(input);
  if (!url || url.href !== input || url.username || url.password || url.search || url.hash)
    return false;
  return (
    url.protocol === "https:" ||
    (url.protocol === "http:" && ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname))
  );
}

const BrowserCheckpoint = Schema.Struct({
  threadRef: ScopedThreadRef,
  profileId: BrowserProfileId.check(Schema.makeFilter((id) => id !== INCOGNITO_BROWSER_PROFILE_ID)),
  url: Schema.String.check(Schema.isMaxLength(2048), Schema.makeFilter(isCheckpointUrl)),
  title: Schema.String.check(Schema.isMinLength(1), Schema.isMaxLength(512)),
});
export type BrowserCheckpoint = typeof BrowserCheckpoint.Type;
const isBrowserCheckpoint = Schema.is(BrowserCheckpoint);
const readSaved = Schema.decodeUnknownOption(
  Schema.Struct({ saved: Schema.Array(BrowserCheckpoint) }),
);

export function captureBrowserCheckpoint(input: {
  readonly threadRef: ScopedThreadRef;
  readonly profileId: string;
  readonly navStatus: PreviewNavStatus;
}): BrowserCheckpoint | null {
  const { threadRef, profileId, navStatus } = input;
  if (navStatus._tag !== "Success") return null;
  const checkpoint = { threadRef, profileId, url: navStatus.url, title: navStatus.title.trim() };
  return isBrowserCheckpoint(checkpoint) ? checkpoint : null;
}

export function browserCheckpointMatch(input: {
  readonly checkpoint: BrowserCheckpoint;
  readonly profileId: string;
  readonly navStatus: PreviewNavStatus;
}): "checking" | "matched" | "mismatch" {
  const { checkpoint, profileId, navStatus } = input;
  if (navStatus._tag === "Idle" || navStatus._tag === "Loading") return "checking";
  return navStatus._tag === "Success" &&
    profileId === checkpoint.profileId &&
    navStatus.url === checkpoint.url &&
    navStatus.title.trim() === checkpoint.title
    ? "matched"
    : "mismatch";
}

interface BrowserCheckpoints {
  readonly entries: readonly BrowserCheckpointEntry[];
  readonly save: (checkpoint: BrowserCheckpoint) => void;
  readonly remove: (threadKey: string) => void;
  readonly markResumed: (threadKey: string, tabId: string) => void;
}

interface BrowserCheckpointEntry {
  readonly checkpoint: BrowserCheckpoint;
  readonly resumedTabId: string | null;
}

const maxCheckpoints = 50;
const entryKey = (entry: BrowserCheckpointEntry) => scopedThreadKey(entry.checkpoint.threadRef);

export const useBrowserCheckpoints = create<BrowserCheckpoints>()(
  persist(
    (set) => ({
      entries: [],
      save: (checkpoint) => {
        const key = scopedThreadKey(checkpoint.threadRef);
        set((state) => ({
          entries: [
            { checkpoint, resumedTabId: null },
            ...state.entries.filter((entry) => entryKey(entry) !== key),
          ].slice(0, maxCheckpoints),
        }));
      },
      remove: (threadKey) =>
        set((state) => ({
          entries: state.entries.filter((entry) => entryKey(entry) !== threadKey),
        })),
      markResumed: (threadKey, tabId) =>
        set((state) => ({
          entries: state.entries.map((entry) =>
            entryKey(entry) === threadKey ? { ...entry, resumedTabId: tabId } : entry,
          ),
        })),
    }),
    {
      name: "t3code:browser-checkpoints:v1",
      storage: createJSONStorage(() =>
        resolveStorage(typeof window !== "undefined" ? window.localStorage : undefined),
      ),
      partialize: ({ entries }) => ({ saved: entries.map(({ checkpoint }) => checkpoint) }),
      merge: (persisted, current) => {
        const decoded = readSaved(persisted);
        return decoded._tag === "Some"
          ? {
              ...current,
              entries: decoded.value.saved
                .slice(0, maxCheckpoints)
                .map((checkpoint) => ({ checkpoint, resumedTabId: null })),
            }
          : current;
      },
    },
  ),
);

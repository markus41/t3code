import { scopeThreadRef } from "@t3tools/client-runtime/environment";
import { EnvironmentId, ThreadId, type PreviewNavStatus } from "@t3tools/contracts";
import { describe, expect, it } from "vite-plus/test";

import { browserCheckpointMatch, captureBrowserCheckpoint } from "./browserCheckpoint";

const threadRef = scopeThreadRef(EnvironmentId.make("test-environment"), ThreadId.make("thread-a"));
const profileId = "test-profile";
const audit: PreviewNavStatus = {
  _tag: "Success",
  url: "http://127.0.0.1:4321/audit/failed",
  title: "Audit log · Failed",
};

describe("browser checkpoints", () => {
  it("captures the selected profile and destination only from a loaded page", () => {
    expect(captureBrowserCheckpoint({ threadRef, profileId, navStatus: audit })).toEqual({
      threadRef,
      profileId,
      url: audit.url,
      title: audit.title,
    });
    expect(
      captureBrowserCheckpoint({ threadRef, profileId, navStatus: { ...audit, _tag: "Loading" } }),
    ).toBeNull();
    expect(
      captureBrowserCheckpoint({ threadRef, profileId: "incognito", navStatus: audit }),
    ).toBeNull();
  });

  it.each([
    "http://untrusted.example/audit/failed",
    "https://user:pass@example.org/audit/failed",
    "https://example.org/audit/failed?token=session",
    "https://example.org/audit/failed#session",
    "file:///records/audit",
  ])("refuses to save %s", (url) => {
    expect(
      captureBrowserCheckpoint({ threadRef, profileId, navStatus: { ...audit, url } }),
    ).toBeNull();
  });

  it("detects the wrong profile, changed title, and a sign-in redirect", () => {
    const checkpoint = { threadRef, profileId, url: audit.url, title: audit.title };
    expect(browserCheckpointMatch({ checkpoint, profileId, navStatus: audit })).toBe("matched");
    expect(
      browserCheckpointMatch({ checkpoint, profileId: "another-profile", navStatus: audit }),
    ).toBe("mismatch");
    expect(
      browserCheckpointMatch({
        checkpoint,
        profileId,
        navStatus: { ...audit, title: "Audit log" },
      }),
    ).toBe("mismatch");
    expect(
      browserCheckpointMatch({
        checkpoint,
        profileId,
        navStatus: { ...audit, url: "http://127.0.0.1:4321/sign-in", title: "Sign in" },
      }),
    ).toBe("mismatch");
    expect(
      browserCheckpointMatch({ checkpoint, profileId, navStatus: { ...audit, _tag: "Loading" } }),
    ).toBe("checking");
  });
});

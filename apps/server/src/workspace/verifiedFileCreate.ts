// @effect-diagnostics nodeBuiltinImport:off -- hard links publish the verified bytes without replacing the destination.
import * as NodeCrypto from "node:crypto";
import * as NodeFS from "node:fs";
import * as NodeFSP from "node:fs/promises";
import * as NodePath from "node:path";
import { ProjectReceiveAttachmentError } from "@t3tools/contracts";
import * as Effect from "effect/Effect";

export interface VerifiedFileSource {
  readonly path: string;
  readonly sizeBytes: number;
  readonly sha256: string;
}

export const destinationUnavailable = () =>
  new ProjectReceiveAttachmentError({
    reason: "destination-unavailable",
    message: "The destination folder is unavailable. Pick an existing folder in the project.",
  });

const uploadUnavailable = () =>
  new ProjectReceiveAttachmentError({
    reason: "upload-unavailable",
    message: "The uploaded file is unavailable. Send it again.",
  });

const invalidBytes = () =>
  new ProjectReceiveAttachmentError({
    reason: "invalid-bytes",
    message: "The uploaded file failed verification. Send it again.",
  });

const readSource = Effect.fn("VerifiedFileCreate.readSource")(function* (
  source: VerifiedFileSource,
) {
  const bytes = yield* Effect.tryPromise({
    try: async () => {
      const file = await NodeFSP.open(
        source.path,
        NodeFS.constants.O_RDONLY |
          NodeFS.constants.O_NONBLOCK |
          (NodeFS.constants.O_NOFOLLOW ?? 0),
      );
      try {
        const stat = await file.stat();
        if (!stat.isFile() || stat.size !== source.sizeBytes) return null;
        return await file.readFile();
      } finally {
        await file.close();
      }
    },
    catch: uploadUnavailable,
  });
  if (
    bytes?.length !== source.sizeBytes ||
    NodeCrypto.createHash("sha256").update(bytes).digest("hex") !== source.sha256
  ) {
    return yield* invalidBytes();
  }
  return bytes;
});

function publishError(cause: unknown) {
  if (typeof cause === "object" && cause !== null && "code" in cause && cause.code === "EEXIST") {
    return new ProjectReceiveAttachmentError({
      reason: "destination-exists",
      message: "A file already exists at this destination. Choose a different name.",
    });
  }
  return destinationUnavailable();
}

export const createVerifiedFile = Effect.fn("VerifiedFileCreate.create")(function* (
  source: VerifiedFileSource,
  destination: string,
) {
  const bytes = yield* readSource(source);
  yield* Effect.acquireUseRelease(
    Effect.tryPromise({
      try: () => NodeFSP.mkdtemp(NodePath.join(NodePath.dirname(destination), ".t3-receive-")),
      catch: destinationUnavailable,
    }),
    (directory) =>
      Effect.tryPromise({
        try: async () => {
          const staged = NodePath.join(directory, "attachment");
          await NodeFSP.writeFile(staged, bytes, { flag: "wx", mode: 0o600 });
          await NodeFSP.link(staged, destination);
        },
        catch: publishError,
      }).pipe(Effect.uninterruptible),
    (directory) =>
      Effect.tryPromise({
        try: () => NodeFSP.rm(directory, { recursive: true, force: true }),
        catch: destinationUnavailable,
      }).pipe(
        Effect.tapError(() => Effect.logWarning("Could not clean up staged workspace attachment.")),
        Effect.ignore,
      ),
  );
  return { bytes: bytes.length, sha256: source.sha256 };
});

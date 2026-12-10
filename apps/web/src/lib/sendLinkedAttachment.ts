import { sha256 } from "@noble/hashes/sha2";
import { bytesToHex } from "@noble/hashes/utils";
import {
  PROVIDER_SEND_TURN_MAX_FILE_BYTES,
  type EnvironmentId,
  type ProjectReceiveAttachmentResult,
} from "@t3tools/contracts";
import { resolveAssetUrl } from "@t3tools/client-runtime/state/assets";
import {
  deletePendingAttachmentUpload,
  runAttachmentUploadCycle,
} from "@t3tools/client-runtime/state/attachments";
import { runAtomCommand, squashAtomCommandFailure } from "@t3tools/client-runtime/state/runtime";
import { appAtomRegistry } from "~/rpc/atomRegistry";
import { attachmentEnvironment } from "~/state/attachments";
import { projectEnvironment } from "~/state/projects";
import { readPreparedConnection } from "~/state/session";
import { uploadBytes } from "./attachmentUploadQueue";

interface SourceAttachment {
  readonly name: string;
  readonly mimeType: string;
  readonly sizeBytes: number;
  readonly authorizeDownload: () => Promise<string | null>;
}

async function readAttachment(source: SourceAttachment) {
  const url = await source.authorizeDownload();
  if (!url) throw new Error("Reconnect to the source machine and try again.");
  const response = await fetch(url);
  if (!response.ok) throw new Error("The source file could not be downloaded.");
  const file = await response.blob();
  if (
    file.size !== source.sizeBytes ||
    file.size < 1 ||
    file.size > PROVIDER_SEND_TURN_MAX_FILE_BYTES
  ) {
    throw new Error("The downloaded file does not match the selected attachment.");
  }
  return file;
}

function uploadTokenFromPath(relativeUrl: string): string | null {
  return (
    /^\/api\/attachments\/upload\/([a-zA-Z0-9_-]+\.[a-zA-Z0-9_-]+)$/.exec(relativeUrl)?.[1] ?? null
  );
}

export async function sendLinkedAttachment(input: {
  readonly source: SourceAttachment;
  readonly destination: {
    readonly environmentId: EnvironmentId;
    readonly cwd: string;
    readonly relativePath: string;
  };
}): Promise<ProjectReceiveAttachmentResult> {
  const { source, destination } = input;
  const file = await readAttachment(source);
  const digest = bytesToHex(sha256(new Uint8Array(await file.arrayBuffer())));
  const { environmentId, cwd, relativePath } = destination;
  const mimeType = source.mimeType || "application/octet-stream";
  let uploadToken: string | null = null;
  const staged = await runAttachmentUploadCycle({
    registry: appAtomRegistry,
    createUploadUrl: attachmentEnvironment.createUploadUrl,
    remove: attachmentEnvironment.remove,
    environmentId,
    upload: { type: "file", name: source.name, mimeType, sizeBytes: file.size },
    resolveUploadUrl: (relativeUrl) => {
      const connection = readPreparedConnection(environmentId);
      uploadToken = uploadTokenFromPath(relativeUrl);
      return connection && uploadToken
        ? resolveAssetUrl(connection.httpBaseUrl, relativeUrl)
        : null;
    },
    transport: (url) => uploadBytes({ url, file, mimeType }),
  });
  try {
    if (staged.status !== "uploaded" || !uploadToken) {
      throw new Error(
        "The destination machine could not receive the upload. Reconnect and try again.",
      );
    }
    const result = await runAtomCommand(
      appAtomRegistry,
      projectEnvironment.receiveAttachment,
      { environmentId, input: { cwd, relativePath, uploadToken, sha256: digest } },
      { reportFailure: false },
    );
    if (result._tag !== "Success") throw squashAtomCommandFailure(result);
    return result.value;
  } finally {
    if (staged.attachmentId) {
      deletePendingAttachmentUpload({
        registry: appAtomRegistry,
        remove: attachmentEnvironment.remove,
        environmentId,
        attachmentId: staged.attachmentId,
      });
    }
  }
}

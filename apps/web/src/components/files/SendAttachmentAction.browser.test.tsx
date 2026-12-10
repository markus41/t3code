import { EnvironmentId, ProjectId } from "@t3tools/contracts";
import { expect, it, vi } from "vite-plus/test";
import { page } from "vite-plus/test/browser";
import { render } from "../../../test/render";
import { SendAttachmentAction } from "./SendAttachmentAction";
import "~/index.css";

const { send, targets } = vi.hoisted(() => ({ send: vi.fn(), targets: vi.fn() }));

vi.mock(import("~/lib/sendLinkedAttachment"), () => ({ sendLinkedAttachment: send }));
vi.mock(import("~/state/environments"), () => ({
  useEnvironments: () => ({
    isReady: true,
    networkStatus: "online",
    environments: targets(),
    presentationById: new Map(),
  }),
}));
vi.mock(import("~/state/entities"), () => ({
  useProjects: () => [
    {
      id: ProjectId.make("reports"),
      title: "Reports",
      workspaceRoot: "/destination/reports",
      environmentId: EnvironmentId.make("receiver"),
      defaultModelSelection: null,
      scripts: [],
      createdAt: "2026-12-10T00:00:00.000Z",
      updatedAt: "2026-12-10T00:00:00.000Z",
    },
  ],
}));
vi.mock(import("~/state/session"), () => ({
  useEnvironmentsWithScope: () => new Set([EnvironmentId.make("receiver")]),
}));

const source = {
  name: "report.txt",
  mimeType: "text/plain",
  sizeBytes: 40,
  authorizeDownload: async () => "http://source.invalid/report",
};
const receiver = {
  environmentId: EnvironmentId.make("receiver"),
  label: "Test receiver",
  connection: { phase: "connected" },
  serverConfig: { environment: { capabilities: { workspaceAttachmentReceive: true } } },
};

it("cancel leaves the selected workspace untouched and confirm sends to that workspace", async () => {
  targets.mockReturnValue([receiver]);
  send.mockResolvedValue({ relativePath: "report.txt", bytes: 40, sha256: "a".repeat(64) });
  await render(
    <SendAttachmentAction
      source={source}
      sourceEnvironmentId={EnvironmentId.make("sender")}
      attachmentId="fixture-report"
      localFile={undefined}
    />,
  );
  const open = page.getByRole("button", { name: "Send to a linked machine" });
  await open.click();
  await expect.element(page.getByRole("button", { name: "Send file", exact: true })).toBeDisabled();
  await page.getByRole("combobox", { name: "Destination project" }).click();
  await page.getByRole("option", { name: "Test receiver · Reports" }).click();
  await page.getByRole("button", { name: "Cancel" }).click();
  expect(send).not.toHaveBeenCalled();

  await open.click();
  await page.getByRole("combobox", { name: "Destination project" }).click();
  await page.getByRole("option", { name: "Test receiver · Reports" }).click();
  await page.getByRole("button", { name: "Send file", exact: true }).click();
  await expect.element(page.getByText("Saved report.txt on Test receiver.")).toBeVisible();
  expect(send).toHaveBeenCalledExactlyOnceWith({
    source,
    destination: {
      environmentId: "receiver",
      cwd: "/destination/reports",
      relativePath: "report.txt",
    },
  });
});

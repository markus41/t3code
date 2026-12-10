// @effect-diagnostics-next-line nodeBuiltinImport:off - isolated page for the app's browser
import * as NodeHttp from "node:http";

import { expect } from "e2e";

import { test, WEB } from "./t3.ts";

test(
  "A browser checkpoint reopens the saved audit view and flags a sign-in redirect",
  WEB,
  async ({ t3, app, browser, screen }) => {
    const title = "Audit log · Failed";
    let signedIn = true;
    const server = NodeHttp.createServer((request, response) => {
      if (request.url === "/audit/failed" && !signedIn) {
        response.writeHead(302, { location: "/sign-in" });
        response.end();
        return;
      }
      response.writeHead(200, { "content-type": "text/html; charset=utf-8" });
      response.end(
        request.url === "/audit/failed"
          ? `<!doctype html><title>${title}</title><main><h1>Audit log</h1><p>Filter: Failed</p></main>`
          : "<!doctype html><title>Sign in</title><main><h1>Sign in</h1></main>",
      );
    });
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    try {
      const address = server.address();
      if (address === null || typeof address === "string") throw new Error("No fixture port");
      const origin = `http://127.0.0.1:${address.port}`;
      const project = await t3.project("browser-checkpoint");
      const thread = await t3.thread({ project, title: "Audit browser task", messages: ["first"] });
      await t3.open(thread);
      await screen.getByRole("button", "Toggle right panel").tap();
      await screen.getByRole("button", "Browser B").tap();
      const location = screen.getByRole("textbox", "Search or enter URL");
      await location.fill(`${origin}/audit/failed`);
      await browser.keyboard.press("Enter");
      await expect(screen.getByRole("button", title, { exact: true })).toBeVisible();
      await app.screenshot("audit-browser");
      const checkpoint = screen.getByRole("button", "Browser checkpoint", { exact: true });
      await expect(checkpoint).toBeVisible();
      await checkpoint.tap();
      await screen.getByRole("button", "Save current page").tap();
      await app.screenshot("saved-checkpoint");
      await browser.keyboard.press("Escape");
      await screen.getByRole("button", `Close ${title}`).tap();
      await screen.getByRole("button", "Toggle right panel").tap();
      await expect(screen.getByRole("button", "Browser B")).toBeVisible();
      await app.screenshot("panel-after-close");
      const resume = screen.getByRole("button", "Resume saved browser page");
      await expect(resume).toBeVisible();
      await resume.tap();
      await expect(location).toHaveValue(`${origin}/audit/failed`);
      const match = screen.getByText("URL and tab title match");
      const checkpointTitle = screen.getByText("Browser checkpoint", { exact: true });
      if (!(await checkpointTitle.isVisible())) await checkpoint.tap();
      await expect(match).toBeVisible();
      await expect(screen.getByRole("button", "Manage checkpoint")).toBeVisible();
      await app.screenshot("resumed-audit-filter");

      signedIn = false;
      await screen.getByRole("button", "Resume", { exact: true }).tap();
      await expect(location).toHaveValue(`${origin}/sign-in`);
      const mismatch = screen.getByText(
        "This page differs from the checkpoint. Check whether you’re signed in.",
      );
      if (!(await checkpointTitle.isVisible())) await checkpoint.tap();
      await expect(mismatch).toBeVisible();
      await app.screenshot("signed-out-mismatch");
      await screen.getByRole("button", "Manage checkpoint").tap();
      await expect(screen.getByRole("menuitem", "Save this page instead")).toBeVisible();
      await screen.getByRole("menuitem", "Remove checkpoint").tap();
      await expect(screen.getByRole("button", "Resume", { exact: true })).not.toBeVisible();
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  },
);

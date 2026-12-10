import { isLoopbackHost } from "@t3tools/shared/preview";

const PNG_PREFIX = "data:image/png;base64,";
const MAX_CAPTURE_BYTES = 12 * 1024 * 1024;

export function comparisonPage(url: string) {
  const page = URL.canParse(url) ? new URL(url) : null;
  if (
    !page ||
    !isLoopbackHost(page.hostname) ||
    (page.protocol !== "http:" && page.protocol !== "https:") ||
    page.username ||
    page.password ||
    page.search ||
    page.hash
  ) {
    return null;
  }
  return { origin: page.origin, route: page.pathname };
}

export interface ComparisonCapture {
  readonly page: NonNullable<ReturnType<typeof comparisonPage>>;
  readonly profile: { readonly id: string; readonly name: string };
  readonly role: string;
  readonly build: string;
  readonly size: readonly [width: number, height: number];
  readonly capturedAt: string;
  readonly png: string;
}

export function captureComparisonFrame(
  canvas: HTMLCanvasElement | null,
  detail: Pick<ComparisonCapture, "page" | "profile" | "role" | "build">,
): ComparisonCapture {
  if (!canvas?.width || !canvas.height) {
    throw new Error("Wait for the browser to display a frame.");
  }
  const png = canvas.toDataURL("image/png");
  if (!png.startsWith(PNG_PREFIX) || (png.length - PNG_PREFIX.length) * 0.75 > MAX_CAPTURE_BYTES) {
    throw new Error("This frame is too large to compare. Try a smaller viewport.");
  }
  return {
    ...detail,
    size: [canvas.width, canvas.height],
    capturedAt: new Date().toISOString(),
    png,
  };
}

export function assertMatchingCapture(
  baseline: ComparisonCapture,
  candidate: Pick<ComparisonCapture, "page" | "profile" | "role" | "size">,
) {
  if (baseline.page.route !== candidate.page.route) {
    throw new Error(`Open ${baseline.page.route} on the candidate build.`);
  }
  if (baseline.profile.id !== candidate.profile.id || baseline.role !== candidate.role) {
    throw new Error(`Use the ${baseline.profile.name} profile and the ${baseline.role} role.`);
  }
  if (baseline.size[0] !== candidate.size[0] || baseline.size[1] !== candidate.size[1]) {
    throw new Error(`Match the baseline viewport of ${baseline.size.join(" × ")} pixels.`);
  }
}

export async function downloadComparison(
  baseline: ComparisonCapture,
  candidate: ComparisonCapture,
) {
  assertMatchingCapture(baseline, candidate);
  const { default: Zip } = await import("jszip");
  const zip = new Zip();
  const captures = (
    [
      { label: "Baseline", image: baseline, file: "before.png" },
      { label: "Candidate", image: candidate, file: "after.png" },
    ] as const
  ).map(({ label, image, file }) => {
    zip.file(file, image.png.slice(PNG_PREFIX.length), { base64: true });
    return {
      label,
      build: image.build,
      state: "T3 Browser capture",
      route: image.page.route,
      origin: image.page.origin,
      role: image.role,
      profileId: image.profile.id,
      capturedAt: image.capturedAt,
      png: file,
    };
  });
  const manifest = { profile: baseline.profile.name, size: baseline.size, captures };
  zip.file("manifest.json", JSON.stringify(manifest, null, 2) + "\n");
  const blob = await zip.generateAsync({ type: "blob" });
  const url = URL.createObjectURL(blob);
  const download = document.createElement("a");
  download.href = url;
  download.download = "render-compare.zip";
  setTimeout(() => URL.revokeObjectURL(url), 30_000);
  download.click();
}

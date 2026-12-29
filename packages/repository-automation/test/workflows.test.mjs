import { readFile } from "node:fs/promises";
import path from "node:path";
import { format } from "prettier";
import { describe, expect, it } from "vitest";
import { CI_JOBS } from "../src/policy.mjs";

const root = path.resolve(import.meta.dirname, "../../..");
const read = (file) => readFile(path.join(root, file), "utf8");

describe("workflow and form contracts", () => {
  it.each([
    ".github/workflows/android-apk.yml",
    ".github/workflows/build-electron-runtime.yml",
    ".github/workflows/ci.yml",
    ".github/workflows/ios-testflight.yml",
    ".github/workflows/repository-maintenance.yml",
    ".github/workflows/release-packages.yml",
    ".github/workflows/sync-cnb-release.yml",
    ".github/ISSUE_TEMPLATE/bug_report.yml",
    ".github/ISSUE_TEMPLATE/feature_request.yml",
    ".github/ISSUE_TEMPLATE/question.yml",
    ".github/ISSUE_TEMPLATE/config.yml",
  ])("parses %s as YAML", async (file) => {
    await expect(format(await read(file), { parser: "yaml" })).resolves.toBeTypeOf("string");
  });

  it("retains human-readable Issue forms with unique field IDs", async () => {
    for (const name of ["bug_report", "feature_request", "question"]) {
      const source = await read(`.github/ISSUE_TEMPLATE/${name}.yml`);
      const ids = [...source.matchAll(/^\s+id: (\S+)$/gmu)].map((match) => match[1]);
      expect(new Set(ids).size).toBe(ids.length);
    }
  });

  it("keeps CI job names synchronized with the actual matrix", async () => {
    const workflow = await read(".github/workflows/ci.yml");
    expect(workflow).toContain("name: Check ${{ matrix.os }}");
    for (const name of CI_JOBS.filter((value) => value !== "Check Linux ARM64")) {
      expect(workflow).toContain(`- ${name.slice("Check ".length)}\n`);
    }
    expect(workflow).toContain("name: Check Linux ARM64");
    expect(workflow).toContain(
      "github.repository == 'yinwusaya/codex-host-fork' && '[\"ubuntu-22.04\",\"windows-latest\"]'",
    );
    expect(workflow).toContain("inputs.platform != 'macos-26'");
  });

  it("builds both macOS targets on Apple Silicon runners", async () => {
    const workflow = await read(".github/workflows/release-packages.yml");
    const macosTargets = [
      ...workflow.matchAll(
        /\{ target: "(macos-[^"]+)", runner: "([^"]+)", rustTarget: "([^"]+)" \}/gu,
      ),
    ].map(([, target, runner, rustTarget]) => ({ target, runner, rustTarget }));
    expect(macosTargets).toEqual([
      { target: "macos-arm64", runner: "macos-26", rustTarget: "aarch64-apple-darwin" },
      { target: "macos-x64", runner: "macos-26", rustTarget: "x86_64-apple-darwin" },
    ]);
  });

  it("cancels superseded PR and push runs while isolating manual and scheduled runs", async () => {
    const workflow = await read(".github/workflows/ci.yml");
    expect(workflow).toContain(
      "group: ${{ github.workflow }}-${{ github.event_name == 'pull_request' && format('pr-{0}', github.event.pull_request.number) || github.event_name == 'push' && format('push-{0}', github.ref) || github.run_id }}",
    );
    expect(workflow).toContain(
      "cancel-in-progress: ${{ github.event_name == 'pull_request' || github.event_name == 'push' }}",
    );
  });

  it("runs release checks on main and filters other pushes by the full change range", async () => {
    const workflow = await read(".github/workflows/ci.yml");
    expect(workflow).toMatch(
      /push:\s+branches:\s+- main\s+- dev\s+paths-ignore:\s+- "docs\/\*\*"\s+- "\*\*\/\*\.md"/u,
    );
    expect(workflow).toMatch(/schedule:\s+- cron: "0 18 \* \* \*"/u);
    expect(workflow).toContain(
      "if: steps.draft.outputs.is_draft != 'true' && github.event_name != 'workflow_dispatch' && github.event_name != 'schedule'",
    );
    expect(workflow).toContain(
      '[ "${{ github.event_name }}" = "workflow_dispatch" ] || [ "${{ github.event_name }}" = "schedule" ]',
    );
    const filter = workflow.slice(workflow.indexOf("id: filter"), workflow.indexOf("  static:"));
    expect(filter).toMatch(
      /\[ "\$GITHUB_EVENT_NAME" = "push" \] && \[ "\$GITHUB_REF" = "refs\/heads\/main" \].*then[^]*?echo "rust=true"[^]*?exit 0\s+fi/u,
    );
    expect(filter).toContain('git diff --name-only "${{ github.event.before }}" HEAD');
    expect(workflow).toContain("apps/desktop-shell/");
    expect(workflow).toContain(String.raw`\.github/workflows/(ci|release-packages)\.yml`);

    const checkJob = workflow.slice(
      workflow.indexOf("  check:"),
      workflow.indexOf("  check-linux-arm64:"),
    );
    const arm64Job = workflow.slice(workflow.indexOf("  check-linux-arm64:"));
    expect(checkJob).toContain(
      "(needs.changes.outputs.rust == 'true' || github.event_name == 'schedule' || github.event_name == 'workflow_dispatch')",
    );
    expect(arm64Job).toContain(
      "(needs.changes.outputs.rust == 'true' || github.event_name == 'schedule' || (github.event_name == 'workflow_dispatch' && inputs.platform == 'all'))",
    );
  });

  it("restricts Android APK pushes to main and configures concurrency on mobile workflows", async () => {
    const android = await read(".github/workflows/android-apk.yml");
    expect(android).toMatch(/push:\s+branches:\s+- main\s+paths:/u);
    expect(android).toContain(
      "group: ${{ github.workflow }}-${{ github.event_name == 'pull_request' && format('pr-{0}', github.event.pull_request.number) || github.event_name == 'push' && format('push-{0}', github.ref) || github.run_id }}",
    );
    expect(android).toContain(
      "cancel-in-progress: ${{ github.event_name == 'pull_request' || github.event_name == 'push' }}",
    );

    const ios = await read(".github/workflows/ios-testflight.yml");
    expect(ios).toContain(
      "group: ${{ github.event_name == 'pull_request' && format('ios-testflight-pr-{0}', github.event.pull_request.number) || 'ios-testflight-release' }}",
    );
    expect(ios).toContain("cancel-in-progress: ${{ github.event_name == 'pull_request' }}");
  });

  it("runs write-capable maintenance only with trusted code and no dependency installation", async () => {
    const workflow = await read(".github/workflows/repository-maintenance.yml");
    expect(workflow).toContain("pull_request_target:");
    expect(workflow).toContain("types: [completed]");
    expect(workflow).not.toMatch(/^ {2}(?:issues|issue_comment|status|schedule):/mu);
    expect(workflow).not.toContain("CodeRabbit");
    expect(workflow).not.toContain("  pull_request:");
    expect(workflow).not.toContain("  pull_request_review:");
    expect(workflow).toContain("ref: ${{ github.event.repository.default_branch }}");
    expect(workflow).toContain("persist-credentials: false");
    expect(workflow).not.toContain("contents: write");
    expect(workflow).not.toMatch(
      /npm (?:ci|install)|OPENAI_API_KEY|gh pr merge|convertPullRequestToDraft/u,
    );
    expect(workflow).not.toMatch(/github\.event\.(?:issue|pull_request)\.(?:body|title)/u);
  });

  it("allows explicit installer-only recovery without bypassing release prerequisites", async () => {
    const workflow = await read(".github/workflows/release-packages.yml");
    expect(workflow).toContain("skip_npm:");
    expect(workflow).toContain(
      "if: needs.prepare.outputs.fork_release != 'true' && (github.event_name != 'workflow_dispatch' || !inputs.skip_npm)",
    );
    const publishRelease = workflow.slice(workflow.indexOf("  publish-release:"));
    expect(publishRelease).toContain("needs.prepare.result == 'success'");
    expect(publishRelease).toContain("needs.package.result == 'success'");
    expect(publishRelease).toContain("needs.publish-npm.result == 'success'");
    expect(publishRelease).toContain(
      "github.event_name == 'workflow_dispatch' && inputs.skip_npm && needs.publish-npm.result == 'skipped'",
    );
    expect(publishRelease).toContain("await verifyRelease(");
  });

  it("releases main without publishing fork packages to upstream npm", async () => {
    const workflow = await read(".github/workflows/release-packages.yml");
    expect(workflow).toMatch(/^ {2}RELEASE_BRANCH: main$/mu);
    expect(workflow).not.toContain("&& 'dev'");
    expect(workflow).toContain("ref: ${{ env.RELEASE_BRANCH }}");
    expect(workflow).toContain("releaseBranch: process.env.RELEASE_BRANCH");
    expect(workflow).toContain("CODEXHOST_RELEASE_REPOSITORY: ${{ github.repository }}");
    expect(workflow).toContain("CODEXHOST_RELEASE_COMMIT: ${{ needs.prepare.outputs.commit_sha }}");
    expect(workflow).toContain('expected+=("codexhost-cli-${VERSION}-${target}.tgz")');
    expect(workflow).toContain(
      "needs.prepare.outputs.fork_release == 'true' && needs.publish-npm.result == 'skipped'",
    );
    const android = workflow.slice(
      workflow.indexOf("  android-apk:"),
      workflow.indexOf("  publish-release:"),
    );
    expect(android).toContain("github.repository != 'yinwusaya/codex-host-fork'");
    expect(workflow).toContain(
      "github.repository == 'yinwusaya/codex-host-fork' && needs.android-apk.result == 'skipped'",
    );
    expect(workflow).toMatch(
      /if \[\[ "\$\{GITHUB_REPOSITORY,,\}" != "yinwusaya\/codex-host-fork" \]\]; then\s+expected\+=\([^\n]+\)\s+expected\+=\("codexhost-\$\{VERSION\}-android\.apk"\)/u,
    );
    const ci = await read(".github/workflows/ci.yml");
    expect(ci).toMatch(/branches:\s+- main\s+- dev/u);
    expect(ci).not.toContain("upstream-sync");
  });

  it("limits CI skipping to explicit manual input and carries it through publication checks", async () => {
    const workflow = await read(".github/workflows/release-packages.yml");
    expect(workflow).toMatch(
      /skip_ci:\s+description: [^\n]+\s+required: false\s+default: false\s+type: boolean/u,
    );
    expect(workflow).toContain(
      "SKIP_CI: ${{ github.event_name == 'workflow_dispatch' && inputs.skip_ci }}",
    );
    expect(workflow).toContain("skipCi: process.env.SKIP_CI === 'true'");
    expect(workflow).toContain("ci_skipped: result.ciSkipped");
    expect(workflow).toContain("ci_skipped: ${{ steps.release.outputs.ci_skipped }}");
    expect(
      workflow.match(/CI_SKIPPED: \$\{\{ needs\.prepare\.outputs\.ci_skipped \}\}/gu),
    ).toHaveLength(2);
    expect(workflow.match(/skipCi: process\.env\.CI_SKIPPED === 'true'/gu)).toHaveLength(2);
    expect(workflow).toContain(
      "core.warning('CI validation was explicitly skipped for this release.')",
    );
  });

  it("pins external Actions and release build/publish checkouts to immutable SHAs", async () => {
    for (const file of [
      ".github/workflows/repository-maintenance.yml",
      ".github/workflows/release-packages.yml",
      ".github/workflows/sync-cnb-release.yml",
    ]) {
      const workflow = await read(file);
      for (const [, reference] of workflow.matchAll(/uses: (\S+)/gu))
        expect(reference).toMatch(/@[a-f0-9]{40}$/u);
    }
    const workflow = await read(".github/workflows/release-packages.yml");
    expect(workflow).not.toContain("ref: ${{ needs.prepare.outputs.tag }}");
    expect(workflow.match(/ref: \$\{\{ needs\.prepare\.outputs\.commit_sha \}\}/gu)).toHaveLength(
      4,
    );
    expect(
      workflow.match(/ref: \$\{\{ needs\.prepare\.outputs\.automation_sha \}\}/gu),
    ).toHaveLength(2);
    expect(workflow.match(/await verifyRelease\(/gu)).toHaveLength(2);
    expect(workflow).toContain("release-evidence.json");
    expect(workflow).toContain("timeout-minutes: 35");
    expect(workflow).toContain("waitForCi: true");
  });
});

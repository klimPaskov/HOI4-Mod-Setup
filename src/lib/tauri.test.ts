import { beforeEach, describe, expect, it, vi } from "vitest";
import { applyInstallationResult, approveInstallation, approveScanEvidence, buildInstallationPlan, buildMaintenancePlan, buildMaintenancePlanResult, cancelCodexLogin, cancelScan, confirmCodexAnalysis, evaluateReadiness, forgetContextAttachment, inspectLocalPortraitProvider, installLocalPortraitWorkflows, openExternalUrlResult, pickContextDocuments, pickContextImages, previewDescriptors, readMeshyCredential, runAiAnalysis, runCodexAnalysis, scanProject } from "./tauri";
import type { AiAnalysisRequest, CodexAnalysisRequest, ScanProgress, WizardState } from "../types";

const { invoke, listen, unlisten } = vi.hoisted(() => ({
  invoke: vi.fn(),
  listen: vi.fn(),
  unlisten: vi.fn(),
}));

vi.mock("@tauri-apps/api/core", () => ({ invoke }));
vi.mock("@tauri-apps/api/event", () => ({ listen }));

describe("typed scanner bridge", () => {
  beforeEach(() => {
    invoke.mockReset();
    listen.mockReset();
    unlisten.mockReset();
  });

  it("filters progress events by the opaque request ID and cleans up the listener", async () => {
    let handler: ((event: { payload: { request_id: string; stage: string; current_path: string; files_scanned: number; directories_scanned: number; bytes_read: number } }) => void) | undefined;
    listen.mockImplementation(async (_name: string, next: typeof handler) => {
      handler = next;
      return unlisten;
    });
    invoke.mockImplementation(async (_command: string, args: { requestId: string }) => {
      handler?.({ payload: { request_id: "different-request", stage: "wrong", current_path: "wrong", files_scanned: 99, directories_scanned: 99, bytes_read: 99 } });
      handler?.({ payload: { request_id: args.requestId, stage: "detecting_git", current_path: ".git", files_scanned: 4, directories_scanned: 2, bytes_read: 2048 } });
      return { scan_id: "scan-1", project_root: "C:/mods/example", completed_at: null, partial: false, cancelled: false, limits_hit: [], files_scanned: 4, directories_scanned: 2, bytes_read: 2048, findings: [] };
    });
    const progress: ScanProgress[] = [];
    let requestId = "";

    const result = await scanProject("C:/mods/example", (update) => progress.push(update), (id) => { requestId = id; });

    expect(requestId).toMatch(/^[0-9a-f-]{36}$/i);
    expect(progress).toEqual([{ stage: "detecting_git", currentPath: ".git", filesScanned: 4, directoriesScanned: 2, bytesRead: 2048 }]);
    expect(result?.filesScanned).toBe(4);
    expect(invoke).toHaveBeenCalledWith("scan_project", expect.objectContaining({ root: "C:/mods/example", requestId }));
    expect(unlisten).toHaveBeenCalledOnce();
  });

  it("uses the typed cancellation command for the active request", async () => {
    invoke.mockResolvedValue(undefined);

    const result = await cancelScan("scan-request");

    expect(result.value).toBeUndefined();
    expect(result.error).toBeUndefined();
    expect(invoke).toHaveBeenCalledWith("cancel_scan", { requestId: "scan-request" });
  });

  it("preserves finding origins and exposes core scan conflicts for review", async () => {
    invoke.mockResolvedValue({
      scan_id: "scan-1",
      project_root: "C:/mods/example",
      partial: false,
      cancelled: false,
      findings: [{
        id: "agents.present",
        category: "documentation",
        key: "project_instructions",
        value: "AGENTS.md",
        status: "accepted",
        origin: "deterministic",
        recommendation: "Keep project instructions.",
        evidence: [{ path: "AGENTS.md", confidence: 1, note: "Detected instructions" }],
      }],
      conflicts: [{
        id: "conflict.git.inspection",
        path: ".git",
        kind: "unsafe_git_configuration",
        severity: "block",
        details: "Git configuration changed during inspection.",
      }],
    });

    const result = await scanProject("C:/mods/example");

    expect(result?.findings).toEqual(expect.arrayContaining([
      expect.objectContaining({ id: "agents.present", label: "Detected · Project instructions", origin: "deterministic" }),
      expect.objectContaining({ id: "conflict.git.inspection", label: "Blocking conflict · unsafe git configuration", status: "blocking" }),
    ]));
  });

  it("uses the typed external-link command for reviewed URLs", async () => {
    invoke.mockResolvedValue(undefined);

    const result = await openExternalUrlResult("https://github.com/hoops-mccann-dev/Agentic-HOI4-Modding");

    expect(result.error).toBeUndefined();
    expect(invoke).toHaveBeenCalledWith("open_external_url", {
      url: "https://github.com/hoops-mccann-dev/Agentic-HOI4-Modding",
    });
  });

  it("binds Codex cancellation to the active App Server login ID", async () => {
    invoke.mockResolvedValue(null);

    const cancelled = await cancelCodexLogin("login-1");

    expect(cancelled).toBe(true);
    expect(invoke).toHaveBeenCalledWith("codex_login_cancel", { loginId: "login-1" });
  });

  it("treats a null unit-command payload as successful evidence approval", async () => {
    invoke.mockResolvedValue(null);
    const evidence = [{
      reference: "finding-1",
      path: "descriptor.mod",
      excerpt: "name=\"Example\"",
      excerpt_sha256: "a".repeat(64),
      confidence: 1,
    }];

    const approved = await approveScanEvidence("C:/mods/example", "scan-1", evidence);

    expect(approved).toBe(true);
    expect(invoke).toHaveBeenCalledWith("approve_scan_evidence", {
      projectRoot: "C:/mods/example",
      scanId: "scan-1",
      evidence,
    });
  });

  it("treats a null unit-command payload as successful installation approval", async () => {
    invoke.mockResolvedValue(null);

    const approved = await approveInstallation("plan-1");

    expect(approved).toBe(true);
    expect(invoke).toHaveBeenCalledWith("approve_installation", { planId: "plan-1" });
  });

  it("starts installation with only the core-owned plan ID", async () => {
    invoke.mockResolvedValue(null);

    await applyInstallationResult("plan-1", "C:/mods/example");

    expect(invoke).toHaveBeenCalledWith("apply_installation", {
      planId: "plan-1",
      projectRoot: "C:/mods/example",
    });
    expect(JSON.stringify(invoke.mock.calls)).not.toContain("codex_analysis");
  });

  it("reads an existing Meshy vault reference without sending a key value", async () => {
    invoke.mockResolvedValue({
      name: "MESHY_API_KEY",
      provider: "windows_credential_manager",
      reference: "credential://meshy_api_key/default",
    });

    const reference = await readMeshyCredential();

    expect(reference?.reference).toBe("credential://meshy_api_key/default");
    expect(invoke).toHaveBeenCalledWith("meshy_credential_status", {});
    expect(JSON.stringify(invoke.mock.calls)).not.toMatch(/msy_|secret|key[_-]?value/i);
  });

  it("passes existing-project optional workflow choices to the core", async () => {
    invoke.mockResolvedValue(undefined);

    await buildMaintenancePlan("repair", "C:/mods/example", undefined, [
      "workflow.3d",
      "workflow.super_events",
    ]);

    expect(invoke).toHaveBeenCalledWith("build_maintenance_plan", {
      mode: "repair",
      projectRoot: "C:/mods/example",
      analysisOverride: null,
      addOptionalComponents: ["workflow.3d", "workflow.super_events"],
    });
  });

  it.each([
    { mode: "latest" as const },
    { mode: "pinned_commit" as const, selected_ref: "f".repeat(40) },
    { mode: "pinned_release" as const, selected_ref: "package-test" },
  ])("passes the explicit Update target through both typed wrappers: %j", async (target) => {
    invoke.mockResolvedValue(undefined);
    for (const build of [buildMaintenancePlan, buildMaintenancePlanResult]) {
      await build("update", "C:/mods/example", undefined, [], undefined, undefined, undefined, undefined, undefined, undefined, target);
      expect(invoke).toHaveBeenLastCalledWith("build_maintenance_plan", expect.objectContaining({ updateSource: target }));
    }
  });

  it("persists the selected portrait provider through readiness and maintenance commands", async () => {
    invoke.mockResolvedValue({
      checks: [],
      open_in_codex: { enabled: true, blocking_check_ids: [] },
      core_ready: true,
    });
    const portrait = {
      enabled: true,
      provider: "local",
      providerStatus: "needs_hardware",
      workflowRepository: "https://github.com/hoops-mccann-dev/comfyui-hoi4-portraits",
      workflowBranch: "codex/portrait-pipeline",
      workflowCommit: "b47222a77f2f6454704530865aa1441fad48bdd3",
      preferredWorkflow: "source",
      localComfyuiRoot: "",
      localServerUrl: "http://127.0.0.1:8188",
      runpodUrl: "",
      runpodWorkspace: "/workspace/comfyui-hoi4-portraits",
      mcpRegistered: false,
    } as NonNullable<WizardState["portraitPipeline"]>;

    await evaluateReadiness("C:/mods/example", "example", "not_selected", portrait);
    await buildMaintenancePlan("repair", "C:/mods/example", undefined, [], portrait);

    expect(invoke).toHaveBeenNthCalledWith(1, "evaluate_readiness", {
      input: expect.objectContaining({
        portrait_provider: "local",
        portrait_provider_status: "needs_hardware",
      }),
    });
    expect(invoke).toHaveBeenNthCalledWith(2, "build_maintenance_plan", {
      mode: "repair",
      projectRoot: "C:/mods/example",
      analysisOverride: null,
      addOptionalComponents: [],
      portraitPipeline: portrait,
    });
  });

  it("uses typed local portrait discovery and workflow installation commands", async () => {
    invoke.mockResolvedValue({
      status: "needs_workflow_install",
      configuredRoot: "C:/ComfyUI",
      detectedRoot: "C:/ComfyUI",
      serverUrl: "http://127.0.0.1:8188",
      serverStatus: "ready",
      hardwareStatus: "ready",
      gpuName: "NVIDIA test",
      vramGb: 24,
      workflowStatus: "missing",
      modelStatus: "ready",
      huggingfaceAccessHint: true,
      message: "workflow missing",
      canonicalRepository: "https://github.com/hoops-mccann-dev/comfyui-hoi4-portraits",
      canonicalCommit: "b47222a77f2f6454704530865aa1441fad48bdd3",
      installCommand: "python scripts/install_workflows.py --comfyui-root <COMFYUI_ROOT>",
    });

    await inspectLocalPortraitProvider("C:/ComfyUI", "http://127.0.0.1:8188");
    await installLocalPortraitWorkflows("C:/ComfyUI");

    expect(invoke).toHaveBeenNthCalledWith(1, "inspect_local_portrait_provider", {
      configuredRoot: "C:/ComfyUI",
      serverUrl: "http://127.0.0.1:8188",
    });
    expect(invoke).toHaveBeenNthCalledWith(2, "install_local_portrait_workflows", {
      comfyuiRoot: "C:/ComfyUI",
    });
  });

  it("sends readiness without portrait-workflow setup state", async () => {
    invoke.mockResolvedValue({
      checks: [],
      open_in_codex: { enabled: true, blocking_check_ids: [] },
      core_ready: true,
    });

    await evaluateReadiness("C:/mods/example", "example", "not_selected");

    expect(invoke).toHaveBeenCalledWith("evaluate_readiness", {
      input: {
        project_id: "example",
        project_root: "C:/mods/example",
        workflow_3d_state: "not_selected",
      },
    });
    expect(JSON.stringify(invoke.mock.calls)).not.toMatch(/lora|comfyui|portrait/i);
  });

  it("reports a final check that could not run, so the last page does not wait forever", async () => {
    vi.stubGlobal("__TAURI_INTERNALS__", {});
    invoke.mockRejectedValue("missing field `imagegen_state`");
    const report = await evaluateReadiness("C:/mods/example", "example", "not_selected");
    vi.unstubAllGlobals();
    expect(report?.coreReady).toBe(false);
    expect(report?.checks[0]).toMatchObject({ blocking: true, message: "Setup could not check the installed files. missing field `imagegen_state`" });
  });

  it("wraps semantic analysis requests under the Rust command argument name", async () => {
    invoke.mockResolvedValue(null);
    const codexRequest = { mode: "new_project_identity" } as unknown as CodexAnalysisRequest;
    const providerRequest = { mode: "new_project_identity", provider: "claude" } as unknown as AiAnalysisRequest;

    await runCodexAnalysis(codexRequest);
    await runAiAnalysis(providerRequest);

    expect(invoke).toHaveBeenNthCalledWith(1, "codex_analyze", {
      request: codexRequest,
      model: "gpt-5.6-luna",
      reasoningEffort: "xhigh",
    });
    expect(invoke).toHaveBeenNthCalledWith(2, "ai_analyze", { request: providerRequest });
  });

  it("sends the reviewed render values with semantic confirmation", async () => {
    invoke.mockResolvedValue(null);
    const record = { analysis_id: "analysis-1" } as never;
    const values = { description: "description", folderProfile: ["common"], identity: {} };

    await confirmCodexAnalysis(record, ["project_id"], values);

    expect(invoke).toHaveBeenCalledWith("confirm_codex_analysis", {
      record,
      confirmedFields: ["project_id"],
      confirmedValues: values,
    });
  });

  it("never serializes the Meshy password draft in state-bearing core commands", async () => {
    invoke.mockResolvedValue([]);
    const state = { meshKeyDraft: "test-meshy-draft-not-for-transport", imageGenerationCredentialDrafts: { "openai_api.api_key": "test-image-draft-not-for-transport" } } as unknown as WizardState;

    await previewDescriptors(state);
    await buildInstallationPlan(state);

    expect(invoke).toHaveBeenNthCalledWith(1, "preview_descriptors", { state: { meshKeyDraft: "", imageGenerationCredentialDrafts: {} } });
    expect(invoke).toHaveBeenNthCalledWith(2, "build_installation_plan", { state: { meshKeyDraft: "", imageGenerationCredentialDrafts: {} } });
    expect(JSON.stringify(invoke.mock.calls)).not.toContain("test-meshy-draft-not-for-transport");
    expect(JSON.stringify(invoke.mock.calls)).not.toContain("test-image-draft-not-for-transport");
  });

  it("passes the selected image providers into the reviewed maintenance plan", async () => {
    invoke.mockResolvedValue({ plan_id: "maintenance-plan" });
    const imageGeneration = { primary_provider: "openai_api", additional_providers: ["hoi4_imagegen"], route_settings: {}, credential_references: { "openai_api.api_key": "credential://image_generation_api_key/openai_api_api_key" } };
    const liveTesting = { provider: "hoi4_live_tools" };
    await buildMaintenancePlanResult("update", "C:/mods/example", undefined, [], undefined, "claude_code", [], undefined, imageGeneration, liveTesting);
    expect(invoke).toHaveBeenCalledWith("build_maintenance_plan", expect.objectContaining({ liveTesting }));
    expect(invoke).toHaveBeenCalledWith("build_maintenance_plan", expect.objectContaining({ imageGeneration }));
  });

  it("adds context documents and images through the native pickers", async () => {
    const document = { id: "doc-1", name: "pitch.md", size: 120, reference: "context.doc-1", evidence_path: "@context/01-pitch.md", excerpt: "A divided Europe.", excerpt_sha256: "a".repeat(64), truncated: false, redacted: false, copyable: true };
    const image = { id: "img-1", name: "cover.png", size: 2048, media_type: "image/png", data_url: "data:image/png;base64,AAAA" };
    invoke.mockResolvedValueOnce({ added: [document], refused: ["notes.exe: unsupported file type"], cancelled: false });
    invoke.mockResolvedValueOnce({ added: [image], refused: [], cancelled: false });

    const documents = await pickContextDocuments();
    const images = await pickContextImages();

    expect(invoke).toHaveBeenNthCalledWith(1, "pick_context_documents", {});
    expect(invoke).toHaveBeenNthCalledWith(2, "pick_context_images", {});
    expect(documents.value?.added).toEqual([document]);
    expect(documents.value?.refused).toEqual(["notes.exe: unsupported file type"]);
    expect(images.value?.added).toEqual([image]);
  });

  it("reports a cancelled or failed context pick without values", async () => {
    invoke.mockResolvedValueOnce({ added: [], refused: [], cancelled: true });
    invoke.mockRejectedValueOnce("selected file is not a local path");

    expect((await pickContextDocuments()).value?.cancelled).toBe(true);
    const failed = await pickContextImages();
    expect(failed.value).toBeNull();
    expect(failed.error).toBe("selected file is not a local path");
  });

  it("forgets a context attachment by ID and ignores an empty ID", async () => {
    invoke.mockResolvedValue(undefined);

    await expect(forgetContextAttachment("doc-1")).resolves.toBe(true);
    await expect(forgetContextAttachment(" ")).resolves.toBe(false);

    expect(invoke).toHaveBeenCalledOnce();
    expect(invoke).toHaveBeenCalledWith("forget_context_attachment", { id: "doc-1" });
  });

  it("keeps context previews and excerpts out of the planning state", async () => {
    invoke.mockResolvedValue(null);
    const state = {
      meshKeyDraft: "",
      imageGenerationCredentialDrafts: {},
      contextDocuments: [{ id: "doc-1", name: "pitch.md", size: 1, reference: "context.doc-1", evidence_path: "@context/01-pitch.md", excerpt: "private excerpt text", excerpt_sha256: "a".repeat(64), truncated: false, redacted: false, copyable: true, includeInAnalysis: true, keepCopy: true }],
      contextImages: [{ id: "img-1", name: "cover.png", size: 1, media_type: "image/png", data_url: "data:image/png;base64,ORIGINAL", saveReference: true, referenceData: "UkVGRVJFTkNF" }],
      contextThumbnail: { attachmentId: "img-1", png: "VEhVTUI=" },
    } as unknown as WizardState;

    await buildInstallationPlan(state);

    const sent = invoke.mock.calls[0][1] as { state: WizardState };
    expect(sent.state.contextDocuments?.[0]).toMatchObject({ id: "doc-1", keepCopy: true, excerpt: "" });
    expect(sent.state.contextImages?.[0]).toMatchObject({ id: "img-1", saveReference: true, referenceData: "UkVGRVJFTkNF", data_url: "" });
    expect(sent.state.contextThumbnail).toEqual({ attachmentId: "img-1", png: "VEhVTUI=" });
    expect(JSON.stringify(invoke.mock.calls)).not.toContain("ORIGINAL");
    expect(JSON.stringify(invoke.mock.calls)).not.toContain("private excerpt text");
  });
});

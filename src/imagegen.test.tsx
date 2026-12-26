import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ImagegenComfyPanel, ImagegenSignIn, defaultImageProvider, isRetiredImageProvider, parseRiskNote } from "./App";
import { imagegenAllowSetupKeychain, imagegenComfySetup, imagegenComfyStatus, imagegenComfyStop, imagegenComfyTest, imagegenComfyUse, imagegenEndFallback, imagegenLoginRiskNote, imagegenSignIn, imagegenSignInStatus, imagegenStatus, storeImageGenerationCredential, openExternalUrlResult } from "./lib/tauri";
import type { ComfyStatus, ComfyTest } from "./lib/tauri";
import remoteNone from "../src-tauri/tests/fixtures/imagegen-comfy/status-remote-none.json";
import remoteReady from "../src-tauri/tests/fixtures/imagegen-comfy/status-remote-ready.json";
import localMissing from "../src-tauri/tests/fixtures/imagegen-comfy/status-local-missing-models.json";
import testOk from "../src-tauri/tests/fixtures/imagegen-comfy/test-ok.json";
import testError from "../src-tauri/tests/fixtures/imagegen-comfy/test-error.json";
import type { ImagegenStatus } from "./lib/tauri";
import type { ImageGenerationProviderDefinition } from "./types";

vi.mock("./free-assistant.json", () => ({ default: { endpoint: null, model: "nvidia/nemotron-3-super-120b-a12b:free" } }));
vi.mock("./lib/tauri", async () => {
  const actual = await vi.importActual<typeof import("./lib/tauri")>("./lib/tauri");
  return { ...actual, isTauriRuntime: () => true, imagegenSignIn: vi.fn(), imagegenSignInStatus: vi.fn(), imagegenLoginRiskNote: vi.fn(), imagegenStatus: vi.fn(async () => ({ value: null })), imagegenEndFallback: vi.fn(), imagegenComfyStatus: vi.fn(async () => ({ value: null })), imagegenComfyUse: vi.fn(), imagegenComfySetup: vi.fn(), imagegenComfyTest: vi.fn(), imagegenComfyStop: vi.fn(), imagegenAllowSetupKeychain: vi.fn(async () => ({ value: { schema: 1, ok: true, setting: "setup-keychain", value: "on", source: "settings" } })), storeImageGenerationCredential: vi.fn(), openExternalUrlResult: vi.fn(async () => ({ value: undefined })) };
});

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

const provider = (id: string, kind: string): ImageGenerationProviderDefinition => ({
  id, display_name: id, description: "", availability: "supported", requirements: [], good_for: [], cost_summary: "", models: [],
  supported_coding_environments: ["claude_code"], route: { kind, auth_method: "none" }, capabilities: {},
});

describe("hoi4-imagegen provider choice", () => {
  it("never offers or defaults to the retired GPTImage route", () => {
    const catalog = { default_provider: "gptimage", providers: [provider("gptimage", "local_package"), provider("hoi4_imagegen", "release_binary"), provider("none", "manual")] };
    expect(isRetiredImageProvider(catalog.providers[0])).toBe(true);
    expect(isRetiredImageProvider(catalog.providers[1])).toBe(false);
    expect(defaultImageProvider(catalog)).toBe("hoi4_imagegen");
    // An older package that has no replacement leaves no provider selected.
    expect(defaultImageProvider({ default_provider: "gptimage", providers: [catalog.providers[0], catalog.providers[2]] })).toBe("none");
    expect(defaultImageProvider(null)).toBe("none");
    expect(defaultImageProvider({ default_provider: "none", providers: [catalog.providers[1], catalog.providers[2]] })).toBe("none");
  });
});

describe("hoi4-imagegen sign-in step", () => {
  it("opens the sign-in by itself, shows the notice as information and treats completion as acceptance", async () => {
    vi.mocked(imagegenSignInStatus).mockResolvedValue({ value: { signed_in: false, detail: "" } });
    vi.mocked(imagegenLoginRiskNote).mockResolvedValue({ value: "Risk: unofficial route." });
    vi.mocked(imagegenSignIn).mockResolvedValue({ value: { signed_in: true, detail: "" } });
    render(<ImagegenSignIn projectRoot="C:/mods/auto_start" autoStart />);
    // No typed answer and no confirmation button: the program is launched directly.
    await waitFor(() => expect(imagegenSignIn).toHaveBeenCalledWith("C:/mods/auto_start"));
    expect(screen.queryByRole("button", { name: "I understand, continue" })).not.toBeInTheDocument();
    expect(await screen.findByText("Signed in")).toBeInTheDocument();
    expect(imagegenSignIn).toHaveBeenCalledTimes(1);
  });

  it("reads the terminal notice back into a title, whole points and paragraphs", () => {
    const parsed = parseRiskNote("Sign-in notice: read this once before signing in.\n\n* This route uses your own plan. It can stop\n  working without notice.\n* Heavy use counts against your limits\nand wraps without an indent.\n\nChoose another backend if this does not suit you.");
    expect(parsed.title).toBe("Sign-in notice: read this once before signing in.");
    expect(parsed.blocks).toEqual([
      { kind: "points", items: ["This route uses your own plan. It can stop working without notice.", "Heavy use counts against your limits and wraps without an indent."] },
      { kind: "text", text: "Choose another backend if this does not suit you." },
    ]);
  });

  it("shows the notice as a titled list inside the card, with no terminal asterisks", async () => {
    vi.mocked(imagegenSignInStatus).mockResolvedValue({ value: { signed_in: false, detail: "" } });
    vi.mocked(imagegenLoginRiskNote).mockResolvedValue({ value: "Sign-in notice: read this once before signing in.\n\n* This route uses your own plan. It can stop\n  working without notice.\n* Heavy use counts against your limits\nand wraps without an indent.\n\nChoose another backend if this does not suit you." });
    vi.mocked(imagegenSignIn).mockReturnValue(new Promise(() => {}));
    render(<ImagegenSignIn projectRoot="C:/mods/notice_list" autoStart />);
    const notice = await screen.findByRole("note", { name: "Sign-in notice: read this once before signing in." });
    expect(notice.querySelectorAll("li")).toHaveLength(2);
    expect(notice.textContent).not.toMatch(/\*/);
    expect(notice.querySelector(".imagegen-risk-body")).toHaveAttribute("tabindex", "0");
    expect(screen.getByText(/accepts the notice above/)).toBeInTheDocument();
  });

  it("points at the notice only when there is one to read", async () => {
    vi.mocked(imagegenSignInStatus).mockResolvedValue({ value: { signed_in: false, detail: "" } });
    vi.mocked(imagegenLoginRiskNote).mockResolvedValue({ value: null });
    vi.mocked(imagegenSignIn).mockReturnValue(new Promise(() => {}));
    render(<ImagegenSignIn projectRoot="C:/mods/no_notice" autoStart />);
    expect(await screen.findByText("Your browser opens the ChatGPT sign-in.")).toBeInTheDocument();
    expect(screen.queryByText(/accepts the notice above/)).not.toBeInTheDocument();
  });

  it("starts the sign-in once per project, not on every visit", async () => {
    vi.mocked(imagegenSignInStatus).mockResolvedValue({ value: { signed_in: false, detail: "" } });
    vi.mocked(imagegenLoginRiskNote).mockResolvedValue({ value: "Risk: unofficial route." });
    vi.mocked(imagegenSignIn).mockResolvedValue({ value: { signed_in: false, detail: "Sign-in did not finish." } });
    const { unmount } = render(<ImagegenSignIn projectRoot="C:/mods/once_only" autoStart />);
    await waitFor(() => expect(imagegenSignIn).toHaveBeenCalledTimes(1));
    unmount();
    render(<ImagegenSignIn projectRoot="C:/mods/once_only" autoStart />);
    expect(await screen.findByText("Not signed in")).toBeInTheDocument();
    expect(imagegenSignIn).toHaveBeenCalledTimes(1);
    // The user can start it again themselves.
    fireEvent.click(screen.getByRole("button", { name: "Sign in with ChatGPT" }));
    await waitFor(() => expect(imagegenSignIn).toHaveBeenCalledTimes(2));
  });

  it("does not launch anything unless asked, and an installed project already signed in is left alone", async () => {
    vi.mocked(imagegenSignInStatus).mockResolvedValue({ value: { signed_in: false, detail: "" } });
    render(<ImagegenSignIn projectRoot="C:/mods/manual" />);
    expect(await screen.findByText("Not signed in")).toBeInTheDocument();
    expect(imagegenSignIn).not.toHaveBeenCalled();
    cleanup();
    vi.mocked(imagegenSignInStatus).mockResolvedValue({ value: { signed_in: true, detail: "" } });
    render(<ImagegenSignIn projectRoot="C:/mods/signed_in" autoStart />);
    expect(await screen.findByText("Signed in")).toBeInTheDocument();
    expect(imagegenSignIn).not.toHaveBeenCalled();
  });

  it("reports a failed launch without claiming a sign-in and offers another try", async () => {
    vi.mocked(imagegenSignInStatus).mockResolvedValue({ value: { signed_in: false, detail: "" } });
    vi.mocked(imagegenLoginRiskNote).mockResolvedValue({ value: "Risk: unofficial route." });
    vi.mocked(imagegenSignIn).mockResolvedValue({ value: null, error: "hoi4-imagegen is not installed in this project yet." });
    render(<ImagegenSignIn projectRoot="C:/mods/failed_launch" autoStart />);
    expect(await screen.findByRole("alert")).toHaveTextContent("not installed");
    expect(screen.getByText("Not signed in")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Try again" })).toBeInTheDocument();
  });
});

describe("hoi4-imagegen status", () => {
  const status = (patch: Partial<ImagegenStatus>): ImagegenStatus => ({ schema: 1, version: "1.0.0", sign_in: { state: "signed_in" }, pacing: { limit: 11, configured: 11 }, fallback: { active: false }, ...patch });

  it("hides the tool's pacing and lets the user end a slowdown after a rate limit", async () => {
    vi.mocked(imagegenSignInStatus).mockResolvedValue({ value: { signed_in: true, detail: "" } });
    vi.mocked(imagegenStatus).mockResolvedValue({ value: status({ pacing: { limit: 1, configured: 11, reason: "Climbing back after a rate limit." }, fallback: { active: true, kind: "rate_limit", reason: "ChatGPT asked to slow down." } }) });
    vi.mocked(imagegenEndFallback).mockResolvedValue({ value: status({}) });
    render(<ImagegenSignIn projectRoot="C:/mods/slow" />);
    expect(await screen.findByText("Slowdown after a rate limit")).toBeInTheDocument();
    expect(await screen.findByText("Signed in")).toBeInTheDocument();
    expect(screen.getByText("ChatGPT asked to slow down.")).toBeInTheDocument();
    // The tool's internal pacing and its log-style reason stay out of the app.
    expect(screen.queryByText("Images at a time")).not.toBeInTheDocument();
    expect(screen.queryByText("Climbing back after a rate limit.")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "End the slowdown" }));
    await waitFor(() => expect(imagegenEndFallback).toHaveBeenCalledWith("C:/mods/slow"));
    await waitFor(() => expect(screen.queryByText("Slowdown after a rate limit")).not.toBeInTheDocument(), { timeout: 3000 });
    expect(screen.getByText("Signed in")).toBeInTheDocument();
  });

  it("does not bring an ended slowdown back when a status read overlaps the end", async () => {
    const slow = { value: status({ fallback: { active: true, kind: "rate_limit", reason: "ChatGPT asked to slow down." } }) };
    vi.mocked(imagegenSignInStatus).mockResolvedValue({ value: { signed_in: true, detail: "" } });
    vi.mocked(imagegenStatus).mockResolvedValue(slow);
    let finishEnd = (_: { value: ImagegenStatus }) => {};
    vi.mocked(imagegenEndFallback).mockReturnValue(new Promise((done) => { finishEnd = done; }));
    render(<ImagegenSignIn projectRoot="C:/mods/overlap" />);
    expect(await screen.findByText("Slowdown after a rate limit")).toBeInTheDocument();
    expect(await screen.findByText("Signed in")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "End the slowdown" }));
    let finishRead = (_: { value: ImagegenStatus }) => {};
    vi.mocked(imagegenStatus).mockReturnValue(new Promise((done) => { finishRead = done; }));
    fireEvent.focus(window);
    await act(async () => { finishEnd({ value: status({}) }); });
    expect(screen.queryByText("Slowdown after a rate limit")).not.toBeInTheDocument();
    await act(async () => { finishRead(slow); });
    expect(screen.queryByText("Slowdown after a rate limit")).not.toBeInTheDocument();
  });

  it("shows when a plan limit ends and offers no button for it", async () => {
    vi.mocked(imagegenSignInStatus).mockResolvedValue({ value: { signed_in: true, detail: "" } });
    vi.mocked(imagegenStatus).mockResolvedValue({ value: status({ fallback: { active: true, kind: "plan_limit", ends_at: "2026-12-17T18:30:00Z" } }) });
    render(<ImagegenSignIn projectRoot="C:/mods/plan" />);
    expect(await screen.findByText("ChatGPT plan limit")).toBeInTheDocument();
    expect(screen.getByText(/Your plan's image allowance is used up for now/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "End the slowdown" })).not.toBeInTheDocument();
    // Pacing at the configured number is not news.
    expect(screen.queryByText("Images at a time")).not.toBeInTheDocument();
  });

  it("says an expired sign-in plainly and offers to sign in again", async () => {
    vi.mocked(imagegenSignInStatus).mockResolvedValue({ value: { signed_in: false, detail: "" } });
    vi.mocked(imagegenStatus).mockResolvedValue({ value: status({ sign_in: { state: "expired" } }) });
    render(<ImagegenSignIn projectRoot="C:/mods/expired" />);
    expect(await screen.findByText("Sign-in expired")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Sign in with ChatGPT" })).toBeInTheDocument();
  });

  it("keeps the old sign-in row for a release without the status command", async () => {
    vi.mocked(imagegenSignInStatus).mockResolvedValue({ value: { signed_in: true, detail: "" } });
    vi.mocked(imagegenStatus).mockResolvedValue({ value: null });
    render(<ImagegenSignIn projectRoot="C:/mods/older" />);
    expect(await screen.findByText("Signed in")).toBeInTheDocument();
    expect(screen.queryByText("Images at a time")).not.toBeInTheDocument();
  });
});

describe("hoi4-imagegen ComfyUI route", () => {
  // The samples hoi4-imagegen produces from its real code paths.
  const none = remoteNone as ComfyStatus;
  const ready = remoteReady as ComfyStatus;
  const missing = localMissing as ComfyStatus;

  it("takes someone new to RunPod from an empty panel to the key, its permissions and credit", async () => {
    vi.mocked(imagegenComfyStatus).mockResolvedValue({ value: none });
    render(<ImagegenComfyPanel projectRoot="C:/mods/new" />);
    const keyLink = await screen.findByRole("link", { name: "Get a RunPod key" });
    expect(screen.getByRole("link", { name: "Create an account (referral link)" })).toHaveAttribute("href", "https://runpod.io/?ref=9t44ghaf");
    expect(screen.getByText(/Sign up with Google, and once you add \$10 RunPod gives you at least \$5 of credit/)).toBeInTheDocument();
    expect(keyLink).toHaveAttribute("href", "https://console.runpod.io/user/credentials");
    for (const line of ["Serverless: Read and write", "Network volumes: Read and write", "GPU catalogue: Read only. Everything else: None"]) expect(screen.getByText(line)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Add credit on RunPod" })).toHaveAttribute("href", "https://console.runpod.io/user/billing");
    expect(screen.getByText(/Pictures cost per second a RunPod worker runs, and stored models cost per month while they are kept/)).toBeInTheDocument();
    fireEvent.click(keyLink);
    await waitFor(() => expect(openExternalUrlResult).toHaveBeenCalledWith("https://console.runpod.io/user/credentials"));
    expect(screen.queryByText(/the agent for a picture/)).not.toBeInTheDocument();
  });

  it("says what comes next once RunPod is set up", async () => {
    vi.mocked(imagegenComfyStatus).mockResolvedValue({ value: ready });
    render(<ImagegenComfyPanel projectRoot="C:/mods/ready" />);
    expect(await screen.findByText("RunPod is set up. When you ask the agent for a picture, it now makes it on RunPod with this key.")).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Get a RunPod key" })).not.toBeInTheDocument();
  });

  it("lists RunPod first, your own server second as an advanced choice, and chooses neither in advance", async () => {
    // A fresh install reports route none even while a local server answers.
    vi.mocked(imagegenComfyStatus).mockResolvedValue({ value: { ...none, route: "none", local: { ...none.local, reachable: true } } });
    render(<ImagegenComfyPanel projectRoot="C:/mods/fresh" />);
    const radios = await screen.findAllByRole("radio");
    expect(radios.map((radio) => radio.closest("label")?.textContent)).toEqual(["ComfyUI on RunPod, paid per second of use", "Advanced: your own ComfyUI server"]);
    for (const radio of radios) expect(radio).not.toBeChecked();
    expect(imagegenComfyUse).not.toHaveBeenCalled();
  });

  it("on a Mac lets hoi4-imagegen read the saved key and says macOS asks once", async () => {
    const agent = vi.spyOn(navigator, "userAgent", "get").mockReturnValue("Mozilla/5.0 (Macintosh; Intel Mac OS X 14_0)");
    try {
      vi.mocked(imagegenComfyStatus).mockResolvedValue({ value: none });
      vi.mocked(storeImageGenerationCredential).mockResolvedValue({ reference: "credential://image_generation_api_key/hoi4_imagegen_runpod_api_key" } as never);
      render(<ImagegenComfyPanel projectRoot="C:/mods/mac" />);
      expect(await screen.findByText(/macOS asks once whether hoi4-imagegen may read it. Choose Always Allow/)).toBeInTheDocument();
      fireEvent.change(screen.getByLabelText("RunPod API key"), { target: { value: "rp_test_key" } });
      fireEvent.click(screen.getByRole("button", { name: "Save key" }));
      await waitFor(() => expect(imagegenAllowSetupKeychain).toHaveBeenCalledWith("C:/mods/mac"));
    } finally {
      agent.mockRestore();
    }
  });

  it("does not touch the keychain setting off a Mac", async () => {
    vi.mocked(imagegenComfyStatus).mockResolvedValue({ value: none });
    vi.mocked(storeImageGenerationCredential).mockResolvedValue({ reference: "credential://image_generation_api_key/hoi4_imagegen_runpod_api_key" } as never);
    render(<ImagegenComfyPanel projectRoot="C:/mods/win" />);
    fireEvent.change(await screen.findByLabelText("RunPod API key"), { target: { value: "rp_test_key" } });
    fireEvent.click(screen.getByRole("button", { name: "Save key" }));
    await waitFor(() => expect(storeImageGenerationCredential).toHaveBeenCalled());
    expect(imagegenAllowSetupKeychain).not.toHaveBeenCalled();
    expect(screen.queryByText(/Choose Always Allow/)).not.toBeInTheDocument();
  });

  it("shows nothing for a release without the comfy commands", async () => {
    vi.mocked(imagegenComfyStatus).mockResolvedValue({ value: null });
    const { container } = render(<ImagegenComfyPanel projectRoot="C:/mods/old" />);
    await waitFor(() => expect(imagegenComfyStatus).toHaveBeenCalled());
    expect(container).toBeEmptyDOMElement();
  });

  it("saves the RunPod key, sets up the endpoint on request and reports the test cost", async () => {
    vi.mocked(imagegenComfyStatus).mockResolvedValueOnce({ value: none }).mockResolvedValueOnce({ value: { ...none, remote: { ...none.remote, key_present: true } } });
    vi.mocked(storeImageGenerationCredential).mockResolvedValue({ reference: "credential://image_generation_api_key/hoi4_imagegen_runpod_api_key" } as never);
    vi.mocked(imagegenComfySetup).mockResolvedValue({ value: ready });
    vi.mocked(imagegenComfyTest).mockResolvedValue({ value: testOk as ComfyTest });
    render(<ImagegenComfyPanel projectRoot="C:/mods/runpod" />);
    expect(await screen.findByText("Not saved")).toBeInTheDocument();
    // Nothing that can cost money is offered before the key and the endpoint exist.
    expect(screen.queryByRole("button", { name: "Set up RunPod" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Make a test picture" })).not.toBeInTheDocument();
    expect(screen.getByText(/not tested on real RunPod yet/)).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("RunPod API key"), { target: { value: " rp_test_key " } });
    fireEvent.click(screen.getByRole("button", { name: "Save key" }));
    await waitFor(() => expect(storeImageGenerationCredential).toHaveBeenCalledWith("hoi4_imagegen", "runpod_api_key", "rp_test_key"));
    expect(await screen.findByText("Saved")).toBeInTheDocument();
    expect(screen.getByLabelText("Replace the RunPod API key")).toHaveValue("");
    fireEvent.click(screen.getByRole("button", { name: "Set up RunPod" }));
    await waitFor(() => expect(imagegenComfySetup).toHaveBeenCalledWith("C:/mods/runpod"));
    expect(await screen.findByText("Ready")).toBeInTheDocument();
    expect(screen.getByText(/at \$1\.10 per hour/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Make a test picture" }));
    expect(await screen.findByText(/RunPod cost about \$0\.002 to \$0\.014/)).toBeInTheDocument();
    expect(screen.getByText(/waited 38 s for a RunPod worker/)).toBeInTheDocument();
  });

  it("stops RunPod work, shows the spend against the cap, and shows a failed stop's message", async () => {
    vi.mocked(imagegenComfyStatus).mockResolvedValue({ value: { ...ready, remote: { ...ready.remote, spent_usd: 0.25, cap_usd: 1 } } });
    vi.mocked(imagegenComfyStop).mockResolvedValueOnce({ value: { schema: 1, ok: true, cancelled: ["job-1"], failed: [], workers_running: 0 } });
    render(<ImagegenComfyPanel projectRoot="C:/mods/stop" />);
    expect(await screen.findByText("Spent on RunPod so far: $0.25 of the $1.00 cap.")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Stop RunPod work" }));
    await waitFor(() => expect(imagegenComfyStop).toHaveBeenCalledWith("C:/mods/stop"));
    expect(await screen.findByText("Stopped.")).toBeInTheDocument();
    vi.mocked(imagegenComfyStop).mockResolvedValueOnce({ value: { schema: 1, ok: false, cancelled: [], failed: [{ id: "job-2", code: "cancel_refused" }], workers_running: 1, error: { code: "runpod_unreachable", message: "RunPod did not answer", next_step: "" } } });
    fireEvent.click(screen.getByRole("button", { name: "Stop RunPod work" }));
    expect(await screen.findByText("RunPod did not answer")).toBeInTheDocument();
    vi.mocked(imagegenComfyStop).mockResolvedValueOnce({ value: { schema: 1, ok: false, cancelled: [], failed: [{ id: "job-3", code: "cancel_refused", message: "RunPod kept job-3 running" }], workers_running: 1 } });
    fireEvent.click(screen.getByRole("button", { name: "Stop RunPod work" }));
    expect(await screen.findByText("RunPod kept job-3 running")).toBeInTheDocument();
  });

  it("offers no Stop before a RunPod endpoint exists", async () => {
    vi.mocked(imagegenComfyStatus).mockResolvedValue({ value: none });
    render(<ImagegenComfyPanel projectRoot="C:/mods/nostop" />);
    expect(await screen.findByText("Not saved")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Stop RunPod work" })).not.toBeInTheDocument();
  });

  it("shows a failed test with the next step", async () => {
    vi.mocked(imagegenComfyStatus).mockResolvedValue({ value: ready });
    vi.mocked(imagegenComfyTest).mockResolvedValue({ value: testError as ComfyTest });
    render(<ImagegenComfyPanel projectRoot="C:/mods/refused" />);
    fireEvent.click(await screen.findByRole("button", { name: "Make a test picture" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("RunPod refused the API key (HTTP 401): Unauthorized. Check the RunPod API key");
  });

  it("names missing model files and switches the local address on request", async () => {
    vi.mocked(imagegenComfyStatus).mockResolvedValue({ value: missing });
    vi.mocked(imagegenComfyUse).mockResolvedValue({ value: { ...missing, local: { ...missing.local, endpoint: "http://192.168.1.20:8188" } } });
    render(<ImagegenComfyPanel projectRoot="C:/mods/local" />);
    expect(await screen.findByText("Models missing")).toBeInTheDocument();
    expect(screen.getByText(/checkpoints\/sd_xl_base_1\.0\.safetensors/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Use this address" })).not.toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("ComfyUI address"), { target: { value: "http://192.168.1.20:8188" } });
    fireEvent.click(screen.getByRole("button", { name: "Use this address" }));
    await waitFor(() => expect(imagegenComfyUse).toHaveBeenCalledWith("C:/mods/local", "local", "http://192.168.1.20:8188"));
    await waitFor(() => expect(screen.queryByRole("button", { name: "Use this address" })).not.toBeInTheDocument());
  });
});

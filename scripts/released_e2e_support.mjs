import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { createReadStream, createWriteStream, existsSync } from "node:fs";
import { lstat, mkdir, readdir, readFile, realpath } from "node:fs/promises";
import { createServer } from "node:http";
import { isAbsolute, join, relative, resolve } from "node:path";
import { Readable, Transform } from "node:stream";
import { pipeline } from "node:stream/promises";

export function requireHostedWindows() {
  if (process.platform !== "win32" || process.env.GITHUB_ACTIONS !== "true"
    || process.env.RUNNER_ENVIRONMENT !== "github-hosted" || !isAbsolute(process.env.RUNNER_TEMP ?? "")) {
    throw new Error("Published-app E2E runs only on a disposable GitHub-hosted Windows runner, never a local desktop.");
  }
}

// The Linux acceptance installs a package with dpkg, so it runs only on a disposable GitHub-hosted Ubuntu runner,
// or in a throwaway container the caller marks with HOI4_E2E_DISPOSABLE_CONTAINER=1. Never on a developer desktop.
export function requireDisposableLinux(env = process.env, platform = process.platform) {
  const hosted = env.GITHUB_ACTIONS === "true" && env.RUNNER_ENVIRONMENT === "github-hosted" && isAbsolute(env.RUNNER_TEMP ?? "");
  if (platform !== "linux" || !(hosted || env.HOI4_E2E_DISPOSABLE_CONTAINER === "1")) {
    throw new Error("Linux acceptance E2E runs only on a disposable GitHub-hosted Ubuntu runner or a marked throwaway container, never a developer desktop.");
  }
}

export function inside(root, path) {
  const value = relative(resolve(root), resolve(path));
  if (!value || value.startsWith("..") || isAbsolute(value)) throw new Error("Path is outside its owned test root.");
  return resolve(path);
}

export function reviewedApplyLabel(title, maintenance) {
  if (title === "Review changes") return "Start installation";
  // Since 1.0 the review of an Update and repair run names its task. Earlier builds called it "Review changes".
  if (maintenance) {
    const task = { "Review the update": "Apply update", "Review the repair": "Apply repair", "Review the reinstall": "Reinstall", "Review the removal": "Remove components" }[title];
    if (task) return task;
  }
  if (maintenance && title === "Resolve file conflicts") return "Apply";
  // The task page has no apply button since 1.0: its primary is "Review changes", and the review screen applies.
  return undefined;
}

export async function fileHash(path) {
  const hash = createHash("sha256");
  for await (const bytes of createReadStream(path)) hash.update(bytes);
  return hash.digest("hex");
}

export async function verifiedCandidate(root, version, revision, expected = {}) {
  const { platform = "Windows", architecture = "X64", bundle = "nsis", installer: installerPattern = /^packages\/nsis\/[^/]+\.exe$/i } = expected;
  const rootMetadata = await lstat(root);
  assert.ok(rootMetadata.isDirectory() && !rootMetadata.isSymbolicLink());
  async function regularArtifact(name) {
    const path = inside(root, join(root, name));
    const parts = relative(root, path).split(/[\\/]/);
    let current = root;
    for (const [index, part] of parts.entries()) {
      current = join(current, part);
      const metadata = await lstat(current);
      assert.ok(!metadata.isSymbolicLink());
      assert.ok(index === parts.length - 1 ? metadata.isFile() : metadata.isDirectory());
    }
    return path;
  }
  const metadata = JSON.parse(await readFile(await regularArtifact("BUILD_METADATA.json"), "utf8"));
  assert.equal(metadata.product, "HOI4 Mod Setup");
  assert.equal(metadata.version, version);
  assert.equal(metadata.sourceRevision, revision);
  assert.match(revision, /^[a-f0-9]{40}$/);
  assert.equal(metadata.frontendOnly, false);
  assert.equal(metadata.platform, platform);
  assert.equal(metadata.architecture, architecture);
  assert.equal(metadata.bundle, bundle);
  assert.equal(metadata.artifact_manifest, "ARTIFACTS.sha256");
  const entries = JSON.parse(await readFile(await regularArtifact("ARTIFACTS.sha256"), "utf8"));
  assert.ok(Array.isArray(entries) && entries.length < 10_000);
  const names = new Set();
  for (const entry of entries) {
    assert.equal(typeof entry.path, "string");
    assert.ok(!names.has(entry.path) && !entry.path.includes("\\") && !entry.path.split("/").includes(".."));
    assert.match(entry.sha256, /^[a-f0-9]{64}$/);
    names.add(entry.path);
    const path = await regularArtifact(entry.path);
    assert.equal(await fileHash(path), entry.sha256);
  }
  assert.ok(names.has("BUILD_METADATA.json"));
  const installers = entries.filter((entry) => installerPattern.test(entry.path));
  assert.equal(installers.length, 1);
  const installer = inside(root, join(root, installers[0].path));
  return { installer, sha256: installers[0].sha256, size: (await lstat(installer)).size, sourceRevision: metadata.sourceRevision };
}

export function cleanProcessEnvironment(profile) {
  const keep = new Set(["PATH", "PATHEXT", "SYSTEMROOT", "SYSTEMDRIVE", "WINDIR", "COMSPEC", "PROGRAMFILES", "PROGRAMFILES(X86)", "PROGRAMW6432", "PROGRAMDATA", "ALLUSERSPROFILE", "PROCESSOR_ARCHITECTURE", "PROCESSOR_ARCHITEW6432", "NUMBER_OF_PROCESSORS"]);
  const env = Object.fromEntries(Object.entries(process.env).filter(([name]) => keep.has(name.toUpperCase())));
  return {
    ...env, HOME: join(profile, "home"), USERPROFILE: join(profile, "home"),
    APPDATA: join(profile, "config"), LOCALAPPDATA: join(profile, "data"),
    TEMP: join(profile, "temp"), TMP: join(profile, "temp"),
    // Blender on Windows ignores APPDATA and would use the real user folder, while the 3D setup looks in this profile.
    BLENDER_USER_RESOURCES: join(profile, "blender"),
  };
}

export function cleanAppEnvironment(profile, cdpPort, browserProfile) {
  return {
    ...cleanProcessEnvironment(profile),
    WEBVIEW2_USER_DATA_FOLDER: browserProfile,
    WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS: `--remote-debugging-address=127.0.0.1 --remote-debugging-port=${cdpPort}`,
  };
}

export async function setupPythonPath(location, cacheRoot) {
  if (!isAbsolute(location ?? "") || !isAbsolute(cacheRoot ?? "")) throw new Error("Missing setup-python runtime identity.");
  const path = await realpath(join(location, "python.exe"));
  inside(cacheRoot, path);
  if (!/[\\/]Python[\\/]3\.13\.\d+[\\/]x64[\\/]python\.exe$/i.test(path)) throw new Error("Unexpected setup-python runtime path.");
  return path;
}

export function sanitizeReport(value, knownSecrets = []) {
  let json = JSON.stringify(value);
  for (const secret of knownSecrets.filter((item) => typeof item === "string" && item.length > 3)) json = json.replaceAll(secret, "[REDACTED]");
  json = json.replace(/(?:sk-|gh[pousr]_|github_pat_|AIza)[A-Za-z0-9_-]+/g, "[REDACTED]")
    .replace(/Bearer\s+[A-Za-z0-9_.+\/-]+/gi, "Bearer [REDACTED]");
  return JSON.parse(json);
}

export async function stopOwnedSession(stopProcess, closeBrowser, clearPolicy) {
  const errors = [];
  for (const operation of [stopProcess, closeBrowser, clearPolicy]) {
    try { await operation(); } catch (error) { errors.push(error); }
  }
  if (errors.length) throw new AggregateError(errors, "Owned session cleanup failed.");
}

export function reviewedDownloadUrl(url, expectedHash) {
  const allowed = new Set(["github.com", "release-assets.githubusercontent.com", "codeload.github.com"]);
  const parsed = new URL(url);
  if (parsed.protocol !== "https:" || parsed.username || parsed.password || parsed.port) return false;
  if (parsed.hostname === "raw.githubusercontent.com") {
    return /^\/hoopsmc\/Agentic-HOI4-Modding\/[a-f0-9]{40}\/hoi4-mod-setup\.manifest\.json$/.test(parsed.pathname)
      && !parsed.search && !parsed.hash && /^[a-f0-9]{64}$/.test(expectedHash ?? "");
  }
  return allowed.has(parsed.hostname);
}

export function reviewedMetadataPath(path) {
  if (path.startsWith("/repos/Kaiserreich/Kaiserreich-HOI4/git/")) return true;
  // The updater acceptance reads the published release list to pick the release before the latest one.
  if (path === "/repos/hoopsmc/HOI4-Mod-Setup/releases?per_page=10") return true;
  const repository = "/repos/hoopsmc/Agentic-HOI4-Modding";
  if (path === repository) return true;
  if (!path.startsWith(`${repository}/commits/`)) return false;
  const ref = path.slice(`${repository}/commits/`.length);
  try {
    const decoded = decodeURIComponent(ref);
    return decoded.length > 0 && decoded.length <= 256 && !/[\x00-\x1f\x7f]/.test(decoded)
      && ![".", ".."].includes(decoded) && encodeURIComponent(decoded) === ref;
  } catch { return false; }
}

export async function downloadPublic(url, destination, maximumBytes, expectedHash) {
  let current = url;
  for (let redirect = 0; redirect < 5; redirect++) {
    if (!reviewedDownloadUrl(current, expectedHash)) throw new Error("Unreviewed download origin.");
    const response = await fetch(current, { redirect: "manual", signal: AbortSignal.timeout(600_000) });
    if ([301, 302, 303, 307, 308].includes(response.status)) {
      current = new URL(response.headers.get("location"), current).href;
      await response.body?.cancel();
      continue;
    }
    if (!response.ok || !response.body) throw new Error(`Public download failed with HTTP ${response.status}.`);
    let size = 0;
    const hash = createHash("sha256");
    await mkdir(resolve(destination, ".."), { recursive: true });
    await pipeline(Readable.fromWeb(response.body), new Transform({ transform(chunk, _encoding, callback) {
      size += chunk.length;
      if (size > maximumBytes) { callback(new Error("Download exceeded its byte limit.")); return; }
      hash.update(chunk); callback(null, chunk);
    } }), createWriteStream(destination, { flags: "wx" }));
    const sha256 = hash.digest("hex");
    if (expectedHash) assert.equal(sha256, expectedHash, "Published artifact digest changed.");
    return { url, size, sha256 };
  }
  throw new Error("Download exceeded its redirect limit.");
}

export async function githubJson(path, token) {
  if (!reviewedMetadataPath(path)) throw new Error("Unreviewed fixture metadata route.");
  const response = await fetch(`https://api.github.com${path}`, {
    redirect: "error", signal: AbortSignal.timeout(60_000),
    headers: { Accept: "application/vnd.github+json", "User-Agent": "hoi4-mod-setup-remote-e2e",
      ...(token ? { Authorization: `Bearer ${token}` } : {}) },
  });
  if (!response.ok) throw new Error(`Fixture metadata failed with HTTP ${response.status}.`);
  const chunks = []; let size = 0;
  for await (const chunk of response.body) {
    size += chunk.length;
    if (size > 24 * 1024 * 1024) throw new Error("Fixture metadata is too large.");
    chunks.push(Buffer.from(chunk));
  }
  return JSON.parse(Buffer.concat(chunks).toString("utf8"));
}

export async function snapshot(root) {
  const files = new Map();
  async function walk(directory, depth) {
    if (depth > 40 || files.size > 100_000) throw new Error("Test project inventory exceeded its bound.");
    for (const entry of await readdir(directory, { withFileTypes: true })) {
      const path = inside(root, join(directory, entry.name));
      const meta = await lstat(path);
      if (meta.isSymbolicLink()) throw new Error("Test project contains a link.");
      if (meta.isDirectory()) await walk(path, depth + 1);
      else if (meta.isFile()) files.set(relative(root, path).replaceAll("\\", "/"), { sha256: await fileHash(path), size: meta.size });
      else throw new Error("Test project contains a special file.");
    }
  }
  await walk(root, 0);
  return files;
}

export function inventoryDigest(files) {
  return createHash("sha256").update(JSON.stringify([...files].sort(([a], [b]) => a.localeCompare(b)))).digest("hex");
}

export async function assertOriginals(root, original, { exact = false, gitignoreText } = {}) {
  const current = await snapshot(root);
  for (const [path, evidence] of original) {
    const actual = current.get(path);
    assert.ok(actual, `Original file disappeared: ${path}`);
    if (!exact && path === ".gitignore" && actual.sha256 !== evidence.sha256 && gitignoreText !== undefined) {
      const lines = (await readFile(join(root, path), "utf8")).replaceAll("\r\n", "\n").split("\n");
      let cursor = 0;
      for (const line of gitignoreText.replaceAll("\r\n", "\n").split("\n").filter(Boolean)) {
        const next = lines.indexOf(line, cursor);
        assert.ok(next >= cursor, "The managed ignore merge removed or reordered original rules.");
        cursor = next + 1;
      }
    } else assert.equal(actual.sha256, evidence.sha256, `Original file changed: ${path}`);
  }
  if (exact) assert.equal(inventoryDigest(current), inventoryDigest(original), "The project was not restored exactly.");
  return { originalFiles: original.size, currentFiles: current.size, originalDigest: inventoryDigest(original) };
}

export async function startPlannerFixture({ malformedFirst = false, projectName } = {}) {
  const requests = [];
  const server = createServer(async (request, response) => {
    const send = (status, value) => { response.writeHead(status, { "Content-Type": "application/json" }); response.end(JSON.stringify(value)); };
    try {
      if (request.headers.authorization) throw new Error("A local fixture must not receive credentials.");
      if (request.method === "GET" && request.url === "/v1/models") {
        send(200, { object: "list", data: [{ id: "e2e-planner", object: "model", supported_reasoning_efforts: ["high"] }] }); return;
      }
      if (request.method !== "POST" || request.url !== "/v1/chat/completions") { send(404, { error: "unknown fixture route" }); return; }
      const chunks = []; let size = 0;
      for await (const chunk of request) { size += chunk.length; if (size > 1024 * 1024) throw new Error("Fixture input is too large."); chunks.push(chunk); }
      const body = JSON.parse(Buffer.concat(chunks).toString("utf8"));
      assert.equal(body.model, "e2e-planner");
      assert.ok(!body.tools?.length);
      const prompt = body.messages.find((message) => message.role === "user")?.content;
      const match = prompt?.match(/\ninput_sha256=([a-f0-9]{64})\ninput=([\s\S]*)/);
      assert.ok(match, "Missing approved input binding.");
      const inputJson = match[2].split("\n\nThe previous response was rejected")[0];
      assert.equal(createHash("sha256").update(inputJson).digest("hex"), match[1], "Approved input digest mismatch.");
      const input = JSON.parse(inputJson);
      const existing = input.mode === "existing_project_semantics";
      const name = input.constraints?.requested_mod_name || projectName || (existing ? "Kaiserreich" : "Remote Acceptance Mod");
      const id = name.toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "");
      const description = existing ? "An existing alternative-history mod for Hearts of Iron IV." : "An alternative-history mod focused on diplomacy in Europe.";
      const values = { display_name: name, project_id: id, script_prefix: id, primary_namespace: id, descriptor_tags: ["Alternative History"], folder_profile: ["common", "events", "gfx", "localisation/english", "docs"], project_description: description, agents_profile: "default", localisation_convention: "english", documentation_convention: "markdown" };
      const result = { schema_version: "1.0.0", analysis_id: "remote-e2e", mode: input.mode, input_sha256: match[1], project_summary: description,
        proposals: Object.entries(values).map(([key, value]) => ({ key, value, confidence: 0.8, reason: "The mod name and brief provide a consistent starting point.", evidence_refs: [] })), component_recommendations: [], warnings: [] };
      const profile = Object.fromEntries((input.evidence ?? []).filter((entry) => entry.reference?.startsWith("profile.")).map((entry) => [entry.reference, JSON.parse(entry.excerpt)]));
      requests.push({ mode: input.mode, inputSha256: match[1], correction: prompt.includes("The previous response was rejected"),
        projectProfile: profile["profile.coverage"] ? {
          filesIndexed: profile["profile.coverage"].coverage.files_indexed,
          samplesRead: profile["profile.coverage"].coverage.samples_read,
          categories: (profile["profile.structure"]?.content_categories ?? []).map((item) => item.category),
          namespaceCount: profile["profile.identifiers"]?.namespace_declarations?.length ?? 0,
          languageCount: profile["profile.localisation"]?.language_headers?.length ?? 0,
          documentationCount: profile["profile.documentation"]?.documents?.length ?? 0,
        } : undefined });
      const content = malformedFirst && requests.length === 1 ? "{}" : JSON.stringify(result);
      send(200, { choices: [{ message: { role: "assistant", content }, finish_reason: "stop" }] });
    } catch { send(400, { error: "invalid bounded fixture request" }); }
  });
  await new Promise((resolvePromise) => server.listen(0, "127.0.0.1", resolvePromise));
  return { endpoint: `http://127.0.0.1:${server.address().port}/v1/chat/completions`, requests,
    close: () => new Promise((resolvePromise, reject) => server.close((error) => error ? reject(error) : resolvePromise())) };
}

// Per-stage wall-clock durations from a transaction journal's own checkpoints. Stages that
// never started (or never completed) report null so a partial journal is still honest.
export function stageTimings(journal) {
  return (journal.stages ?? []).map((stage) => {
    const started = Date.parse(stage.started_at ?? "");
    const completed = Date.parse(stage.completed_at ?? "");
    return { id: stage.id, status: stage.status,
      seconds: Number.isFinite(started) && Number.isFinite(completed) ? Math.max(0, Math.round((completed - started) / 100) / 10) : null };
  });
}

// Seconds each post-install action (tool installers, MCP bootstrap, hoi4-imagegen) took, from the journal's
// post-install checks evidence, plus the MCP bootstrap's own split between its script and its health check.
export function actionTimings(journal) {
  const evidence = (journal.stages ?? []).find((stage) => stage.id === "post-install checks")?.evidence ?? [];
  const timings = [];
  for (const item of evidence) {
    const total = /^external-action-seconds:([^:]+):([0-9.]+)$/.exec(item);
    if (total) timings.push({ component: total[1], seconds: Number(total[2]) });
    const split = /^external-action:mcp.hoi4_agent_tools:[a-z_]+:.*bootstrap_seconds=([0-9.]+) health_seconds=([0-9.]+)/.exec(item);
    if (split) timings.push({ component: "mcp.hoi4_agent_tools (script)", seconds: Number(split[1]) }, { component: "mcp.hoi4_agent_tools (health check)", seconds: Number(split[2]) });
    // The health check's own phases (tree read, private copy write and verify, Node start, initialize, tools/list).
    const phases = /health_phases=([a-z_]+:[0-9.]+(?:,[a-z_]+:[0-9.]+)*)/.exec(item);
    if (split && phases) for (const phase of phases[1].split(",")) { const [name, seconds] = phase.split(":"); timings.push({ component: `mcp.hoi4_agent_tools (health: ${name})`, seconds: Number(seconds) }); }
  }
  return timings;
}

// Wall-clock phases the driver observed (UI waits that include the app's work), in order.
export function createPhaseClock(now = () => Date.now()) {
  const phases = [];
  return {
    phases,
    async measure(name, run) {
      const started = now();
      try { return await run(); }
      finally { phases.push({ name, seconds: Math.round((now() - started) / 100) / 10 }); }
    },
  };
}

// A short markdown table for the job summary: observed UI phases, then each installation's journal stages.
export function timingSummary(report) {
  const rows = [`### ${report.scenario} timings (${report.runner ?? "runner"})`, "", "| Phase | Seconds |", "| --- | ---: |"];
  for (const phase of report.phases ?? []) rows.push(`| ${phase.name} | ${phase.seconds} |`);
  for (const transaction of report.transactions ?? []) {
    rows.push("", `Transaction ${transaction.id.slice(0, 8)} stages`, "", "| Stage | Seconds |", "| --- | ---: |");
    for (const stage of transaction.stageTimings ?? []) rows.push(`| ${stage.id} | ${stage.seconds ?? "n/a"} |`);
    if (transaction.actionTimings?.length) {
      rows.push("", "Post-install actions", "", "| Action | Seconds |", "| --- | ---: |");
      for (const action of transaction.actionTimings) rows.push(`| ${action.component} | ${action.seconds} |`);
    }
  }
  return `${rows.join("\n")}\n`;
}

/**
 * HOI4 Agent Tools 4.13.0 lists only its core tools unless the client registration sets
 * HOI4_AGENT_TOOLS_PROFILES, so the Claude Code and Codex files Setup writes must carry the kit's value.
 */
export async function assertAgentToolsProfiles(project) {
  const claude = JSON.parse(await readFile(join(project, ".mcp.json"), "utf8")).mcpServers.hoi4_agent_tools;
  if (claude.env?.HOI4_AGENT_TOOLS_PROFILES !== "all") throw new Error(".mcp.json lost HOI4_AGENT_TOOLS_PROFILES=all");
  if (!existsSync(join(project, ".codex/config.toml"))) return;
  const codex = await readFile(join(project, ".codex/config.toml"), "utf8");
  // Setup re-renders the file, so the variable may sit inline or in a [mcp_servers.hoi4_agent_tools.env] table.
  const section = codex.split(/^\[/m).filter((block) => /^mcp_servers\.hoi4_agent_tools[\].]/.test(block)).join("\n");
  if (!/HOI4_AGENT_TOOLS_PROFILES\s*=\s*"all"/.test(section)) throw new Error(".codex/config.toml lost HOI4_AGENT_TOOLS_PROFILES=all");
}

// Expand ${NAME} and ${NAME:-default} the way Claude Code reads .mcp.json values.
export function expandMcpValue(value, env = process.env) {
  return String(value).replace(/\$\{([A-Za-z_][A-Za-z0-9_]*)(?::-([^}]*))?\}/g, (_, name, fallback) => env[name] ?? fallback ?? "");
}

/**
 * Start one stdio MCP server the way a coding client does and talk JSON-RPC to it: initialize,
 * notifications/initialized, tools/list, then optional tools/call requests. Resolves with what it
 * learned; rejects on a protocol error, a JSON-RPC error, an early exit or the time limit.
 */
export async function probeStdioMcpServer({ command, args = [], env = {}, cwd, calls = [], timeoutMs = 120_000, spawnProcess }) {
  const { spawn } = await import("node:child_process");
  const start = spawnProcess ?? spawn;
  const windowsScript = process.platform === "win32" && /\.(cmd|bat)$/i.test(command);
  const executable = /[\/]/.test(command) && !isAbsolute(command) ? resolve(cwd, command) : command;
  const child = windowsScript
    ? start(process.env.ComSpec ?? "cmd.exe", ["/d", "/s", "/c", `"${[executable, ...args].map((part) => `"${part}"`).join(" ")}"`], { cwd, env: { ...process.env, ...env }, windowsHide: true, windowsVerbatimArguments: true, stdio: ["pipe", "pipe", "pipe"] })
    : start(executable, args, { cwd, env: { ...process.env, ...env }, windowsHide: true, stdio: ["pipe", "pipe", "pipe"] });
  let stderr = "";
  child.stderr?.on("data", (chunk) => { stderr = (stderr + chunk).slice(-4000); });
  const pending = new Map();
  let buffer = "";
  let nextId = 1;
  let failure;
  const fail = (error) => { failure ??= error; for (const { reject } of pending.values()) reject(failure); pending.clear(); };
  child.stdout.setEncoding("utf8");
  child.stdout.on("data", (chunk) => {
    buffer += chunk;
    let newline;
    while ((newline = buffer.indexOf("\n")) >= 0) {
      const line = buffer.slice(0, newline).trim();
      buffer = buffer.slice(newline + 1);
      if (!line) continue;
      let message;
      try { message = JSON.parse(line); } catch { continue; }
      if (message.id === undefined || !pending.has(message.id)) continue;
      const { resolve: done, reject } = pending.get(message.id);
      pending.delete(message.id);
      if (message.error) reject(new Error(`${message.error.code}: ${message.error.message}`));
      else done(message.result);
    }
  });
  child.on("error", (error) => fail(error));
  child.on("exit", (code, signal) => fail(new Error(`MCP server exited early (code ${code}, signal ${signal}). ${stderr.trim().slice(-600)}`)));
  const request = (method, params) => {
    if (failure) return Promise.reject(failure);
    const id = nextId++;
    const reply = new Promise((done, reject) => pending.set(id, { resolve: done, reject }));
    child.stdin.write(`${JSON.stringify({ jsonrpc: "2.0", id, method, params })}\n`);
    return reply;
  };
  const timer = setTimeout(() => fail(new Error(`MCP server did not answer within ${timeoutMs} ms. ${stderr.trim().slice(-600)}`)), timeoutMs);
  try {
    const initialized = await request("initialize", { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "hoi4-mod-setup-acceptance", version: "1" } });
    child.stdin.write(`${JSON.stringify({ jsonrpc: "2.0", method: "notifications/initialized" })}\n`);
    const tools = [];
    let cursor;
    do {
      const page = await request("tools/list", cursor ? { cursor } : {});
      tools.push(...(page.tools ?? []).map((tool) => tool.name));
      cursor = page.nextCursor;
    } while (cursor);
    const results = [];
    for (const call of calls) {
      const name = typeof call.name === "function" ? tools.find(call.name) : call.name;
      if (!name) throw new Error("The server does not list the tool this check calls.");
      const result = await request("tools/call", { name, arguments: call.arguments ?? {} });
      results.push({ name, result });
    }
    return { serverName: initialized?.serverInfo?.name, serverVersion: initialized?.serverInfo?.version, tools, results };
  } finally {
    clearTimeout(timer);
    child.removeAllListeners("exit");
    try { child.stdin.end(); } catch { /* already closed */ }
    // Wait for the process to end: on Windows a live child keeps its working folder locked.
    const ended = child.exitCode !== null || child.signalCode !== null
      ? Promise.resolve()
      : new Promise((done) => { child.once("close", done); setTimeout(done, 10_000).unref?.(); });
    try { child.kill(); } catch { /* already gone */ }
    await ended;
  }
}

/**
 * The checks the kit's first-run page asks users to do by hand: every server in the project's .mcp.json
 * starts and lists its tools (what Claude Code's /mcp shows as connected), and a first HOI4 Agent Tools
 * mod index call succeeds on the new mod.
 */
export async function assertProjectMcpServersWork(project, { probe = probeStdioMcpServer, env = process.env } = {}) {
  const servers = JSON.parse(await readFile(join(project, ".mcp.json"), "utf8")).mcpServers ?? {};
  const names = Object.keys(servers);
  if (!names.includes("hoi4_agent_tools")) throw new Error(".mcp.json does not register hoi4_agent_tools");
  const report = {};
  for (const name of names) {
    const server = servers[name];
    if ((server.type ?? "stdio") !== "stdio") { report[name] = { skipped: `transport ${server.type}` }; continue; }
    const modIndex = name === "hoi4_agent_tools";
    const probed = await probe({
      command: expandMcpValue(server.command, env),
      args: (server.args ?? []).map((value) => expandMcpValue(value, env)),
      env: Object.fromEntries(Object.entries(server.env ?? {}).map(([key, value]) => [key, expandMcpValue(value, env)])),
      cwd: project,
      // HOI4 Live Tools refuses this read in its play mode. In test mode it only finds no saved game here.
      calls: modIndex ? [{ name: (tool) => /(^|[._])mod_index$/.test(tool), arguments: { mode: "overview" } }]
        : name === "hoi4-live" ? [{ name: (tool) => tool === "hoi4_save_query", arguments: { save: "latest", query: "get", path: "countries/SOV" } }] : [],
    }).catch((error) => { throw new Error(`MCP server ${name} from .mcp.json failed: ${error.message}`); });
    if (!probed.tools.length) throw new Error(`MCP server ${name} lists no tools`);
    const entry = { server: probed.serverName, version: probed.serverVersion, tools: probed.tools.length };
    if (modIndex) {
      const call = probed.results[0];
      if (!call || call.result?.isError) throw new Error(`hoi4_agent_tools ${call?.name ?? "mod index"} returned an error: ${JSON.stringify(call?.result?.content ?? []).slice(0, 600)}`);
      const text = (call.result.content ?? []).filter((part) => part.type === "text").map((part) => part.text).join("\n");
      if (!text.trim() && call.result.structuredContent === undefined) throw new Error(`hoi4_agent_tools ${call.name} returned no content`);
      entry.modIndex = { tool: call.name, characters: text.length };
    }
    if (name === "hoi4-live") {
      const answer = JSON.stringify(probed.results[0]?.result ?? probed.results[0] ?? null);
      entry.testMode = answer !== "null" && !/hidden_by_fog|test_mode_required|outside test mode/.test(answer);
      entry.answer = answer.slice(0, 200);
    }
    report[name] = entry;
  }
  return report;
}

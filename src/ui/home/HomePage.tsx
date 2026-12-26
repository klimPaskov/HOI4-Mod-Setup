// The desktop app's first screen: the mods it knows, what needs finishing, and
// the videos and tool versions below. Navigation is the caller's job.

import { useCallback, useEffect, useState, type ReactNode, type Ref } from "react";
import "./home.css";
import { forgetProject, homeToolVersions, isTauriRuntime, knownProjectCover, knownProjects, openExternalUrlResult, openInCodingEnvironment, previewSourceManifestResult, rememberProjectUse, type KnownProject } from "../../lib/tauri";
import type { AgentStartResult, SourceManifestPreview } from "../../types";
import { homeVideos, tutorialVideoUrl, CommunityIcon, type HomeVideo } from "../community";
import { StartCards, type StartChoice, type StartMode } from "../home";
import { Icon } from "../Icon";
import { CopyableCommand, ExpandableList } from "../layout";
import { clientName, mainClient, openedLine, stoppedLine } from "./format";
import { FIXTURE_PACKAGE, fixtureCover, fixtureProjects, type FixtureState } from "./fixtures";
import { packageInfoOf, type PackageInfo } from "./toolVersions";

type Projects = { kind: "loading" } | { kind: "error"; message: string } | { kind: "list"; projects: KnownProject[] };

// Kept while the app runs, so coming back to Home shows the list at once.
let lastProjects: KnownProject[] | undefined;
let loadedPackage: PackageInfo | undefined;
const coverCache = new Map<string, string | null>();

/** For tests: forget what an earlier render loaded. */
export function resetHomeCache() {
  lastProjects = undefined;
  loadedPackage = undefined;
  coverCache.clear();
}

/** The fixture stands in only for a development build in a plain browser. */
function fixtureState(): FixtureState | undefined {
  if (!import.meta.env.DEV || isTauriRuntime()) return undefined;
  return (new URLSearchParams(window.location.search).get("home") as FixtureState | null) ?? "mods";
}

export interface HomePageProps {
  headingRef?: Ref<HTMLHeadingElement>;
  /** The setup package the wizard already loaded, if any. */
  manifest?: SourceManifestPreview;
  choices: Record<StartMode, StartChoice>;
  placeholder: string;
  onStart: (mode: StartMode) => void;
  /** Opens the recovery of the interrupted setup; a returned line says why it could not. */
  onContinue: (project: KnownProject) => Promise<string | undefined>;
  /** Opens Manage for this mod, on its task list or straight on Update. */
  onManage: (project: KnownProject, task: "pick" | "update") => Promise<string | undefined>;
  /** Import with this mod's folder already chosen, for a mod whose setup record is gone. */
  onSetUpAgain: (project: KnownProject) => void;
}

/** What the journal of a stopped setup still allows, as the button that opens its recovery. */
const RECOVERY_LABEL: Record<string, string> = { resume: "Continue setup", rollback: "Undo changes", discard_staging: "Start again" };

function useProjects() {
  const fixture = fixtureState();
  const [state, setState] = useState<Projects>(() => {
    if (fixture === "loading") return { kind: "loading" };
    if (fixture === "error") return { kind: "error", message: "The list file could not be read." };
    if (fixture) return { kind: "list", projects: fixtureProjects(fixture) };
    return lastProjects ? { kind: "list", projects: lastProjects } : { kind: "loading" };
  });
  const load = useCallback(async () => {
    if (fixture) return;
    const result = await knownProjects();
    if (result.value) {
      lastProjects = result.value;
      setState({ kind: "list", projects: result.value });
    } else if (!lastProjects) {
      setState({ kind: "error", message: result.error ?? "The list could not be read." });
    }
  }, [fixture]);
  useEffect(() => { void load(); }, [load]);
  const retry = () => { setState({ kind: "loading" }); void load(); };
  return { state, retry, reload: load, drop: (root: string) => setState((current) => {
    if (current.kind !== "list") return current;
    const projects = current.projects.filter((project) => project.project_root !== root);
    if (!fixture) lastProjects = projects;
    return { kind: "list", projects };
  }) };
}

function useCovers(projects: KnownProject[]) {
  const [, setVersion] = useState(0);
  const fixture = fixtureState();
  const roots = projects.filter((project) => project.state !== "missing").map((project) => project.project_root).join("\n");
  useEffect(() => {
    if (fixture) return;
    let active = true;
    void (async () => {
      // One at a time: a cover is a file read, and the list is already on screen.
      for (const root of roots ? roots.split("\n") : []) {
        if (coverCache.has(root)) continue;
        const cover = await knownProjectCover(root);
        if (!active) return;
        coverCache.set(root, cover);
        setVersion((value) => value + 1);
      }
    })();
    return () => { active = false; };
  }, [roots, fixture]);
  return (root: string) => fixture ? fixtureCover(root) : coverCache.get(root) ?? null;
}

/** The newest package: the wizard's, else this run's. Until one is loaded, the tools built into the app. */
function usePackage(manifest?: SourceManifestPreview): PackageInfo | undefined {
  const fixture = fixtureState();
  const [info, setInfo] = useState<PackageInfo | undefined>(() => fixture ? FIXTURE_PACKAGE : loadedPackage);
  useEffect(() => {
    if (fixture || !isTauriRuntime()) return;
    const keep = (value: PackageInfo) => { loadedPackage = value; setInfo(value); };
    const wizard = manifest?.source.mode === "latest" ? manifest : undefined;
    if (!wizard && loadedPackage) return;
    let active = true;
    void (async () => {
      const built = await homeToolVersions();
      if (active && !loadedPackage) setInfo({ commit: "", tools: built });
      const value = wizard ?? (await previewSourceManifestResult("latest", "")).value;
      if (active && value) keep(packageInfoOf(value, built));
    })();
    return () => { active = false; };
  }, [manifest, fixture]);
  return info;
}

interface RowState { busy?: "open" | "go"; message?: string; result?: AgentStartResult }

export function HomePage({ headingRef, manifest, choices, placeholder, onStart, onContinue, onManage, onSetUpAgain }: HomePageProps) {
  const { state, retry, drop } = useProjects();
  const projects = state.kind === "list" ? state.projects : [];
  const coverOf = useCovers(projects);
  const info = usePackage(manifest);
  const [rows, setRows] = useState<Record<string, RowState>>({});
  const setRow = (root: string, row: RowState) => setRows((current) => ({ ...current, [root]: row }));

  const open = async (project: KnownProject) => {
    const client = mainClient(project);
    if (!client) return;
    const label = clientName(client, manifest);
    const root = project.project_root;
    // Setup repeats its final check before a start, which can take a minute.
    setRow(root, { busy: "open", message: `Setup is checking the mod before it opens ${label}. This can take a minute.` });
    const started = await openInCodingEnvironment(root, client);
    if (!started) {
      setRow(root, { message: `${label} could not be started. Check its installation, or open the mod folder in ${label} yourself.` });
      return;
    }
    if (started.opened && !started.problem) void rememberProjectUse(root);
    setRow(root, { message: started.message, result: started });
  };
  const go = async (project: KnownProject, action: () => Promise<string | undefined>) => {
    const root = project.project_root;
    setRow(root, { busy: "go" });
    const problem = await action();
    setRow(root, { message: problem });
  };
  const forget = async (project: KnownProject) => {
    if (!fixtureState()) {
      const result = await forgetProject(project.project_root);
      if (result.error) { setRow(project.project_root, { message: result.error }); return; }
    }
    drop(project.project_root);
  };

  const interrupted = projects.filter((project) => project.state === "interrupted");
  const others = projects.filter((project) => project.state !== "interrupted");
  // A mod whose record is gone still leads the page when it is the newest one with a folder.
  const hero = others.find((project) => project.state === "ready") ?? others.find((project) => project.state === "unrecorded");
  const solo = hero !== undefined && projects.length === 1;
  const list = others.filter((project) => project !== hero);
  const empty = state.kind === "list" && projects.length === 0;

  const status = (project: KnownProject) => {
    const row = rows[project.project_root];
    const result = row?.result;
    if (!row?.message) return null;
    return <div className="mods-status" role="status">
      <span>{row.message}</span>
      {result?.command && result.fix === "manual" && <CopyableCommand command={result.command} />}
      {result?.install_url && <button type="button" className="text-button" onClick={() => void openExternalUrlResult(result.install_url!)}>Get {clientName(mainClient(project) ?? "", manifest)}</button>}
    </div>;
  };
  const removeButton = (project: KnownProject) => <button type="button" className="text-button mods-remove" aria-label={`Remove ${project.name} from the list`} onClick={() => void forget(project)}>Remove from list</button>;
  const actions = (project: KnownProject, primary: boolean) => {
    const client = mainClient(project);
    const busy = rows[project.project_root]?.busy;
    const outdated = Boolean(project.source_commit && info?.commit && project.source_commit !== info.commit);
    return <div className="mods-actions">
      {outdated && <button type="button" className="button secondary" disabled={Boolean(busy)} aria-label={`Update ${project.name}`} onClick={() => void go(project, () => onManage(project, "update"))}><Icon name="refresh" />Update</button>}
      {client && <button type="button" className={`button ${primary ? "primary" : "secondary mods-open"}`} disabled={Boolean(busy)} aria-busy={busy === "open" || undefined} aria-label={`Open in ${clientName(client, manifest)}: ${project.name}`} onClick={() => void open(project)}>Open in {clientName(client, manifest)}</button>}
      <button type="button" className="button secondary" disabled={Boolean(busy)} aria-busy={busy === "go" || undefined} aria-label={`Manage ${project.name}`} onClick={() => void go(project, () => onManage(project, "pick"))}>Manage</button>
    </div>;
  };

  const row = (project: KnownProject): ReactNode => {
    const missing = project.state === "missing";
    const unrecorded = project.state === "unrecorded";
    const cover = missing ? null : coverOf(project.project_root);
    return <article className={`mods-row${missing ? " missing" : ""}`} aria-label={project.name}>
      <span className="mods-thumb" aria-hidden="true">{cover ? <img src={cover} alt="" /> : <img className="mods-thumb-mark" src={placeholder} alt="" />}</span>
      <div className="mods-text">
        <h2 title={project.shown_path}>{project.name}</h2>
        {missing ? <p className="mods-missing"><Icon name="warning" />Folder not found: <span>{project.shown_path}</span></p> : unrecorded ? <p className="mods-missing"><Icon name="warning" />Setup has no record of this mod any more.</p> : openedLine(project.last_used) && <p>{openedLine(project.last_used)}</p>}
        {status(project)}
      </div>
      {missing
        ? <div className="mods-actions"><button type="button" className="button secondary" aria-label={`Remove ${project.name} from the list`} onClick={() => void forget(project)}>Remove from list</button></div>
        : unrecorded
          ? <div className="mods-actions">{removeButton(project)}<button type="button" className="button secondary" aria-label={`Set up ${project.name} again`} onClick={() => onSetUpAgain(project)}>Set up again</button></div>
          : actions(project, false)}
    </article>;
  };

  const heroCover = hero && coverOf(hero.project_root);

  return <div className="content-scroll mods-scroll">
    <div className="mods-page">
      <header className="mods-head">
        <h1 id="screen-title" ref={headingRef} tabIndex={-1}>{empty ? "Start your first mod" : "Your mods"}</h1>
        <p id="screen-supporting" className="visually-hidden">The mods set up on this computer.</p>
        {!empty && <div className="mods-head-actions">
          <button type="button" className="button primary" onClick={() => onStart("new")}><Icon name="plus" />New mod</button>
          <button type="button" className="button secondary" onClick={() => onStart("existing")}>Import a mod</button>
        </div>}
      </header>

      {state.kind === "loading" && <div className="mods-loading" role="status" aria-busy="true">
        <span className="visually-hidden">Loading your mods…</span>
        <div className="mods-skeleton hero" /><div className="mods-skeleton" /><div className="mods-skeleton" />
      </div>}
      {state.kind === "error" && <div className="mods-error" role="alert">
        <Icon name="error" size={24} />
        <div><strong>Your mods could not be loaded</strong><p>{state.message} Your mod folders are not affected.</p></div>
        <button type="button" className="button secondary" onClick={retry}>Try again</button>
      </div>}
      {empty && <div className="mods-empty">
        <p>Create a new mod or bring one you already have. Setup keeps it listed here.</p>
        <StartCards choices={choices} onChoose={onStart} />
      </div>}

      {interrupted.map((project) => {
        const label = RECOVERY_LABEL[project.interrupted?.action ?? ""];
        return <article key={project.project_root} className="mods-interrupted" aria-label={project.name}>
          <div className="mods-text">
            <h2 title={project.shown_path}>{project.name}</h2>
            <p>{stoppedLine(project.interrupted?.state ?? "")}</p>
            {status(project)}
          </div>
          <div className="mods-actions">
            {removeButton(project)}
            <button type="button" className="button primary" disabled={Boolean(rows[project.project_root]?.busy)} aria-label={label ? `${label}: ${project.name}` : `Manage ${project.name}`} onClick={() => void go(project, () => label ? onContinue(project) : onManage(project, "pick"))}>{label ?? "Manage"}</button>
          </div>
        </article>;
      })}

      {hero && <article className={`mods-hero${solo ? " solo" : ""}`} aria-label={hero.name}>
        <span className="mods-hero-art" aria-hidden="true">{heroCover ? <img src={heroCover} alt="" /> : <img className="mods-hero-mark" src={placeholder} alt="" />}</span>
        <div className="mods-hero-text">
          <h2 className={hero.name.length > 32 ? "long" : undefined} title={hero.shown_path}>{hero.name}</h2>
          {openedLine(hero.last_used) && <p>{openedLine(hero.last_used)}</p>}
          {hero.state === "unrecorded" && <p className="mods-missing"><Icon name="warning" />Setup has no record of this mod any more.</p>}
          {hero.state === "unrecorded"
            ? <div className="mods-actions"><button type="button" className="button primary" aria-label={`Set up ${hero.name} again`} onClick={() => onSetUpAgain(hero)}>Set up again</button>{removeButton(hero)}</div>
            : actions(hero, true)}
          {status(hero)}
        </div>
      </article>}

      {list.length > 0 && <ExpandableList className="mods-list" label="Other mods" noun="other mods" initial={4} items={list.map((project) => ({ key: project.project_root, node: row(project) }))} />}

      <Learn info={info} />
    </div>
  </div>;
}

function Learn({ info }: { info?: PackageInfo }) {
  const tutorial = tutorialVideoUrl();
  const videos: HomeVideo[] = [...(tutorial ? [{ url: tutorial, title: "Video tutorial", subtitle: "", alt: "Video tutorial" }] : []), ...homeVideos()];
  const tools = info?.tools ?? [];
  if (!videos.length && !tools.length) return null;
  return <div className="mods-more">
    {videos.length > 0 && <section className="mods-learn" aria-labelledby="mods-learn-title">
      <h2 id="mods-learn-title">Learn</h2>
      <ul>{videos.map((video) => <li key={video.url}>
        <a className="video-card mods-video" href={video.url} target="_blank" rel="noreferrer noopener" onClick={(event) => {
          if (!isTauriRuntime()) return;
          event.preventDefault();
          void openExternalUrlResult(video.url);
        }}>
          <span className="mods-video-thumb">
            {video.thumbnailSrc && <img src={video.thumbnailSrc} alt="" />}
            <span className="mods-video-play" aria-hidden="true"><CommunityIcon id="play" /></span>
          </span>
          <span className="mods-video-title">{video.title}</span>
          <span className="visually-hidden"> (opens in your browser)</span>
        </a>
      </li>)}</ul>
    </section>}
    {tools.length > 0 && <section className="mods-tools" aria-labelledby="mods-tools-title">
      <h2 id="mods-tools-title">New in the tools</h2>
      <ul>{tools.map((tool) => <li key={tool.name}>
        <span><strong>{tool.name}</strong>{tool.line && <small>{tool.line}</small>}</span>
        <span className="mods-tool-version">{tool.version}</span>
      </li>)}</ul>
    </section>}
  </div>;
}

// The Projects page: the default sections and each project's own colour, sections, name and removal.
import { ProjectName } from "./Items";
import { titleColors } from "./layout";
import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { experimental_useSidebarThreads, useRpc } from "@get-bb/plugin-sdk/app";
import type { rpcContract } from "../server";
import { store } from "./threads";
import { ALL_PROJECTS, DEFAULT_SECTIONS, type SectionConfig } from "./shared";
import { Pair, SectionRows } from "./SectionRows";
import { Label, noteSaveFailure } from "./panelControls";
import { ProjectSections } from "./FolderRows";
import { takeFocusProject } from "./Panel";

// Split so the build does not read a utility word here.
const NEAREST = { ["bl" + "ock"]: "nearest" } as ScrollIntoViewOptions;

/** bb's router follows history, so its settings page opens without reloading the app. */
function goTo(href: string) {
  history.pushState(null, "", href);
  dispatchEvent(new PopStateEvent("popstate"));
}

export function SectionsTab() {
  const rpc = useRpc<typeof rpcContract>();
  const saved = useSyncExternalStore(store.subscribeSaved, store.getSaved);
  const own = saved.projects.sections[ALL_PROJECTS];
  const write = (value: SectionConfig | null) => {
    store.apply({ kind: "sections", projectId: ALL_PROJECTS, value });
    rpc.call("sections", { projectId: ALL_PROJECTS, value }).catch(() => {
      noteSaveFailure();
      return rpc.call("state", {}).then(store.load, () => undefined);
    });
  };
  return (
    <>
      <div className="threaded-opt">
        <Label title="Project Sections" about="The defaults for every project. To give one project its own, open it under Your Projects." />
        <button type="button" className="threaded-reset" disabled={!own} onClick={() => write(null)}>
          Reset
        </button>
      </div>
      <SectionRows config={own ?? DEFAULT_SECTIONS} write={write} />
    </>
  );
}

/** A project's colour: the native picker, saved when it closes, with a clear button once one is set. */
export function ColorPick({ projectId, name, color, seeded }: { projectId: string; name: string; color: string | undefined; seeded: string | undefined }) {
  const rpc = useRpc<typeof rpcContract>();
  const input = useRef<HTMLInputElement>(null);
  const save = (next: string | null) => {
    store.apply({ kind: "color", projectId, color: next });
    rpc.call("project_color", { projectId, color: next }).catch(() => {
      noteSaveFailure();
      return rpc.call("state", {}).then(store.load, () => undefined);
    });
  };
  const saveRef = useRef(save);
  saveRef.current = save;
  useEffect(() => {
    const element = input.current;
    // React's onChange fires on every step of the picker; the native event fires when it closes.
    const commit = () => {
      if (element) saveRef.current(element.value);
    };
    element?.addEventListener("change", commit);
    return () => element?.removeEventListener("change", commit);
  }, []);
  return (
    <span className="threaded-color">
      {color ? (
        <button type="button" aria-label={`Set ${name}'s colour back to From Project Title`} data-threaded-tip="Back to From Project Title" onClick={() => save(null)}>
          ✕
        </button>
      ) : (
        <span className="threaded-color-source">From Project Title</span>
      )}
      <input ref={input} type="color" aria-label={`${name}'s colour`} key={color ?? seeded ?? "none"} defaultValue={color ?? seeded ?? "#808080"} />
    </span>
  );
}

/** The project itself: its name, bb's own settings page, and removal once its name is typed. */
function ProjectManage({ projectId, name, settingsHref, personal }: { projectId: string; name: string; settingsHref: string; personal: boolean }) {
  const rpc = useRpc<typeof rpcContract>();
  const [title, setTitle] = useState(name);
  const [typed, setTyped] = useState("");
  const [removing, setRemoving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const run = (work: Promise<unknown>) => {
    setBusy(true);
    setError(null);
    work.then(() => setTyped(""), (failure: unknown) => setError(failure instanceof Error ? failure.message : "That did not work")).finally(() => setBusy(false));
  };
  return (
    <div className="threaded-project-manage">
      {personal ? null : (
        <div className="threaded-project-line-edit">
          <input aria-label={`New name for ${name}`} value={title} onChange={(event) => setTitle(event.target.value)} />
          <button type="button" className="threaded-reset" disabled={busy || !title.trim() || title.trim() === name} onClick={() => run(rpc.call("project_rename", { projectId, name: title }))}>
            Rename
          </button>
        </div>
      )}
      <div className="threaded-project-links">
        <button type="button" className="threaded-reset" data-threaded-tip="Repository, environments and agents, on bb's own page" onClick={() => goTo(settingsHref)}>
          bb's Project Settings ↗
        </button>
        {personal ? null : (
          <button type="button" className="threaded-reset" data-danger="" aria-expanded={removing} onClick={() => setRemoving(!removing)}>
            Remove Project…
          </button>
        )}
      </div>
      {removing ? (
        <div className="threaded-project-line-edit">
          <input aria-label={`Type ${name} to remove it`} placeholder={`Type ${name} to confirm`} value={typed} onChange={(event) => setTyped(event.target.value)} />
          <button type="button" className="threaded-reset" data-danger="" disabled={busy || typed !== name} onClick={() => run(rpc.call("project_remove", { projectId, confirmation: typed }))}>
            Remove
          </button>
        </div>
      ) : null}
      {error ? <span role="alert">{error}</span> : null}
    </div>
  );
}

/** Which projects the list shows. */
export function ProjectsShown() {
  const { projects } = experimental_useSidebarThreads();
  const saved = useSyncExternalStore(store.subscribeSaved, store.getSaved);
  // A project's hover card can open the panel straight at that project.
  const [open, setOpen] = useState<string | null>(takeFocusProject);
  useEffect(() => {
    if (open) document.querySelector(`[data-threaded-project-fold="${CSS.escape(open)}"]`)?.scrollIntoView(NEAREST);
  }, []);
  const seededColors = useMemo(() => titleColors(projects, saved.projects.colors), [projects, saved.projects.colors]);
  return (
    <div className="threaded-accordion">
      {projects.map((project) => (
        <ProjectFold
          key={project.id}
          project={project}
          open={open === project.id}
          toggle={() => setOpen(open === project.id ? null : project.id)}
          color={saved.projects.colors[project.id]}
          seeded={seededColors.get(project.id)}
        />
      ))}
    </div>
  );
}

/** One project: its name and whether it is listed on the line, everything else inside. */
function ProjectFold({ project, open, toggle, color, seeded }: { project: { id: string; name: string; isPersonal: boolean; settingsHref: string }; open: boolean; toggle: () => void; color: string | undefined; seeded: string | undefined }) {
  const rpc = useRpc<typeof rpcContract>();
  const saved = useSyncExternalStore(store.subscribeSaved, store.getSaved);
  const { omitted, sections } = saved.projects;
  const folders = saved.projects.folders?.[project.id];
  const shown = !omitted.includes(project.id);
  const own = sections[project.id];
  const setShown = (on: boolean) => {
    store.apply({ kind: "omitted", ids: on ? omitted.filter((id) => id !== project.id) : [...omitted, project.id] });
    rpc.call("omit", { projectId: project.id, on: !on }).catch(() => {
      noteSaveFailure();
      return rpc.call("state", {}).then(store.load, () => undefined);
    });
  };
  return (
    <div className="threaded-acc" data-open={open || undefined} data-threaded-project-fold={project.id}>
      <div className="threaded-acc-head">
        <button type="button" className="threaded-acc-toggle" aria-expanded={open} onClick={toggle}>
          <span className="threaded-acc-chevron" aria-hidden />
          <span className="threaded-acc-dot" style={{ background: color ?? seeded ?? "currentColor" }} />
          <span className="threaded-acc-name"><ProjectName name={project.name} /></span>
          {own ? <small>Own sections</small> : null}
          {folders?.length ? <small>{folders.length} folder{folders.length === 1 ? "" : "s"}</small> : null}
        </button>
        <Pair name={`${project.name}: Shown or Hidden`} first="Shown" second="Hidden" on={shown} pick={setShown} />
      </div>
      {open ? (
        <div className="threaded-acc-body">
          <section className="threaded-project-part">
            <h5>Look</h5>
            <div className="threaded-opt">
              <Label title="Colour" about="Marks this project's rows and lines." />
              <ColorPick projectId={project.id} name={project.name} color={color} seeded={seeded} />
            </div>
          </section>
          <section className="threaded-project-part">
            <h5>Sections and Folders</h5>
            <p className="threaded-opt-about">Folders are your own sections for this project. Send a thread to one from its hover card or menu, or drag it there.</p>
            <ProjectSections projectId={project.id} />
          </section>
          <section className="threaded-project-part">
            <h5>Project</h5>
            <ProjectManage projectId={project.id} name={project.name} settingsHref={project.settingsHref} personal={project.isPersonal} />
          </section>
        </div>
      ) : null}
    </div>
  );
}

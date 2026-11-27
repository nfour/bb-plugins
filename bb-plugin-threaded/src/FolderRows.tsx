// One project's sections and folders as one list, in its fold under Your Projects: order, switches, and the folders'
// names, icons and removal. A project follows the Project Sections defaults until something here changes it.
import { useState, useSyncExternalStore } from "react";
import { useRpc } from "@get-bb/plugin-sdk/app";
import type { rpcContract } from "../server";
import { store } from "./threads";
import { ALL_PROJECTS, DEFAULT_SECTIONS, FOLDER_ICON_KEYS, MAX_FOLDERS, MAX_FOLDER_NAME, isBuiltinSection, newFolderId, withFolders, withSection, type BuiltinSection, type Folder, type Section, type SectionConfig } from "./shared";
import { FOLDER_ICON_NAMES, folderIconPath, type FolderIcon } from "./folderIcons";
import { moveSection } from "./projectStats";
import { Pair } from "./SectionRows";

const NO_FOLDERS: readonly Folder[] = [];
const TITLES: Record<BuiltinSection, string> = { pinned: "Pinned", active: "Active", settled: "Settled" };
const PATHS: Record<BuiltinSection, string> = {
  pinned: "M9.5 2.5l4 4-2.5 1-2 3-1 1-5-5 1-1 3-2zM5.5 10.5L2.5 13.5",
  active: "M1.5 8h3l2-5 3 10 2-5h3",
  settled: "M3 8.5l3.5 3.5L13 4.5",
};

function Glyph({ path }: { path: string }) {
  return (
    <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true">
      <path d={path} fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export const FolderGlyph = ({ icon }: { icon: string }) => <Glyph path={folderIconPath(icon)} />;

export function ProjectSections({ projectId }: { projectId: string }) {
  const rpc = useRpc<typeof rpcContract>();
  const saved = useSyncExternalStore(store.subscribeSaved, store.getSaved);
  const folders = saved.projects.folders?.[projectId] ?? NO_FOLDERS;
  const own = saved.projects.sections[projectId];
  const config = withFolders(own ?? saved.projects.sections[ALL_PROJECTS] ?? DEFAULT_SECTIONS, folders);
  const [adding, setAdding] = useState("");
  const [editing, setEditing] = useState<string | null>(null);
  const [removing, setRemoving] = useState<string | null>(null);
  const reload = () => rpc.call("state", {}).then(store.load, () => undefined);
  const writeConfig = (value: SectionConfig | null) => {
    store.apply({ kind: "sections", projectId, value });
    rpc.call("sections", { projectId, value }).catch(reload);
  };
  const writeFolders = (next: readonly Folder[]) => {
    store.apply({ kind: "folders", projectId, folders: [...next] });
    rpc.call("folders", { projectId, folders: [...next] }).catch(reload);
  };
  const change = (id: string, part: Partial<Folder>) => writeFolders(folders.map((folder) => (folder.id === id ? { ...folder, ...part } : folder)));
  const add = () => {
    const name = adding.trim().slice(0, MAX_FOLDER_NAME);
    if (!name || folders.length >= MAX_FOLDERS) return;
    writeFolders([...folders, { id: newFolderId(), name, icon: "folder", titled: true }]);
    setAdding("");
  };
  const filedCount = (id: string) => Object.values(saved.filed ?? {}).filter((folder) => folder === id).length;
  const folderOf = (section: Section) => (isBuiltinSection(section) ? undefined : folders.find((folder) => folder.id === section));

  return (
    <div className="threaded-sections-list">
      {config.order.map((section, index) => {
        const folder = folderOf(section);
        const title = isBuiltinSection(section) ? TITLES[section] : (folder?.name ?? "Folder");
        const shown = !config.off.includes(section);
        const foldable = !isBuiltinSection(section) || section === "settled";
        const open = folder !== undefined && editing === folder.id;
        return (
          <div key={section} className="threaded-sections-item" data-folder={folder ? "" : undefined} data-off={shown || !foldable ? undefined : ""}>
            <div className="threaded-sections-main">
              {folder ? (
                <button type="button" className="threaded-sections-icon" data-edit="" aria-label={`${title}: icon and name options`} aria-expanded={open} data-threaded-tip="Icon and name options" onClick={() => setEditing(open ? null : folder.id)}>
                  <FolderGlyph icon={folder.icon} />
                </button>
              ) : (
                <span className="threaded-sections-icon">
                  <Glyph path={PATHS[section as BuiltinSection]} />
                </span>
              )}
              {folder ? <FolderName folder={folder} rename={(name) => change(folder.id, { name })} /> : <b className="threaded-sections-name">{title}</b>}
              <Pair
                name={foldable ? `${title}: Shown or Hidden` : `${title}: grouped or ungrouped`}
                first={foldable ? "Shown" : "Grouped"}
                second={foldable ? "Hidden" : "Ungrouped"}
                on={shown}
                pick={(on) => writeConfig(withSection(config, "off", section, !on))}
              />
              {foldable ? (
                <button
                  type="button"
                  className="threaded-sections-fold"
                  aria-pressed={config.folded.includes(section)}
                  disabled={!shown}
                  data-threaded-tip={config.folded.includes(section) ? "Starts folded: click to start open" : "Starts open: click to start folded"}
                  aria-label={`${title} starts folded`}
                  onClick={() => writeConfig(withSection(config, "folded", section, !config.folded.includes(section)))}
                >
                  <span className="threaded-acc-chevron" aria-hidden />
                </button>
              ) : (
                <span className="threaded-sections-fold" aria-hidden />
              )}
              <span className="threaded-order">
                <button type="button" aria-label={`Move ${title} up`} disabled={index === 0} onClick={() => writeConfig({ ...config, order: moveSection(config.order, index, -1) })}>
                  ↑
                </button>
                <button type="button" aria-label={`Move ${title} down`} disabled={index === config.order.length - 1} onClick={() => writeConfig({ ...config, order: moveSection(config.order, index, 1) })}>
                  ↓
                </button>
              </span>
              {folder ? (
                <button type="button" className="threaded-folder-remove" aria-label={`Delete ${title}`} data-threaded-tip="Delete folder" onClick={() => setRemoving(removing === folder.id ? null : folder.id)}>
                  ✕
                </button>
              ) : (
                <span className="threaded-folder-remove" aria-hidden />
              )}
            </div>
            {open && folder ? (
              <div className="threaded-sections-edit">
                <div className="threaded-folder-icons" role="radiogroup" aria-label={`${title}'s icon`}>
                  {FOLDER_ICON_KEYS.map((icon) => (
                    <button key={icon} type="button" role="radio" aria-checked={folder.icon === icon} aria-label={FOLDER_ICON_NAMES[icon as FolderIcon]} data-threaded-tip={FOLDER_ICON_NAMES[icon as FolderIcon]} onClick={() => change(folder.id, { icon })}>
                      <FolderGlyph icon={icon} />
                    </button>
                  ))}
                </div>
                <div className="threaded-folder-more">
                  <span>Name when Section Names is off</span>
                  <Pair name={`${title}: name always shows or follows Section Names`} first="Always" second="Follow" on={folder.titled} pick={(titled) => change(folder.id, { titled })} />
                </div>
              </div>
            ) : null}
            {folder && removing === folder.id ? (
              <div className="threaded-folder-confirm" role="alert">
                <span>{filedCount(folder.id) ? filedCount(folder.id) === 1 ? "Its thread goes back to Active." : `Its ${filedCount(folder.id)} threads go back to Active.` : "It holds no threads."}</span>
                <button type="button" className="threaded-reset" data-danger="" onClick={() => writeFolders(folders.filter((item) => item.id !== folder.id))}>
                  Delete
                </button>
                <button type="button" className="threaded-reset" onClick={() => setRemoving(null)}>
                  Keep
                </button>
              </div>
            ) : null}
          </div>
        );
      })}
      <form
        className="threaded-folder-add"
        onSubmit={(event) => {
          event.preventDefault();
          add();
        }}
      >
        <span className="threaded-sections-icon" aria-hidden>
          <FolderGlyph icon="folder" />
        </span>
        <input aria-label="New folder name" placeholder={folders.length >= MAX_FOLDERS ? "No room for more folders" : "New folder"} maxLength={MAX_FOLDER_NAME} value={adding} disabled={folders.length >= MAX_FOLDERS} onChange={(event) => setAdding(event.target.value)} />
        <button type="submit" className="threaded-reset" disabled={!adding.trim() || folders.length >= MAX_FOLDERS}>
          Add Folder
        </button>
      </form>
      <div className="threaded-sections-source">
        <span>{own ? "This project has its own order and switches." : "Follows the Project Sections defaults until you change something here."}</span>
        {own ? (
          <button type="button" className="threaded-reset" onClick={() => writeConfig(null)}>
            Use Defaults
          </button>
        ) : null}
      </div>
    </div>
  );
}

/** The name as a field: saved on Enter or when it loses focus, put back on Escape or when emptied. */
function FolderName({ folder, rename }: { folder: Folder; rename: (name: string) => void }) {
  const [text, setText] = useState(folder.name);
  const [was, setWas] = useState(folder.name);
  if (was !== folder.name) {
    setWas(folder.name);
    setText(folder.name);
  }
  const save = () => {
    const name = text.trim().slice(0, MAX_FOLDER_NAME);
    if (name && name !== folder.name) rename(name);
    else setText(folder.name);
  };
  return (
    <input
      className="threaded-folder-name"
      aria-label={`Name of folder ${folder.name}`}
      value={text}
      maxLength={MAX_FOLDER_NAME}
      onChange={(event) => setText(event.target.value)}
      onBlur={save}
      onKeyDown={(event) => {
        if (event.key === "Enter") event.currentTarget.blur();
        if (event.key === "Escape") {
          event.preventDefault();
          event.stopPropagation();
          setText(folder.name);
        }
      }}
    />
  );
}

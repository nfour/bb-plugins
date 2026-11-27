// The controls for one set of sections, in the settings panel: the defaults, and a project's own.
import { moveSection } from "./projectStats";
import { isBuiltinSection, withFolders, withSection, type BuiltinSection, type Folder, type Section, type SectionConfig } from "./shared";

const TITLES: Record<BuiltinSection, string> = { pinned: "Pinned", active: "Active", settled: "Settled" };

export function Pair({ name, first, second, on, dim, pick }: { name: string; first: string; second: string; on: boolean; dim?: boolean; pick: (on: boolean) => void }) {
  return (
    <span className="threaded-segment threaded-section-state" role="radiogroup" aria-label={name}>
      {[first, second].map((word, index) => (
        <button key={word} type="button" role="radio" aria-checked={on === (index === 0)} disabled={dim} onClick={() => on !== (index === 0) && pick(index === 0)}>
          {word}
        </button>
      ))}
    </span>
  );
}

export function SectionRows({ config: own, write, folders }: { config: SectionConfig; write: (value: SectionConfig) => void; folders?: readonly Folder[] }) {
  // A project's folders sit among its sections, new ones after Active.
  const config = withFolders(own, folders);
  const move = (index: number, by: -1 | 1) => write({ ...config, order: moveSection(config.order, index, by) });
  return (
    <div className="threaded-section-rows">
      <div className="threaded-section-grid">
        {config.order.map((section, index) => {
          const title = isBuiltinSection(section) ? TITLES[section] : (folders?.find((folder) => folder.id === section)?.name ?? "Folder");
          const shown = !config.off.includes(section);
          const setOff = (on: boolean) => write(withSection(config, "off", section, !on));
          return (
            <div key={section} className="threaded-section-line">
              <b>{title}</b>
              {!isBuiltinSection(section) || section === "settled" ? (
                <>
                  <Pair name={`${title}: Shown or Hidden`} first="Shown" second="Hidden" on={shown} pick={setOff} />
                  <Pair name={`${title} starts folded or expanded`} first="Folded" second="Expanded" on={config.folded.includes(section)} dim={!shown} pick={(on) => write(withSection(config, "folded", section, on))} />
                </>
              ) : (
                <>
                  <Pair name={`${title} grouped or ungrouped`} first="Grouped" second="Ungrouped" on={shown} pick={setOff} />
                  <span />
                </>
              )}
              <span className="threaded-order">
                <button type="button" aria-label={`Move ${title} up`} disabled={index === 0} onClick={() => move(index, -1)}>
                  ↑
                </button>
                <button type="button" aria-label={`Move ${title} down`} disabled={index === config.order.length - 1} onClick={() => move(index, 1)}>
                  ↓
                </button>
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

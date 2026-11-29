// What each settings group draws: the page-specific controls, picked by group id in GroupBody.
import { DEMO_MS, getDemoUntil, startDemo, stopDemo, subscribeDemo } from "./demo";
import { CARD_ACTIONS, CARD_ROWS, moveCardItem, readCardOff, readCardOrder, withCardOff, type CardAction, type CardRow } from "./cardLayout";
import { Spinner } from "./Spinner";
import { ATTENTION_KINDS, type AttentionKind } from "./store";
import { useContext, useEffect, useState, useSyncExternalStore } from "react";
import { useRpc, useSettings } from "@get-bb/plugin-sdk/app";
import type { ImportPreview, rpcContract } from "../server";
import { type GroupId } from "./panelLayout";
import { FADE_STOPS, fadeStopLabel, SETTINGS, TEXT_TARGETS, readBoolean, readChoice, readText, type TextTarget, type BooleanKey, type ChoiceKey, type NumberKey } from "./shared";
import { ProjectsShown, SectionsTab } from "./ProjectsEditor";
import { FontName, InPart, OrderList, Segment, Shown, Slider, TextColor, Toggle, labelOf, noteSaveFailure } from "./panelControls";

function SearchControls() {
  const { values } = useSettings();
  const off = !readBoolean(values, "searchBox");
  return (
    <>
      <Toggle name="searchBox" />
      <Segment name="searchPlace" dim={off && !readBoolean(values, "noticesBox")} />
    </>
  );
}

function NoticeControls() {
  const { values } = useSettings();
  const off = !readBoolean(values, "noticesBox");
  return (
    <>
      <Toggle name="noticesBox" />
      <Toggle name="noticesTwoRows" indent dim={off} />
      <Slider name="noticesRows" indent dim={off} />
      <TextColor name="noticesColor" target="notices" indent dim={off} />
      <Slider name="noticesTipWidth" indent dim={off} />
    </>
  );
}

const ACTION_NAMES: Record<CardAction, string> = { float: "Float", pin: "Pin", super: "Super Pin", settle: "Settle", folder: "Send to Folder", rename: "Rename", split: "Split", more: "More" };
const ROW_NAMES: Record<CardRow, string> = { actions: "Actions", title: "Title", times: "Activity", location: "Location", messages: "Messages", composer: "Composer", ports: "Ports" };
/** The switch behind each row of the card; the title is always there. */
const ROW_SWITCH: Record<CardRow, BooleanKey | null> = { actions: "hoverActions", title: null, times: "hoverTimes", location: "hoverLocation", messages: "hoverReply", composer: "hoverComposer", ports: "hoverPorts" };

const PEEK_NAMES: Record<AttentionKind, string> = { asking: "Needs you", working: "Working", failed: "Failed", tasks: "Tasks", unread: "Unread and Finished" };

function PeekControls() {
  const rpc = useRpc<typeof rpcContract>();
  const { values } = useSettings();
  const off = readCardOff(readText(values, "peekStatusesOff"), ATTENTION_KINDS);
  const projectOff = readCardOff(readText(values, "peekProjectStatusesOff"), ATTENTION_KINDS);
  return (
    <>
      <Toggle name="peekChildren" />
      <OrderList
        name="peekStatusesOff"
        items={ATTENTION_KINDS}
        names={PEEK_NAMES}
        dim={!readBoolean(values, "peekChildren")}
        isOn={(kind: AttentionKind) => !off.has(kind)}
        setOn={(kind: AttentionKind, on) => void rpc.call("set_text", { key: "peekStatusesOff", value: withCardOff(off, kind, !on) }).catch(noteSaveFailure)}
      />
      <Toggle name="peekProjects" indent dim={!readBoolean(values, "peekChildren")} />
      <OrderList
        name="peekProjectStatusesOff"
        items={ATTENTION_KINDS}
        names={PEEK_NAMES}
        dim={!readBoolean(values, "peekChildren") || !readBoolean(values, "peekProjects")}
        isOn={(kind: AttentionKind) => !projectOff.has(kind)}
        setOn={(kind: AttentionKind, on) => void rpc.call("set_text", { key: "peekProjectStatusesOff", value: withCardOff(projectOff, kind, !on) }).catch(noteSaveFailure)}
      />
    </>
  );
}

function ActionControls() {
  const rpc = useRpc<typeof rpcContract>();
  const { values } = useSettings();
  const off = !readBoolean(values, "hoverCard") || !readBoolean(values, "hoverActions");
  const order = readCardOrder(readText(values, "hoverActionOrder"), CARD_ACTIONS);
  const left = readCardOff(readText(values, "hoverActionsOff"), CARD_ACTIONS);
  return (
    <>
      <Toggle name="hoverActions" dim={!readBoolean(values, "hoverCard")} />
      <Toggle name="hoverActionLabels" indent dim={off} />
      <Toggle name="hoverActionsInBar" indent dim={off} />
      <OrderList
        name="hoverActionOrder"
        items={order}
        names={ACTION_NAMES}
        dim={off}
        isOn={(action: CardAction) => !left.has(action)}
        setOn={(action: CardAction, on) => void rpc.call("set_text", { key: "hoverActionsOff", value: withCardOff(left, action, !on) }).catch(noteSaveFailure)}
        move={(index, by) => void rpc.call("set_text", { key: "hoverActionOrder", value: moveCardItem(order, index, by).join(",") }).catch(noteSaveFailure)}
      />
    </>
  );
}

function OpeningControls() {
  const { values } = useSettings();
  const off = !readBoolean(values, "hoverCard");
  return (
    <>
      <Toggle name="hoverCard" />
      <Toggle name="hoverProjects" indent dim={off} />
      <Toggle name="hoverChildCards" indent dim={off} />
      <Toggle name="hoverAbovePins" indent dim={off} />
      <Slider name="hoverDelay" indent dim={off} />
      <Slider name="hoverWidth" indent dim={off} />
    </>
  );
}

function CardContent() {
  const { values } = useSettings();
  const rpc = useRpc<typeof rpcContract>();
  const off = !readBoolean(values, "hoverCard");
  const order = readCardOrder(readText(values, "hoverSectionOrder"), CARD_ROWS);
  return (
    <>
      <OrderList
        name="hoverSectionOrder"
        items={order}
        names={ROW_NAMES}
        dim={off}
        canSwitch={(row: CardRow) => ROW_SWITCH[row] !== null}
        isOn={(row: CardRow) => {
          const key = ROW_SWITCH[row];
          return key === null || readBoolean(values, key);
        }}
        setOn={(row: CardRow, on) => {
          const key = ROW_SWITCH[row];
          if (key) void rpc.call("set_setting", { key, value: on }).catch(noteSaveFailure);
        }}
        move={(index, by) => void rpc.call("set_text", { key: "hoverSectionOrder", value: moveCardItem(order, index, by).join(",") }).catch(noteSaveFailure)}
      />
      <Toggle name="hoverChanges" dim={off} />
      <Toggle name="hoverFamily" dim={off} />
      <Toggle name="hoverListProject" indent dim={off || !readBoolean(values, "hoverFamily")} />
      <Toggle name="hoverListThread" indent dim={off || !readBoolean(values, "hoverFamily")} />
      <Slider name="hoverListView" indent dim={off || !readBoolean(values, "hoverFamily")} />
    </>
  );
}

function TimelineControls() {
  const { values } = useSettings();
  const card = readBoolean(values, "hoverCard");
  const off = !card || !readBoolean(values, "hoverReply");
  return (
    <>
      <Toggle name="hoverReply" dim={!card} />
      <Slider name="hoverMessages" indent dim={off} />
      <Segment name="hoverMessagesUnit" indent dim={off} />
      <Slider key={readChoice(values, "hoverMessagesUnit")} name={readChoice(values, "hoverMessagesUnit") === "pixels" ? "hoverMessagesHeight" : "hoverMessagesView"} indent dim={off} />
      <Slider name="hoverMessageLines" indent dim={off} />
      <Toggle name="hoverMessageTip" indent dim={off} />
    </>
  );
}

function KeptControls() {
  const { values } = useSettings();
  const off = !readBoolean(values, "hoverCard");
  return (
    <>
      <Toggle name="hoverComposer" dim={off} />
      <Slider name="hoverComposerRows" indent dim={off || !readBoolean(values, "hoverComposer")} />
    </>
  );
}

const CAP_KEYS = {
  sections: { on: "capSections", unit: "capUnit", view: "capView", pixels: "capPixels" },
  children: { on: "capChildren", unit: "capChildUnit", view: "capChildView", pixels: "capChildPixels" },
} as const;

/** Shows every thread outside Settled as working for a few seconds, to judge the animations on the whole list. */
function DemoButton() {
  const until = useSyncExternalStore(subscribeDemo, getDemoUntil);
  return (
    <div className="threaded-opt">
      <div className="threaded-opt-text">
        <b>Try them out</b>
        <span>Every thread outside Settled shows as working. Nothing is saved.</span>
      </div>
      <button type="button" className="threaded-reset" onClick={() => (until ? stopDemo() : startDemo())}>
        {until ? "Stop" : `Animate all for ${DEMO_MS / 1000}s`}
      </button>
    </div>
  );
}

const SPEED_STOPS = [25, 50, 75, 100, 125, 150, 200, 250, 300] as const;

/** The phasing animation's own controls, nested under its switch. */
function PhaseControls() {
  const { values } = useSettings();
  const off = !readBoolean(values, "phaseLines");
  return (
    <>
      <Segment name="phaseVariant" indent dim={off} />
      <Segment name="phaseStyle" indent dim={off} />
      <Slider name="phaseSpeed" stops={SPEED_STOPS} label={(value) => `${value}%`} indent dim={off} />
      <Slider name="phaseStrength" indent dim={off} />
      <Slider name="phaseFade" indent dim={off} />
      <Toggle name="phaseGlow" indent dim={off} />
      <Slider name="phaseGlowSize" indent dim={off || !readBoolean(values, "phaseGlow")} />
    </>
  );
}

/** Each spinner drawn live, so the choice is made by looking at them. */
function SpinnerPick() {
  const rpc = useRpc<typeof rpcContract>();
  const { values } = useSettings();
  const value = readChoice(values, "spinner");
  const { label, options, experimental_optionLabels: labels } = SETTINGS.spinner;
  if (!useContext(Shown)("spinner")) return null;
  return (
    <div className="threaded-opt" data-stack="">
      {labelOf("spinner")}
      <div className="threaded-spinner-picks" role="radiogroup" aria-label={label}>
        {options.map((option) => (
          <button key={option} type="button" role="radio" aria-checked={option === value} className="threaded-spinner-pick" onClick={() => void rpc.call("set_choice", { key: "spinner", value: option }).catch(noteSaveFailure)}>
            <span className="threaded-spinner-sample"><Spinner look={option} /></span>
            {(labels as Record<string, string>)[option]}
          </button>
        ))}
      </div>
    </div>
  );
}

/** The fade's switch with its colour and duration nested under it. */
function FadeControls() {
  const { values } = useSettings();
  const off = !readBoolean(values, "activityFade");
  return (
    <>
      <Toggle name="activityFade" />
      <TextColor name="fadeColor" target="fade" indent dim={off} />
      <Slider name="fadeHours" stops={FADE_STOPS} label={fadeStopLabel} indent dim={off} />
    </>
  );
}

function TextControls({ target }: { target: TextTarget }) {
  const { values } = useSettings();
  const keys = TEXT_TARGETS[target];
  return (
    <>
      <TextColor name={keys.color} target={target} />
      <Segment name={keys.font} />
      {readChoice(values, keys.font) === "custom" ? <FontName name={keys.fontName} /> : null}
      <Slider name={keys.size} />
      <Segment name={keys.weight} />
      <Segment name={keys.letters} />
      <Toggle name={keys.slant} />
    </>
  );
}


function CapControls({ on, unit, view, pixels }: { on: BooleanKey; unit: ChoiceKey; view: NumberKey; pixels: NumberKey }) {
  const { values } = useSettings();
  const off = !readBoolean(values, on);
  return (
    <>
      <Toggle name={on} />
      <Segment name={unit} indent dim={off} />
      <Slider key={readChoice(values, unit)} name={readChoice(values, unit) === "pixels" ? pixels : view} indent dim={off} />
    </>
  );
}

/** The working line's strength, under its switch. */
function LiveLineSlider() {
  const { values } = useSettings();
  return <Slider name="projectRuleLiveAlpha" indent dim={!readBoolean(values, "projectRuleLive")} />;
}

function StickToggle() {
  const { values } = useSettings();
  return <Toggle name="stickWorking" dim={!readBoolean(values, "capSections") && !readBoolean(values, "capChildren")} />;
}

function SuperControls() {
  const { values } = useSettings();
  const off = !readBoolean(values, "superPinsOn");
  return (
    <>
      <Toggle name="superPinsOn" />
      <Toggle name="superTitle" indent dim={off} />
      <Toggle name="superStubs" indent dim={off} />
    </>
  );
}

function NeedsTitleToggle() {
  const { values } = useSettings();
  return <Toggle name="needsTitle" indent dim={!readBoolean(values, "needsYou")} />;
}

function FinishedAwayToggle() {
  const { values } = useSettings();
  return <Toggle name="finishedAway" indent dim={!readBoolean(values, "finishedUnread")} />;
}

export function GroupBody({ id }: { id: GroupId }) {
  switch (id) {
    case "drag":
      return (
        <>
          <Toggle name="dragNest" />
          <Toggle name="dragChildren" />
          <Toggle name="dragUnnest" />
          <Toggle name="dragOrder" />
          <Toggle name="dragSections" />
          <Toggle name="dragSuper" />
          <Toggle name="dragProjects" />
        </>
      );
    case "general":
      return (
        <>
          <Toggle name="groupDivider" />
          <Toggle name="showMenu" />
        </>
      );
    case "search":
      return <SearchControls />;
    case "notifications":
      return <NoticeControls />;
    case "fade":
      return <FadeControls />;
    case "motion":
      return (
        <>
          <SpinnerPick />
          <Toggle name="foldMotion" />
          <InPart part="layout"><DemoButton /></InPart>
        </>
      );
    case "phasing":
      return (
        <>
          <Toggle name="phaseLines" />
          <PhaseControls />
          <InPart part="layout"><DemoButton /></InPart>
        </>
      );
    case "needs":
      return (
        <>
          <Toggle name="needsYou" />
          <NeedsTitleToggle />
        </>
      );
    case "super":
      return (
        <SuperControls />
      );
    case "title":
      return (
        <>
          <Toggle name="projectIcons" />
          <Toggle name="showCounts" />
          <Slider name="projectRuleAlpha" />
          <Toggle name="projectRuleLive" />
          <LiveLineSlider />
          <TextControls target="project" />
        </>
      );
    case "sections":
      return (
        <>
          <InPart part="layout"><SectionsTab /></InPart>
          <Segment name="activeSort" />
          <Toggle name="sectionNames" />
          <CapControls {...CAP_KEYS.sections} />
        </>
      );
    case "sectionText":
      return <TextControls target="section" />;
    case "projects":
      return <InPart part="behavior"><ProjectsShown /></InPart>;
    case "rows":
      return (
        <>
          <Segment name="density" />
          <Slider name="rowHeight" />
          <Slider name="indent" />
          <Toggle name="rowButtons" />
          <Toggle name="finishedUnread" />
          <FinishedAwayToggle />
          <Toggle name="showPorts" />
          <StickToggle />
        </>
      );
    case "highlights":
      return (
        <>
          <TextColor name="rowActiveColor" target="row-active" />
          <Slider name="rowActiveAlpha" />
          <TextColor name="rowHoverColor" target="row-hover" />
          <Slider name="rowHoverAlpha" />
        </>
      );
    case "children":
      return (
        <>
          <Toggle name="guideLines" />
          <PeekControls />
          <Toggle name="pinnedChildren" />
          <Toggle name="expandOnChild" />
          <Toggle name="countNested" />
          <CapControls {...CAP_KEYS.children} />
        </>
      );
    case "text":
      return <TextControls target="thread" />;
    case "opening":
      return <OpeningControls />;
    case "actions":
      return <ActionControls />;
    case "content":
      return <CardContent />;
    case "timeline":
      return <TimelineControls />;
    case "kept":
      return <KeptControls />;
    case "settling":
      return (
        <>
          <Toggle name="cleanOnSettle" />
          <Toggle name="autoSettleMerged" />
          <Toggle name="autoSettleQuiet" />
          <QuietDays />
        </>
      );
    case "collapsing":
      return (
        <>
          <Toggle name="autoCollapse" />
          <CollapseAfter />
        </>
      );
    case "data":
      return (
        <>
          <InPart part="behavior">
            <ImportRow />
            <ResetAll />
          </InPart>
        </>
      );
  }
}

/** BB Sidebar's settled threads and order, brought over once when the reader presses the button. */
function ImportRow() {
  const rpc = useRpc<typeof rpcContract>();
  const [preview, setPreview] = useState<ImportPreview | null>(null);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let live = true;
    rpc.call("import_preview", {}).then(
      (next) => {
        if (live) setPreview(next);
      },
      () => {
        if (live) setFailed(true);
      },
    );
    return () => {
      live = false;
    };
  }, [rpc]);
  if (failed || !preview?.available) return null;
  const { done, settled, ordered, skipped } = preview;
  const text = done ? "Already imported" : `${settled} settled, ${ordered} in manual order${skipped ? `, ${skipped} no longer here` : ""}`;
  return (
    <div className="threaded-opt">
      <div className="threaded-opt-text">
        <b>Import from BB Sidebar</b>
        <span>{text}. Read once; BB Sidebar is not changed</span>
      </div>
      <button
        type="button"
        className="threaded-reset"
        disabled={busy || done || settled + ordered === 0}
        onClick={() => {
          setBusy(true);
          rpc.call("import_apply", {}).then(setPreview, () => setFailed(true)).finally(() => setBusy(false));
        }}
      >
        Import
      </button>
    </div>
  );
}

function CollapseAfter() {
  const { values } = useSettings();
  return <Slider name="autoCollapseHours" stops={FADE_STOPS} label={fadeStopLabel} indent dim={!readBoolean(values, "autoCollapse")} />;
}

function QuietDays() {
  const { values } = useSettings();
  return <Slider name="autoSettleDays" indent dim={!readBoolean(values, "autoSettleQuiet")} />;
}

/** Asks once more, since it undoes every choice in this panel. */
function ResetAll() {
  const rpc = useRpc<typeof rpcContract>();
  const [asking, setAsking] = useState(false);
  return (
    <div className="threaded-opt">
      <div className="threaded-opt-text">
        <b>All settings</b>
        <span>Back to the defaults. Pins, Settled, order and project colours are kept</span>
      </div>
      {asking ? (
        <span className="threaded-reset-ask">
          <button type="button" className="threaded-reset" onClick={() => setAsking(false)}>Cancel</button>
          <button
            type="button"
            className="threaded-reset"
            data-danger=""
            onClick={() => {
              setAsking(false);
              void rpc.call("reset", {}).catch(noteSaveFailure);
            }}
          >
            Reset All
          </button>
        </span>
      ) : (
        <button type="button" className="threaded-reset" onClick={() => setAsking(true)}>Reset</button>
      )}
    </div>
  );
}

'use client';

import { BCFActor, BCFPlayerActor, BlertChartFormat } from '@blert/bcf';
import Image from 'next/image';
import { Fragment, useEffect, useId, useMemo, useRef, useState } from 'react';

import Button from '@/components/button';
import Dropdown, { DROPDOWN_FIELD } from '@/components/dropdown';
import Item from '@/components/item';
import { GLOBAL_TOOLTIP_ID } from '@/components/tooltip';
import { clamp } from '@/utils/math';

import { placeOf, swallowNextClick } from './action-drag';
import { DRAG_THRESHOLD_PX } from './constants';
import { DismissButton } from './dismiss-button';
import { useEditorControls } from './editor-controls';
import { partyFull } from './editor-state';
import { NpcTemplateTarget, npcTemplateIntents } from './input';
import { NpcTemplate, TEMPLATES, npcTemplate } from './npcs';
import { DEFAULT_PLAYER_SETTINGS, SpecSettings } from './spec-energy';

import styles from './rows-panel.module.scss';

const LIGHTBEARER_ID = 25975;
const MAX_PREACH_START_TICK = 200;

type Box = { top: number; bottom: number };

/**
 * Represents a row dragged `dy` pixels from where it was pressed,
 * held over row `target`.
 */
type RowDrag = { boxes: Box[]; dy: number; source: number; target: number };

type RowsPanelProps = {
  bcf: BlertChartFormat;
  focusedActorId: string | null;
  npcTemplateForm: {
    at: number;
    template: NpcTemplate;
    target: NpcTemplateTarget;
  } | null;
  onAddPlayer: () => void;
  onApplyNpcTemplate: (
    template: NpcTemplate,
    target: NpcTemplateTarget,
    params: Record<string, number>,
  ) => void;
  onCloseNpcTemplateForm: () => void;
  onDuplicateActor: (actor: BCFActor) => void;
  onFocusActor: (actorId: string) => void;
  onMoveRow: (actorId: string, rows: number) => void;
  onRemoveActor: (actorId: string) => void;
  onRenameActor: (actorId: string, name: string) => void;
  onRenamingChange: (actorId: string | null) => void;
  renamingActorId: string | null;
  specSettings: SpecSettings;
  specSettingsOpen: boolean;
};

export function RowsPanel({
  bcf,
  focusedActorId,
  npcTemplateForm,
  onAddPlayer,
  onApplyNpcTemplate,
  onCloseNpcTemplateForm,
  onDuplicateActor,
  onFocusActor,
  onMoveRow,
  onRemoveActor,
  onRenameActor,
  onRenamingChange,
  renamingActorId,
  specSettings,
  specSettingsOpen,
}: RowsPanelProps) {
  const controls = useEditorControls();
  const [drag, setDrag] = useState<RowDrag | null>(null);
  const [committed, setCommitted] = useState(false);
  const [npcMenuOpen, setNpcMenuOpen] = useState(false);
  const npcButtonId = useId();
  const rowRefs = useRef(new Map<string, HTMLLIElement>());

  useEffect(() => {
    if (!npcMenuOpen) {
      return;
    }
    controls.enableShortcuts(false);
    return () => controls.enableShortcuts(true);
  }, [controls, npcMenuOpen]);

  const actionCounts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const tick of bcf.timeline.ticks) {
      for (const cell of tick.cells) {
        const count = counts.get(cell.actorId) ?? 0;
        counts.set(cell.actorId, count + (cell.actions?.length ?? 0));
      }
    }
    return counts;
  }, [bcf]);

  const rows = (bcf.config.rowOrder ?? []).flatMap((actorId) => {
    const actor = bcf.timeline.actors.find((a) => a.id === actorId);
    return actor === undefined ? [] : [actor];
  });
  const removable = bcf.timeline.actors.length > 1;
  const full = partyFull(bcf);

  const press = (e: React.PointerEvent, source: number) => {
    // Drags assume all rows are the same height, which isn't true while a
    // reset form is open.
    if (
      e.button !== 0 ||
      e.ctrlKey ||
      npcTemplateForm?.target.type === 'existing'
    ) {
      return;
    }

    const { pointerId, clientY: startY } = e;
    const order = rows.map((actor) => actor.id);
    const boxes = order.map((actorId) => {
      const row = rowRefs.current.get(actorId)!;
      return { top: row.offsetTop, bottom: row.offsetTop + row.offsetHeight };
    });
    let dragging = false;
    let cancelled = false;
    let target = source;

    function onMove(e: PointerEvent) {
      if (e.pointerId !== pointerId || cancelled) {
        return;
      }

      if (!dragging) {
        if (Math.abs(e.clientY - startY) < DRAG_THRESHOLD_PX) {
          return;
        }
        dragging = true;
        setCommitted(false);
      }

      const dy = clamp(
        e.clientY - startY,
        boxes[0].top - boxes[source].top,
        boxes[boxes.length - 1].top - boxes[source].top,
      );
      const center = (boxes[source].top + boxes[source].bottom) / 2 + dy;
      const place = boxes.findIndex((box) => center < box.bottom);
      target = place === -1 ? boxes.length - 1 : place;
      setDrag({ boxes, dy, source, target });
    }

    function onUp(e: PointerEvent) {
      if (e.pointerId !== pointerId) {
        return;
      }
      if (dragging) {
        swallowNextClick();
        if (!cancelled && target !== source) {
          setCommitted(true);
          onMoveRow(order[source], target - source);
        }
      }
      end();
    }

    function onKeyDown(e: KeyboardEvent) {
      if (e.key !== 'Escape' || !dragging || cancelled) {
        return;
      }
      e.stopPropagation();
      cancelled = true;
      setDrag(null);
    }

    function end() {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', end);
      window.removeEventListener('keydown', onKeyDown, true);
      setDrag(null);
    }

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', end);
    window.addEventListener('keydown', onKeyDown, true);
  };

  let paramsForm: React.ReactNode = null;
  if (npcTemplateForm !== null) {
    const template = npcTemplateForm.template;
    const target = npcTemplateForm.target;
    let heading = `Add ${template.label}`;
    let submitLabel = 'Add';
    if (target.type === 'existing') {
      const actor = bcf.timeline.actors.find((a) => a.id === target.actorId);
      const resetting =
        actor?.type === 'npc' && npcTemplate(actor.npcId) === template;
      heading = resetting
        ? 'Reset attack cycle'
        : `Change to ${template.label}`;
      submitLabel = resetting ? 'Reset' : 'Change';
    }
    paramsForm = (
      <ParamsForm
        heading={heading}
        key={npcTemplateForm.at}
        onCancel={onCloseNpcTemplateForm}
        onSubmit={(params) => onApplyNpcTemplate(template, target, params)}
        params={template.params}
        submitLabel={submitLabel}
      />
    );
  }

  return (
    <div className={styles.panel}>
      <div className={styles.content}>
        <ul
          className={
            committed ? `${styles.rows} ${styles.committed}` : styles.rows
          }
        >
          {rows.map((actor, index) => {
            const count = actionCounts.get(actor.id) ?? 0;
            let className = styles.row;
            if (actor.id === focusedActorId) {
              className += ` ${styles.focused}`;
            }

            let style: React.CSSProperties | undefined;
            if (drag !== null) {
              const { boxes, dy, source, target } = drag;
              const y =
                index === source
                  ? dy
                  : boxes[placeOf(index, source, target)].top -
                    boxes[index].top;
              style = { transform: `translateY(${y}px)` };
              if (index === source) {
                className += ` ${styles.held}`;
              }
            }

            const swatch = (
              <span
                className={
                  actor.type === 'npc'
                    ? `${styles.swatch} ${styles.npc}`
                    : styles.swatch
                }
              />
            );

            return (
              <Fragment key={actor.id}>
                <li
                  className={className}
                  onContextMenu={(e) => {
                    onFocusActor(actor.id);
                    controls.openMenu({ type: 'row', actorId: actor.id }, e);
                  }}
                  ref={(row) => {
                    if (row !== null) {
                      rowRefs.current.set(actor.id, row);
                    }
                  }}
                  style={style}
                >
                  {actor.id === renamingActorId ? (
                    <div className={styles.editing}>
                      {swatch}
                      <NameInput
                        name={actor.name}
                        onCancel={() => onRenamingChange(null)}
                        onCommit={(name) => onRenameActor(actor.id, name)}
                      />
                    </div>
                  ) : (
                    <>
                      <button
                        className={styles.select}
                        onClick={() => onFocusActor(actor.id)}
                        onDoubleClick={() => onRenamingChange(actor.id)}
                        onMouseDown={(e) => e.preventDefault()}
                        onPointerDown={(e) => press(e, index)}
                        type="button"
                      >
                        <i
                          className={`fa-solid fa-grip-vertical ${styles.grip}`}
                        />
                        {swatch}
                        <span className={styles.name}>{actor.name}</span>
                        <span className={styles.meta}>
                          {count} {count === 1 ? 'action' : 'actions'}
                        </span>
                      </button>
                      <div className={styles.actions}>
                        <IconButton
                          icon="fa-pen"
                          label="Rename"
                          onClick={() => onRenamingChange(actor.id)}
                          tooltip="Rename (F2)"
                        />
                        <IconButton
                          disabled={actor.type === 'player' && full}
                          icon="fa-clone"
                          label="Duplicate row"
                          onClick={() => onDuplicateActor(actor)}
                          tooltip="Duplicate row"
                        />
                        <IconButton
                          className={styles.remove}
                          disabled={!removable}
                          icon="fa-trash-can"
                          label="Remove row"
                          onClick={() => onRemoveActor(actor.id)}
                          tooltip="Remove row"
                        />
                      </div>
                    </>
                  )}
                </li>
                {npcTemplateForm?.target.type === 'existing' &&
                  npcTemplateForm.target.actorId === actor.id && (
                    <li className={styles.attached}>{paramsForm}</li>
                  )}
              </Fragment>
            );
          })}
        </ul>
        {npcTemplateForm?.target.type === 'new' ? (
          paramsForm
        ) : (
          <div className={styles.add}>
            <Button disabled={full} onClick={onAddPlayer} simple>
              {full ? (
                'Party full'
              ) : (
                <>
                  <i className="fa-solid fa-plus" />
                  Player
                </>
              )}
            </Button>
            <Dropdown
              items={TEMPLATES.map((template) => ({
                label: template.label,
                customAction: () =>
                  controls.runIntents(
                    npcTemplateIntents(
                      bcf,
                      template,
                      { type: 'new' },
                      Date.now(),
                    ),
                  ),
              }))}
              onClose={() => setNpcMenuOpen(false)}
              open={npcMenuOpen}
              targetId={npcButtonId}
            >
              <Button
                className={DROPDOWN_FIELD}
                id={npcButtonId}
                onClick={() => setNpcMenuOpen(!npcMenuOpen)}
                simple
              >
                <i className="fa-solid fa-plus" />
                NPC
              </Button>
            </Dropdown>
          </div>
        )}
      </div>
      <p className={styles.hint}>
        Drag to reorder · Double-click a name to rename
      </p>
      <PreachPanel
        open={specSettingsOpen}
        players={rows.filter((actor) => actor.type === 'player')}
        specSettings={specSettings}
      />
    </div>
  );
}

type IconButtonProps = {
  className?: string;
  disabled?: boolean;
  icon: string;
  label: string;
  onClick: () => void;
  tooltip: string;
};

function IconButton({
  className,
  disabled,
  icon,
  label,
  onClick,
  tooltip,
}: IconButtonProps) {
  return (
    <button
      aria-label={label}
      className={
        className === undefined
          ? styles.iconButton
          : `${styles.iconButton} ${className}`
      }
      data-tooltip-content={tooltip}
      data-tooltip-id={GLOBAL_TOOLTIP_ID}
      disabled={disabled}
      onClick={onClick}
      onMouseDown={(e) => e.preventDefault()}
      type="button"
    >
      <i className={`fa-solid ${icon}`} />
    </button>
  );
}

type NameInputProps = {
  name: string;
  onCancel: () => void;
  onCommit: (name: string) => void;
};

function NameInput({ name, onCancel, onCommit }: NameInputProps) {
  const [text, setText] = useState(name);
  const cancelled = useRef(false);

  return (
    <input
      aria-label="Row name"
      autoFocus
      className={styles.nameInput}
      onBlur={() => {
        const trimmed = text.trim();
        if (cancelled.current || trimmed === '' || trimmed === name) {
          onCancel();
        } else {
          onCommit(trimmed);
        }
      }}
      onChange={(e) => setText(e.target.value)}
      onFocus={(e) => e.currentTarget.select()}
      onKeyDown={(e) => {
        if (e.key === 'Escape') {
          cancelled.current = true;
          e.currentTarget.blur();
        } else if (e.key === 'Enter') {
          e.currentTarget.blur();
        }
      }}
      type="text"
      value={text}
    />
  );
}

type ParamsFormProps = {
  heading: string;
  onCancel: () => void;
  onSubmit: (params: Record<string, number>) => void;
  params: NpcTemplate['params'];
  submitLabel: string;
};

function ParamsForm({
  heading,
  onCancel,
  onSubmit,
  params,
  submitLabel,
}: ParamsFormProps) {
  const [values, setValues] = useState(() =>
    params.map((param) => String(param.default ?? '')),
  );
  const valid = values.every(
    (value) => value.trim() !== '' && Number.isInteger(Number(value)),
  );

  return (
    <form
      className={styles.form}
      onKeyDown={(e) => {
        if (e.key === 'Escape') {
          onCancel();
        }
      }}
      onSubmit={(e) => {
        e.preventDefault();
        onSubmit(
          Object.fromEntries(
            params.map((param, i) => [param.name, Number(values[i])]),
          ),
        );
      }}
    >
      <div className={styles.formHeader}>
        <span className={styles.formHeading}>{heading}</span>
        <DismissButton label="Cancel" onClick={onCancel} />
      </div>
      {params.map((param, i) => (
        <label className={styles.field} key={param.name}>
          {param.label}
          <input
            autoFocus={i === 0}
            className={styles.numberInput}
            onChange={(e) =>
              setValues(
                values.map((value, j) => (j === i ? e.target.value : value)),
              )
            }
            onFocus={(e) => e.currentTarget.select()}
            type="number"
            value={values[i]}
          />
        </label>
      ))}
      <Button className={styles.submit} disabled={!valid} type="submit">
        {submitLabel}
      </Button>
    </form>
  );
}

type PreachPanelProps = {
  open: boolean;
  players: BCFPlayerActor[];
  specSettings: SpecSettings;
};

function PreachPanel({ open, players, specSettings }: PreachPanelProps) {
  const controls = useEditorControls();
  const { playerOverrides, startOffset } = specSettings;

  const rows = players.map((player) => ({
    player,
    settings: playerOverrides.get(player.id) ?? DEFAULT_PLAYER_SETTINGS,
  }));
  const lightbearers = rows.filter(
    ({ settings }) => settings.lightbearer,
  ).length;
  const preachTicks = rows.flatMap(({ settings }) =>
    settings.preachTick === null ? [] : [settings.preachTick],
  );
  const preaches = preachTicks.length;
  const minStartTick = Math.max(1, ...preachTicks.map((tick) => tick + 1));

  const summary: string[] = [];
  if (lightbearers > 0) {
    summary.push(`${lightbearers} LB`);
  }
  if (preaches > 0) {
    summary.push(`${preaches} preach`);
  }
  if (startOffset > 0) {
    summary.push(`start ${startOffset}`);
  }
  const chevron = open ? 'fa-chevron-down' : 'fa-chevron-up';

  return (
    <section className={styles.preach}>
      <button
        aria-expanded={open}
        className={styles.preachHeader}
        onClick={() =>
          controls.runIntents([{ type: 'set-spec-settings-open', open: !open }])
        }
        onMouseDown={(e) => e.preventDefault()}
        type="button"
      >
        <Image alt="" height={14} src="/images/combat/spec.png" width={14} />
        <span className={styles.preachTitle}>Spec settings</span>
        <span className={styles.meta}>{summary.join(' · ')}</span>
        <i className={`fa-solid ${chevron} ${styles.chevron}`} />
      </button>
      <div
        className={
          open ? `${styles.preachSlide} ${styles.open}` : styles.preachSlide
        }
        inert={!open}
      >
        <div className={styles.preachBody}>
          <label className={styles.field}>
            Start tick
            <TickField
              key={startOffset}
              max={MAX_PREACH_START_TICK}
              min={minStartTick}
              onCommit={(tick) =>
                controls.runIntents([
                  {
                    type: 'set-start-offset',
                    startOffset: tick ?? 0,
                    at: Date.now(),
                  },
                ])
              }
              required={preaches > 0}
              tick={startOffset === 0 ? null : startOffset}
            />
          </label>
          {rows.length === 0 ? (
            <span className={styles.empty}>No players in chart.</span>
          ) : (
            <div className={styles.players}>
              <span className={styles.columnHeader}>Player</span>
              <span className={styles.columnHeader}>Preach</span>
              <span className={styles.columnHeader}>LB</span>
              {rows.map(({ player, settings }) => (
                <Fragment key={player.id}>
                  <span className={styles.name}>{player.name}</span>
                  <TickField
                    disabled={startOffset === 0}
                    key={settings.preachTick}
                    label={`Preach tick for ${player.name}`}
                    max={startOffset - 1}
                    min={0}
                    onCommit={(preachTick) =>
                      controls.runIntents([
                        {
                          type: 'set-player-spec-settings',
                          actorId: player.id,
                          settings: { ...settings, preachTick },
                          at: Date.now(),
                        },
                      ])
                    }
                    tick={settings.preachTick}
                  />
                  <button
                    aria-label={`Lightbearer for ${player.name}`}
                    aria-pressed={settings.lightbearer}
                    className={styles.lightbearer}
                    data-tooltip-content="Lightbearer"
                    data-tooltip-id={GLOBAL_TOOLTIP_ID}
                    onClick={() =>
                      controls.runIntents([
                        {
                          type: 'set-player-spec-settings',
                          actorId: player.id,
                          settings: {
                            ...settings,
                            lightbearer: !settings.lightbearer,
                          },
                          at: Date.now(),
                        },
                      ])
                    }
                    onMouseDown={(e) => e.preventDefault()}
                    type="button"
                  >
                    <Item
                      id={LIGHTBEARER_ID}
                      name="Lightbearer"
                      quantity={1}
                      size={20}
                    />
                    {settings.lightbearer && (
                      <span className={styles.check}>
                        <i className="fa-solid fa-check" />
                      </span>
                    )}
                  </button>
                </Fragment>
              ))}
            </div>
          )}
        </div>
      </div>
    </section>
  );
}

type TickFieldProps = {
  disabled?: boolean;
  label?: string;
  max: number;
  min: number;
  onCommit: (tick: number | null) => void;
  required?: boolean;
  tick: number | null;
};

function TickField({
  disabled,
  label,
  max,
  min,
  onCommit,
  required = false,
  tick,
}: TickFieldProps) {
  const committedText = tick === null ? '' : String(tick);
  const [text, setText] = useState(committedText);

  const commit = () => {
    const typed = text.trim() === '' ? null : Number(text);
    const valid = typed === null ? !required : Number.isInteger(typed);
    const value = typed === null ? null : clamp(typed, min, max);
    if (!valid || value === tick) {
      setText(committedText);
    } else {
      onCommit(value);
    }
  };

  return (
    <input
      aria-label={label}
      className={styles.numberInput}
      disabled={disabled}
      max={max}
      min={min}
      onBlur={commit}
      onChange={(e) => setText(e.target.value)}
      onKeyDown={(e) => {
        if (e.key === 'Enter') {
          e.currentTarget.blur();
        }
      }}
      placeholder="–"
      type="number"
      value={text}
    />
  );
}

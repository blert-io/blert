'use client';

import { BCFAction, BCFResolver } from '@blert/bcf';
import Image from 'next/image';

import { ActionIcon } from './action-icon';
import { actionName } from './action-registry';
import { attackCooldown, ChartWarnings } from './attack-cycle';
import { DismissButton } from './dismiss-button';
import { useEditorControls } from './editor-controls';
import { CellCoord } from './editor-state';

import styles from './cell-bar.module.scss';

type CellBarProps = {
  focus: CellCoord | null;
  onRemoveAction: (index: number) => void;
  resolver: BCFResolver;
  warnings: ChartWarnings;
};

export function CellBar({
  focus,
  onRemoveAction,
  resolver,
  warnings,
}: CellBarProps) {
  const controls = useEditorControls();

  if (focus === null) {
    return (
      <span className={`${styles.cell} ${styles.none}`}>
        <i className="fa-solid fa-crosshairs" />
        No cell selected
      </span>
    );
  }

  const actor = resolver.getActor(focus.actorId)!;
  const actions = resolver.getCell(focus.actorId, focus.tick)?.actions ?? [];

  return (
    <>
      <span className={styles.cell}>
        <i className="fa-solid fa-crosshairs" />
        {actor.name} <span className={styles.tick}>t{focus.tick}</span>
      </span>
      <i className={`fa-solid fa-angle-right ${styles.separator}`} />
      {actions.length === 0 ? (
        <span className={styles.empty}>Empty cell</span>
      ) : (
        actions.map((action, index) => (
          <ActionChip
            action={action}
            key={action.type}
            onContextMenu={(e) =>
              controls.openMenu({ type: 'cell-action', cell: focus, index }, e)
            }
            onRemove={() => onRemoveAction(index)}
          />
        ))
      )}
      {actor.type === 'player' && (
        <PlayerState
          actorId={focus.actorId}
          resolver={resolver}
          tick={focus.tick}
          warnings={warnings}
        />
      )}
    </>
  );
}

type ActionChipProps = {
  action: BCFAction;
  onContextMenu: (e: React.MouseEvent) => void;
  onRemove: () => void;
};

function ActionChip({ action, onContextMenu, onRemove }: ActionChipProps) {
  return (
    <span className={styles.action} onContextMenu={onContextMenu}>
      <ActionIcon action={action} size={22} />
      {actionName(action)}
      {action.type === 'attack' && (
        <span className={styles.meta}>
          {attackCooldown(action.attackType)}t
        </span>
      )}
      <DismissButton label="Remove" onClick={onRemove} />
    </span>
  );
}

type PlayerStateProps = {
  actorId: string;
  resolver: BCFResolver;
  tick: number;
  warnings: ChartWarnings;
};

function PlayerState({ actorId, resolver, tick, warnings }: PlayerStateProps) {
  const state = resolver.getPlayerState(actorId, tick)!;
  const conflict = warnings.cooldownConflicts.find(
    (c) => c.actorId === actorId && c.tick === tick,
  );
  const overdraft = warnings.specOverdrafts.find(
    (o) => o.actorId === actorId && o.tick === tick,
  );

  let offCooldownTick = 0;
  for (let attackTick = tick; attackTick >= 0; attackTick--) {
    const attack = resolver
      .getCell(actorId, attackTick)
      ?.actions?.find((action) => action.type === 'attack');
    if (attack === undefined) {
      continue;
    }

    const earlyAttack = warnings.cooldownConflicts.find(
      (c) => c.actorId === actorId && c.tick === attackTick,
    );
    offCooldownTick = Math.max(
      attackTick + attackCooldown(attack.attackType),
      earlyAttack?.offCooldownTick ?? 0,
    );
    break;
  }

  const offCooldownLabel =
    offCooldownTick > tick ? `in ${offCooldownTick - tick}t` : 'ready';

  return (
    <span className={styles.playerState}>
      <span className={conflict === undefined ? styles.label : styles.warning}>
        {conflict !== undefined && (
          <i className="fa-solid fa-triangle-exclamation" />
        )}
        Off cooldown
        <span className={styles.value}>{offCooldownLabel}</span>
      </span>
      <span className={styles.divider} />
      <span className={overdraft === undefined ? styles.label : styles.warning}>
        {overdraft !== undefined && (
          <i className="fa-solid fa-triangle-exclamation" />
        )}
        <Image
          src="/images/combat/spec.png"
          alt="Spec energy"
          width={14}
          height={14}
        />
        <span className={styles.value}>{state.specEnergy}%</span>
        {overdraft !== undefined && `· needs ${overdraft.specCost}%`}
      </span>
    </span>
  );
}

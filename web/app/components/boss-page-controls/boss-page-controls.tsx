'use client';

import { usePathname } from 'next/navigation';
import {
  Dispatch,
  SetStateAction,
  useContext,
  useEffect,
  useRef,
  useState,
  useLayoutEffect,
} from 'react';

import { ChallengeContext, useLiveChallenge } from '@/challenge-context';
import { TimelineSplit } from '@/components/attack-timeline';
import { GLOBAL_TOOLTIP_ID } from '@/components/tooltip';
import { DisplayContext } from '@/display';
import { clamp } from '@/utils/math';
import { ticksToFormattedSeconds } from '@/utils/tick';
import { challengeUrl, stagePath } from '@/utils/url';
import { useSetting } from '@/utils/user-settings';

import styles from './styles.module.scss';

interface BossControlsProps {
  currentlyPlaying: boolean;
  firstTick: number;
  totalTicks: number;
  currentTick: number;
  updateTick: Dispatch<SetStateAction<number>>;
  updatePlayingState: (isPlaying: boolean) => void;
  splits?: TimelineSplit[];
  /** Whether the view is pinned to the latest live tick. */
  following?: boolean;
  /** Callback to jump back to the live edge. */
  onJumpToLive?: () => void;
}

export function BossPageControls(props: BossControlsProps) {
  const {
    currentlyPlaying,
    firstTick,
    totalTicks,
    currentTick,
    updateTick,
    updatePlayingState,
    splits = [],
    following = false,
    onJumpToLive,
  } = props;
  const maxTick = Math.max(firstTick, totalTicks - 1);

  const display = useContext(DisplayContext);
  const pathname = usePathname();
  const [challenge] = useContext(ChallengeContext);
  const {
    stalled,
    connectionStatus,
    currentStage,
    isLive: isLiveChallenge,
    reconnect,
  } = useLiveChallenge();
  const [autoNavigate, setAutoNavigate] = useSetting({
    key: 'live-auto-navigate',
    defaultValue: false,
  });

  const isLive = onJumpToLive !== undefined;
  const isViewingLiveStage =
    isLiveChallenge &&
    challenge !== null &&
    currentStage !== null &&
    pathname ===
      `${challengeUrl(challenge.type, challenge.uuid)}/${stagePath(
        currentStage.stage,
        currentStage.attempt ?? undefined,
      )}`;
  const isConnectionInterrupted =
    isViewingLiveStage &&
    (connectionStatus === 'reconnecting' ||
      connectionStatus === 'disconnected');
  const showLiveControls = isLive || isConnectionInterrupted;

  // The value of the tick input field. Tracked separately to `currentTick` to
  // allow users to clear the input.
  const [value, setValue] = useState(currentTick.toString());
  const [inputFocused, setInputFocused] = useState(false);
  const [hoverTick, setHoverTick] = useState<number | null>(null);
  const scrubber = useRef<HTMLDivElement>(null);
  const rangeRef = useRef<HTMLInputElement>(null);
  const [trackWidth, setTrackWidth] = useState<number>(0);
  useLayoutEffect(() => {
    const el = rangeRef.current;
    if (el === null) {
      return;
    }
    const observer = new ResizeObserver(() => {
      setTrackWidth(el.getBoundingClientRect().width);
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const onWheel = (event: WheelEvent) => {
      if (scrubber.current) {
        event.preventDefault();
        if (event.deltaY > 0) {
          updateTick((tick) => clamp(tick + 1, firstTick, maxTick));
        } else {
          updateTick((tick) => clamp(tick - 1, firstTick, maxTick));
        }
      }
    };

    const current = scrubber.current;
    current?.addEventListener('wheel', onWheel);
    return () => {
      current?.removeEventListener('wheel', onWheel);
    };
  }, [firstTick, maxTick, updateTick]);

  useEffect(() => {
    if (!inputFocused) {
      setValue(currentTick.toString());
    }
  }, [currentTick, inputFocused]);

  if (
    totalTicks === undefined ||
    currentTick === undefined ||
    Number.isNaN(currentTick)
  ) {
    return <div className={styles.controls}>Loading...</div>;
  }

  const thumbWidth = 16;
  const scrubberSplits =
    display.isFull() && trackWidth > 0
      ? splits
          .filter((split) => !split.unimportant)
          .map((split) => {
            const boundedTick = clamp(split.tick, firstTick, maxTick);
            const percent =
              maxTick === firstTick
                ? 0
                : (boundedTick - firstTick) / (maxTick - firstTick);
            const left = percent * (trackWidth - thumbWidth) + thumbWidth / 2;
            return (
              <div
                key={split.tick}
                className={styles.controls__scrubber__split}
                style={{ left: `${left + 1}px` }}
              >
                <div
                  className={styles.controls__splitTextWrapper}
                  onClick={() => {
                    updateTick(split.tick);
                  }}
                >
                  <span>{split.splitName}</span>
                </div>
              </div>
            );
          })
      : [];

  const handleScrubberMouseMove = display.isFull()
    ? (e: React.MouseEvent) => {
        if (rangeRef.current === null) {
          return;
        }
        const rect = rangeRef.current.getBoundingClientRect();
        const offsetX = e.clientX - rect.left;
        const percent = (offsetX - thumbWidth / 2) / (rect.width - thumbWidth);
        const tick = clamp(
          Math.round(percent * (totalTicks - firstTick)) + firstTick,
          firstTick,
          totalTicks,
        );
        setHoverTick(tick);
      }
    : undefined;

  const handleScrubberMouseLeave = display.isFull()
    ? () => setHoverTick(null)
    : undefined;

  const progressPercent =
    (currentTick - firstTick) / Math.max(maxTick - firstTick, 1);
  const progressPx =
    trackWidth > 0
      ? progressPercent * (trackWidth - thumbWidth) + thumbWidth / 2
      : 0;

  const scrubberElement = (
    <div
      className={styles.controls__scrubber}
      ref={scrubber}
      style={
        {
          '--progress': `${progressPx}px`,
        } as React.CSSProperties
      }
    >
      <div className={styles.controls__scrubber__splits}>{scrubberSplits}</div>
      {hoverTick !== null &&
        trackWidth > 0 &&
        (() => {
          const snappedPercent =
            (hoverTick - firstTick) / Math.max(totalTicks - firstTick, 1);
          const snappedX =
            snappedPercent * (trackWidth - thumbWidth) + thumbWidth / 2;
          return (
            <>
              <div
                className={styles.controls__scrubber__hoverLabel}
                style={{ transform: `translateX(calc(${snappedX}px - 50%))` }}
              >
                {ticksToFormattedSeconds(hoverTick)}
                <span className={styles.controls__scrubber__hoverTick}>
                  t{hoverTick}
                </span>
              </div>
              <div
                className={styles.controls__scrubber__ghostThumb}
                style={{
                  transform: `translate(calc(${snappedX}px - 50%), -50%)`,
                }}
              />
            </>
          );
        })()}
      <input
        type="range"
        id="timeline-scrubber"
        name="timeline-scrubber"
        min={firstTick}
        value={currentTick}
        ref={rangeRef}
        onMouseMove={handleScrubberMouseMove}
        onMouseLeave={handleScrubberMouseLeave}
        onChange={(event) => {
          try {
            let newValue = parseInt(event.target.value);
            if (Number.isNaN(newValue)) {
              newValue = firstTick;
            }
            const clampedValue = clamp(newValue, firstTick, maxTick);
            updateTick(clampedValue);
            setValue(event.target.value);
          } catch {
            updateTick(firstTick);
          }
        }}
        max={maxTick}
      />
    </div>
  );

  let liveButton: React.ReactNode = null;
  if (isViewingLiveStage && connectionStatus === 'disconnected') {
    liveButton = (
      <button
        type="button"
        className={`${styles.liveButton} ${styles.liveButtonDisconnected}`}
        onClick={reconnect}
        data-tooltip-id={GLOBAL_TOOLTIP_ID}
        data-tooltip-content="Live stream disconnected — click to reconnect"
      >
        <i className="fa-solid fa-plug-circle-xmark" />
        RECONNECT
      </button>
    );
  } else if (isViewingLiveStage && connectionStatus === 'reconnecting') {
    liveButton = (
      <button
        type="button"
        className={`${styles.liveButton} ${styles.liveButtonReconnecting}`}
        disabled
        data-tooltip-id={GLOBAL_TOOLTIP_ID}
        data-tooltip-content="Reconnecting to live stream…"
      >
        <i className="fa-solid fa-arrows-rotate fa-spin" />
        RECONNECTING
      </button>
    );
  } else if (onJumpToLive !== undefined) {
    const liveTooltip = stalled
      ? 'Stream stalled — waiting for recording clients'
      : following
        ? 'Following live'
        : 'Jump to live (L)';
    liveButton = (
      <button
        type="button"
        className={`${styles.liveButton} ${stalled ? styles.liveButtonStalled : following ? styles.liveButtonActive : ''}`}
        onClick={() => {
          if (!following && !stalled) {
            onJumpToLive();
          }
        }}
        data-tooltip-id={GLOBAL_TOOLTIP_ID}
        data-tooltip-content={liveTooltip}
      >
        {stalled ? (
          <i className="fa-solid fa-triangle-exclamation" />
        ) : (
          <span className={styles.liveDot} />
        )}
        {stalled ? 'STALLED' : 'LIVE'}
      </button>
    );
  }

  const roomTime = (
    <div className={styles.roomTime}>
      {liveButton}
      <div className={styles.time}>{ticksToFormattedSeconds(currentTick)}</div>
      <span>/</span>
      <div className={styles.time}>{ticksToFormattedSeconds(totalTicks)}</div>
    </div>
  );

  return (
    <>
      <div className={styles.controls}>
        <div className={styles.wrapper}>
          {display.isCompact() && scrubberElement}
          {display.isCompact() && roomTime}
          <div className={styles.controls__main}>
            <button
              type="button"
              className={`${styles.playbackButton} ${styles.playbackButtonPlay}`}
              aria-label={following || currentlyPlaying ? 'Pause' : 'Play'}
              data-tooltip-id={GLOBAL_TOOLTIP_ID}
              data-tooltip-content={
                following || currentlyPlaying ? 'Pause (Space)' : 'Play (Space)'
              }
              onClick={() => {
                if (following) {
                  updateTick(currentTick);
                  updatePlayingState(false);
                } else {
                  updatePlayingState(!currentlyPlaying);
                }
              }}
            >
              <i
                className={`${styles.icon} far fa-circle-${following || currentlyPlaying ? 'pause' : 'play'}`}
              />
            </button>
            {showLiveControls ? (
              <button
                type="button"
                className={`${styles.playbackButton} ${autoNavigate ? styles.playbackButtonActive : ''}`}
                aria-label={`Auto-follow live stages: ${autoNavigate ? 'on' : 'off'}`}
                aria-pressed={autoNavigate}
                onClick={() => setAutoNavigate(!autoNavigate)}
                data-tooltip-id={GLOBAL_TOOLTIP_ID}
                data-tooltip-content={`Auto-follow live stages: ${autoNavigate ? 'on' : 'off'}`}
              >
                <i className={`${styles.icon} fa-solid fa-satellite-dish`} />
              </button>
            ) : (
              <button
                type="button"
                className={styles.playbackButton}
                aria-label="Reset to start"
                data-tooltip-id={GLOBAL_TOOLTIP_ID}
                data-tooltip-content="Reset to start"
                disabled={currentTick === firstTick}
                onClick={() => {
                  if (currentTick === firstTick) {
                    return;
                  }
                  updateTick(firstTick);
                  updatePlayingState(false);
                }}
              >
                <i className={`${styles.icon} fa-solid fa-rotate-left`} />
              </button>
            )}
            <div className={styles.tickInput}>
              <div className={styles.controls__tickInputLabel}>Tick:</div>
              <input
                className={styles.controls__tickInput}
                type="number"
                name="tick"
                disabled={currentlyPlaying}
                min={firstTick}
                onBlur={() => {
                  setInputFocused(false);
                }}
                onChange={(event) => {
                  try {
                    let newValue = parseInt(event.target.value);
                    if (Number.isNaN(newValue)) {
                      newValue = firstTick;
                    }
                    const clampedValue = clamp(newValue, firstTick, maxTick);
                    updateTick(clampedValue);
                    setValue(event.target.value);
                  } catch {
                    updateTick(firstTick);
                  }
                }}
                onFocus={() => setInputFocused(true)}
                max={maxTick}
                value={value}
              />
            </div>
            {display.isFull() && roomTime}
          </div>
          {display.isFull() && scrubberElement}
        </div>
      </div>
      <div className={styles.controlsPadding} />
    </>
  );
}

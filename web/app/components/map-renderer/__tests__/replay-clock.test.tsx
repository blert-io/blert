/**
 * @jest-environment jsdom
 */
import { RootState, useFrame } from '@react-three/fiber';
import { act, render } from '@testing-library/react';

import Map from '../map';
import ReplayClock, { TimeoutReplayClock } from '../replay-clock';
import {
  interpolatesFromPreviousTick,
  useReplayContext,
} from '../replay-context';

jest.mock('@react-three/fiber', () => ({ useFrame: jest.fn() }));

beforeEach(() => {
  jest.useFakeTimers();
});

afterEach(() => {
  jest.useRealTimers();
  jest.restoreAllMocks();
});

describe('TimeoutReplayClock', () => {
  it('advances once per tick duration while playing', () => {
    const onTick = jest.fn();
    const { rerender } = render(
      <Map
        config={{
          interpolationEnabled: false,
          tickDuration: 450,
          debug: false,
        }}
        mapDefinition={{ baseX: 3154, baseY: 4372, width: 32, height: 32 }}
        playing
        currentTick={3}
        onTick={onTick}
      >
        <TimeoutReplayClock />
      </Map>,
    );

    act(() => jest.advanceTimersByTime(449));
    expect(onTick).not.toHaveBeenCalled();

    act(() => jest.advanceTimersByTime(1));
    expect(onTick).toHaveBeenCalledTimes(1);

    rerender(
      <Map
        config={{
          interpolationEnabled: false,
          tickDuration: 450,
          debug: false,
        }}
        mapDefinition={{ baseX: 3154, baseY: 4372, width: 32, height: 32 }}
        playing
        currentTick={4}
        onTick={onTick}
      >
        <TimeoutReplayClock />
      </Map>,
    );

    act(() => jest.advanceTimersByTime(450));
    expect(onTick).toHaveBeenCalledTimes(2);
  });

  it('does not advance while paused', () => {
    const onTick = jest.fn();
    render(
      <Map
        config={{
          interpolationEnabled: false,
          tickDuration: 500,
          debug: false,
        }}
        mapDefinition={{ baseX: 3154, baseY: 4372, width: 32, height: 32 }}
        playing={false}
        currentTick={7}
        onTick={onTick}
      >
        <TimeoutReplayClock />
      </Map>,
    );

    act(() => jest.advanceTimersByTime(5000));
    expect(onTick).not.toHaveBeenCalled();
  });

  it('waits a full tick duration after a seek', () => {
    const onTick = jest.fn();
    const { rerender } = render(
      <Map
        config={{
          interpolationEnabled: false,
          tickDuration: 550,
          debug: false,
        }}
        mapDefinition={{ baseX: 3154, baseY: 4372, width: 32, height: 32 }}
        playing
        currentTick={10}
        onTick={onTick}
      >
        <TimeoutReplayClock />
      </Map>,
    );

    act(() => jest.advanceTimersByTime(300));
    rerender(
      <Map
        config={{
          interpolationEnabled: false,
          tickDuration: 550,
          debug: false,
        }}
        mapDefinition={{ baseX: 3154, baseY: 4372, width: 32, height: 32 }}
        playing
        currentTick={42}
        onTick={onTick}
      >
        <TimeoutReplayClock />
      </Map>,
    );

    act(() => jest.advanceTimersByTime(549));
    expect(onTick).not.toHaveBeenCalled();

    act(() => jest.advanceTimersByTime(1));
    expect(onTick).toHaveBeenCalledTimes(1);
  });

  it('pauses while the document is hidden', () => {
    const onTick = jest.fn();
    const hidden = jest.spyOn(document, 'hidden', 'get');
    render(
      <Map
        config={{
          interpolationEnabled: false,
          tickDuration: 650,
          debug: false,
        }}
        mapDefinition={{ baseX: 3154, baseY: 4372, width: 32, height: 32 }}
        playing
        currentTick={18}
        onTick={onTick}
      >
        <TimeoutReplayClock />
      </Map>,
    );

    hidden.mockReturnValue(true);
    act(() => {
      document.dispatchEvent(new Event('visibilitychange'));
    });
    act(() => jest.advanceTimersByTime(5000));
    expect(onTick).not.toHaveBeenCalled();

    hidden.mockReturnValue(false);
    act(() => {
      document.dispatchEvent(new Event('visibilitychange'));
    });
    act(() => jest.advanceTimersByTime(649));
    expect(onTick).not.toHaveBeenCalled();

    act(() => jest.advanceTimersByTime(1));
    expect(onTick).toHaveBeenCalledTimes(1);
  });
});

describe('ReplayClock', () => {
  it('interpolates from the previous tick only if advanced into the current', () => {
    let replay: ReturnType<typeof useReplayContext> | null = null;
    function ReplayProbe() {
      replay = useReplayContext();
      return null;
    }

    const onTick = jest
      .fn()
      .mockReturnValueOnce(31)
      .mockReturnValueOnce(32)
      .mockReturnValueOnce(null)
      .mockReturnValueOnce(34);
    const map = (
      currentTick: number,
      playing: boolean,
      interpolationEnabled: boolean,
    ) => (
      <Map
        config={{ interpolationEnabled, tickDuration: 600, debug: false }}
        mapDefinition={{ baseX: 3154, baseY: 4372, width: 32, height: 32 }}
        playing={playing}
        currentTick={currentTick}
        onTick={onTick}
      >
        <ReplayClock />
        <ReplayProbe />
      </Map>
    );
    const frameAt = (milliseconds: number) => {
      const frame = jest.mocked(useFrame).mock.calls.at(-1)![0];
      const state = {
        clock: { getElapsedTime: () => milliseconds / 1000 },
      } as unknown as RootState;
      act(() => frame(state, 0.016));
    };
    const interpolating = () =>
      replay !== null && interpolatesFromPreviousTick(replay);

    const { rerender } = render(map(30, true, true));
    frameAt(0);
    frameAt(600);
    rerender(map(31, true, true));
    const steppedInto = interpolating();

    rerender(map(31, true, false));
    const steppedIntoWithInterpolationOff = interpolating();

    rerender(map(30, true, true));
    rerender(map(31, true, true));
    const seekedOntoSteppedTick = interpolating();

    frameAt(700);
    frameAt(1300);
    rerender(map(32, true, true));
    const steppedIntoAfterSeek = interpolating();

    frameAt(1900);
    rerender(map(33, true, true));
    const reachedByLiveData = interpolating();

    frameAt(2500);
    rerender(map(34, true, true));
    rerender(map(34, false, true));
    frameAt(2600);
    rerender(map(34, true, true));
    const resumedOnSteppedTick = interpolating();

    expect({
      steppedInto,
      steppedIntoWithInterpolationOff,
      seekedOntoSteppedTick,
      steppedIntoAfterSeek,
      reachedByLiveData,
      resumedOnSteppedTick,
    }).toEqual({
      steppedInto: true,
      steppedIntoWithInterpolationOff: false,
      seekedOntoSteppedTick: false,
      steppedIntoAfterSeek: true,
      reachedByLiveData: false,
      resumedOnSteppedTick: false,
    });
  });
});

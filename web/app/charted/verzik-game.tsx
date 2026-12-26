'use client';

import Image from 'next/image';
import { useEffect, useRef, useState } from 'react';

import styles from './style.module.scss';

// Pixelated-plus clip-path is a 3x3 grid, so multiples of 3 stay crisp.
const SPARKLE_SIZES = [9, 12, 15, 18, 21];
const MIN_SPAWN_DISTANCE = 20;
const CLICK_BURST_COUNT = 7;
const MAX_SPARKLES = 80;

const CABBAGE_WIDTH = 36;
const CABBAGE_HEIGHT = 32;
const CABBAGE_FLIGHT_MS = 600;
const CABBAGE_ARC_STEPS = 16;

const HIT_BURST_COUNT = 20;

// Multiples of Verzik's width per second.
const MIN_VERZIK_SPEED = 2.2;
const MAX_VERZIK_SPEED = 3.3;
const VERZIK_SPEEDUP = 0.2;
const MAX_VERZIK_SPEEDUP = 3;
const HITS_PER_SPEEDUP = 5;
const VERZIK_HOP_MS = 350;
const STEPS_PER_HOP = 8;
// Fraction of Verzik's width and height which can be hit, around the center.
const VERZIK_HITBOX = 0.7;
const STUN_MS = 1000;

function randomBetween(min: number, max: number): number {
  return min + Math.random() * (max - min);
}

export function VerzikGame() {
  const layerRef = useRef<HTMLDivElement>(null);
  const verzikRef = useRef<HTMLDivElement>(null);
  const [hitCount, setHitCount] = useState(0);

  useEffect(() => {
    const layer = layerRef.current;
    const verzik = verzikRef.current;
    if (layer === null || verzik === null) {
      return;
    }
    const host = layer.parentElement;
    if (host === null) {
      return;
    }

    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
    let lastX: number | null = null;
    let lastY: number | null = null;
    let hits = 0;
    let canThrow = true;

    const spawn = (
      x: number,
      y: number,
      dx: number,
      dy: number,
      durationMs: number,
    ) => {
      if (reducedMotion.matches) {
        return;
      }

      while (layer.childElementCount >= MAX_SPARKLES) {
        layer.firstElementChild?.remove();
      }

      const size =
        SPARKLE_SIZES[Math.floor(Math.random() * SPARKLE_SIZES.length)];
      const sparkle = document.createElement('span');
      sparkle.className = styles.cursorSparkle;
      sparkle.style.left = `${x - size / 2}px`;
      sparkle.style.top = `${y - size / 2}px`;
      sparkle.style.width = `${size}px`;
      sparkle.style.height = `${size}px`;
      sparkle.style.setProperty('--dx', `${dx}px`);
      sparkle.style.setProperty('--dy', `${dy}px`);
      sparkle.style.animationDuration = `${durationMs}ms`;
      sparkle.addEventListener('animationend', () => sparkle.remove(), {
        once: true,
      });

      layer.appendChild(sparkle);
    };

    const relativePoint = (e: MouseEvent) => {
      const rect = host.getBoundingClientRect();
      return { x: e.clientX - rect.left, y: e.clientY - rect.top };
    };

    const onPointerMove = (e: PointerEvent) => {
      if (e.pointerType === 'touch') {
        return;
      }
      const { x, y } = relativePoint(e);
      if (lastX !== null && lastY !== null) {
        const dist = Math.hypot(x - lastX, y - lastY);
        if (dist < MIN_SPAWN_DISTANCE) {
          return;
        }
      }
      lastX = x;
      lastY = y;

      spawn(
        x + randomBetween(-6, 6),
        y + randomBetween(-6, 6),
        randomBetween(-20, 20),
        randomBetween(12, 42),
        randomBetween(600, 900),
      );
    };

    const throwCabbage = (targetX: number, targetY: number) => {
      const startX = host.clientWidth * randomBetween(0.3, 0.7);
      const startY = host.clientHeight + CABBAGE_HEIGHT;
      const arcHeight = host.clientHeight * 0.25;
      const turns = randomBetween(-1.5, 1.5);

      const cabbage = document.createElement('img');
      cabbage.className = styles.cabbage;
      cabbage.src = '/verzik_p2_cabbage.png';
      cabbage.alt = '';
      cabbage.width = CABBAGE_WIDTH;
      cabbage.height = CABBAGE_HEIGHT;
      layer.appendChild(cabbage);

      const keyframes = Array.from(
        { length: CABBAGE_ARC_STEPS + 1 },
        (_, step) => {
          const progress = step / CABBAGE_ARC_STEPS;
          const x = startX + (targetX - startX) * progress;
          const y =
            startY +
            (targetY - startY) * progress -
            4 * arcHeight * progress * (1 - progress);
          return {
            transform:
              `translate(${x - CABBAGE_WIDTH / 2}px, ${y - CABBAGE_HEIGHT / 2}px) ` +
              `rotate(${turns * progress}turn) scale(${2.5 - 1.5 * progress})`,
          };
        },
      );
      cabbage.animate(keyframes, CABBAGE_FLIGHT_MS).onfinish = () => {
        cabbage.remove();
        if (!hitsVerzik(targetX, targetY)) {
          burst(targetX, targetY);
          canThrow = true;
          return;
        }

        burst(targetX, targetY, HIT_BURST_COUNT);
        hits++;
        setHitCount(hits);
        stunVerzik();
      };
    };

    const stunVerzik = () => {
      verzik.dataset.stunned = '';
      verzikPass?.pause();

      const recoil = verzik.firstElementChild!.animate(
        [
          { transform: 'rotate(0)' },
          { transform: 'rotate(-18deg) scale(0.85)', offset: 0.1 },
          { transform: 'rotate(14deg) scale(0.9)', offset: 0.25 },
          { transform: 'rotate(-9deg) scale(0.95)', offset: 0.45 },
          { transform: 'rotate(6deg)', offset: 0.65 },
          { transform: 'rotate(-3deg)', offset: 0.85 },
          { transform: 'rotate(0)' },
        ],
        STUN_MS,
      );
      recoil.onfinish = () => {
        canThrow = true;
        delete verzik.dataset.stunned;
        verzikPass?.play();
      };
    };

    const hitsVerzik = (x: number, y: number) => {
      const hostRect = host.getBoundingClientRect();
      const verzikRect = verzik.getBoundingClientRect();
      const centerX = verzikRect.left - hostRect.left + verzikRect.width / 2;
      const centerY = verzikRect.top - hostRect.top + verzikRect.height / 2;
      return (
        Math.abs(x - centerX) <= (verzikRect.width * VERZIK_HITBOX) / 2 &&
        Math.abs(y - centerY) <= (verzikRect.height * VERZIK_HITBOX) / 2
      );
    };

    let verzikPass: Animation | null = null;

    const moveVerzik = (fromLeft: boolean) => {
      // Verzik faces left in the image.
      const facing = fromLeft ? 'scaleX(-1)' : 'scaleX(1)';
      const speed =
        verzik.offsetWidth *
        randomBetween(MIN_VERZIK_SPEED, MAX_VERZIK_SPEED) *
        Math.min(
          1 + VERZIK_SPEEDUP * Math.floor(hits / HITS_PER_SPEEDUP),
          MAX_VERZIK_SPEEDUP,
        );
      const distance = host.clientWidth + verzik.offsetWidth;
      const durationMs = (distance / speed) * 1000;

      const hops = Math.round(durationMs / VERZIK_HOP_MS);
      const hopHeight = verzik.offsetHeight * 0.15;
      const driftHeight = host.clientHeight * randomBetween(0.03, 0.08);
      const driftWaves = randomBetween(1, 2.5);

      const steps = hops * STEPS_PER_HOP;
      const keyframes = Array.from({ length: steps + 1 }, (_, step) => {
        const progress = step / steps;
        // Speed up and slow down along the way.
        const traveled = progress + 0.03 * Math.sin(progress * 4 * Math.PI);
        const x =
          distance * (fromLeft ? traveled : 1 - traveled) - verzik.offsetWidth;
        const drift =
          driftHeight * (1 - Math.cos(progress * driftWaves * 2 * Math.PI));
        const hop = Math.sin(progress * hops * Math.PI);
        const y = drift - Math.abs(hop) * hopHeight;
        return {
          transform: `translate(${x}px, ${y}px) rotate(${hop * 5}deg) ${facing}`,
        };
      });

      verzikPass = verzik.animate(keyframes, durationMs);
      verzikPass.onfinish = () => moveVerzik(!fromLeft);
    };

    const onClick = (e: MouseEvent) => {
      const { x, y } = relativePoint(e);
      if (e.target instanceof Element && e.target.closest('a') !== null) {
        burst(x, y);
      } else if (!reducedMotion.matches && canThrow) {
        canThrow = false;
        throwCabbage(x, y);
      }
    };

    const burst = (x: number, y: number, count = CLICK_BURST_COUNT) => {
      for (let i = 0; i < count; i++) {
        const angle = (i / count) * Math.PI * 2 + randomBetween(-0.35, 0.35);
        const distance = randomBetween(24, 64);
        spawn(
          x,
          y,
          Math.cos(angle) * distance,
          Math.sin(angle) * distance + 16,
          randomBetween(550, 850),
        );
      }
    };

    const onPointerLeave = () => {
      lastX = null;
      lastY = null;
    };

    host.addEventListener('pointermove', onPointerMove);
    host.addEventListener('click', onClick);
    host.addEventListener('pointerleave', onPointerLeave);
    if (!reducedMotion.matches) {
      moveVerzik(true);
    }
    return () => {
      for (const animation of verzik.getAnimations({ subtree: true })) {
        animation.cancel();
      }
      host.removeEventListener('pointermove', onPointerMove);
      host.removeEventListener('click', onClick);
      host.removeEventListener('pointerleave', onPointerLeave);
      layer.replaceChildren();
    };
  }, []);

  return (
    <>
      <div ref={verzikRef} className={styles.verzik}>
        <Image src="/verzik.webp" alt="" fill sizes="120px" />
        <span className={styles.stunStar} />
        <span className={styles.stunStar} />
        <span className={styles.stunStar} />
      </div>
      <div
        ref={layerRef}
        className={styles.cursorSparkles}
        aria-hidden="true"
      />
      <p className={styles.hitCount}>Cabbages landed: {hitCount}</p>
    </>
  );
}

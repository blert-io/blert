import { autoScrollSpeed } from '../drag-auto-scroll';

describe('autoScrollSpeed', () => {
  it('is faster nearer each edge and 0 between them', () => {
    const top = 100;
    const bottom = 700;
    expect(autoScrollSpeed(top, bottom, 400)).toBe(0);

    const nearBottom = autoScrollSpeed(top, bottom, 690);
    const atBottom = autoScrollSpeed(top, bottom, 700);
    expect(nearBottom).toBeGreaterThan(0);
    expect(atBottom).toBeGreaterThan(nearBottom);
    expect(autoScrollSpeed(top, bottom, 900)).toBe(atBottom);

    const nearTop = autoScrollSpeed(top, bottom, 110);
    const atTop = autoScrollSpeed(top, bottom, 100);
    expect(nearTop).toBeLessThan(0);
    expect(atTop).toBeLessThan(nearTop);
    expect(autoScrollSpeed(top, bottom, -100)).toBe(atTop);
    expect(atTop).toBe(-atBottom);
  });
});

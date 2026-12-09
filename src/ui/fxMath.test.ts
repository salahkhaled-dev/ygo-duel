import { describe, expect, it } from 'vitest';
import { easeBack, easeOut, motePose, type Mote } from './fxMath';

const mote: Mote = { x: 0.5, y: 0.3, period: 20, sway: 0.02, swayRate: 0.5, phase: 1, size: 0.2, depth: 0.5 };

describe('field light layer', () => {
  it('eases start at 0 and end at 1, with easeBack overshooting on the way', () => {
    expect(easeOut(0)).toBe(0);
    expect(easeOut(1)).toBe(1);
    expect(easeBack(0)).toBeCloseTo(0);
    expect(easeBack(1)).toBe(1);
    expect(Math.max(...Array.from({ length: 21 }, (_, i) => easeBack(i / 20)))).toBeGreaterThan(1);
  });

  it('moves motes up the field and loops them, staying inside it and fading at the edges', () => {
    const w = 400;
    const h = 300;
    const a = motePose(mote, 0, w, h);
    const b = motePose(mote, 1, w, h);
    expect(b.y).toBeLessThan(a.y);
    // One full period later it is back where it was.
    expect(motePose(mote, mote.period, w, h).y).toBeCloseTo(a.y);
    for (let t = 0; t < 60; t += 0.37) {
      const p = motePose(mote, t, w, h);
      expect(p.y).toBeGreaterThanOrEqual(-10);
      expect(p.y).toBeLessThanOrEqual(h + 10);
      expect(p.alpha).toBeGreaterThanOrEqual(0);
      expect(p.alpha).toBeLessThanOrEqual(1);
    }
    // Right at the loop point it is invisible, so the jump from top to bottom never shows.
    const atEdge = motePose({ ...mote, y: 0 }, 0, w, h);
    expect(atEdge.alpha).toBe(0);
  });
});

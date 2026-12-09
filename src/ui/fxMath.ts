/** Easing and the drifting motes for the field's light layer (fieldFx.ts), kept apart from PixiJS so they can be tested. */

export const easeOut = (p: number) => 1 - Math.pow(1 - p, 3);
/** Overshoots a little past the end and settles back. */
export const easeBack = (p: number) => 1 + 2.70158 * Math.pow(p - 1, 3) + 1.70158 * Math.pow(p - 1, 2);
export const easeIn = (p: number) => p * p * p;

/** A drifting mote. Where it is depends only on the time, so nothing is stored or stepped frame by frame. */
export interface Mote {
  x: number;
  y: number;
  period: number;
  sway: number;
  swayRate: number;
  phase: number;
  size: number;
  depth: number;
}

/** A mote's place and look at time `t` (seconds) on a w × h field: it rises, loops, sways and twinkles, fading at the edges. */
export function motePose(m: Mote, t: number, w: number, h: number) {
  const loop = (((m.y - t / m.period) % 1) + 1) % 1;
  const edge = Math.min(Math.min(loop, 1 - loop) * 8, 1);
  const twinkle = 0.7 + 0.3 * Math.sin(t * 3 + m.phase);
  return {
    x: (m.x + m.sway * Math.sin(t * m.swayRate + m.phase)) * w,
    y: loop * (h + 20) - 10,
    scale: m.size,
    alpha: (0.18 + 0.4 * m.depth) * edge * twinkle,
  };
}

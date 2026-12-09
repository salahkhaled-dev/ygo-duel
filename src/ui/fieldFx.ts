import { Application, Container, Graphics, Sprite, Texture } from 'pixi.js';
import { easeIn, easeOut, motePose, type Mote } from './fxMath';

/**
 * The duel field's light effects, drawn by PixiJS on a canvas over the field. The cards and zones stay HTML (taps, menus,
 * screen readers, phone layout); this layer only adds light: rings, glows, sparks, slashes and slow drifting motes. It has
 * one shared ticker, a small tween helper, and an additive "bloom" layer so overlapping light brightens instead of
 * covering. The duel screen imports this file only when a duel starts, so PixiJS isn't downloaded before then.
 */

export interface FieldFx {
  summon(key: string, big: boolean, special: boolean): void;
  activate(key: string): void;
  negate(key: string): void;
  destroyed(key: string): void;
  attack(from: string, to: string | null): void;
  setTurn(mine: boolean): void;
  destroy(): void;
}

const GOLD = 0xd8a94f;
const GOLD_2 = 0xecc47a;
const PALE = 0xfff1cf;
const CORAL = 0xf28d79;
const RED = 0xff7a5c;
const EMBER = 0xff9a5c;
const MOTES = 36;

/** A soft white dot fading to clear, tinted per use; `hard` makes a brighter core for sparks. */
function dotCanvas(size: number, hard: boolean): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const g = c.getContext('2d')!;
  const r = size / 2;
  const grad = g.createRadialGradient(r, r, 0, r, r, r);
  grad.addColorStop(0, 'rgba(255,255,255,1)');
  grad.addColorStop(hard ? 0.25 : 0.1, 'rgba(255,255,255,0.8)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, size, size);
  return c;
}

/**
 * Puts the effects canvas right after `field` inside `host` (under the chain and banners that follow it) and returns the
 * effects, or null when PixiJS or WebGL isn't available here; the CSS effects then carry on alone.
 */
export async function createFieldFx(host: HTMLElement, field: HTMLElement): Promise<FieldFx | null> {
  const app = new Application();
  try {
    await app.init({ backgroundAlpha: 0, antialias: true, resizeTo: host, resolution: Math.min(devicePixelRatio || 1, 2), autoDensity: true, preference: 'webgl' });
  } catch {
    return null;
  }
  const canvas = app.canvas;
  canvas.className = 'fx-canvas';
  canvas.setAttribute('aria-hidden', 'true');
  field.after(canvas);

  const glowTex: Texture = Texture.from(dotCanvas(128, false));
  const sparkTex: Texture = Texture.from(dotCanvas(32, true));
  const motesLayer: Container = new Container();
  const bloom: Container = new Container();
  app.stage.addChild(motesLayer, bloom);

  // One shared clock: every tween and the motes move on the same ticker.
  type Tween = { start: number; ms: number; step: (p: number) => void; done?: () => void };
  let tweens: Tween[] = [];
  const now = () => performance.now();
  const tween = (ms: number, step: (p: number) => void, done?: () => void, delay = 0) => tweens.push({ start: now() + delay, ms, step, done });

  const sprite = (tex: Texture, tint: number) => {
    const s: Sprite = new Sprite(tex);
    s.anchor.set(0.5);
    s.tint = tint;
    s.blendMode = 'add';
    s.alpha = 0;
    bloom.addChild(s);
    return s;
  };
  const drop = (d: Sprite | Graphics) => d.destroy();

  /** The centre and size of a zone on the canvas, found by the board key the field writes on each zone. */
  const zone = (key: string) => {
    const el = field.querySelector<HTMLElement>(`[data-key="${CSS.escape(key)}"]`);
    if (!el) return null;
    const a = el.getBoundingClientRect();
    const b = host.getBoundingClientRect();
    return { x: a.left - b.left + a.width / 2, y: a.top - b.top + a.height / 2, size: Math.max(a.width, a.height) };
  };

  const glow = (x: number, y: number, size: number, tint: number, ms: number, peak = 1, grow = 1.4, delay = 0) => {
    const s = sprite(glowTex, tint);
    s.position.set(x, y);
    const base = size / 128;
    tween(ms, (p) => {
      s.scale.set(base * (0.6 + grow * easeOut(p)));
      s.alpha = peak * (p < 0.25 ? p / 0.25 : 1 - (p - 0.25) / 0.75);
    }, () => drop(s), delay);
  };

  const ring = (x: number, y: number, r: number, tint: number, width: number, ms: number, delay = 0) => {
    const g: Graphics = new Graphics().circle(0, 0, r).stroke({ width, color: tint });
    g.position.set(x, y);
    g.blendMode = 'add';
    g.alpha = 0;
    bloom.addChild(g);
    tween(ms, (p) => {
      g.scale.set(0.6 + 0.9 * easeOut(p));
      g.alpha = 1 - p;
    }, () => drop(g), delay);
  };

  /** Sparks flying out from a point; each one's place is worked out from the progress alone, with a little gravity. */
  const burst = (x: number, y: number, n: number, tint: number, reach: number, ms: number, fall = 0.3) => {
    for (let i = 0; i < n; i++) {
      const s = sprite(sparkTex, i % 3 === 0 ? PALE : tint);
      const angle = (i / n) * Math.PI * 2 + Math.random() * 0.5;
      const dist = reach * (0.5 + Math.random() * 0.5);
      const size = 0.25 + Math.random() * 0.35;
      tween(ms * (0.75 + Math.random() * 0.5), (p) => {
        const e = easeOut(p);
        s.position.set(x + Math.cos(angle) * dist * e, y + Math.sin(angle) * dist * e + fall * reach * p * p);
        s.scale.set(size * (1 - 0.5 * p));
        s.alpha = 1 - p;
      }, () => drop(s));
    }
  };

  const slash = (x: number, y: number, len: number, angle: number, delay: number) => {
    const g: Graphics = new Graphics().moveTo(0, 0).lineTo(len, 0).stroke({ width: 3, color: RED, cap: 'round' });
    g.pivot.set(len / 2, 0);
    g.position.set(x, y);
    g.rotation = angle;
    g.blendMode = 'add';
    bloom.addChild(g);
    tween(1000, (p) => {
      g.scale.x = Math.min(1, easeOut(p / 0.35));
      g.alpha = p < 0.8 ? 1 : 1 - (p - 0.8) / 0.2;
    }, () => drop(g), delay);
  };

  // Motes: a fixed set drifting up the field, tinted by whose turn it is.
  const motes: { m: Mote; s: Sprite }[] = Array.from({ length: MOTES }, () => {
    const s: Sprite = new Sprite(sparkTex);
    s.anchor.set(0.5);
    s.blendMode = 'add';
    s.tint = GOLD;
    motesLayer.addChild(s);
    const depth = Math.random();
    return {
      s,
      m: { x: Math.random(), y: Math.random(), period: 14 + Math.random() * 14, sway: 0.01 + Math.random() * 0.03, swayRate: 0.3 + Math.random() * 0.6, phase: Math.random() * 6.28, size: 0.12 + depth * 0.22, depth },
    };
  });

  app.ticker.add(() => {
    const t = now();
    const w = app.screen.width;
    const h = app.screen.height;
    for (const { m, s } of motes) {
      const pose = motePose(m, t / 1000, w, h);
      s.position.set(pose.x, pose.y);
      s.scale.set(pose.scale);
      s.alpha = pose.alpha;
    }
    const live: Tween[] = [];
    for (const tw of tweens) {
      if (t < tw.start) {
        live.push(tw);
        continue;
      }
      const p = Math.min(1, (t - tw.start) / tw.ms);
      tw.step(p);
      if (p < 1) live.push(tw);
      else tw.done?.();
    }
    tweens = live;
  });

  return {
    summon(key, big, special) {
      const z = zone(key);
      if (!z) return;
      ring(z.x, z.y, z.size * 0.55, GOLD_2, big ? 3 : special ? 2.5 : 2, big ? 1200 : 900);
      ring(z.x, z.y, z.size * 0.55, GOLD, 1.5, big ? 1400 : 900, 120);
      glow(z.x, z.y, z.size * (big ? 2.2 : 1.4), GOLD_2, big ? 1100 : 800, big ? 0.9 : 0.6);
      burst(z.x, z.y, big ? 18 : 8, GOLD_2, z.size * (big ? 0.9 : 0.6), big ? 1000 : 750);
      if (big) {
        // A pillar of light: a tall, thin glow rising through the zone.
        const s = sprite(glowTex, PALE);
        s.position.set(z.x, z.y);
        tween(900, (p) => {
          s.scale.set((z.size / 128) * 0.5, (z.size / 128) * (1 + 3 * easeOut(p)));
          s.alpha = 0.8 * (1 - p);
        }, () => drop(s));
      }
    },
    activate(key) {
      const z = zone(key);
      if (!z) return;
      glow(z.x, z.y, z.size * 1.6, GOLD_2, 600, 0.7);
      glow(z.x, z.y, z.size * 1.3, GOLD, 600, 0.5, 1.4, 380);
      burst(z.x, z.y, 6, GOLD, z.size * 0.5, 900, -0.6);
    },
    negate(key) {
      const z = zone(key);
      if (!z) return;
      glow(z.x, z.y, z.size * 1.3, RED, 900, 0.55, 0.6);
      slash(z.x, z.y, z.size * 1.1, -0.61, 0);
      slash(z.x, z.y, z.size * 1.1, 0.61, 100);
    },
    destroyed(key) {
      const z = zone(key);
      if (!z) return;
      glow(z.x, z.y, z.size * 1.5, EMBER, 700, 0.8);
      burst(z.x, z.y, 14, EMBER, z.size * 0.8, 800, 0.5);
    },
    attack(from, to) {
      const a = zone(from);
      if (!a) return;
      // A direct attack heads for the far edge of the field, on the defender's side.
      const b = (to && zone(to)) || { x: a.x, y: a.y > app.screen.height / 2 ? 0 : app.screen.height, size: a.size };
      const head = sprite(glowTex, PALE);
      const trail = sprite(glowTex, GOLD);
      const base = a.size / 128;
      tween(420, (p) => {
        const e = easeIn(p);
        head.position.set(a.x + (b.x - a.x) * e, a.y + (b.y - a.y) * e);
        const lag = easeIn(Math.max(0, p - 0.12));
        trail.position.set(a.x + (b.x - a.x) * lag, a.y + (b.y - a.y) * lag);
        head.scale.set(base * 0.7);
        trail.scale.set(base * 1.1);
        head.alpha = 0.95;
        trail.alpha = 0.5;
      }, () => {
        drop(head);
        drop(trail);
        glow(b.x, b.y, b.size * 1.8, PALE, 500, 1);
        ring(b.x, b.y, b.size * 0.5, GOLD_2, 3, 600);
        burst(b.x, b.y, 10, GOLD_2, b.size * 0.7, 600, 0.4);
      });
    },
    setTurn(mine) {
      for (const { s } of motes) s.tint = mine ? GOLD : CORAL;
    },
    destroy() {
      tweens = [];
      app.destroy({ removeView: true }, { children: true, texture: true, textureSource: true });
    },
  };
}

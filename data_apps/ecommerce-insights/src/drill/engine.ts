import { gsap } from "gsap";

import type { View } from "./camera";

/**
 * The particle field: one WebGL point per dollar. Every transition is a morph between two full sets of
 * positions and colors, interpolated in the vertex shader, and always starts from wherever the points are.
 * Positions are CSS pixels of the stage (origin top-left) plus a depth, z, toward the viewer.
 */

const VERTEX = `
precision highp float;
attribute vec3 aFrom;
attribute vec3 aTo;
attribute vec4 aColFrom;
attribute vec4 aColTo;
attribute float aDelay;
attribute vec4 aRand;
attribute float aIndex;
uniform float uProgress, uSpread, uTime, uNoise, uBurst, uChaos, uSize, uPR, uAlpha;
uniform vec2 uRes;
// the camera: see camera.ts, which does this same arithmetic on the CPU
uniform vec4 uRot;     // cos yaw, sin yaw, cos pitch, sin pitch
uniform vec2 uPivot;
uniform vec2 uAnchor;
uniform float uZoom, uDist;
// one order's points lit up: first index, how many, and how strongly
uniform vec2 uHi;
uniform float uHiAmt;
varying vec4 vCol;
float easeIO(float t) { return t < 0.5 ? 4.0 * t * t * t : 1.0 - pow(-2.0 * t + 2.0, 3.0) * 0.5; }
float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float vnoise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y);
}
void main() {
  float p = clamp((uProgress - aDelay * uSpread) / max(1.0 - uSpread, 0.0001), 0.0, 1.0);
  float e = easeIO(p);
  float bump = sin(3.14159265 * e);
  vec3 pos = mix(aFrom, aTo, e);
  pos.xy += (aRand.xy * 2.0 - 1.0) * (bump * uBurst * (0.25 + aRand.w));
  if (uChaos > 0.001) {
    vec2 q = pos.xy * 0.007;
    float tt = uTime * 0.3;
    pos.xy += (vec2(vnoise(q + vec2(tt, 1.7 + aRand.z * 3.0)), vnoise(q + vec2(5.2 + aRand.z, tt))) - 0.5) * (uChaos * bump * 2.0);
  }
  pos += vec3(sin(uTime * 0.9 + aRand.x * 6.2832), sin(uTime * 0.73 + aRand.y * 6.2832), sin(uTime * 0.81 + aRand.z * 6.2832)) * (uNoise * (0.4 + aRand.w));

  vec3 rel = pos - vec3(uPivot, 0.0);
  float x1 = uRot.x * rel.x + uRot.y * rel.z;
  float z1 = -uRot.y * rel.x + uRot.x * rel.z;
  float y2 = uRot.z * rel.y - uRot.w * z1;
  float z2 = uRot.w * rel.y + uRot.z * z1;
  float persp = uDist / max(uDist - z2, 1.0);
  vec2 screen = uAnchor + uZoom * vec2(x1, y2) * persp;
  vec2 clip = screen / uRes * 2.0 - 1.0;
  gl_Position = vec4(clip.x, -clip.y, 0.0, 1.0);

  vCol = mix(aColFrom, aColTo, e);
  // nearer points a little brighter: the only depth cue additive light allows
  vCol.a *= uAlpha * clamp(1.0 + z2 / 1400.0, 0.5, 1.2);
  float lit = step(uHi.x - 0.5, aIndex) * step(aIndex, uHi.x + uHi.y - 0.5);
  vCol.a *= mix(1.0, mix(0.4, 1.35, lit), uHiAmt);
  vCol.rgb = mix(vCol.rgb, vec3(1.0, 0.95, 0.82), lit * uHiAmt * 0.5);
  float size = (0.7 + 0.6 * aRand.w) * uSize * uPR * persp * pow(uZoom, 0.55);
  gl_PointSize = max(size * (1.0 + lit * uHiAmt * 0.8), 1.0);
}`;

/* uAdd blends between ink (0: opaque dots, as the bar is drawn) and light (1: additive glow on the dark). */
const FRAGMENT = `
precision mediump float;
varying vec4 vCol;
uniform float uAdd;
void main() {
  vec2 c = gl_PointCoord - 0.5;
  float d = dot(c, c) * 4.0;
  if (d > 1.0) discard;
  float soft = exp(-d * 2.2);
  float hard = 1.0 - smoothstep(0.7, 1.0, d);
  float a = vCol.a * mix(hard, soft, uAdd);
  gl_FragColor = vec4(vCol.rgb * a, a * (1.0 - uAdd));
}`;

/** Writes a layout: positions are x, y, z per point; colors are r, g, b, a. */
export type Fill = (to: Float32Array, color: Float32Array, delay: Float32Array, count: number) => void;

export type MorphOptions = {
  duration?: number;
  /** How far the points' start times are staggered, 0 to 0.9. */
  spread?: number;
  /** Pixels a point is thrown off its path mid-flight. */
  burst?: number;
  /** Pixels of turbulence mid-flight. */
  chaos?: number;
  onComplete?: () => void;
};

const UNIFORMS = ["uProgress", "uSpread", "uTime", "uNoise", "uBurst", "uChaos", "uSize", "uPR", "uAlpha", "uRes", "uAdd", "uRot", "uPivot", "uAnchor", "uZoom", "uDist", "uHi", "uHiAmt"] as const;
type UniformName = (typeof UNIFORMS)[number];

function mulberry32(seed: number) {
  let a = seed;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function prefersReducedMotion(): boolean {
  return typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;
}

/** The random numbers every point carries: four per point, the same on every run. */
export function makeRand(count: number): Float32Array {
  const rand = new Float32Array(count * 4);
  const random = mulberry32(99);
  for (let i = 0; i < rand.length; i++) {
    rand[i] = random();
  }
  return rand;
}

export class ParticleField {
  readonly capacity: number;
  count = 0;
  /**
   * Live values the shaders read; tween them freely. `back` is the dark ground painted behind the points,
   * 0 (see-through) to 1: additive light needs something to add to. `hi*` light up one run of points.
   */
  readonly u = { progress: 1, spread: 0, noise: 0, burst: 0, chaos: 0, size: 2, alpha: 1, add: 0, back: 0, hiStart: 0, hiCount: 0, hiAmt: 0 };
  readonly rand: Float32Array;
  /** The camera. Null draws the stage as it is, pixel for pixel. */
  view: View | null = null;

  private readonly gl: WebGLRenderingContext;
  private readonly canvas: HTMLCanvasElement;
  private readonly from: Float32Array;
  private readonly to: Float32Array;
  private readonly colorFrom: Float32Array;
  private readonly colorTo: Float32Array;
  private readonly delay: Float32Array;
  private readonly buffers: Record<"from" | "to" | "colorFrom" | "colorTo" | "delay", WebGLBuffer>;
  private readonly locations = {} as Record<UniformName, WebGLUniformLocation | null>;
  private readonly reducedMotion: boolean;
  private tween: gsap.core.Tween | null = null;
  private frame = 0;
  private started = performance.now();
  private width = 1;
  private height = 1;
  private pixelRatio = 1;

  constructor(canvas: HTMLCanvasElement, capacity: number) {
    const gl = canvas.getContext("webgl", { alpha: true, premultipliedAlpha: true, antialias: false });
    if (!gl) {
      throw new Error("WebGL is not available");
    }
    this.gl = gl;
    this.canvas = canvas;
    this.capacity = capacity;
    this.reducedMotion = prefersReducedMotion();
    this.from = new Float32Array(capacity * 3);
    this.to = new Float32Array(capacity * 3);
    this.colorFrom = new Float32Array(capacity * 4);
    this.colorTo = new Float32Array(capacity * 4);
    this.delay = new Float32Array(capacity);
    this.rand = makeRand(capacity);

    const program = gl.createProgram();
    const compile = (type: number, source: string) => {
      const shader = gl.createShader(type);
      if (!shader || !program) {
        throw new Error("WebGL shader could not be created");
      }
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
        throw new Error("WebGL shader failed: " + gl.getShaderInfoLog(shader));
      }
      gl.attachShader(program, shader);
    };
    compile(gl.VERTEX_SHADER, VERTEX);
    compile(gl.FRAGMENT_SHADER, FRAGMENT);
    if (!program) {
      throw new Error("WebGL program could not be created");
    }
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      throw new Error("WebGL program failed: " + gl.getProgramInfoLog(program));
    }
    gl.useProgram(program);
    for (const name of UNIFORMS) {
      this.locations[name] = gl.getUniformLocation(program, name);
    }
    const attribute = (name: string, size: number, data: Float32Array, usage: number) => {
      const buffer = gl.createBuffer();
      if (!buffer) {
        throw new Error("WebGL buffer could not be created");
      }
      const location = gl.getAttribLocation(program, name);
      gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
      gl.bufferData(gl.ARRAY_BUFFER, data, usage);
      gl.enableVertexAttribArray(location);
      gl.vertexAttribPointer(location, size, gl.FLOAT, false, 0, 0);
      return buffer;
    };
    this.buffers = {
      from: attribute("aFrom", 3, this.from, gl.DYNAMIC_DRAW),
      to: attribute("aTo", 3, this.to, gl.DYNAMIC_DRAW),
      colorFrom: attribute("aColFrom", 4, this.colorFrom, gl.DYNAMIC_DRAW),
      colorTo: attribute("aColTo", 4, this.colorTo, gl.DYNAMIC_DRAW),
      delay: attribute("aDelay", 1, this.delay, gl.DYNAMIC_DRAW),
    };
    attribute("aRand", 4, this.rand, gl.STATIC_DRAW);
    attribute("aIndex", 1, Float32Array.from({ length: capacity }, (_, i) => i), gl.STATIC_DRAW);
    gl.disable(gl.DEPTH_TEST);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    this.loop = this.loop.bind(this);
  }

  /** True while points are still travelling to their layout. */
  get moving(): boolean {
    return this.u.progress < 1;
  }

  resize(width: number, height: number) {
    this.width = Math.max(1, width);
    this.height = Math.max(1, height);
    this.pixelRatio = Math.min(window.devicePixelRatio || 1, 2);
    this.canvas.width = Math.round(this.width * this.pixelRatio);
    this.canvas.height = Math.round(this.height * this.pixelRatio);
    this.gl.viewport(0, 0, this.canvas.width, this.canvas.height);
  }

  start() {
    if (!this.frame) {
      this.frame = requestAnimationFrame(this.loop);
    }
  }

  destroy() {
    cancelAnimationFrame(this.frame);
    this.frame = 0;
    this.tween?.kill();
  }

  /** Jump straight to a layout, with no transition. */
  place(count: number, fill: Fill) {
    this.tween?.kill();
    this.tween = null;
    this.count = Math.min(count, this.capacity);
    fill(this.to, this.colorTo, this.delay, this.count);
    this.from.set(this.to);
    this.colorFrom.set(this.colorTo);
    this.u.progress = 1;
    this.u.spread = 0;
    this.u.burst = 0;
    this.u.chaos = 0;
    this.upload();
  }

  /** Morph from wherever the points are now to a new layout. */
  morph(fill: Fill, options: MorphOptions = {}) {
    this.snapshot();
    fill(this.to, this.colorTo, this.delay, this.count);
    this.u.spread = options.spread ?? 0.3;
    this.u.burst = options.burst ?? 0;
    this.u.chaos = options.chaos ?? 0;
    this.u.progress = 0;
    this.upload();
    this.tween?.kill();
    const duration = options.duration ?? 1.8;
    this.tween = gsap.to(this.u, {
      progress: 1,
      duration: this.reducedMotion ? Math.min(duration, 0.6) : duration,
      ease: "none",
      onComplete: options.onComplete,
    });
  }

  /** Bake the points' current, mid-flight state into the "from" buffers. */
  private snapshot() {
    const { progress, spread, burst } = this.u;
    if (progress >= 1) {
      this.from.set(this.to);
      this.colorFrom.set(this.colorTo);
      return;
    }
    const inv = 1 / Math.max(1 - spread, 1e-4);
    for (let i = 0; i < this.count; i++) {
      let p = (progress - this.delay[i] * spread) * inv;
      p = p < 0 ? 0 : p > 1 ? 1 : p;
      const e = p < 0.5 ? 4 * p * p * p : 1 - Math.pow(-2 * p + 2, 3) / 2;
      const i3 = i * 3;
      const i4 = i * 4;
      let x = this.from[i3] + (this.to[i3] - this.from[i3]) * e;
      let y = this.from[i3 + 1] + (this.to[i3 + 1] - this.from[i3 + 1]) * e;
      if (burst) {
        const k = Math.sin(Math.PI * e) * burst * (0.25 + this.rand[i4 + 3]);
        x += (this.rand[i4] * 2 - 1) * k;
        y += (this.rand[i4 + 1] * 2 - 1) * k;
      }
      this.from[i3] = x;
      this.from[i3 + 1] = y;
      this.from[i3 + 2] += (this.to[i3 + 2] - this.from[i3 + 2]) * e;
      for (let c = 0; c < 4; c++) {
        this.colorFrom[i4 + c] += (this.colorTo[i4 + c] - this.colorFrom[i4 + c]) * e;
      }
    }
  }

  private upload() {
    const { gl } = this;
    const send = (buffer: WebGLBuffer, data: Float32Array) => {
      gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, data);
    };
    send(this.buffers.from, this.from);
    send(this.buffers.to, this.to);
    send(this.buffers.colorFrom, this.colorFrom);
    send(this.buffers.colorTo, this.colorTo);
    send(this.buffers.delay, this.delay);
  }

  private loop(now: number) {
    this.frame = requestAnimationFrame(this.loop);
    const { gl, u, locations, view } = this;
    gl.clearColor((7 / 255) * u.back, (10 / 255) * u.back, (18 / 255) * u.back, u.back);
    gl.clear(gl.COLOR_BUFFER_BIT);
    if (!this.count) {
      return;
    }
    gl.uniform1f(locations.uProgress, u.progress);
    gl.uniform1f(locations.uSpread, u.spread);
    gl.uniform1f(locations.uTime, (now - this.started) / 1000);
    gl.uniform1f(locations.uNoise, this.reducedMotion ? 0 : u.noise);
    gl.uniform1f(locations.uBurst, u.burst);
    gl.uniform1f(locations.uChaos, this.reducedMotion ? 0 : u.chaos);
    gl.uniform1f(locations.uSize, u.size);
    gl.uniform1f(locations.uPR, this.pixelRatio);
    gl.uniform1f(locations.uAlpha, u.alpha);
    gl.uniform1f(locations.uAdd, u.add);
    gl.uniform2f(locations.uRes, this.width, this.height);
    gl.uniform4f(locations.uRot, view?.cosYaw ?? 1, view?.sinYaw ?? 0, view?.cosPitch ?? 1, view?.sinPitch ?? 0);
    gl.uniform2f(locations.uPivot, view?.pivotX ?? 0, view?.pivotY ?? 0);
    gl.uniform2f(locations.uAnchor, view?.anchorX ?? 0, view?.anchorY ?? 0);
    gl.uniform1f(locations.uZoom, view?.zoom ?? 1);
    gl.uniform1f(locations.uDist, view?.distance ?? 2000);
    gl.uniform2f(locations.uHi, u.hiStart, u.hiCount);
    gl.uniform1f(locations.uHiAmt, u.hiAmt);
    gl.drawArrays(gl.POINTS, 0, this.count);
  }
}

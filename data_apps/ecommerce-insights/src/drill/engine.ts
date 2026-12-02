import { gsap } from "gsap";

/**
 * The particle field: one WebGL point per dollar. Every transition is a morph between two full sets of
 * positions and colors, interpolated in the vertex shader, and always starts from wherever the points are.
 * Positions are CSS pixels of the viewport, origin top-left.
 */

const VERTEX = `
precision highp float;
attribute vec2 aFrom;
attribute vec2 aTo;
attribute vec4 aColFrom;
attribute vec4 aColTo;
attribute float aDelay;
attribute vec4 aRand;
uniform float uProgress, uSpread, uTime, uNoise, uBurst, uChaos, uSize, uPR, uAlpha;
uniform vec2 uRes;
uniform vec2 uMouse;
uniform float uMouseR, uMouseF;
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
  vec2 pos = mix(aFrom, aTo, e);
  pos += (aRand.xy * 2.0 - 1.0) * (bump * uBurst * (0.25 + aRand.w));
  if (uChaos > 0.001) {
    vec2 q = pos * 0.007;
    float tt = uTime * 0.3;
    pos += (vec2(vnoise(q + vec2(tt, 1.7 + aRand.z * 3.0)), vnoise(q + vec2(5.2 + aRand.z, tt))) - 0.5) * (uChaos * bump * 2.0);
  }
  pos += vec2(sin(uTime * 0.9 + aRand.x * 6.2832), sin(uTime * 0.73 + aRand.y * 6.2832)) * (uNoise * (0.4 + aRand.w));
  if (uMouseF > 0.0001) {
    vec2 d = pos - uMouse;
    float dist = length(d);
    float f = 1.0 - smoothstep(0.0, uMouseR, dist);
    pos += (dist > 0.001 ? d / dist : vec2(0.0)) * (f * f * uMouseF);
  }
  vec2 clip = pos / uRes * 2.0 - 1.0;
  gl_Position = vec4(clip.x, -clip.y, 0.0, 1.0);
  vCol = mix(aColFrom, aColTo, e);
  vCol.a *= uAlpha;
  gl_PointSize = max((0.7 + 0.6 * aRand.w) * uSize * uPR, 1.0);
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

const UNIFORMS = ["uProgress", "uSpread", "uTime", "uNoise", "uBurst", "uChaos", "uSize", "uPR", "uAlpha", "uRes", "uMouse", "uMouseR", "uMouseF", "uAdd"] as const;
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

export class ParticleField {
  readonly capacity: number;
  count = 0;
  /** Live values the vertex shader reads; tween them freely. */
  /** `back` is the dark ground painted behind the points, 0 (see-through) to 1: additive light needs something to add to. */
  readonly u = { progress: 1, spread: 0, noise: 0, burst: 0, chaos: 0, size: 2, alpha: 1, add: 0, back: 0, mouseX: -9999, mouseY: -9999, mouseR: 64, mouseF: 0 };
  readonly rand: Float32Array;

  private readonly gl: WebGLRenderingContext;
  private readonly canvas: HTMLCanvasElement;
  private readonly from: Float32Array;
  private readonly to: Float32Array;
  private readonly colorFrom: Float32Array;
  private readonly colorTo: Float32Array;
  private readonly delay: Float32Array;
  private readonly buffers: Record<"from" | "to" | "colorFrom" | "colorTo" | "delay" | "rand", WebGLBuffer>;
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
    this.from = new Float32Array(capacity * 2);
    this.to = new Float32Array(capacity * 2);
    this.colorFrom = new Float32Array(capacity * 4);
    this.colorTo = new Float32Array(capacity * 4);
    this.delay = new Float32Array(capacity);
    this.rand = new Float32Array(capacity * 4);
    const random = mulberry32(99);
    for (let i = 0; i < this.rand.length; i++) {
      this.rand[i] = random();
    }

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
      from: attribute("aFrom", 2, this.from, gl.DYNAMIC_DRAW),
      to: attribute("aTo", 2, this.to, gl.DYNAMIC_DRAW),
      colorFrom: attribute("aColFrom", 4, this.colorFrom, gl.DYNAMIC_DRAW),
      colorTo: attribute("aColTo", 4, this.colorTo, gl.DYNAMIC_DRAW),
      delay: attribute("aDelay", 1, this.delay, gl.DYNAMIC_DRAW),
      rand: attribute("aRand", 4, this.rand, gl.STATIC_DRAW),
    };
    gl.disable(gl.DEPTH_TEST);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.clearColor(0, 0, 0, 0);
    this.loop = this.loop.bind(this);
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
      const i2 = i * 2;
      const i4 = i * 4;
      let x = this.from[i2] + (this.to[i2] - this.from[i2]) * e;
      let y = this.from[i2 + 1] + (this.to[i2 + 1] - this.from[i2 + 1]) * e;
      if (burst) {
        const k = Math.sin(Math.PI * e) * burst * (0.25 + this.rand[i4 + 3]);
        x += (this.rand[i4] * 2 - 1) * k;
        y += (this.rand[i4 + 1] * 2 - 1) * k;
      }
      this.from[i2] = x;
      this.from[i2 + 1] = y;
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
    const { gl, u, locations } = this;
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
    gl.uniform2f(locations.uMouse, u.mouseX, u.mouseY);
    gl.uniform1f(locations.uMouseR, u.mouseR);
    gl.uniform1f(locations.uMouseF, this.reducedMotion ? 0 : u.mouseF);
    gl.drawArrays(gl.POINTS, 0, this.count);
  }
}

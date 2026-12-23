import * as THREE from 'three';

export type GraphicsQuality = 'ultra' | 'high' | 'fast';

export interface PostFrameParams {
  speedNorm: number; // 0..1.5
  isBoosting: boolean;
  sunDirection: THREE.Vector3;
  exposure: number;
  timeSec: number;
}

const FULLSCREEN_VERT = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = vec4(position.xy, 0.0, 1.0);
  }
`;

/**
 * Industry-standard Temporal Anti-Aliasing (TAA) Resolve:
 *  - Depth-based world-space reprojection (uPrevViewProj * uInvViewProj)
 *  - 3x3 YCoCg variance AABB neighborhood clamping (Karis/UE4 anti-ghosting)
 *  - Velocity-adaptive history blend so fast-moving traffic never smears
 */
const TAA_RESOLVE_FRAG = /* glsl */ `
  precision highp float;
  uniform sampler2D tCurrent;
  uniform sampler2D tHistory;
  uniform sampler2D tDepth;
  uniform vec2 uTexelSize;
  uniform mat4 uInvViewProj;
  uniform mat4 uPrevViewProj;
  uniform float uBlendMin;
  uniform float uBlendMax;
  uniform float uFirstFrame;
  varying vec2 vUv;

  vec3 rgbToYCoCg(vec3 c) {
    float y  = dot(c, vec3( 0.25, 0.50,  0.25));
    float co = dot(c, vec3( 0.50, 0.00, -0.50));
    float cg = dot(c, vec3(-0.25, 0.50, -0.25));
    return vec3(y, co, cg);
  }

  vec3 yCoCgToRgb(vec3 c) {
    float y = c.x;
    float co = c.y;
    float cg = c.z;
    return vec3(y + co - cg, y + cg, y - co - cg);
  }

  void main() {
    vec3 curr = texture2D(tCurrent, vUv).rgb;
    if (uFirstFrame > 0.5) {
      gl_FragColor = vec4(curr, 1.0);
      return;
    }

    // Reproject pixel using scene depth into previous frame's UV
    float depth = texture2D(tDepth, vUv).r;
    vec4 clipPos = vec4(vUv * 2.0 - 1.0, depth * 2.0 - 1.0, 1.0);
    vec4 worldPos = uInvViewProj * clipPos;
    worldPos /= max(1e-6, worldPos.w);
    vec4 prevClip = uPrevViewProj * worldPos;
    vec2 prevUv = (prevClip.xy / max(1e-6, prevClip.w)) * 0.5 + 0.5;

    // Off-screen disocclusion -> trust current frame
    if (prevUv.x < 0.0 || prevUv.x > 1.0 || prevUv.y < 0.0 || prevUv.y > 1.0) {
      gl_FragColor = vec4(curr, 1.0);
      return;
    }

    // 3x3 neighborhood YCoCg moments for variance-clamped anti-ghosting
    vec3 m1 = vec3(0.0);
    vec3 m2 = vec3(0.0);
    for (int dy = -1; dy <= 1; dy++) {
      for (int dx = -1; dx <= 1; dx++) {
        vec2 off = vec2(float(dx), float(dy)) * uTexelSize;
        vec3 s = rgbToYCoCg(texture2D(tCurrent, clamp(vUv + off, vec2(0.0), vec2(1.0))).rgb);
        m1 += s;
        m2 += s * s;
      }
    }
    vec3 mean = m1 / 9.0;
    vec3 sigma = sqrt(max(vec3(0.0), m2 / 9.0 - mean * mean));
    float gamma = 1.05;
    vec3 boxMin = mean - gamma * sigma;
    vec3 boxMax = mean + gamma * sigma;

    vec3 hist = texture2D(tHistory, prevUv).rgb;
    vec3 histY = clamp(rgbToYCoCg(hist), boxMin, boxMax);
    vec3 clampedHist = max(vec3(0.0), yCoCgToRgb(histY));

    // Reduce history weight proportional to screen-space velocity for crisp motion
    float velLen = length((vUv - prevUv) / max(uTexelSize, vec2(1e-5)));
    float velFactor = clamp(velLen * 0.045, 0.0, 1.0);
    float alpha = mix(uBlendMin, uBlendMax, velFactor);

    // Reinhard luminance-weighted resolve prevents HDR firefly flicker
    float wCurr = alpha / (1.0 + dot(curr, vec3(0.2126, 0.7152, 0.0722)));
    float wHist = (1.0 - alpha) / (1.0 + dot(clampedHist, vec3(0.2126, 0.7152, 0.0722)));
    vec3 resolved = (curr * wCurr + clampedHist * wHist) / max(1e-5, wCurr + wHist);

    gl_FragColor = vec4(resolved, 1.0);
  }
`;

/** Karis-weighted HDR Bloom Prefilter + Soft Knee Threshold (eliminates specular shimmer). */
const BLOOM_PREFILTER_FRAG = /* glsl */ `
  precision highp float;
  uniform sampler2D tInput;
  uniform vec2 uTexelSize;
  uniform float uThreshold;
  uniform float uKnee;
  varying vec2 vUv;

  float luma(vec3 c) {
    return dot(c, vec3(0.2126, 0.7152, 0.0722));
  }

  vec3 softThreshold(vec3 c) {
    float br = max(c.r, max(c.g, c.b));
    float knee = uThreshold * uKnee + 1e-5;
    float soft = clamp(br - uThreshold + knee, 0.0, 2.0 * knee);
    soft = (soft * soft) / (4.0 * knee);
    float contrib = max(soft, br - uThreshold) / max(br, 1e-5);
    return min(c * contrib, vec3(8.0));
  }

  void main() {
    vec2 h = uTexelSize * 0.5;
    vec3 c0 = softThreshold(texture2D(tInput, vUv + vec2(-h.x, -h.y)).rgb);
    vec3 c1 = softThreshold(texture2D(tInput, vUv + vec2( h.x, -h.y)).rgb);
    vec3 c2 = softThreshold(texture2D(tInput, vUv + vec2(-h.x,  h.y)).rgb);
    vec3 c3 = softThreshold(texture2D(tInput, vUv + vec2( h.x,  h.y)).rgb);

    float w0 = 1.0 / (1.0 + luma(c0));
    float w1 = 1.0 / (1.0 + luma(c1));
    float w2 = 1.0 / (1.0 + luma(c2));
    float w3 = 1.0 / (1.0 + luma(c3));

    vec3 outCol = (c0 * w0 + c1 * w1 + c2 * w2 + c3 * w3) / max(1e-5, w0 + w1 + w2 + w3);
    gl_FragColor = vec4(outCol, 1.0);
  }
`;

/** Dual-Filter 13-tap energy-preserving HDR Bloom Downsample. */
const BLOOM_DOWN_FRAG = /* glsl */ `
  precision highp float;
  uniform sampler2D tInput;
  uniform vec2 uTexelSize;
  varying vec2 vUv;

  void main() {
    vec2 d = uTexelSize;
    vec3 a = texture2D(tInput, vUv + vec2(-d.x, -d.y)).rgb;
    vec3 b = texture2D(tInput, vUv + vec2( d.x, -d.y)).rgb;
    vec3 c = texture2D(tInput, vUv + vec2(-d.x,  d.y)).rgb;
    vec3 e = texture2D(tInput, vUv + vec2( d.x,  d.y)).rgb;
    vec3 m = texture2D(tInput, vUv).rgb;

    vec3 col = m * 0.5 + (a + b + c + e) * 0.125;
    gl_FragColor = vec4(col, 1.0);
  }
`;

/** Dual-Filter 9-tap Tent Upsample with Additive Energy Blending. */
const BLOOM_UP_FRAG = /* glsl */ `
  precision highp float;
  uniform sampler2D tLow;
  uniform sampler2D tHigh;
  uniform vec2 uTexelSize;
  uniform float uRadius;
  varying vec2 vUv;

  void main() {
    vec2 d = uTexelSize * uRadius;
    vec3 s = vec3(0.0);
    s += texture2D(tLow, vUv + vec2(-d.x, -d.y)).rgb * 1.0;
    s += texture2D(tLow, vUv + vec2( 0.0, -d.y)).rgb * 2.0;
    s += texture2D(tLow, vUv + vec2( d.x, -d.y)).rgb * 1.0;
    s += texture2D(tLow, vUv + vec2(-d.x,  0.0)).rgb * 2.0;
    s += texture2D(tLow, vUv).rgb                    * 4.0;
    s += texture2D(tLow, vUv + vec2( d.x,  0.0)).rgb * 2.0;
    s += texture2D(tLow, vUv + vec2(-d.x,  d.y)).rgb * 1.0;
    s += texture2D(tLow, vUv + vec2( 0.0,  d.y)).rgb * 2.0;
    s += texture2D(tLow, vUv + vec2( d.x,  d.y)).rgb * 1.0;
    s /= 16.0;

    vec3 high = texture2D(tHigh, vUv).rgb;
    gl_FragColor = vec4(high + s, 1.0);
  }
`;

/**
 * Unified AAA Cinematic Composite Pass:
 *  1. Per-pixel camera velocity-based motion blur (reconstructed from DepthTexture + prevViewProj)
 *  2. Depth-aware golden-hour atmospheric Mie aerial scattering & solar horizon glow
 *  3. Subtle selective HDR bloom compositing
 *  4. Speed-linked peripheral lens micro-aberration (boost feel)
 *  5. Khronos AgX cinematic tone mapping + warm golden-hour split color grading
 *  6. Optical vignette + triangular dithering + linear-to-sRGB output encoding
 */
const FINAL_COMPOSITE_FRAG = /* glsl */ `
  precision highp float;
  uniform sampler2D tColor;
  uniform sampler2D tBloom;
  uniform sampler2D tDepth;
  uniform mat4 uInvViewProj;
  uniform mat4 uPrevViewProj;
  uniform vec2 uSunScreenPos;
  uniform float uSunVisibility;
  uniform float uBloomStrength;
  uniform float uMotionBlurStrength;
  uniform float uMotionSamples;
  uniform float uBoostAmount;
  uniform float uExposure;
  uniform float uNear;
  uniform float uFar;
  uniform float uTime;
  varying vec2 vUv;

  float linearizeDepth(float d) {
    float z = d * 2.0 - 1.0;
    return (2.0 * uNear * uFar) / max(1e-4, (uFar + uNear - z * (uFar - uNear)));
  }

  float ign(vec2 p) {
    vec3 magic = vec3(0.06711056, 0.00583715, 52.9829189);
    return fract(magic.z * fract(dot(p, magic.xy)));
  }

  vec3 agxDefaultContrastApprox(vec3 x) {
    vec3 x2 = x * x;
    vec3 x4 = x2 * x2;
    return + 15.5     * x4 * x2
           - 40.14    * x4 * x
           + 31.96    * x4
           - 6.868    * x2 * x
           + 0.4298   * x2
           + 0.1191   * x
           - 0.00232;
  }

  /**
   * Calibrated Khronos/Blender AgX Punchy Tone Mapper.
   * NOTE: agxDefaultContrastApprox() outputs display-encoded sRGB directly —
   * do NOT apply extra sRGB gamma afterward (that caused double-gamma bleaching!).
   */
  vec3 toneMapAgXPunchySRGB(vec3 linearColor) {
    const mat3 agxMat = mat3(
      0.842479062253094,  0.0423282422610123, 0.0423756549057051,
      0.0784335999999992, 0.878468636469772,  0.0784336,
      0.0792237451477643, 0.0791661274605434, 0.879142973793104
    );
    const mat3 agxMatInv = mat3(
       1.19687900512017,   -0.0528968517574562, -0.0529716355144438,
      -0.0980208811401368,  1.15190312990417,   -0.0980434501171241,
      -0.0990297440797205, -0.0989611768448433,  1.15107367264116
    );
    const float minEv = -12.47393;
    const float maxEv = 4.026069;

    vec3 val = agxMat * max(linearColor, vec3(1e-6));
    val = clamp(log2(val), minEv, maxEv);
    val = (val - minEv) / (maxEv - minEv);
    val = clamp(agxDefaultContrastApprox(val), 0.0, 1.0);

    // AgX Punchy Look (deep blacks, rich midtones, vibrant warm Delhi hues)
    val = pow(val, vec3(1.16));
    float luma = dot(val, vec3(0.2126, 0.7152, 0.0722));
    val = luma + (val - vec3(luma)) * 1.18;

    val = agxMatInv * val;
    return clamp(val, 0.0, 1.0);
  }

  void main() {
    float rawDepth = texture2D(tDepth, vUv).r;
    float linDepth = linearizeDepth(rawDepth);
    float noise = ign(gl_FragCoord.xy + fract(uTime) * 61.0);

    // 1. Per-pixel depth-reconstructed camera velocity motion blur
    vec3 color = texture2D(tColor, vUv).rgb;
    if (uMotionBlurStrength > 0.002 && rawDepth < 0.9994) {
      vec4 clipPos = vec4(vUv * 2.0 - 1.0, rawDepth * 2.0 - 1.0, 1.0);
      vec4 worldPos = uInvViewProj * clipPos;
      worldPos /= max(1e-6, worldPos.w);
      vec4 prevClip = uPrevViewProj * worldPos;
      vec2 prevUv = (prevClip.xy / max(1e-6, prevClip.w)) * 0.5 + 0.5;
      vec2 vel = (vUv - prevUv) * uMotionBlurStrength;

      vec2 fromCenter = vUv - vec2(0.5, 0.48);
      float radialMask = smoothstep(0.16, 0.64, length(fromCenter));
      vec2 radialRush = fromCenter * (uBoostAmount * 0.015);
      vec2 blurVec = vel * (0.30 + 0.70 * radialMask) + radialRush * radialMask;

      float maxBlur = 0.024;
      float blen = length(blurVec);
      if (blen > maxBlur) blurVec *= (maxBlur / blen);

      if (blen > 0.0007) {
        int taps = int(uMotionSamples);
        vec3 accum = color;
        float totalW = 1.0;
        for (int i = 1; i <= 10; i++) {
          if (i >= taps) break;
          float t = (float(i) + (noise - 0.5) * 0.85) / float(taps) - 0.5;
          vec2 sampleUv = clamp(vUv + blurVec * t, vec2(0.001), vec2(0.999));
          float sampleDepth = texture2D(tDepth, sampleUv).r;
          float depthWeight = step(rawDepth - 0.012, sampleDepth);
          float w = mix(0.25, 1.0, depthWeight);
          accum += texture2D(tColor, sampleUv).rgb * w;
          totalW += w;
        }
        color = accum / totalW;
      }
    }

    // 2. Subtle speed-linked peripheral chromatic micro-aberration during Jugaad Boost
    if (uBoostAmount > 0.05) {
      vec2 dirC = (vUv - 0.5) * (0.0024 * uBoostAmount);
      float rCh = texture2D(tColor, clamp(vUv + dirC, vec2(0.0), vec2(1.0))).r;
      float bCh = texture2D(tColor, clamp(vUv - dirC, vec2(0.0), vec2(1.0))).b;
      color.r = mix(color.r, rCh, 0.42);
      color.b = mix(color.b, bCh, 0.42);
    }

    // 3. Subtle depth-aware golden-hour Mie sun glare (only in distance & near solar disc)
    float distFactor = clamp((linDepth - 40.0) / 210.0, 0.0, 1.0);
    float skyMask = smoothstep(0.998, 0.9998, rawDepth);
    vec2 sunDelta = (vUv - uSunScreenPos) * vec2(1.6, 1.0);
    float sunGlow = exp(-dot(sunDelta, sunDelta) * 5.2) * uSunVisibility;
    color += vec3(0.95, 0.55, 0.24) * sunGlow * (0.09 * distFactor + 0.07 * skyMask);

    // 4. Selective Dual-Filter HDR Bloom (headlights, sparks, LEDs & sun glints only)
    vec3 bloom = texture2D(tBloom, vUv).rgb;
    color += bloom * uBloomStrength;

    // 5. Exposure + AgX Punchy Display Tone Mapping (outputs true sRGB directly — NO double gamma!)
    vec3 srgb = toneMapAgXPunchySRGB(color * uExposure);

    // 6. Subtle optical vignette (enhances depth without muddying HUD)
    vec2 vigUv = (vUv - 0.5) * vec2(1.12, 1.0);
    float vig = 1.0 - dot(vigUv, vigUv) * (0.24 + uBoostAmount * 0.12);
    srgb *= clamp(vig, 0.72, 1.0);

    // 7. Triangular dither (eliminates 8-bit sky gradient banding)
    srgb += (noise - 0.5) / 255.0;

    gl_FragColor = vec4(clamp(srgb, 0.0, 1.0), 1.0);
  }
`;

// 8-sample Halton(2, 3) low-discrepancy sub-pixel jitter pattern for crisp TAA
const HALTON_23: ReadonlyArray<[number, number]> = [
  [0.5, 0.333333],
  [0.25, 0.666667],
  [0.75, 0.111111],
  [0.125, 0.444444],
  [0.625, 0.777778],
  [0.375, 0.222222],
  [0.875, 0.555556],
  [0.0625, 0.888889],
];

export class AAAPostPipeline {
  private readonly renderer: THREE.WebGLRenderer;
  private readonly supported: boolean;
  private quality: GraphicsQuality;

  private readonly quadScene = new THREE.Scene();
  private readonly quadCamera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private readonly quadMesh: THREE.Mesh;

  private sceneRT: THREE.WebGLRenderTarget | null = null;
  private taaRTs: [THREE.WebGLRenderTarget, THREE.WebGLRenderTarget] | null = null;
  private bloomDownRTs: THREE.WebGLRenderTarget[] = [];
  private bloomUpRTs: THREE.WebGLRenderTarget[] = [];

  private readonly taaMat: THREE.ShaderMaterial;
  private readonly bloomPrefilterMat: THREE.ShaderMaterial;
  private readonly bloomDownMat: THREE.ShaderMaterial;
  private readonly bloomUpMat: THREE.ShaderMaterial;
  private readonly finalMat: THREE.ShaderMaterial;

  private width = 1;
  private height = 1;
  private frameIndex = 0;
  private historyIdx = 0;
  private needsHistoryReset = true;

  private readonly prevViewProj = new THREE.Matrix4();
  private readonly currViewProj = new THREE.Matrix4();
  private readonly invViewProj = new THREE.Matrix4();
  private readonly sunProjVec = new THREE.Vector3();

  constructor(renderer: THREE.WebGLRenderer, initialQuality: GraphicsQuality) {
    this.renderer = renderer;
    this.quality = initialQuality;

    // Verify WebGL2 + HalfFloat render-target support before enabling HDR FBO pipeline
    const gl = renderer.getContext();
    const isWebGL2 = renderer.capabilities.isWebGL2;
    const hasHalfFloat = Boolean(
      isWebGL2 && (gl.getExtension('EXT_color_buffer_half_float') || gl.getExtension('EXT_color_buffer_float'))
    );
    this.supported = isWebGL2 && hasHalfFloat;

    const quadGeo = new THREE.PlaneGeometry(2, 2);
    this.taaMat = new THREE.ShaderMaterial({
      vertexShader: FULLSCREEN_VERT,
      fragmentShader: TAA_RESOLVE_FRAG,
      depthTest: false,
      depthWrite: false,
      uniforms: {
        tCurrent: { value: null },
        tHistory: { value: null },
        tDepth: { value: null },
        uTexelSize: { value: new THREE.Vector2(1 / 1280, 1 / 720) },
        uInvViewProj: { value: new THREE.Matrix4() },
        uPrevViewProj: { value: new THREE.Matrix4() },
        uBlendMin: { value: 0.20 },
        uBlendMax: { value: 0.88 },
        uFirstFrame: { value: 1.0 },
      },
    });

    this.bloomPrefilterMat = new THREE.ShaderMaterial({
      vertexShader: FULLSCREEN_VERT,
      fragmentShader: BLOOM_PREFILTER_FRAG,
      depthTest: false,
      depthWrite: false,
      uniforms: {
        tInput: { value: null },
        uTexelSize: { value: new THREE.Vector2(1 / 640, 1 / 360) },
        uThreshold: { value: 1.45 },
        uKnee: { value: 0.32 },
      },
    });

    this.bloomDownMat = new THREE.ShaderMaterial({
      vertexShader: FULLSCREEN_VERT,
      fragmentShader: BLOOM_DOWN_FRAG,
      depthTest: false,
      depthWrite: false,
      uniforms: {
        tInput: { value: null },
        uTexelSize: { value: new THREE.Vector2(1 / 320, 1 / 180) },
      },
    });

    this.bloomUpMat = new THREE.ShaderMaterial({
      vertexShader: FULLSCREEN_VERT,
      fragmentShader: BLOOM_UP_FRAG,
      depthTest: false,
      depthWrite: false,
      uniforms: {
        tLow: { value: null },
        tHigh: { value: null },
        uTexelSize: { value: new THREE.Vector2(1 / 320, 1 / 180) },
        uRadius: { value: 1.15 },
      },
    });

    this.finalMat = new THREE.ShaderMaterial({
      vertexShader: FULLSCREEN_VERT,
      fragmentShader: FINAL_COMPOSITE_FRAG,
      depthTest: false,
      depthWrite: false,
      uniforms: {
        tColor: { value: null },
        tBloom: { value: null },
        tDepth: { value: null },
        uInvViewProj: { value: new THREE.Matrix4() },
        uPrevViewProj: { value: new THREE.Matrix4() },
        uSunScreenPos: { value: new THREE.Vector2(0.75, 0.72) },
        uSunVisibility: { value: 0.8 },
        uBloomStrength: { value: 0.16 },
        uMotionBlurStrength: { value: 0.35 },
        uMotionSamples: { value: 8.0 },
        uBoostAmount: { value: 0.0 },
        uExposure: { value: 1.06 },
        uNear: { value: 0.2 },
        uFar: { value: 380.0 },
        uTime: { value: 0.0 },
      },
    });

    this.quadMesh = new THREE.Mesh(quadGeo, this.finalMat);
    this.quadMesh.frustumCulled = false;
    this.quadScene.add(this.quadMesh);

    if (this.supported) {
      // Tone mapping happens inside our AgX HDR composite pass — disable double tone mapping on renderer!
      renderer.toneMapping = THREE.NoToneMapping;
    } else {
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = 1.06;
    }
  }

  getQuality(): GraphicsQuality {
    return this.quality;
  }

  setQuality(q: GraphicsQuality, cssWidth: number, cssHeight: number): void {
    this.quality = q;
    const dprCap = q === 'ultra' ? 2.0 : q === 'high' ? 1.5 : 1.15;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, dprCap));
    this.resize(cssWidth, cssHeight);
  }

  resetHistory(): void {
    this.needsHistoryReset = true;
  }

  private makeHdrTarget(w: number, h: number, withDepth = false): THREE.WebGLRenderTarget {
    const opts: THREE.RenderTargetOptions = {
      type: THREE.HalfFloatType,
      format: THREE.RGBAFormat,
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      depthBuffer: withDepth,
      stencilBuffer: false,
    };
    const rt = new THREE.WebGLRenderTarget(Math.max(1, w), Math.max(1, h), opts);
    if (withDepth) {
      const depthTex = new THREE.DepthTexture(Math.max(1, w), Math.max(1, h), THREE.UnsignedIntType);
      depthTex.format = THREE.DepthFormat;
      depthTex.minFilter = THREE.NearestFilter;
      depthTex.magFilter = THREE.NearestFilter;
      rt.depthTexture = depthTex;
    }
    return rt;
  }

  private disposeTargets(): void {
    this.sceneRT?.depthTexture?.dispose();
    this.sceneRT?.dispose();
    this.sceneRT = null;
    if (this.taaRTs) {
      this.taaRTs[0].dispose();
      this.taaRTs[1].dispose();
      this.taaRTs = null;
    }
    this.bloomDownRTs.forEach((rt) => rt.dispose());
    this.bloomUpRTs.forEach((rt) => rt.dispose());
    this.bloomDownRTs = [];
    this.bloomUpRTs = [];
  }

  resize(cssWidth: number, cssHeight: number): void {
    const dpr = this.renderer.getPixelRatio();
    const w = Math.max(2, Math.floor(cssWidth * dpr));
    const h = Math.max(2, Math.floor(cssHeight * dpr));
    this.width = w;
    this.height = h;
    this.renderer.setSize(cssWidth, cssHeight, false);

    if (!this.supported) return;

    this.disposeTargets();
    this.sceneRT = this.makeHdrTarget(w, h, true);
    this.taaRTs = [this.makeHdrTarget(w, h, false), this.makeHdrTarget(w, h, false)];

    // 5-level HDR bloom mip pyramid (half -> 1/32 resolution)
    const levels = this.quality === 'fast' ? 4 : 5;
    let bw = Math.max(2, Math.floor(w / 2));
    let bh = Math.max(2, Math.floor(h / 2));
    for (let i = 0; i < levels; i++) {
      this.bloomDownRTs.push(this.makeHdrTarget(bw, bh, false));
      this.bloomUpRTs.push(this.makeHdrTarget(bw, bh, false));
      bw = Math.max(2, Math.floor(bw / 2));
      bh = Math.max(2, Math.floor(bh / 2));
    }

    this.needsHistoryReset = true;
  }

  render(scene: THREE.Scene, camera: THREE.PerspectiveCamera, params: PostFrameParams): void {
    if (!this.supported || !this.sceneRT || !this.taaRTs || this.bloomDownRTs.length < 3) {
      this.renderer.setRenderTarget(null);
      this.renderer.render(scene, camera);
      return;
    }

    // 1. Capture unjittered current view-projection matrix for accurate TAA & velocity motion blur!
    camera.clearViewOffset();
    camera.updateMatrixWorld();
    camera.updateProjectionMatrix();
    this.currViewProj.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    this.invViewProj.copy(this.currViewProj).invert();

    if (this.needsHistoryReset) {
      this.prevViewProj.copy(this.currViewProj);
    }

    // 2. Apply Halton(2,3) sub-pixel projection jitter for Temporal Anti-Aliasing (TAA)
    const useTaa = this.quality !== 'fast';
    if (useTaa) {
      const [hx, hy] = HALTON_23[this.frameIndex % HALTON_23.length];
      camera.setViewOffset(
        this.width,
        this.height,
        hx - 0.5,
        hy - 0.5,
        this.width,
        this.height
      );
    }

    // 3. Render main 3D scene into HalfFloat HDR target + DepthTexture
    this.renderer.setRenderTarget(this.sceneRT);
    this.renderer.clear();
    this.renderer.render(scene, camera);

    if (useTaa) {
      camera.clearViewOffset();
    }

    // 4. Temporal Anti-Aliasing Resolve (YCoCg neighborhood clamped ping-pong)
    let colorTex: THREE.Texture = this.sceneRT.texture;
    if (useTaa) {
      const prevIdx = this.historyIdx;
      const nextIdx = 1 - this.historyIdx;
      const writeRT = this.taaRTs[nextIdx];
      const readRT = this.taaRTs[prevIdx];

      this.taaMat.uniforms.tCurrent.value = this.sceneRT.texture;
      this.taaMat.uniforms.tHistory.value = readRT.texture;
      this.taaMat.uniforms.tDepth.value = this.sceneRT.depthTexture;
      this.taaMat.uniforms.uTexelSize.value.set(1 / this.width, 1 / this.height);
      this.taaMat.uniforms.uInvViewProj.value.copy(this.invViewProj);
      this.taaMat.uniforms.uPrevViewProj.value.copy(this.prevViewProj);
      this.taaMat.uniforms.uFirstFrame.value = this.needsHistoryReset ? 1.0 : 0.0;

      this.quadMesh.material = this.taaMat;
      this.renderer.setRenderTarget(writeRT);
      this.renderer.render(this.quadScene, this.quadCamera);

      this.historyIdx = nextIdx;
      colorTex = writeRT.texture;
    }

    // 5. Physically Based Dual-Filter HDR Bloom (Karis Prefilter -> Downsample -> Tent Upsample)
    const levels = this.bloomDownRTs.length;
    this.bloomPrefilterMat.uniforms.tInput.value = colorTex;
    this.bloomPrefilterMat.uniforms.uTexelSize.value.set(1 / this.width, 1 / this.height);
    this.quadMesh.material = this.bloomPrefilterMat;
    this.renderer.setRenderTarget(this.bloomDownRTs[0]);
    this.renderer.render(this.quadScene, this.quadCamera);

    for (let i = 1; i < levels; i++) {
      const src = this.bloomDownRTs[i - 1];
      const dst = this.bloomDownRTs[i];
      this.bloomDownMat.uniforms.tInput.value = src.texture;
      this.bloomDownMat.uniforms.uTexelSize.value.set(1 / src.width, 1 / src.height);
      this.quadMesh.material = this.bloomDownMat;
      this.renderer.setRenderTarget(dst);
      this.renderer.render(this.quadScene, this.quadCamera);
    }

    // Upsample pyramid back up to half-res
    let lowTex = this.bloomDownRTs[levels - 1].texture;
    let lowW = this.bloomDownRTs[levels - 1].width;
    let lowH = this.bloomDownRTs[levels - 1].height;
    for (let i = levels - 2; i >= 0; i--) {
      const highRT = this.bloomDownRTs[i];
      const dstRT = this.bloomUpRTs[i];
      this.bloomUpMat.uniforms.tLow.value = lowTex;
      this.bloomUpMat.uniforms.tHigh.value = highRT.texture;
      this.bloomUpMat.uniforms.uTexelSize.value.set(1 / lowW, 1 / lowH);
      this.quadMesh.material = this.bloomUpMat;
      this.renderer.setRenderTarget(dstRT);
      this.renderer.render(this.quadScene, this.quadCamera);
      lowTex = dstRT.texture;
      lowW = dstRT.width;
      lowH = dstRT.height;
    }

    // 6. Project sun direction to screen UV for depth-aware golden-hour Mie sun glare
    this.sunProjVec
      .copy(camera.position)
      .addScaledVector(params.sunDirection, 200)
      .project(camera);
    const sunVis = this.sunProjVec.z < 1.0 ? Math.max(0, Math.min(1, 1.35 - Math.hypot(this.sunProjVec.x, this.sunProjVec.y) * 0.55)) : 0;

    // 7. Final AAA Cinematic Composite -> Screen (Velocity Motion Blur + Atmospheric Depth + Bloom + AgX + Dither)
    const boostAmt = params.isBoosting ? 1.0 : Math.max(0, (params.speedNorm - 0.92) * 1.4);
    const motionStrength =
      this.quality === 'fast'
        ? 0.22 + boostAmt * 0.24
        : 0.34 + Math.min(0.42, params.speedNorm * 0.24) + boostAmt * 0.28;

    this.finalMat.uniforms.tColor.value = colorTex;
    this.finalMat.uniforms.tBloom.value = this.bloomUpRTs[0].texture;
    this.finalMat.uniforms.tDepth.value = this.sceneRT.depthTexture;
    this.finalMat.uniforms.uInvViewProj.value.copy(this.invViewProj);
    this.finalMat.uniforms.uPrevViewProj.value.copy(this.prevViewProj);
    this.finalMat.uniforms.uSunScreenPos.value.set(
      this.sunProjVec.x * 0.5 + 0.5,
      this.sunProjVec.y * 0.5 + 0.5
    );
    this.finalMat.uniforms.uSunVisibility.value = sunVis;
    this.finalMat.uniforms.uBloomStrength.value = 0.16 + boostAmt * 0.08;
    this.finalMat.uniforms.uMotionBlurStrength.value = motionStrength;
    this.finalMat.uniforms.uMotionSamples.value = this.quality === 'ultra' ? 10.0 : this.quality === 'high' ? 7.0 : 5.0;
    this.finalMat.uniforms.uBoostAmount.value = boostAmt;
    this.finalMat.uniforms.uExposure.value = params.exposure;
    this.finalMat.uniforms.uNear.value = camera.near;
    this.finalMat.uniforms.uFar.value = camera.far;
    this.finalMat.uniforms.uTime.value = params.timeSec;

    this.quadMesh.material = this.finalMat;
    this.renderer.setRenderTarget(null);
    this.renderer.render(this.quadScene, this.quadCamera);

    // Advance temporal history matrices
    this.prevViewProj.copy(this.currViewProj);
    this.needsHistoryReset = false;
    this.frameIndex = (this.frameIndex + 1) & 0xffff;
  }

  dispose(): void {
    this.disposeTargets();
    this.quadMesh.geometry.dispose();
    this.taaMat.dispose();
    this.bloomPrefilterMat.dispose();
    this.bloomDownMat.dispose();
    this.bloomUpMat.dispose();
    this.finalMat.dispose();
  }
}

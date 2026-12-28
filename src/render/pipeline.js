import { HalfFloatType, NoToneMapping, PCFShadowMap, PerspectiveCamera, Scene, SRGBColorSpace, Uniform, WebGLRenderer } from 'three';
import {
  BlendFunction, BloomEffect, Effect, EffectAttribute, EffectComposer, EffectPass, RenderPass,
  SMAAEffect, ToneMappingEffect, ToneMappingMode, VignetteEffect,
} from 'postprocessing';
import { N8AOPostPass } from 'n8ao';

/** Radial blur growing towards the screen edges; the player's car in the middle stays sharp. */
class SpeedBlurEffect extends Effect {
  constructor() {
    super('SpeedBlur', /* glsl */ `
      uniform float strength;
      void mainImage(const in vec4 inputColor, const in vec2 uv, out vec4 outputColor) {
        vec2 dir = uv - vec2(0.5, 0.52);
        float amount = strength * smoothstep(0.16, 0.75, length(dir * vec2(1.0, 0.8)));
        if (amount < 0.0005) { outputColor = inputColor; return; }
        float jitter = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
        vec3 sum = vec3(0.0);
        for (int i = 0; i < 10; i++) sum += texture2D(inputBuffer, uv - dir * amount * (float(i) + jitter) / 10.0).rgb;
        outputColor = vec4(sum / 10.0, inputColor.a);
      }`, {
      attributes: EffectAttribute.CONVOLUTION,
      blendFunction: BlendFunction.SRC,
      uniforms: new Map([['strength', new Uniform(0)]]),
    });
  }
}

const QUALITY = {
  low: { pixelRatio: 1, ao: false, shadows: 1024 },
  medium: { pixelRatio: 1, ao: true, shadows: 2048 },
  high: { pixelRatio: 1.25, ao: true, shadows: 4096 },
};

export function createPipeline(canvas) {
  const renderer = new WebGLRenderer({ canvas, antialias: false, stencil: false, depth: false, powerPreference: 'high-performance' });
  renderer.outputColorSpace = SRGBColorSpace;
  renderer.toneMapping = NoToneMapping; // done in the composer
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = PCFShadowMap;

  const composer = new EffectComposer(renderer, { frameBufferType: HalfFloatType });
  const renderPass = new RenderPass();
  const ao = new N8AOPostPass(new Scene(), new PerspectiveCamera(), 1, 1);
  ao.configuration.aoRadius = 1.6;
  ao.configuration.distanceFalloff = 1;
  ao.configuration.intensity = 2.6;
  ao.configuration.halfRes = true;
  ao.setQualityMode('Low');
  const blur = new SpeedBlurEffect();
  // High threshold: only the sun, lamps and hard glints bloom, not whole body panels.
  const bloom = new BloomEffect({ luminanceThreshold: 2.2, luminanceSmoothing: 0.6, intensity: 0.55, mipmapBlur: true, radius: 0.7 });
  const lens = new EffectPass(undefined, blur, bloom);
  const grade = new EffectPass(undefined,
    new ToneMappingEffect({ mode: ToneMappingMode.NEUTRAL }),
    new VignetteEffect({ offset: 0.32, darkness: 0.42 }));
  const smaa = new EffectPass(undefined, new SMAAEffect());
  for (const pass of [renderPass, ao, lens, grade, smaa]) composer.addPass(pass);

  let quality = 'high';
  const resize = () => {
    renderer.setPixelRatio(Math.min(devicePixelRatio, QUALITY[quality].pixelRatio));
    composer.setSize(innerWidth, innerHeight);
  };
  addEventListener('resize', resize);
  resize();

  return {
    renderer,
    setView(scene, camera) {
      composer.setMainScene(scene);
      composer.setMainCamera(camera);
      ao.scene = scene; // N8AOPostPass ignores the composer's setters
      ao.camera = camera;
    },
    /** Takes a world from createWorld() (or nothing for the defaults, e.g. in the garage). */
    setLook({ exposure = 1, bloom: { threshold = 2.2, intensity = 0.55 } = {} } = {}) {
      renderer.toneMappingExposure = exposure; // the tone mapping effect reads it
      bloom.luminanceMaterial.threshold = threshold; bloom.intensity = intensity;
    },
    setSpeed(speed) { blur.uniforms.get('strength').value = Math.max(0, Math.min(1, (speed - 25) / 75)) * 0.07; },
    setQuality(q, sun) {
      quality = q;
      ao.enabled = QUALITY[q].ao;
      if (sun && sun.shadow.mapSize.x !== QUALITY[q].shadows) {
        sun.shadow.mapSize.set(QUALITY[q].shadows, QUALITY[q].shadows);
        sun.shadow.map?.dispose();
        sun.shadow.map = null;
      }
      resize();
    },
    render(dt) { composer.render(dt); },
  };
}

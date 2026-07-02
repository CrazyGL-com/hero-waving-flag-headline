import { jsx as _jsx, jsxs as _jsxs, Fragment as _Fragment } from "react/jsx-runtime";
import * as React from 'react';
import CrazyGLWrapper, { useHeroAnimationFrame, useHeroAssetGate, loadGoogleFont, useHeroReady, } from '@crazygl/core';
import metadata from './metadata.json';
import './style.css';
/* ─────────────────────────────────────────────────────────────────────────
   Waving Flag Headline

   Headline (or image) printed onto a tessellated cloth surface. The cloth
   waves in 3D under cinematic lighting; the cursor acts like a directional
   wind that pushes the cloth AWAY from the pointer like a real gust.

   Composition
     - PlaneGeometry(W, H, 200, 130) — dense tessellation so curl reads as
       smooth folds and printed letters stay crisp at silhouette bends.
     - MeshPhysicalMaterial with map = high-res print canvas (text drawn
       DIRECTLY at 8192 px on the cloth diffuse — no mask, no see-through
       cutout). The fabric base colour shows under the print's transparent
       regions; the print itself simply paints coloured glyphs on the cloth.
     - Material modes (mutated on the same instance so the shader injection
       is preserved):
         fabric     - matte canvas, procedural studio env, weave normal.
         shiny      - silk/satin: low roughness, warm sheen, clearcoat.
         reflective - mirror metal: metalness 1.0 + user-supplied HDRI.
     - Vertex shader injects three travelling Gerstner-like waves plus a
       pointer-driven gust force. Wind blows FROM the cursor: the closer a
       vertex is to the cursor in flag local-XY, the harder it gets pushed
       in the wind direction (Z displacement biased away). Wind force is
       smoothed both from pointer position AND pointer velocity.
     - Heading source has two modes:
         text  - rasterised at 8192 px onto the cloth as the printed glyphs.
         image - user supplies an image used as the print; HTML heading is
                 rendered next to the flag for accessibility + layout.
   ───────────────────────────────────────────────────────────────────── */
function parseHex(hex) {
    const h = (hex || '#ffffff').replace('#', '');
    const f = h.length === 3 ? h.split('').map((c) => c + c).join('') : h;
    const n = parseInt(f, 16);
    return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
}
function makeUniforms(THREE) {
    return {
        uTime: { value: 0 },
        uWindAmp: { value: 1 },
        uWindSpeed: { value: 1 },
        uFlagSheen: { value: 0.4 },
        uGust: { value: new THREE.Vector2(0, 0) },
        uPointerLocal: { value: new THREE.Vector2(0, 0) },
        uPointerWind: { value: 1 },
        uWindEnergy: { value: 0 },
        uAttachMode: { value: 0 },
        uFlagW: { value: 2.25 },
        uFlagH: { value: 1.95 },
        uPointerSpeed: { value: 0 },
        uPointerDir: { value: new THREE.Vector2(1, 0) },
        uPoleAwayDir: { value: new THREE.Vector2(1, 0) },
    };
}
// Pole-away vector: the direction the flag flutters when no cursor wind
// is acting. A real flag on a left-side pole flies to the RIGHT; banner
// from the top droops DOWN; etc. Used as the base wind direction so the
// flag never flutters BACK INTO the pole when the cursor stops.
function poleAwayFromEdge(edge) {
    if (edge === 'top')
        return { x: 0, y: -1 };
    if (edge === 'right')
        return { x: -1, y: 0 };
    if (edge === 'bottom')
        return { x: 0, y: 1 };
    if (edge === 'none')
        return { x: 1, y: 0 };
    // 'left' (default) — flag flies rightward.
    return { x: 1, y: 0 };
}
function WavingFlagHero(props) {
    const { size, input, reducedMotion, rootRef, 
    // Content
    contentMode = 'text', heading = 'CHAMPIONS NEVER REST', flagImage = 'https://crazygl.com/samples/logo1.png', 
    // CTA
    ctaLabel = 'Shop the drop', onCTAClick = '', ctaTextColor = '#0c0a08', ctaBgColor = '#f5e7a3', 
    // Flag dims
    flagWidth = 2.25, flagHeight = 1.3, attachmentEdge = 'left', 
    // Fabric
    fabricColor = '#c8362e', textColor = '#ffffff', materialMode = 'fabric', flagHDRI = 'https://crazygl.com/samples/hdri1.jpg', fabricRoughness = 0.6, fabricSheen = 0.4, shinyRoughness = 0.35, shinyClearcoat = 0.5, reflectiveRoughness = 0.15, envMapStrength = 1.5, 
    // Wind
    windStrength = 1, windSpeed = 5.5, pointerWindStrength = 1, 
    // Lighting
    keyLightIntensity = 1.55, fillLightIntensity = 0.45, ambientIntensity = 0.32, 
    // Background
    bgTop = '#1d2640', bgBottom = '#06080f', transparentBackground = false, 
    // Typography
    headingFontFamily = 'Inherit', headingFontWeight = '800', } = props;
    const canvasRef = React.useRef(null);
    const stateRef = React.useRef({
        THREE: null,
        renderer: null,
        scene: null,
        camera: null,
        pmrem: null,
        envProcedural: null,
        envHDRI: null,
        envHDRIKey: '',
        flagRoot: null,
        flagMesh: null,
        flagMat: null,
        flagGeom: null,
        printTex: null,
        imageTex: null,
        imageKey: '',
        weaveTex: null,
        keyLight: null,
        fillLight: null,
        ambient: null,
        bgPlane: null,
        bgMat: null,
        uTime: { value: 0 },
        uWindAmp: { value: 1 },
        uWindSpeed: { value: 1 },
        uFlagSheen: { value: 0.4 },
        uGust: { value: { x: 0, y: 0 } },
        uPointerLocal: { value: { x: 0, y: 0 } },
        uPointerWind: { value: 1 },
        uWindEnergy: { value: 0 },
        uAttachMode: { value: 0 },
        uFlagW: { value: 2.25 },
        uFlagH: { value: 1.95 },
        uPointerSpeed: { value: 0 },
        uPointerDir: { value: { x: 1, y: 0 } },
        uPoleAwayDir: { value: { x: 1, y: 0 } },
        flagW: 2.25,
        flagH: 1.95,
        attachMode: 0,
        poleAwayX: 1,
        poleAwayY: 0,
        currentMaterialMode: 'fabric',
        gustX: 0,
        gustY: 0,
        windEnergy: 0,
        pointerLocalX: 0,
        pointerLocalY: 0,
        prevInputX: 0.5,
        prevInputY: 0.5,
        velocityX: 0,
        velocityY: 0,
        smoothedSpeed: 0,
        smoothedDirX: 1,
        smoothedDirY: 0,
        transparent: false,
        ready: false,
        initialPrintBuilt: false,
    });
    useHeroReady(props);
    // Hold the hero "not ready" until the optional flag-image diffuse map and
    // the optional HDRI env map (GL textures the DOM can't observe) settle.
    // One gate per asset; opened immediately for modes that don't load them.
    const [imageReady, setImageReady] = React.useState(false);
    const [hdriReady, setHDRIReady] = React.useState(false);
    useHeroAssetGate(imageReady);
    useHeroAssetGate(hdriReady);
    React.useEffect(() => {
        const state = stateRef.current;
        // Each load helper invokes these on EVERY terminal path (success /
        // error / no-asset / already-cached), so the gate never hangs.
        state.onImageSettle = () => setImageReady(true);
        state.onHDRISettle = () => setHDRIReady(true);
        // Open gates for modes whose asset is never requested.
        if (!(contentMode === 'image' && flagImage))
            setImageReady(true);
        if (materialMode !== 'reflective' || !flagHDRI)
            setHDRIReady(true);
    }, [contentMode, flagImage, materialMode, flagHDRI]);
    // Monotonic epoch so the LATEST text-texture build wins even if an
    // earlier (slower) font fetch resolves after a newer selection.
    const texEpochRef = React.useRef(0);
    // Live mirror of the wrapper's size prop. The async init effect reads this
    // ref AFTER three.js has loaded so it can commit setSize / aspect even if
    // the size-effect already fired-and-bailed (state.renderer was still null
    // during its earlier run). Without this, a slow-loading three.js import
    // causes the size-effect to bail, never re-fire, and the print texture to
    // never bake — the user sees blank fabric until they resize the window.
    const latestSizeRef = React.useRef(null);
    latestSizeRef.current = {
        w: Math.max(1, Math.floor(size.width || 0)),
        h: Math.max(1, Math.floor(size.height || 0)),
    };
    // Load the configured display font early.
    React.useEffect(() => {
        if (headingFontFamily && headingFontFamily !== 'Inherit') {
            loadGoogleFont(headingFontFamily, { weights: ['400', '600', '700', '800', '900'] });
        }
    }, [headingFontFamily]);
    /* ───────────────────────── Three.js init ───────────────────────── */
    React.useEffect(() => {
        let cancelled = false;
        const canvas = canvasRef.current;
        if (!canvas)
            return;
        (async () => {
            let THREE;
            try {
                THREE = await import('three');
            }
            catch (err) {
                console.error('[waving-flag-headline] failed to load three:', err);
                return;
            }
            if (cancelled)
                return;
            const state = stateRef.current;
            state.THREE = THREE;
            Object.assign(state, makeUniforms(THREE));
            state.transparent = !!transparentBackground;
            const renderer = new THREE.WebGLRenderer({
                canvas,
                antialias: true,
                alpha: true, // always alpha-capable; honoured by setClearColor
                premultipliedAlpha: false,
                powerPreference: 'high-performance',
            });
            renderer.outputColorSpace = THREE.SRGBColorSpace;
            renderer.toneMapping = THREE.ACESFilmicToneMapping;
            renderer.toneMappingExposure = 1.05;
            // Cap raised to 2.5 so 3x-DPR devices (modern phones) don't get
            // noticeably downsampled — keeps the flag print crisp at the
            // silhouette folds across all displays without exploding pixel
            // count on 4x devices.
            renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2.5));
            // Clear with full transparency when transparent mode is on; otherwise
            // the background-gradient plane handles the visible backdrop.
            if (state.transparent) {
                renderer.setClearColor(0x000000, 0);
            }
            else {
                renderer.setClearColor(0x000000, 1);
            }
            state.renderer = renderer;
            state.pmrem = new THREE.PMREMGenerator(renderer);
            state.pmrem.compileEquirectangularShader?.();
            const scene = new THREE.Scene();
            scene.background = null;
            state.scene = scene;
            // Slightly tighter framing: FOV 32 + closer dolly fills more of the
            // canvas with the flag, so the user perceives more printed-glyph
            // pixels per screen pixel (less apparent "low-res" look).
            const camera = new THREE.PerspectiveCamera(32, 16 / 9, 0.05, 60);
            camera.position.set(0.3, 0.05, 3.45);
            camera.lookAt(0, 0, 0);
            state.camera = camera;
            state.uTime.value = 12.0;
            /* ── Background gradient plane — skipped when transparent ── */
            const bgGeom = new THREE.PlaneGeometry(60, 36);
            const bgMat = new THREE.ShaderMaterial({
                uniforms: {
                    u_top: { value: new THREE.Color(bgTop) },
                    u_bot: { value: new THREE.Color(bgBottom) },
                },
                vertexShader: /* glsl */ `
					varying vec2 vUv;
					void main(){
						vUv = uv;
						gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0);
					}
				`,
                fragmentShader: /* glsl */ `
					precision highp float;
					varying vec2 vUv;
					uniform vec3 u_top;
					uniform vec3 u_bot;
					void main(){
						vec2 c = vUv - 0.5;
						float r = length(c * vec2(1.15, 1.4));
						float v = 1.0 - smoothstep(0.30, 0.85, r) * 0.30;
						vec3 col = mix(u_bot, u_top, smoothstep(0.0, 1.0, vUv.y));
						col *= v;
						gl_FragColor = vec4(col, 1.0);
					}
				`,
                depthWrite: false,
                depthTest: false,
                side: THREE.DoubleSide,
            });
            const bgPlane = new THREE.Mesh(bgGeom, bgMat);
            bgPlane.position.set(0, 0, -8);
            bgPlane.renderOrder = -1000;
            bgPlane.visible = !state.transparent;
            scene.add(bgPlane);
            state.bgPlane = bgPlane;
            state.bgMat = bgMat;
            /* ── Lights ──────────────────────────────────────────────── */
            const key = new THREE.DirectionalLight(0xfff2dc, keyLightIntensity);
            key.position.set(-3.0, 3.0, 4.5);
            scene.add(key);
            state.keyLight = key;
            const fill = new THREE.DirectionalLight(0x9fb4ff, fillLightIntensity);
            fill.position.set(3.5, -1.5, 3.0);
            scene.add(fill);
            state.fillLight = fill;
            const amb = new THREE.HemisphereLight(0xb9c8ff, 0x1a1308, ambientIntensity);
            scene.add(amb);
            state.ambient = amb;
            /* ── Fabric weave normal map ─────────────────────────────── */
            state.weaveTex = buildWeaveNormalTexture(THREE, renderer);
            /* ── Studio environment for IBL ──────────────────────────── */
            state.envProcedural = buildProceduralEnv(THREE, state.pmrem);
            scene.environment = state.envProcedural;
            /* ── Print texture deferred to the size-effect.
               No placeholder is uploaded — the material's map is intentionally
               left null until the renderer has a real size AND committed its
               GL capabilities (anisotropy). Without that, the first GPU upload
               for the map would happen with the wrong-resolution / wrong-aniso
               settings and three.js would keep using that low-quality upload
               even after we later replaced state.printTex. ── */
            /* ── Flag material ───────────────────────────────────────── */
            const flagMat = new THREE.MeshPhysicalMaterial({
                color: new THREE.Color('#ffffff'),
                map: null,
                normalMap: state.weaveTex,
                roughness: 0.85,
                metalness: 0.0,
                side: THREE.DoubleSide,
                envMapIntensity: 1.0,
                transparent: false,
            });
            flagMat.normalScale = new THREE.Vector2(0.5, 0.5);
            flagMat.customProgramCacheKey = () => 'waving-flag-headline/gerstner-v3-fbm';
            const uTime = state.uTime;
            const uWindAmp = state.uWindAmp;
            const uWindSpeed = state.uWindSpeed;
            const uFlagSheen = state.uFlagSheen;
            const uGust = state.uGust;
            const uPointerLocal = state.uPointerLocal;
            const uPointerWind = state.uPointerWind;
            const uWindEnergy = state.uWindEnergy;
            const uAttachMode = state.uAttachMode;
            const uFlagW = state.uFlagW;
            const uFlagH = state.uFlagH;
            const uPointerSpeed = state.uPointerSpeed;
            const uPointerDir = state.uPointerDir;
            const uPoleAwayDir = state.uPoleAwayDir;
            flagMat.onBeforeCompile = (shader) => {
                shader.uniforms.uTime = uTime;
                shader.uniforms.uWindAmp = uWindAmp;
                shader.uniforms.uWindSpeed = uWindSpeed;
                shader.uniforms.uFlagSheen = uFlagSheen;
                shader.uniforms.uGust = uGust;
                shader.uniforms.uPointerLocal = uPointerLocal;
                shader.uniforms.uPointerWind = uPointerWind;
                shader.uniforms.uWindEnergy = uWindEnergy;
                shader.uniforms.uAttachMode = uAttachMode;
                shader.uniforms.uFlagW = uFlagW;
                shader.uniforms.uFlagH = uFlagH;
                shader.uniforms.uPointerSpeed = uPointerSpeed;
                shader.uniforms.uPointerDir = uPointerDir;
                shader.uniforms.uPoleAwayDir = uPoleAwayDir;
                shader.vertexShader = shader.vertexShader
                    .replace('#include <common>', [
                    '#include <common>',
                    'uniform float uTime;',
                    'uniform float uWindAmp;',
                    'uniform float uWindSpeed;',
                    'uniform vec2  uGust;',
                    'uniform vec2  uPointerLocal;',
                    'uniform float uPointerWind;',
                    'uniform float uWindEnergy;',
                    'uniform float uAttachMode;',
                    'uniform float uFlagW;',
                    'uniform float uFlagH;',
                    // Smooth pointer-driven wind field:
                    //   uPointerSpeed = smoothed scalar (flag-units/sec)
                    //   uPointerDir   = smoothed unit direction in flag-local
                    // Both are low-pass filtered in JS so the shader contribution
                    // is a continuous function of time — no discrete spawns, no
                    // popping. Wind amplitude scales with pointer speed.
                    'uniform float uPointerSpeed;',
                    'uniform vec2  uPointerDir;',
                    // Pole-away unit vector — opposite of the pinned edge. The
                    // ambient wave systems and the pointer-driven bow both use
                    // this as the base flow direction so wind never blows back
                    // into the pole. Pointer motion modulates (blends) the
                    // direction but cannot override the sign past 90 degrees.
                    'uniform vec2  uPoleAwayDir;',
                    'varying float vWfhFold;',
                    // Per-vertex hash so neighbouring verts pick up small phase
                    // offsets — kills the perfect-lockstep look.
                    'float wfhHash(vec2 p){',
                    '  p = fract(p * vec2(123.34, 456.21));',
                    '  p += dot(p, p + 45.32);',
                    '  return fract(p.x * p.y);',
                    '}',
                    // 2D value noise.
                    'float wfhVNoise(vec2 p){',
                    '  vec2 i = floor(p);',
                    '  vec2 f = fract(p);',
                    '  vec2 u = f*f*(3.0-2.0*f);',
                    '  float a = wfhHash(i);',
                    '  float b = wfhHash(i + vec2(1.0,0.0));',
                    '  float c = wfhHash(i + vec2(0.0,1.0));',
                    '  float d = wfhHash(i + vec2(1.0,1.0));',
                    '  return mix(mix(a,b,u.x), mix(c,d,u.x), u.y);',
                    '}',
                    // Multi-octave FBM (animated).
                    'float wfhFbm(vec2 p, float t){',
                    '  float v = 0.0;',
                    '  float a = 0.5;',
                    '  vec2  q = p;',
                    '  for (int i = 0; i < 4; i++) {',
                    '    v += a * (wfhVNoise(q + vec2(t * 0.6, -t * 0.4)) * 2.0 - 1.0);',
                    '    q *= 2.07;',
                    '    a *= 0.5;',
                    '  }',
                    '  return v;',
                    '}',
                    // Travelling wave: sin(k * dot(dir, p) - omega * t + phase).
                    // The MINUS sign in front of t is what makes peaks move in
                    // +dir over time. The previous +t reversed the travel
                    // direction so the waves moved into the pole instead of
                    // away from it.
                    'float wfhWaveZ(vec2 p, vec2 dir, float k, float amp, float phase, float t){',
                    '  return amp * sin(dot(dir, p) * k - t + phase);',
                    '}',
                    'vec2 wfhWaveGrad(vec2 p, vec2 dir, float k, float amp, float phase, float t){',
                    '  float c = amp * k * cos(dot(dir, p) * k - t + phase);',
                    '  return c * dir;',
                    '}',
                    // Smooth pointer-driven wind field. A single continuous
                    // bow-shaped wave anchored at the pointer's current local
                    // position, oriented along the smoothed wind direction. The
                    // bow rolls along the wind direction over time so the cloth
                    // surface ripples as if real wind were blowing through.
                    // Inputs uPointerLocal / uPointerSpeed / uPointerDir are all
                    // low-pass filtered in JS, so this is a continuous function
                    // of (p, t) — no discrete spawns, no popping. Faster cursor
                    // motion makes uPointerSpeed larger and the bow stronger;
                    // when the cursor stops, uPointerSpeed decays to 0 and the
                    // contribution smoothly fades to nothing.
                    'float wfhPointerWindZ(vec2 p, float t){',
                    '  vec2 dir = uPointerDir;',
                    '  vec2 q = p - uPointerLocal;',
                    '  vec2 perp = vec2(-dir.y, dir.x);',
                    '  float along = dot(q, dir);',
                    '  float across = dot(q, perp);',
                    // Center advects along the wind direction over time so the
                    // bow rolls across the flag like a real gust. 1.4 flag-units
                    // per second matches the previous gust-advection feel.
                    '  float bowPhase = t * 1.4;',
                    '  float center = along - bowPhase;',
                    // Anisotropic Gaussian: longer ALONG the wind axis (sigma
                    // ~0.9) and tighter ACROSS it (sigma ~0.7) so the bow reads
                    // as a streak / finger rather than a circle.
                    '  float falloff = exp(-(center * center) / 0.81) * exp(-(across * across) / 0.49);',
                    // Travelling ripple along the wind axis so the bow is not a
                    // dead blob — it reads as a wave passing through.
                    '  float ripple = sin(along * 4.2 - t * 6.0) * 0.5 + 0.5;',
                    // Amplitude coefficient bumped from -0.6 to -1.5 and we allow
                    // uPointerSpeed up to 6.0 (clamped in JS). At full speed +
                    // pointerWindStrength = 2 this produces dramatic FLAPPING bows
                    // that read as a real gust — not the gentle nudge the user
                    // reported. Negative because wind PUSHES the cloth away.
                    '  return -1.5 * uPointerSpeed * falloff * (0.7 + 0.3 * ripple);',
                    '}',
                    // Attached-edge falloff: amplitude is 0 at the pinned edge
                    // and ramps to 1 toward the free edge. Real flags barely
                    // move near the pole; the free corner whips around.
                    'float wfhAttachWeight(vec2 vUvLocal){',
                    '  if (uAttachMode < 0.5) {',
                    // Pole on the left — falloff covers the first ~35% of the
                    // flag width with a smooth ease so there is no visible seam.
                    '    return smoothstep(0.0, 0.35, vUvLocal.x);',
                    '  } else if (uAttachMode < 1.5) {',
                    // Banner from the top.
                    '    return smoothstep(0.0, 0.35, 1.0 - vUvLocal.y);',
                    '  }',
                    '  return 1.0;',
                    '}',
                ].join('\n'))
                    .replace('#include <begin_vertex>', [
                    '#include <begin_vertex>',
                    'vec2 wfhUv = uv;',
                    'float wfhAttach = wfhAttachWeight(wfhUv);',
                    'vec2 wfhP = vec2((wfhUv.x - 0.5) * uFlagW, (wfhUv.y - 0.5) * uFlagH);',
                    'float wfhT = uTime * uWindSpeed;',
                    // Smoothed pointer-bias direction (already constrained to
                    // roughly pole-away). Scaled small so ambient waves still
                    // flow in the pole-away baseline when cursor is idle.
                    'vec2 wfhG = uGust * 0.55;',
                    // Build a rotation matrix from uPoleAwayDir so the ambient
                    // wave-system directions ALWAYS flow away from the pole. The
                    // wave templates are authored as if pole-away = (1, 0); we
                    // rotate them into the actual pole-away frame.
                    'vec2 wfhPA = uPoleAwayDir;',
                    'mat2 wfhRot = mat2(wfhPA.x, wfhPA.y, -wfhPA.y, wfhPA.x);',
                    // Three independent wave systems, all rotated into the
                    // pole-away frame. Steeper amplitudes toward the free edge.
                    'vec2 dir1 = normalize(wfhRot * vec2( 1.0,  0.18) + wfhG);',
                    'vec2 dir2 = normalize(wfhRot * vec2( 0.85,-0.32) + wfhG * 0.7);',
                    'vec2 dir3 = normalize(wfhRot * vec2( 0.55, 0.55) + wfhG * 0.4);',
                    // Sharper drop-off near the attached edge: pow(attach, 1.6)
                    // keeps the near-pole area essentially flat while the free
                    // corner gets the full whip.
                    'float swell = pow(wfhAttach, 1.6);',
                    'float a1 = 0.21 * uWindAmp * swell;',
                    'float a2 = 0.110 * uWindAmp * swell;',
                    'float a3 = 0.030 * uWindAmp * swell;',
                    'float k1 = 3.1;',
                    'float k2 = 6.9;',
                    'float k3 = 4.5;',
                    // Smooth spatial phase modulation — breaks the "single sine"
                    // look without injecting per-vertex high-frequency hash noise.
                    // A hash-based jitter would give every vertex an independent
                    // phase, which interpolates fine for Z but produces random
                    // per-vertex NORMAL contributions that read as tiny spiky
                    // specular highlights on shiny / reflective materials.
                    // A smooth sin() of position keeps adjacent vertices in lockstep
                    // so the analytic normal gradient stays continuous.
                    'float phaseJitter = sin(wfhUv.x * 7.3 + wfhUv.y * 4.7) * 0.4;',
                    'float waveZ = 0.0;',
                    'waveZ += wfhWaveZ(wfhP, dir1, k1, a1, phaseJitter,        wfhT * 1.00);',
                    'waveZ += wfhWaveZ(wfhP, dir2, k2, a2, 1.3 + phaseJitter,  wfhT * 1.37);',
                    'waveZ += wfhWaveZ(wfhP, dir3, k3, a3, 2.7 + phaseJitter,  wfhT * 1.71);',
                    // FBM chaos layer — biggest contribution to the "no two
                    // frames look the same" feel. Scaled by swell so it
                    // vanishes near the pole, like a real flag. Lower
                    // spatial frequency keeps the chaos broad and smooth.
                    'float fbm = wfhFbm(wfhP * 0.9, wfhT * 0.45);',
                    'waveZ += 0.085 * uWindAmp * swell * fbm;',
                    // Smooth pointer-driven wind. A single continuous bow-shaped
                    // wave anchored at the smoothed pointer position, rolling
                    // along the smoothed wind direction. Amplitude scales with
                    // uPointerSpeed (low-pass-filtered cursor speed), so faster
                    // movement = stronger wind, slower = gentle, stopped = decays
                    // smoothly to zero. No discrete spawns, no popping.
                    'float gustsZ = wfhPointerWindZ(wfhP, wfhT) * uPointerWind * wfhAttach;',
                    // Sustained area-wide gust: uWindEnergy accumulates with
                    // pointer movement and decays exponentially (~0.8 s half-life),
                    // so a sweep of the cursor produces a wind that keeps blowing
                    // the whole flag for a moment after the cursor stops moving.
                    'float ambGust = 0.30 * uPointerWind * uWindEnergy * wfhAttach;',
                    'waveZ += gustsZ + ambGust * sin(dot(dir1, wfhP) * 2.2 + wfhT * 1.6);',
                    'transformed.z += waveZ;',
                    'vWfhFold = waveZ;',
                ].join('\n'))
                    .replace('#include <beginnormal_vertex>', [
                    '#include <beginnormal_vertex>',
                    'vec2 wfhUv_n = uv;',
                    'float wfhAttach_n = wfhAttachWeight(wfhUv_n);',
                    'vec2 wfhP_n = vec2((wfhUv_n.x - 0.5) * uFlagW, (wfhUv_n.y - 0.5) * uFlagH);',
                    'float wfhT_n = uTime * uWindSpeed;',
                    'vec2 wfhG_n = uGust * 0.55;',
                    // Match begin_vertex: rotate wave directions into the
                    // pole-away frame so the analytic normals agree exactly.
                    'vec2 wfhPA_n = uPoleAwayDir;',
                    'mat2 wfhRot_n = mat2(wfhPA_n.x, wfhPA_n.y, -wfhPA_n.y, wfhPA_n.x);',
                    'vec2 dirN1 = normalize(wfhRot_n * vec2( 1.0,  0.18) + wfhG_n);',
                    'vec2 dirN2 = normalize(wfhRot_n * vec2( 0.85,-0.32) + wfhG_n * 0.7);',
                    'vec2 dirN3 = normalize(wfhRot_n * vec2( 0.55, 0.55) + wfhG_n * 0.4);',
                    'float swell_n = pow(wfhAttach_n, 1.6);',
                    'float aN1 = 0.19  * uWindAmp * swell_n;',
                    'float aN2 = 0.100 * uWindAmp * swell_n;',
                    'float aN3 = 0.030 * uWindAmp * swell_n;',
                    // Match the smooth phase modulation used in begin_vertex so
                    // displacement and analytic normals agree exactly. Per-vertex
                    // hash jitter here would manifest as random per-vertex normals
                    // and tiny specular spikes across the cloth surface.
                    'float phaseJitter_n = sin(wfhUv_n.x * 7.3 + wfhUv_n.y * 4.7) * 0.4;',
                    'vec2 wfhGrad_n = vec2(0.0);',
                    'wfhGrad_n += wfhWaveGrad(wfhP_n, dirN1, 3.1,  aN1, phaseJitter_n,        wfhT_n * 1.00);',
                    'wfhGrad_n += wfhWaveGrad(wfhP_n, dirN2, 6.9,  aN2, 1.3 + phaseJitter_n,  wfhT_n * 1.37);',
                    'wfhGrad_n += wfhWaveGrad(wfhP_n, dirN3, 4.5,  aN3, 2.7 + phaseJitter_n,  wfhT_n * 1.71);',
                    // Finite-difference gradient of the FBM so the chaotic
                    // noise contributes to the analytic normals — that is
                    // what makes the printed text visibly bend with the cloth.
                    // FBM domain scale must match the displacement (0.9).
                    'float fbmEps = 0.04;',
                    'float fbmC = wfhFbm(wfhP_n * 0.9, wfhT_n * 0.45);',
                    'float fbmX = wfhFbm((wfhP_n + vec2(fbmEps, 0.0)) * 0.9, wfhT_n * 0.45);',
                    'float fbmY = wfhFbm((wfhP_n + vec2(0.0, fbmEps)) * 0.9, wfhT_n * 0.45);',
                    // Half-amplitude FBM normal contribution. The FBM displacement
                    // stays at full amplitude in begin_vertex (so the chaos shows
                    // in geometry), but its finite-difference gradient is damped
                    // here so adjacent vertices do not get whipsawed normals at
                    // octave boundaries — which read as spiky highlights on
                    // shiny / reflective materials.
                    // FBM contributes to the surface DISPLACEMENT at 0.085 *
                    // swell, but on low-roughness materials its high-frequency
                    // gradient produced visible speckle/pattern noise in the
                    // highlights and reflections. We damp the NORMAL-side
                    // FBM aggressively (0.08x of displacement amplitude) so
                    // the macro-shape stays chaotic but the per-pixel shading
                    // no longer reads the high-frequency content.
                    'float fbmAmp = 0.085 * uWindAmp * swell_n * 0.08;',
                    'vec2 fbmGrad = vec2((fbmX - fbmC), (fbmY - fbmC)) * (fbmAmp / fbmEps);',
                    'wfhGrad_n += fbmGrad;',
                    // Finite-difference gradient of the smooth pointer-wind field
                    // so the rolling bow contributes to analytic normals (specular
                    // highlights track the wave crest). A closed-form derivative
                    // is messy due to the Gaussian + sin ripple, so we sample
                    // wfhPointerWindZ at +/- eps and use forward differences.
                    // Damping of 0.6 prevents the ripple from producing spiky
                    // per-vertex normals on shiny / reflective.
                    'float gustEps = 0.05;',
                    'float gustC  = wfhPointerWindZ(wfhP_n, wfhT_n);',
                    'float gustXp = wfhPointerWindZ(wfhP_n + vec2(gustEps, 0.0), wfhT_n);',
                    'float gustYp = wfhPointerWindZ(wfhP_n + vec2(0.0, gustEps), wfhT_n);',
                    'vec2 gradGust = vec2((gustXp - gustC), (gustYp - gustC)) * (uPointerWind * wfhAttach_n * 0.6 / gustEps);',
                    'wfhGrad_n += gradGust;',
                    'objectNormal = normalize(vec3(-wfhGrad_n.x, -wfhGrad_n.y, 1.0));',
                ].join('\n'));
                // Fragment: keep stock map sampling (no contain-fit, no mask).
                // We only add trough self-shadowing + warm grazing sheen.
                shader.fragmentShader = shader.fragmentShader
                    .replace('#include <common>', [
                    '#include <common>',
                    'varying float vWfhFold;',
                    'uniform float uFlagSheen;',
                ].join('\n'))
                    .replace('#include <output_fragment>', [
                    '#include <output_fragment>',
                    'float wfhAO = clamp(vWfhFold * 2.6 + 1.0, 0.55, 1.18);',
                    'gl_FragColor.rgb *= wfhAO;',
                    'float wfhFres = pow(1.0 - clamp(dot(normalize(normal_), normalize(vViewPosition)), 0.0, 1.0), 4.0);',
                    'gl_FragColor.rgb += vec3(0.85, 0.78, 0.66) * wfhFres * (0.10 + 0.18 * uFlagSheen);',
                ].join('\n'));
            };
            state.flagMat = flagMat;
            state.currentMaterialMode = materialMode;
            applyMaterialMode(state, materialMode, {
                fabricRoughness, fabricSheen,
                shinyRoughness, shinyClearcoat,
                reflectiveRoughness, envMapStrength,
            });
            const flagRoot = new THREE.Group();
            scene.add(flagRoot);
            state.flagRoot = flagRoot;
            buildFlagGeometry(state, flagWidth, flagHeight, attachmentEdge);
            if (materialMode === 'reflective') {
                loadFlagHDRI(state, flagHDRI);
            }
            // If we started in image mode, fetch the print image now.
            if (contentMode === 'image' && flagImage) {
                loadFlagImage(state, flagImage);
            }
            state.ready = true;
            // FIRST-LOAD print bake — the previously-shipped fix relied on
            // `renderer.getSize()`, but that only returns non-zero AFTER the
            // size-effect calls setSize. If the size-effect fired BEFORE this
            // async init resolved, it bailed (state.renderer was null) and
            // then never re-fired because `size.width/height` haven't changed
            // since. Result: renderer.getSize() = (0,0), this fallback bailed,
            // and the print texture was never baked → user sees the blank
            // fabric "blur" until they resize the window.
            //
            // The REAL fix: the print canvas resolution does NOT depend on the
            // renderer size at all — it is solely a function of flagW/flagH
            // (see buildPrintCanvasTexture). The only renderer-dependent piece
            // is `getMaxAnisotropy()`, which is valid as soon as the WebGL
            // context is created (i.e. right now). So we can bake the print
            // texture unconditionally once init has finished — no size gate
            // needed. Then we also commit the canvas size from the wrapper's
            // latest `size` prop (read off the ref) so the renderer matches
            // the layout even if the size-effect already fired and bailed.
            const liveSize = latestSizeRef.current;
            if (liveSize && liveSize.w > 0 && liveSize.h > 0) {
                renderer.setSize(liveSize.w, liveSize.h, false);
                camera.aspect = liveSize.w / liveSize.h;
                camera.updateProjectionMatrix();
            }
            if (!state.initialPrintBuilt) {
                state.initialPrintBuilt = true;
                if (contentMode === 'text') {
                    rebuildPrintTexture(true);
                }
                else if (contentMode === 'image' && flagImage) {
                    loadFlagImage(state, flagImage);
                }
            }
        })();
        return () => {
            cancelled = true;
            const state = stateRef.current;
            if (state.flagMesh) {
                state.flagRoot?.remove(state.flagMesh);
                state.flagGeom?.dispose?.();
            }
            state.flagMat?.dispose?.();
            state.printTex?.dispose?.();
            state.imageTex?.dispose?.();
            state.weaveTex?.dispose?.();
            state.bgMat?.dispose?.();
            state.bgPlane?.geometry?.dispose?.();
            state.envProcedural?.dispose?.();
            state.envHDRI?.dispose?.();
            state.pmrem?.dispose?.();
            state.renderer?.dispose?.();
            state.renderer = null;
            state.scene = null;
            state.camera = null;
            state.pmrem = null;
            state.envProcedural = null;
            state.envHDRI = null;
            state.ready = false;
        };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);
    /* ── Resize ─────────────────────────────────────────────────────── */
    React.useEffect(() => {
        const state = stateRef.current;
        const renderer = state.renderer;
        const camera = state.camera;
        if (!renderer || !camera)
            return;
        const w = Math.max(1, Math.floor(size.width));
        const h = Math.max(1, Math.floor(size.height));
        renderer.setSize(w, h, false);
        camera.aspect = w / h;
        camera.updateProjectionMatrix();
        // FIRST-LOAD print bake. Init intentionally leaves state.flagMat.map
        // null because the renderer's GL capabilities (anisotropy in particular)
        // and pixel size aren't valid until setSize commits. Now that we have
        // a real size, bake the high-res print canvas with the correct
        // anisotropy. We gate on sane minimums (256x144) so any spurious tiny
        // first size never produces the wrong-resolution upload that three.js
        // would then keep on the GPU. Subsequent resizes are a no-op for the
        // bake because the canvas resolution is independent of the renderer
        // pixel size — but the FIRST run is essential so the user doesn't see
        // a blank or low-quality flag flash.
        if (state.ready && state.THREE && state.flagMat && !state.initialPrintBuilt && w >= 256 && h >= 144) {
            state.initialPrintBuilt = true;
            if (contentMode === 'text') {
                rebuildPrintTexture(true);
            }
            else if (contentMode === 'image' && flagImage) {
                loadFlagImage(state, flagImage);
            }
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [size.width, size.height]);
    /* ── Reactive: transparent background ──────────────────────────── */
    React.useEffect(() => {
        const state = stateRef.current;
        if (!state.renderer)
            return;
        state.transparent = !!transparentBackground;
        if (state.transparent) {
            state.renderer.setClearColor(0x000000, 0);
        }
        else {
            state.renderer.setClearColor(0x000000, 1);
        }
        if (state.bgPlane)
            state.bgPlane.visible = !state.transparent;
    }, [transparentBackground]);
    /* ── Reactive: bg colors ────────────────────────────────────────── */
    React.useEffect(() => {
        const state = stateRef.current;
        if (!state.bgMat)
            return;
        state.bgMat.uniforms.u_top.value.set(bgTop);
        state.bgMat.uniforms.u_bot.value.set(bgBottom);
    }, [bgTop, bgBottom]);
    /* ── Reactive: lights ──────────────────────────────────────────── */
    React.useEffect(() => {
        const state = stateRef.current;
        if (state.keyLight)
            state.keyLight.intensity = keyLightIntensity;
        if (state.fillLight)
            state.fillLight.intensity = fillLightIntensity;
        if (state.ambient)
            state.ambient.intensity = ambientIntensity;
    }, [keyLightIntensity, fillLightIntensity, ambientIntensity]);
    /* ── Reactive: material params (mode-specific) ─────────────────── */
    React.useEffect(() => {
        const state = stateRef.current;
        if (!state.flagMat)
            return;
        applyMaterialMode(state, materialMode, {
            fabricRoughness, fabricSheen,
            shinyRoughness, shinyClearcoat,
            reflectiveRoughness, envMapStrength,
        });
        state.uFlagSheen.value = fabricSheen;
    }, [
        materialMode,
        fabricRoughness, fabricSheen,
        shinyRoughness, shinyClearcoat,
        reflectiveRoughness, envMapStrength,
    ]);
    /* ── Reactive: print texture (text mode only) ───────────────────── */
    const rebuildPrintTexture = React.useCallback((immediate) => {
        const state = stateRef.current;
        if (!state.THREE || !state.flagMat)
            return;
        if (contentMode !== 'text')
            return;
        const apply = () => {
            const s = stateRef.current;
            if (!s.THREE || !s.flagMat)
                return;
            const tex = buildPrintCanvasTexture(s.THREE, s.renderer, {
                heading,
                fabricColor,
                textColor,
                fontFamily: headingFontFamily,
                fontWeight: headingFontWeight,
                flagW: s.flagW,
                flagH: s.flagH,
            });
            // IMPORTANT: dispose the previous texture BEFORE reassigning
            // state.printTex / flagMat.map. If the previous texture has
            // already been uploaded to the GPU, three.js will keep using
            // that GPU upload (with whatever resolution/anisotropy it had
            // at upload time) for any material still referencing the old
            // texture object. Disposing first guarantees the new texture's
            // upload is the only one bound to the material — eliminating
            // the "stays blurry until window resize" first-load bug.
            const prev = s.printTex;
            prev?.dispose?.();
            s.printTex = tex;
            s.flagMat.map = tex;
            s.flagMat.needsUpdate = true;
            // Force one render so the new texture is uploaded to the GPU
            // before the next rAF — without this the very first paint can
            // still pick up the placeholder/null map for one frame.
            if (s.renderer && s.scene && s.camera) {
                s.renderer.render(s.scene, s.camera);
            }
        };
        const epoch = ++texEpochRef.current;
        const isInherit = !headingFontFamily || headingFontFamily === 'Inherit';
        if (immediate)
            apply();
        if (isInherit || typeof document === 'undefined' || !document.fonts) {
            if (!immediate)
                apply();
            return;
        }
        const spec = `${headingFontWeight} 140px "${headingFontFamily}"`;
        document.fonts
            .load(spec, heading || 'Ag')
            .then(() => {
            if (epoch === texEpochRef.current)
                apply();
        })
            .catch(() => {
            console.warn(`[waving-flag-headline] could not load font "${headingFontFamily}" ${headingFontWeight}; using fallback`);
            if (epoch === texEpochRef.current && !immediate)
                apply();
        });
    }, [contentMode, heading, fabricColor, textColor, headingFontFamily, headingFontWeight]);
    React.useEffect(() => {
        const state = stateRef.current;
        if (!state.ready)
            return;
        if (contentMode === 'text') {
            rebuildPrintTexture(false);
        }
    }, [rebuildPrintTexture, contentMode]);
    /* ── Reactive: content mode + image url ─────────────────────────── */
    React.useEffect(() => {
        const state = stateRef.current;
        if (!state.ready || !state.flagMat)
            return;
        if (contentMode === 'image') {
            if (flagImage)
                loadFlagImage(state, flagImage);
        }
        else {
            // Re-bind the text-print texture and drop the image map.
            if (state.printTex) {
                state.flagMat.map = state.printTex;
                state.flagMat.needsUpdate = true;
            }
        }
    }, [contentMode, flagImage]);
    /* ── Reactive: flag dimensions / attach edge ───────────────────── */
    React.useEffect(() => {
        const state = stateRef.current;
        if (!state.THREE || !state.flagRoot)
            return;
        buildFlagGeometry(state, flagWidth, flagHeight, attachmentEdge);
        // In text mode, the print canvas aspect tracks the flag aspect, so
        // rebuild so glyphs don't squish on dim changes.
        if (state.ready && contentMode === 'text') {
            rebuildPrintTexture(true);
        }
    }, [flagWidth, flagHeight, attachmentEdge, contentMode, rebuildPrintTexture]);
    /* ── Reactive: HDRI URL (reflective mode only) ─────────────────── */
    React.useEffect(() => {
        const state = stateRef.current;
        if (!state.ready || !state.THREE || !state.pmrem)
            return;
        if (materialMode !== 'reflective')
            return;
        loadFlagHDRI(state, flagHDRI);
    }, [flagHDRI, materialMode]);
    /* ── Reactive: wind sliders ────────────────────────────────────── */
    React.useEffect(() => {
        const state = stateRef.current;
        state.uWindAmp.value = windStrength;
    }, [windStrength]);
    React.useEffect(() => {
        const state = stateRef.current;
        state.uWindSpeed.value = windSpeed;
    }, [windSpeed]);
    React.useEffect(() => {
        const state = stateRef.current;
        state.uPointerWind.value = pointerWindStrength;
    }, [pointerWindStrength]);
    /* ── rAF: drive uniforms + smooth the wind field + render ───────
       Two wind systems run in parallel:
         - Ambient sway: position + velocity combine into uGust (180 ms
           low-pass) which biases the directional waves; plus uWindEnergy
           (~0.8 s half-life) gives the whole flag a sustained ripple.
         - Pointer wind: a smooth bow-shaped wave whose amplitude tracks
           low-pass-filtered pointer speed (~80 ms) and whose direction
           tracks the low-pass-filtered velocity vector (~120 ms). No
           discrete spawns — the field is a continuous function of (x, t)
           so it never pops. Faster cursor = stronger bow; cursor stops =
           amplitude decays smoothly to zero with the same low-pass tau. */
    useHeroAnimationFrame(rootRef, ({ delta }) => {
        const state = stateRef.current;
        if (!state.ready || !state.renderer || !state.scene || !state.camera)
            return;
        const dt = reducedMotion ? 0 : Math.min(delta, 0.066);
        state.uTime.value += dt;
        // Frame-by-frame velocity: derive from input.x/y delta this frame
        // (NOT from pointer.vx/vy, which is between-event delta and latches
        // when the cursor stops). The velocity buffer decays naturally
        // each frame so a quick jerk produces a momentary kick.
        const ix = input ? input.x : 0.5;
        const iy = input ? input.y : 0.5;
        const dtSafe = Math.max(0.001, dt);
        const rawVx = (ix - state.prevInputX) / dtSafe;
        const rawVy = -((iy - state.prevInputY) / dtSafe);
        state.prevInputX = ix;
        state.prevInputY = iy;
        // Velocity low-pass (~120 ms tau) so a single fast frame doesn't
        // snap the gust. Without this the wind would feel twitchy.
        const velTau = 0.12;
        const velK = 1 - Math.exp(-dtSafe / velTau);
        state.velocityX += (rawVx - state.velocityX) * velK;
        state.velocityY += (rawVy - state.velocityY) * velK;
        // Position-based wind direction (centred coords, -1..+1). Y flipped
        // so cursor-up = wind blowing up.
        const px = input ? input.x * 2 - 1 : 0;
        const py = input ? -(input.y * 2 - 1) : 0;
        // Compose target wind force = pole-away baseline + position bias +
        // velocity kick. The pole-away baseline (0.35 magnitude) ensures the
        // ambient gust ALWAYS biases the flag's flutter outward, even when
        // the cursor is idle. Position and velocity then modulate around it.
        const tx = (state.poleAwayX * 0.35 + px * 0.5 + state.velocityX * 0.45) * pointerWindStrength;
        const ty = (state.poleAwayY * 0.35 + py * 0.5 + state.velocityY * 0.45) * pointerWindStrength;
        const tau = 0.18;
        const k = 1 - Math.exp(-dtSafe / tau);
        state.gustX += (tx - state.gustX) * k;
        state.gustY += (ty - state.gustY) * k;
        state.uGust.value.x = state.gustX;
        state.uGust.value.y = state.gustY;
        // Sustained "wind energy": pointer movement injects energy each frame,
        // then it decays exponentially with a ~0.8 s half-life (tau ≈ 1.15 s).
        // The shader uses this as an area-wide gust scalar so a sweep of the
        // cursor produces a wind that keeps the WHOLE flag rippling for a
        // moment after the cursor has stopped moving — instead of the
        // localized push vanishing the instant velocity drops to zero.
        const speed = Math.hypot(state.velocityX, state.velocityY);
        const energyInject = Math.min(2.0, speed * 0.45) * pointerWindStrength;
        const energyDecayTau = 1.15; // half-life ~0.8s
        const energyDecay = Math.exp(-dtSafe / energyDecayTau);
        state.windEnergy = state.windEnergy * energyDecay + energyInject * dtSafe * 2.2;
        if (state.windEnergy > 1.5)
            state.windEnergy = 1.5;
        state.uWindEnergy.value = state.windEnergy;
        // Pointer position in flag-local coords ([-W/2..+W/2], [-H/2..+H/2]).
        // We smooth toward it so a fast jump doesn't teleport the bow point.
        const lx = input ? (input.x - 0.5) * state.flagW : 0;
        const ly = input ? -(input.y - 0.5) * state.flagH : 0;
        state.pointerLocalX += (lx - state.pointerLocalX) * k;
        state.pointerLocalY += (ly - state.pointerLocalY) * k;
        state.uPointerLocal.value.x = state.pointerLocalX;
        state.uPointerLocal.value.y = state.pointerLocalY;
        // ── Smooth pointer-driven wind field ───────────────────────────
        // Replaces the old discrete gust ring buffer. We low-pass filter
        // BOTH the pointer's speed scalar AND its direction vector with a
        // short time constant so the shader receives a continuous wind that
        // never pops. Faster cursor motion smoothly raises uPointerSpeed
        // (the wind amplitude); when the cursor stops, the same low-pass
        // decays uPointerSpeed to 0 with the same tau, so the wind dies
        // down naturally instead of latching or vanishing instantly.
        // pointerWindStrength gates the amplitude so the customizer slider
        // still controls overall intensity (0 = no pointer wind).
        const rawSpeed = Math.hypot(state.velocityX * state.flagW * 0.5, state.velocityY * state.flagH * 0.5);
        const speedTau = 0.08; // ~80 ms: snappy but jitter-free
        const speedK = 1 - Math.exp(-dtSafe / speedTau);
        state.smoothedSpeed += (rawSpeed - state.smoothedSpeed) * speedK;
        // Smooth the velocity VECTOR (not just its magnitude) so the wind
        // direction rotates continuously as the cursor curves. A separate
        // tau (~120 ms) makes the direction lag slightly behind the speed
        // for a more inertial feel.
        const dirTau = 0.12;
        const dirK = 1 - Math.exp(-dtSafe / dirTau);
        state.smoothedDirX += (state.velocityX - state.smoothedDirX) * dirK;
        state.smoothedDirY += (state.velocityY - state.smoothedDirY) * dirK;
        const dirMag = Math.hypot(state.smoothedDirX, state.smoothedDirY);
        let dirNx = 1;
        let dirNy = 0;
        if (dirMag > 1e-4) {
            dirNx = state.smoothedDirX / dirMag;
            dirNy = state.smoothedDirY / dirMag;
        }
        // Upload to shader. pointerWindStrength still scales the effective
        // amplitude exactly as before: the shader uses uPointerSpeed and
        // multiplies the final contribution by uPointerWind (set from
        // pointerWindStrength). Clamp raised to 6.0 so a fast flick produces
        // a dramatic flapping bow — the user wants to FEEL the cloth being
        // blown. Combined with the shader's bumped -1.5 amplitude coefficient
        // this gives a max bow depth around 9 world units * falloff at the
        // hottest spot (fully scaled down by the Gaussian envelope to a
        // believable ~1.5 unit dent in practice).
        state.uPointerSpeed.value = Math.min(6.0, state.smoothedSpeed);
        // ── Direction blending: keep wind opposite to the pole ────────────
        // Base direction = uPoleAwayDir (e.g. (1,0) for left pole). The
        // cursor's velocity contributes a *bias* but cannot dominate the
        // direction — it modulates within ±40% of the pole-away axis. This
        // guarantees the flag never appears to flutter back into its pole.
        const cursorBias = Math.min(1, state.smoothedSpeed * 0.5);
        const wPa = 1 - cursorBias * 0.4;
        const wCu = cursorBias * 0.4;
        const blendVx = state.poleAwayX * wPa + dirNx * wCu;
        const blendVy = state.poleAwayY * wPa + dirNy * wCu;
        const blendLen = Math.hypot(blendVx, blendVy) || 1;
        state.uPointerDir.value.x = blendVx / blendLen;
        state.uPointerDir.value.y = blendVy / blendLen;
        state.renderer.render(state.scene, state.camera);
    });
    /* ── CTA click handler — single prop, function or URL ─────────── */
    const handleCTAClick = (e) => {
        if (typeof onCTAClick === 'function') {
            e.preventDefault();
            onCTAClick(e);
            return;
        }
        if (typeof onCTAClick === 'string' && onCTAClick.length > 0) {
            e.preventDefault();
            if (typeof window !== 'undefined')
                window.location.href = onCTAClick;
            return;
        }
    };
    const subheadingText = typeof props.subheading === 'string' ? props.subheading.trim() : '';
    const showSubheading = subheadingText.length > 0;
    const showCta = typeof ctaLabel === 'string' ? ctaLabel.trim().length > 0 : !!ctaLabel;
    // In image mode the heading is the visible HTML; in text mode the canvas
    // IS the heading so we keep the DOM copy for screen-readers only.
    const headingText = typeof heading === 'string' ? heading.trim() : '';
    const showVisibleHeading = contentMode === 'image' && headingText.length > 0;
    const showSrHeading = contentMode === 'text' && headingText.length > 0;
    return (_jsxs(_Fragment, { children: [_jsx("crazygl-stage", { "data-transparent": transparentBackground ? 'true' : 'false', style: {
                    background: transparentBackground
                        ? 'transparent'
                        : `linear-gradient(180deg, ${bgTop} 0%, ${bgBottom} 100%)`,
                }, children: _jsx("canvas", { ref: canvasRef, className: "crazygl-wfh-canvas", "aria-hidden": "true" }) }), _jsx("crazygl-content", { children: _jsxs("div", { className: "crazygl-wfh-content", children: [showVisibleHeading ? (_jsx("crazygl-heading", { style: { display: 'block' }, children: headingText.split('\n').map((line, i, arr) => (_jsxs(React.Fragment, { children: [line, i < arr.length - 1 ? _jsx("br", {}) : null] }, i))) })) : null, showSrHeading ? (_jsx("crazygl-heading", { className: "crazygl-wfh-sr-only", style: {
                                position: 'absolute',
                                width: '1px',
                                height: '1px',
                                padding: 0,
                                margin: '-1px',
                                overflow: 'hidden',
                                clip: 'rect(0 0 0 0)',
                                whiteSpace: 'nowrap',
                                border: 0,
                                fontSize: '1px',
                                lineHeight: 1,
                                color: 'transparent',
                                textShadow: 'none',
                                pointerEvents: 'none',
                            }, children: headingText })) : null, showSubheading ? (_jsx("crazygl-subheading", { children: subheadingText })) : null, showCta ? (_jsx("div", { className: "crazygl-wfh-cta-row", children: _jsx("button", { type: "button", onClick: handleCTAClick, className: "crazygl-wfh-cta", style: {
                                    color: ctaTextColor,
                                    background: ctaBgColor,
                                    boxShadow: `0 8px 30px rgba(0,0,0,0.35), 0 0 0 1px rgba(255,255,255,0.06)`,
                                }, children: ctaLabel }) })) : null] }) })] }));
}
/* ─────────────────────────────────────────────────────────────────────────
   buildPrintCanvasTexture — paints the cloth diffuse map at high resolution.

   The canvas aspect MATCHES the flag aspect EXACTLY so the print fills the
   cloth without any UV stretching: every pixel of the canvas maps 1:1 to a
   pixel of the flag's diffuse map. The fabric base colour (with weave
   noise + soft sun gradient) fills the whole canvas; the heading is drawn
   DIRECTLY on top in the chosen colour. No masking, no cutout — just a
   printed sign on cloth.

   Resolution: long edge = 8192 px so glyphs stay razor-crisp even at the
   silhouette folds and on high-DPR displays. Mipmaps generated + anisotropic
   filtering at the GPU max keep the print sharp at grazing angles.
   ───────────────────────────────────────────────────────────────────── */
function buildPrintCanvasTexture(THREE, renderer, opts) {
    const lines = (opts.heading || '').toString().split('\n').map((l) => l.trim()).filter(Boolean);
    const safeFont = opts.fontFamily && opts.fontFamily !== 'Inherit' ? opts.fontFamily : 'Anton';
    const family = `"${safeFont}", "Anton", "Oswald", "Bebas Neue", Impact, system-ui, sans-serif`;
    // ── Canvas sizing ──────────────────────────────────────────────────
    // The canvas aspect MUST equal the flag aspect exactly. UVs map 1:1 from
    // canvas to flag (0..1 on both axes), so any mismatch stretches the
    // glyphs — a prior crop-the-short-edge optimization broke aspect by
    // making the canvas 8192x936 on a 1.154 aspect flag, which then stretched
    // the text vertically by ~7.6x. We keep the canvas aspect locked to the
    // flag aspect; sharpness comes from filling that canvas with text, not
    // from cropping the canvas.
    const aspect = Math.max(0.2, opts.flagW / Math.max(0.0001, opts.flagH));
    const longEdge = 8192;
    let W, H;
    if (aspect >= 1) {
        W = longEdge;
        H = Math.max(512, Math.round(longEdge / aspect / 2) * 2);
    }
    else {
        H = longEdge;
        W = Math.max(512, Math.round(longEdge * aspect / 2) * 2);
    }
    // Measure-only context — never drawn, never retained.
    const measCv = document.createElement('canvas');
    measCv.width = 4;
    measCv.height = 4;
    const meas = measCv.getContext('2d');
    if (!meas) {
        const tex = new THREE.CanvasTexture(measCv);
        return tex;
    }
    // Autofit: pick the LARGEST font that satisfies BOTH width and height
    // budgets WITHOUT non-uniform scaling. Targets: text reaches up to ~88%
    // of canvas width AND up to ~70% of canvas height (per line stack). We
    // start aggressive (50% of canvas height) and grow from there as long as
    // the width budget allows. The text keeps its natural aspect because we
    // never apply x/y scale separately — only fontSize grows.
    let fontSize = 0;
    if (lines.length > 0) {
        const maxW = W * 0.88;
        const maxH = H * 0.70;
        const ceiling = Math.round(H * 0.85);
        const floor = 48;
        const fits = (px) => {
            meas.font = `${opts.fontWeight} ${px}px ${family}`;
            for (const line of lines) {
                if (meas.measureText(line).width > maxW)
                    return false;
            }
            const totalH = px * 1.05 * lines.length;
            return totalH <= maxH;
        };
        fontSize = Math.round(H * 0.50);
        if (fits(fontSize)) {
            while (fontSize + 12 <= ceiling && fits(fontSize + 12))
                fontSize += 12;
        }
        else {
            while (fontSize > floor && !fits(fontSize))
                fontSize -= 6;
        }
    }
    const cv = document.createElement('canvas');
    cv.width = W;
    cv.height = H;
    const ctx = cv.getContext('2d');
    if (!ctx) {
        const tex = new THREE.CanvasTexture(cv);
        return tex;
    }
    // Fabric base with vertical light gradient.
    const [r, g, b] = parseHex(opts.fabricColor);
    const lighter = `rgb(${Math.min(255, Math.round(r * 255 * 1.05))}, ${Math.min(255, Math.round(g * 255 * 1.05))}, ${Math.min(255, Math.round(b * 255 * 1.05))})`;
    const darker = `rgb(${Math.round(r * 255 * 0.93)}, ${Math.round(g * 255 * 0.93)}, ${Math.round(b * 255 * 0.93)})`;
    const grad = ctx.createLinearGradient(0, 0, 0, H);
    grad.addColorStop(0, lighter);
    grad.addColorStop(1, darker);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, W, H);
    // Fabric weave noise — single pass, deterministic LCG so it's stable.
    const noise = ctx.getImageData(0, 0, W, H);
    const d = noise.data;
    let s = 0x9e3779b1 >>> 0;
    for (let i = 0; i < d.length; i += 4) {
        s = (s * 1664525 + 1013904223) >>> 0;
        const j = ((s >>> 8) & 0xff) - 128;
        const off = (j / 128) * 6;
        d[i + 0] = Math.max(0, Math.min(255, d[i + 0] + off));
        d[i + 1] = Math.max(0, Math.min(255, d[i + 1] + off));
        d[i + 2] = Math.max(0, Math.min(255, d[i + 2] + off));
    }
    ctx.putImageData(noise, 0, 0);
    // Draw the heading at the previously-measured fontSize. If we cropped
    // the canvas, the text now fills most of it; if not, it sits centred as
    // before. textBaseline = middle keeps geometric centring stable.
    if (lines.length > 0 && fontSize > 0) {
        ctx.fillStyle = opts.textColor;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.shadowColor = 'rgba(0,0,0,0.18)';
        ctx.shadowBlur = Math.max(4, Math.round(fontSize * 0.04));
        ctx.shadowOffsetX = 0;
        ctx.shadowOffsetY = Math.max(2, Math.round(fontSize * 0.025));
        ctx.font = `${opts.fontWeight} ${fontSize}px ${family}`;
        const lineH = fontSize * 1.05;
        const total = lineH * lines.length;
        const startY = H / 2 - total / 2 + lineH / 2;
        for (let i = 0; i < lines.length; i++) {
            ctx.fillText(lines[i], W / 2, startY + i * lineH);
        }
    }
    const tex = new THREE.CanvasTexture(cv);
    tex.colorSpace = THREE.SRGBColorSpace;
    const maxA = renderer?.capabilities?.getMaxAnisotropy?.() || 8;
    tex.anisotropy = maxA;
    // LinearMipmapLinearFilter (trilinear) is the right choice with high
    // anisotropy — it stays sharp at glancing angles thanks to anisotropic
    // sampling while killing shimmer at distance. The canvas aspect equals
    // the flag aspect so there is no UV stretching to compensate for.
    tex.minFilter = THREE.LinearMipmapLinearFilter;
    tex.magFilter = THREE.LinearFilter;
    tex.generateMipmaps = true;
    tex.needsUpdate = true;
    return tex;
}
/* ─────────────────────────────────────────────────────────────────────────
   loadFlagImage — fetches a user-supplied image (logo / photo) and binds
   it as the flag's diffuse map. The image fills the cloth directly; the
   fabric base colour can show through transparent pixels because we keep
   the material's base colour set to fabricColor when image mode is on.
   ───────────────────────────────────────────────────────────────────── */
function loadFlagImage(state, url) {
    const THREE = state.THREE;
    if (!THREE || !state.flagMat)
        return;
    if (!url) {
        state.onImageSettle?.();
        return;
    }
    if (state.imageKey === url && state.imageTex) {
        state.flagMat.map = state.imageTex;
        state.flagMat.needsUpdate = true;
        state.onImageSettle?.();
        return;
    }
    state.imageKey = url;
    const loader = new THREE.TextureLoader();
    loader.crossOrigin = 'anonymous';
    loader.setCrossOrigin?.('anonymous');
    loader.load(url, (tex) => {
        if (state.imageKey !== url) {
            tex.dispose?.();
            state.onImageSettle?.();
            return;
        }
        tex.colorSpace = THREE.SRGBColorSpace;
        const maxA = state.renderer?.capabilities?.getMaxAnisotropy?.() || 8;
        tex.anisotropy = maxA;
        tex.minFilter = THREE.LinearMipmapLinearFilter;
        tex.magFilter = THREE.LinearFilter;
        tex.generateMipmaps = true;
        tex.needsUpdate = true;
        state.imageTex?.dispose?.();
        state.imageTex = tex;
        if (state.flagMat) {
            state.flagMat.map = tex;
            state.flagMat.needsUpdate = true;
        }
        state.onImageSettle?.();
    }, undefined, (err) => {
        console.error('[waving-flag-headline] image load failed:', err);
        state.onImageSettle?.();
    });
}
/* ─────────────────────────────────────────────────────────────────────────
   buildWeaveNormalTexture — small (256x256) procedural cross-hatch fabric
   normal map. Repeats 10×7 over the cloth for fine fibre detail.
   ───────────────────────────────────────────────────────────────────── */
function buildWeaveNormalTexture(THREE, renderer) {
    const N = 256;
    const cv = document.createElement('canvas');
    cv.width = N;
    cv.height = N;
    const ctx = cv.getContext('2d');
    if (!ctx)
        return new THREE.CanvasTexture(cv);
    const img = ctx.createImageData(N, N);
    function hash2(ix, iy) {
        let n = ix * 374761393 + iy * 668265263;
        n = (n ^ (n >>> 13)) * 1274126177;
        return (((n ^ (n >>> 16)) >>> 0) % 65536) / 65535;
    }
    function vnoise(x, y) {
        const x0 = Math.floor(x), y0 = Math.floor(y);
        const fx = x - x0, fy = y - y0;
        const sx = fx * fx * (3 - 2 * fx);
        const sy = fy * fy * (3 - 2 * fy);
        const a = hash2(x0, y0), b = hash2(x0 + 1, y0);
        const c = hash2(x0, y0 + 1), d = hash2(x0 + 1, y0 + 1);
        return (a + (b - a) * sx) + ((c + (d - c) * sx) - (a + (b - a) * sx)) * sy;
    }
    function fabricHeight(u, v) {
        const warp = Math.abs(((u * 64) % 1) - 0.5) * 2;
        const weft = Math.abs(((v * 64) % 1) - 0.5) * 2;
        const noise = vnoise(u * 80, v * 80) * 0.4;
        const cellU = Math.floor(u * 32);
        const cellV = Math.floor(v * 32);
        const top = ((cellU + cellV) & 1) === 0;
        const h = top ? warp * 0.7 + noise : weft * 0.7 + noise;
        return h;
    }
    const STR = 0.5;
    const e = 1 / N;
    for (let y = 0; y < N; y++) {
        for (let x = 0; x < N; x++) {
            const u = x / N, v = y / N;
            const hL = fabricHeight(u - e, v), hR = fabricHeight(u + e, v);
            const hD = fabricHeight(u, v - e), hU = fabricHeight(u, v + e);
            let nx = (hL - hR) * STR;
            let ny = (hD - hU) * STR;
            let nz = 1.0;
            const l = Math.hypot(nx, ny, nz) || 1;
            nx /= l;
            ny /= l;
            nz /= l;
            const px = (y * N + x) * 4;
            img.data[px + 0] = ((nx * 0.5 + 0.5) * 255) | 0;
            img.data[px + 1] = ((ny * 0.5 + 0.5) * 255) | 0;
            img.data[px + 2] = ((nz * 0.5 + 0.5) * 255) | 0;
            img.data[px + 3] = 255;
        }
    }
    ctx.putImageData(img, 0, 0);
    const tex = new THREE.CanvasTexture(cv);
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(10, 7);
    const maxA = renderer?.capabilities?.getMaxAnisotropy?.() || 8;
    tex.anisotropy = maxA;
    tex.minFilter = THREE.LinearMipmapLinearFilter;
    tex.magFilter = THREE.LinearFilter;
    tex.generateMipmaps = true;
    tex.needsUpdate = true;
    return tex;
}
/* ─────────────────────────────────────────────────────────────────────────
   applyMaterialMode — switches the flag's MeshPhysicalMaterial between
   the three looks AND applies the mode-specific user-tunable params.
   ───────────────────────────────────────────────────────────────────── */
function applyMaterialMode(state, mode, knobs) {
    const mat = state.flagMat;
    if (!mat)
        return;
    state.currentMaterialMode = mode;
    if (mode === 'shiny') {
        mat.roughness = knobs.shinyRoughness;
        mat.metalness = 0.0;
        mat.clearcoat = knobs.shinyClearcoat;
        mat.clearcoatRoughness = 0.25;
        mat.sheen = 0.8;
        if (mat.sheenColor?.set)
            mat.sheenColor.set('#ffd8a8');
        mat.sheenRoughness = 0.4;
        mat.envMapIntensity = 1.0;
        // Silk / satin doesn't show fabric weave — and at low roughness the
        // 256×256 weave normalMap was visibly sampling different parts of
        // the env map per pixel, producing speckle in the highlights.
        mat.normalMap = null;
        mat.normalScale.set(0, 0);
        state.scene.environment = state.envProcedural;
        mat.envMap = state.envProcedural;
    }
    else if (mode === 'reflective') {
        mat.roughness = knobs.reflectiveRoughness;
        mat.metalness = 1.0;
        mat.clearcoat = 0.0;
        mat.sheen = 0.0;
        mat.envMapIntensity = knobs.envMapStrength;
        // Reflective metal has no fabric weave. The previous 0.15 normalScale
        // was producing visible per-pixel noise patterns in the HDRI
        // reflections at low roughness — drop the normal map entirely.
        mat.normalMap = null;
        mat.normalScale.set(0, 0);
        const env = state.envHDRI || state.envProcedural;
        state.scene.environment = env;
        mat.envMap = env;
    }
    else {
        // fabric — keep the weave: it's what reads as cloth at high roughness.
        mat.roughness = knobs.fabricRoughness;
        mat.metalness = 0.0;
        mat.clearcoat = 0.0;
        mat.sheen = 0.0;
        mat.envMapIntensity = 0.6;
        mat.normalMap = state.weaveTex;
        const ns = 0.35 + knobs.fabricSheen * 0.55;
        mat.normalScale.set(ns, ns);
        state.scene.environment = state.envProcedural;
        mat.envMap = state.envProcedural;
    }
    mat.needsUpdate = true;
}
/* ─────────────────────────────────────────────────────────────────────────
   loadFlagHDRI — equirectangular -> PMREM -> material envMap + scene env.

   The user supplies a 2:1 equirectangular image (JPG/PNG/AVIF/HDR — three's
   TextureLoader handles all four; .hdr would need RGBELoader but the sample
   library here ships JPG so a generic loader is enough). We PMREM-prefilter
   the texture so it can be used as a proper IBL probe — without PMREM the
   reflective surface samples raw pixels and the result is the "moving
   random noise" the user reported.

   Both `mat.envMap` AND `scene.environment` are bound so the material gets
   crisp reflections AND ambient IBL. Previous RT is disposed when a new
   URL loads to avoid leaking GPU memory.
   ───────────────────────────────────────────────────────────────────── */
function loadFlagHDRI(state, url) {
    const THREE = state.THREE;
    if (!THREE || !state.pmrem)
        return;
    if (!url) {
        state.envHDRI?.dispose?.();
        state.envHDRI = null;
        state.envHDRIKey = '';
        if (state.currentMaterialMode === 'reflective') {
            state.scene.environment = state.envProcedural;
            if (state.flagMat) {
                state.flagMat.envMap = state.envProcedural;
                state.flagMat.needsUpdate = true;
            }
        }
        state.onHDRISettle?.();
        return;
    }
    if (state.envHDRIKey === url && state.envHDRI) {
        if (state.currentMaterialMode === 'reflective') {
            state.scene.environment = state.envHDRI;
            if (state.flagMat) {
                state.flagMat.envMap = state.envHDRI;
                state.flagMat.needsUpdate = true;
            }
        }
        state.onHDRISettle?.();
        return;
    }
    state.envHDRIKey = url;
    const loader = new THREE.TextureLoader();
    loader.crossOrigin = 'anonymous';
    loader.setCrossOrigin?.('anonymous');
    loader.load(url, (tex) => {
        if (state.envHDRIKey !== url) {
            tex.dispose?.();
            state.onHDRISettle?.();
            return;
        }
        tex.mapping = THREE.EquirectangularReflectionMapping;
        tex.colorSpace = THREE.SRGBColorSpace;
        const rt = state.pmrem.fromEquirectangular(tex);
        tex.dispose();
        // Dispose previous RT before overwriting.
        state.envHDRI?.dispose?.();
        state.envHDRI = rt.texture;
        if (state.currentMaterialMode === 'reflective') {
            state.scene.environment = state.envHDRI;
            if (state.flagMat) {
                state.flagMat.envMap = state.envHDRI;
                state.flagMat.needsUpdate = true;
            }
        }
        state.onHDRISettle?.();
    }, undefined, (err) => {
        console.error('[waving-flag-headline] HDRI load failed:', err);
        state.onHDRISettle?.();
    });
}
/* ─────────────────────────────────────────────────────────────────────────
   buildProceduralEnv — sky/floor gradient + softboxes -> PMREM cubemap.
   ───────────────────────────────────────────────────────────────────── */
function buildProceduralEnv(THREE, pmrem) {
    const W = 1024;
    const H = 512;
    const cv = document.createElement('canvas');
    cv.width = W;
    cv.height = H;
    const ctx = cv.getContext('2d');
    const sky = ctx.createLinearGradient(0, 0, 0, H);
    sky.addColorStop(0.0, '#e0e6f0');
    sky.addColorStop(0.45, '#6c7689');
    sky.addColorStop(0.55, '#22293a');
    sky.addColorStop(1.0, '#0a0c14');
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, W, H);
    const boxes = [
        { x: 0.18, y: 0.22, r: 220, core: '#ffffff' },
        { x: 0.78, y: 0.28, r: 200, core: '#dde7ff' },
        { x: 0.50, y: 0.10, r: 150, core: '#ffffff' },
        { x: 0.30, y: 0.80, r: 110, core: '#3a2c18' },
        { x: 0.72, y: 0.85, r: 100, core: '#1c2433' },
    ];
    ctx.globalCompositeOperation = 'lighter';
    for (const b of boxes) {
        const cx = b.x * W;
        const cy = b.y * H;
        const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, b.r);
        g.addColorStop(0.0, b.core);
        g.addColorStop(1.0, b.core.slice(0, 7) + '00');
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, W, H);
    }
    ctx.globalCompositeOperation = 'source-over';
    const eqTex = new THREE.CanvasTexture(cv);
    eqTex.mapping = THREE.EquirectangularReflectionMapping;
    eqTex.colorSpace = THREE.SRGBColorSpace;
    const rt = pmrem.fromEquirectangular(eqTex);
    eqTex.dispose();
    return rt.texture;
}
/* ─────────────────────────────────────────────────────────────────────────
   buildFlagGeometry — (re)builds the PlaneGeometry. 200×130 segments
   (~26k verts) so the short waves sample at >6 verts/cycle and the
   pointer-driven Gaussian bow renders without faceting near the cursor.
   ───────────────────────────────────────────────────────────────────── */
function buildFlagGeometry(state, width, height, edge) {
    const THREE = state.THREE;
    if (!THREE || !state.flagRoot || !state.flagMat)
        return;
    const w = Math.max(0.6, Math.min(7, width));
    const h = Math.max(0.4, Math.min(6, height));
    const geom = new THREE.PlaneGeometry(w, h, 200, 130);
    if (state.flagMesh) {
        state.flagRoot.remove(state.flagMesh);
        state.flagGeom?.dispose?.();
    }
    const mesh = new THREE.Mesh(geom, state.flagMat);
    mesh.frustumCulled = false;
    state.flagRoot.add(mesh);
    state.flagMesh = mesh;
    state.flagGeom = geom;
    state.uFlagW.value = w;
    state.uFlagH.value = h;
    state.flagW = w;
    state.flagH = h;
    let mode = 0;
    mesh.position.set(0, 0, 0);
    if (edge === 'top') {
        mode = 1;
    }
    else if (edge === 'none') {
        mode = 2;
    }
    else {
        mode = 0;
    }
    state.uAttachMode.value = mode;
    state.attachMode = mode;
    // Pole-away direction is set from the edge so the ambient wave templates
    // and the cursor-direction blend always flow OUTWARD from the pole.
    const pa = poleAwayFromEdge(edge);
    state.poleAwayX = pa.x;
    state.poleAwayY = pa.y;
    state.uPoleAwayDir.value.x = pa.x;
    state.uPoleAwayDir.value.y = pa.y;
}
export { metadata };
export default function WavingFlagHeadline(props) {
    return _jsx(CrazyGLWrapper, { hero: WavingFlagHero, metadata: metadata, ...props });
}

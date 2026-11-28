import {
    Color, DepthTexture, HalfFloatType, Matrix4, UnsignedIntType, Vector2, WebGLRenderTarget,
} from 'three';
import { EffectComposer, OutputPass, RenderPass, ShaderPass, UnrealBloomPass } from './vendor/post-r187.js';

const lens = {
    uniforms: {
        tDiffuse: { value: null },
        tDepth: { value: null },
        inverseProjection: { value: new Matrix4() },
        cameraWorld: { value: new Matrix4() },
        pixel: { value: new Vector2() },
        lightUV: { value: new Vector2() },
        air: { value: new Color() },
        halo: { value: new Color() },
        focus: { value: 10 },
        aperture: { value: .005 },
        haze: { value: .011 },
        glare: { value: .05 },
        time: { value: 0 },
    },
    vertexShader: /* glsl */`
        varying vec2 uvFilm;
        void main() {
            uvFilm = uv;
            gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.);
        }
    `,
    fragmentShader: /* glsl */`
        uniform sampler2D tDiffuse;
        uniform sampler2D tDepth;
        uniform mat4 inverseProjection;
        uniform mat4 cameraWorld;
        uniform vec2 pixel;
        uniform vec2 lightUV;
        uniform vec3 air;
        uniform vec3 halo;
        uniform float focus;
        uniform float aperture;
        uniform float haze;
        uniform float glare;
        uniform float time;
        varying vec2 uvFilm;

        float noise(vec2 p) {
            vec3 q = fract(vec3(p.xyx) * .1031);
            q += dot(q, q.yzx + 33.33);
            return fract((q.x + q.y) * q.z);
        }

        void main() {
            vec2 uv = uvFilm;
            float depth = texture2D(tDepth, uv).r;
            vec4 view = inverseProjection * vec4(uv * 2. - 1., depth * 2. - 1., 1.);
            view /= view.w;
            float distance = max(.1, -view.z);
            float radius = clamp(abs(distance - focus) / distance * aperture, 0., .009);
            vec2 stretch = vec2(pixel.x / pixel.y, 1.);
            vec2 spread = stretch * radius;
            vec3 color = texture2D(tDiffuse, uv).rgb * .36;
            color += texture2D(tDiffuse, uv + vec2(.82,.58) * spread).rgb * .16;
            color += texture2D(tDiffuse, uv + vec2(-.61,.79) * spread).rgb * .16;
            color += texture2D(tDiffuse, uv + vec2(-.72,-.61) * spread).rgb * .16;
            color += texture2D(tDiffuse, uv + vec2(.64,-.78) * spread).rgb * .16;

            vec3 world = (cameraWorld * view).xyz;
            float mist = (1. - exp(-distance * haze)) * exp(-max(0., world.y + 1.) * .095);
            color = mix(color, air, mist * .59 * (1. - smoothstep(.996, 1., depth)));
            vec2 delta = (uv - lightUV) / stretch;
            float flare = exp(-abs(delta.y) * 114. - abs(delta.x) * 3.) * .22
                + exp(-dot(delta,delta) * 11.) * .73;
            color += halo * flare * glare;

            vec2 p = (uv - .5) * 2.;
            float vignette = 1. - .31 * smoothstep(.26, 1.29, length(p));
            float grit = noise(gl_FragCoord.xy + vec2(floor(time * 23.) * 17.));
            color *= vignette * (.958 + grit * .074);
            gl_FragColor = vec4(color, 1.);
        }
    `,
};

class LensPass extends ShaderPass {
    render(renderer, writeBuffer, readBuffer, deltaTime, maskActive) {
        this.uniforms.tDepth.value = readBuffer.depthTexture;
        super.render(renderer, writeBuffer, readBuffer, deltaTime, maskActive);
    }
}

export function createFilmRenderer(renderer, scene, camera) {
    const target = new WebGLRenderTarget(1, 1, {
        type: HalfFloatType,
        depthTexture: new DepthTexture(1, 1, UnsignedIntType),
    });
    const composer = new EffectComposer(renderer, target);
    const grade = new LensPass(lens);
    const bloom = new UnrealBloomPass(new Vector2(512, 512), .52, .64, 1.1);
    composer.addPass(new RenderPass(scene, camera));
    composer.addPass(grade);
    composer.addPass(bloom);
    composer.addPass(new OutputPass());

    function resize(width, height, ratio) {
        composer.setPixelRatio(ratio);
        composer.setSize(width, height);
        grade.uniforms.pixel.value.set(1 / (width * ratio), 1 / (height * ratio));
    }

    function render({ time, focus, aperture, haze, air, halo, light, glare, intensity }) {
        const u = grade.uniforms;
        u.time.value = time;
        u.focus.value = focus;
        u.aperture.value = aperture;
        u.haze.value = haze;
        u.air.value.copy(air);
        u.halo.value.copy(halo);
        u.glare.value = glare;
        u.lightUV.value.set(light.x * .5 + .5, light.y * .5 + .5);
        u.inverseProjection.value.copy(camera.projectionMatrixInverse);
        u.cameraWorld.value.copy(camera.matrixWorld);
        bloom.strength = intensity;
        composer.render();
    }

    return { resize, render };
}

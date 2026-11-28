import * as THREE from 'three';
import { createFilmRenderer } from './film-render.js';
import {
    materials, landscape, atmosphere, aperture, scanner, archive, linkTowers, conductors,
} from './landscape.js?v=launch';

// A shot's lens changes alongside the camera move. View and body are separate
// rails so the camera can look back while it is already moving into the next space.
const cameraKeys = [
    [0,    [-.26,1.72,8.12],  [.58,1.63,-5.2],   47, -.018, 12.6],
    [.065, [-1.97,1.29,5.45], [1.30,1.62,-4.9],  44, -.063, 10.8],
    [.13,  [-4.25,.92,-1.48], [1.27,1.60,-5.3],  56, -.108, 6.8],
    [.19,  [-3.48,.42,-15.2], [.73,.90,-27.9],   67, -.134, 12.8],
    [.25,  [-1.78,1.80,-21.7],[.95,1.05,-31.5], 51,  .012, 11.9],
    [.33,  [2.31,2.51,-25.9], [1.25,.63,-33],    51,  .055, 9.0],
    [.42,  [4.16,3.30,-43.3], [.32,1.13,-62.5],  66,  .028, 18],
    [.50,  [-1.2,2.5,-51.4], [.13,1.46,-64],    49, -.029, 12.8],
    [.58,  [-3.22,3.12,-57.8],[.94,1.72,-64.3],  45, -.016, 8.7],
    [.66,  [-4.50,.94,-75.5],[.56,1.45,-94.5],   66, -.114, 17.3],
    [.75,  [-2.46,1.12,-84], [.57,.96,-95.6],    49, -.025, 12.1],
    [.83,  [2.61,2.02,-90.6],[1.12,1.25,-96.5],  50,  .049, 7.4],
    [.93,  [2.31,1.10,-102], [.03,.65,-114.5],   65,  .053, 13.6],
    [1,    [-.12,.91,-112],  [.12,.72,-119],     57,  .002, 7.5],
];

const tones = [
    // Sky, horizon, reflected light, key light, atmospheric light, horizon source.
    { t: 0, sky: 0x070e21, horizon: 0x243e6a, sun: 0xc0d7fe, key: 0x9acaff,
        air: 0x3a6194, light: [3.72,6.2,-3.6], dir: [.48,.19,-.67], sunSize: .017, haze: .019, fog: .031, glare: .055, bloom: .56 },
    { t: .25, sky: 0x071519, horizon: 0x284b50, sun: 0x9af2da, key: 0x85eebc,
        air: 0x416966, light: [2.98,4.2,-31.9], dir: [.66,.11,-.63], sunSize: .010, haze: .020, fog: .037, glare: .067, bloom: .52 },
    { t: .50, sky: 0x21172a, horizon: 0x98614d, sun: 0xffc296, key: 0xffc581,
        air: 0x956451, light: [3.25,5.1,-67.5], dir: [.53,.088,-.70], sunSize: .027, haze: .018, fog: .027, glare: .096, bloom: .53 },
    { t: .75, sky: 0x071429, horizon: 0x304d63, sun: 0xbbe5fc, key: 0x8ebaff,
        air: 0x496885, light: [2.91,4.8,-97.3], dir: [.48,.13,-.71], sunSize: .015, haze: .022, fog: .032, glare: .069, bloom: .57 },
    { t: 1, sky: 0x121d39, horizon: 0x576780, sun: 0xd2e7ff, key: 0xdef1ff,
        air: 0x647378, light: [.16,2.5,-115.8], dir: [.14,.22,-.68], sunSize: .029, haze: .024, fog: .032, glare: .096, bloom: .65 },
].map(cue => ({
    ...cue,
    sky: new THREE.Color(cue.sky), horizon: new THREE.Color(cue.horizon),
    sun: new THREE.Color(cue.sun), key: new THREE.Color(cue.key), air: new THREE.Color(cue.air),
    light: new THREE.Vector3(...cue.light),
    sunDirection: new THREE.Vector3(...cue.dir).normalize(),
}));

const scalar = THREE.MathUtils.lerp;
const clamp = THREE.MathUtils.clamp;
const centered = { x: 0, y: 0 };

function atRail(progress, camera, aim) {
    const i = Math.min(cameraKeys.length - 2, cameraKeys.findLastIndex(key => key[0] <= progress));
    const start = cameraKeys[i];
    const end = cameraKeys[i + 1];
    const left = cameraKeys[i - 1] ?? start;
    const right = cameraKeys[i + 2] ?? end;
    const duration = end[0] - start[0];
    const u = clamp((progress - start[0]) / duration, 0, 1);
    const u2 = u * u;
    const u3 = u2 * u;
    const curve = (column, axis) => {
        const field = key => axis === undefined ? key[column] : key[column][axis];
        const a = field(start);
        const b = field(end);
        const m0 = duration * (b - field(left)) / (end[0] - left[0]);
        const m1 = duration * (field(right) - a) / (right[0] - start[0]);
        return (2*u3 - 3*u2 + 1) * a + (u3 - 2*u2 + u) * m0
            + (-2*u3 + 3*u2) * b + (u3 - u2) * m1;
    };
    for (let axis = 0; axis < 3; axis++) {
        camera.position.setComponent(axis, curve(1, axis));
        aim.setComponent(axis, curve(2, axis));
    }
    camera.lookAt(aim);
    camera.rotateZ(curve(4));
    return { fov: curve(3), focus: curve(5) };
}

function lightbox(renderer) {
    const box = new THREE.Scene();
    box.background = new THREE.Color(0x101525);
    for (const [position, size, color, intensity] of [
        [[-3,3,2],[5,5],0xeaf4ff,3.4],
        [[4,1,-2],[2,5],0x8bb8ef,2.25],
        [[0,-2,-3],[5,2],0x313f64,1.45],
    ]) {
        const panel = new THREE.Mesh(new THREE.PlaneGeometry(...size), new THREE.MeshBasicMaterial({
            color: new THREE.Color(color).multiplyScalar(intensity), side: THREE.DoubleSide,
        }));
        panel.position.set(...position);
        panel.lookAt(0,0,0);
        box.add(panel);
    }
    const generator = new THREE.PMREMGenerator(renderer);
    const env = generator.fromScene(box, .11);
    generator.dispose();
    box.traverse(obj => {
        if (obj.isMesh) {
            obj.geometry.dispose();
            obj.material.dispose();
        }
    });
    return env.texture;
}

export function createWorld(canvas) {
    let renderer;
    try {
        renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
    } catch {
        return null;
    }
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.12;
    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x0e1726);
    scene.fog = new THREE.FogExp2(0x203852, .029);
    scene.environment = lightbox(renderer);
    scene.environmentIntensity = 1.0;

    const key = new THREE.PointLight(0x9acaff, 192, 28);
    const edge = new THREE.DirectionalLight(0xb0c7fb, 1.6);
    const fill = new THREE.HemisphereLight(0xb7bdd2, 0x3c2c26, 1.2);
    scene.add(key, edge, edge.target, fill);

    const mat = materials();
    landscape(scene, mat);
    const air = atmosphere(scene);
    const device = aperture(scene, mat);
    const wave = scanner(scene, mat);
    const collection = archive(scene, mat);
    const relay = linkTowers(scene, mat);
    const carrier = conductors(scene, mat);
    const camera = new THREE.PerspectiveCamera(49, 1, .12, 180);
    const film = createFilmRenderer(renderer, scene, camera);
    const aim = new THREE.Vector3();
    const lensLight = new THREE.Vector3();
    const style = {
        sky: new THREE.Color(), horizon: new THREE.Color(), air: new THREE.Color(),
        sun: new THREE.Color(), sunDirection: new THREE.Vector3(), sunSize: .02,
    };
    let narrow = false;

    function resize() {
        const width = Math.max(1, canvas.clientWidth);
        const height = Math.max(1, canvas.clientHeight);
        narrow = width / height < .86;
        const pixelRatio = Math.min(devicePixelRatio, narrow ? .96 : 1.20);
        renderer.setPixelRatio(pixelRatio);
        renderer.setSize(width, height, false);
        film.resize(width, height, pixelRatio);
        camera.aspect = width / height;
        camera.updateProjectionMatrix();
    }

    function draw(progress, time, cursor = centered) {
        const shot = atRail(progress, camera, aim);
        camera.fov = narrow ? Math.min(79, shot.fov + 10) : shot.fov;
        if (narrow) camera.translateZ(1.78);
        else {
            camera.translateX(cursor.x * .27);
            camera.translateY(-cursor.y * .17);
            camera.rotateY(-cursor.x * .013);
            camera.rotateX(-cursor.y * .009);
        }
        camera.updateProjectionMatrix();
        camera.updateMatrixWorld();
        const s = Math.min(tones.length - 2, tones.findLastIndex(cue => cue.t <= progress));
        const a = tones[s], b = tones[s + 1];
        const x = THREE.MathUtils.smoothstep(progress, a.t, b.t);
        style.sky.lerpColors(a.sky, b.sky, x);
        style.horizon.lerpColors(a.horizon, b.horizon, x);
        style.sun.lerpColors(a.sun, b.sun, x);
        style.air.lerpColors(a.air, b.air, x);
        style.sunDirection.copy(a.sunDirection).lerp(b.sunDirection, x).normalize();
        style.sunSize = scalar(a.sunSize, b.sunSize, x);

        key.position.copy(a.light).lerp(b.light, x);
        key.color.lerpColors(a.key, b.key, x);
        edge.color.copy(style.sun);
        edge.position.copy(aim).addScaledVector(style.sunDirection, 14);
        edge.target.position.copy(aim);
        edge.target.updateMatrixWorld();
        scene.fog.color.copy(style.horizon);
        scene.fog.density = scalar(a.fog, b.fog, x);
        air.update(camera, time, style);
        if (progress < .24) device.update(time);
        if (progress > .13 && progress < .49) wave.update(time, progress);
        if (progress > .37 && progress < .72) collection.update(time);
        if (progress > .60) relay.update(time, progress);
        carrier.update(progress, time);

        lensLight.copy(camera.position).addScaledVector(style.sunDirection, 85).project(camera);
        const onFrame = Math.abs(lensLight.x) < 1.4 && Math.abs(lensLight.y) < 1.4;
        film.render({
            time, focus: shot.focus + (narrow ? 1.78 : 0), aperture: narrow ? .0028 : .0050,
            haze: scalar(a.haze, b.haze, x), glare: onFrame ? scalar(a.glare, b.glare, x) : 0,
            air: style.air, halo: style.sun, light: lensLight, intensity: scalar(a.bloom, b.bloom, x),
        });
    }

    return { resize, draw };
}

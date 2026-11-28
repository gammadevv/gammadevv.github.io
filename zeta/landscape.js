import * as THREE from 'three';

const v = (x, y, z) => new THREE.Vector3(x, y, z);
const pi = Math.PI;
const cube = new THREE.BoxGeometry(1, 1, 1);
const orb = new THREE.SphereGeometry(1, 32, 20);
const ring = new THREE.TorusGeometry(1, .022, 10, 112);
const pivot = new THREE.Object3D();
const loader = new THREE.TextureLoader();

export function mesh(parent, geometry, material, at, scale) {
    const object = new THREE.Mesh(geometry, material);
    if (at) object.position.set(...at);
    if (scale) object.scale.set(...scale);
    parent.add(object);
    return object;
}

export function group(parent, at = [0, 0, 0]) {
    const object = new THREE.Group();
    object.position.set(...at);
    parent.add(object);
    return object;
}

function texture(file, color = false) {
    const map = loader.load(new URL(`./assets/terrain/${file}.webp`, import.meta.url).href);
    map.wrapS = map.wrapT = THREE.RepeatWrapping;
    map.anisotropy = 4;
    if (color) map.colorSpace = THREE.SRGBColorSpace;
    return map;
}

function stone(name, color, normal = 1) {
    return new THREE.MeshStandardMaterial({
        color, map: texture(`${name}-color`, true),
        normalMap: texture(`${name}-normal`), roughnessMap: texture(`${name}-rough`),
        normalScale: new THREE.Vector2(normal, normal), roughness: .91,
    });
}

function brushedMetal() {
    const map = new Uint8Array(96 * 96 * 4);
    const random = seeded(22);
    for (let y = 0; y < 96; y++) {
        for (let x = 0; x < 96; x++) {
            const value = 132 + 24 * Math.sin(y * 1.7) + 20 * random() + 7 * Math.sin((x + y) * .29);
            map.set([value, value, value, 255], (y * 96 + x) * 4);
        }
    }
    const grain = new THREE.DataTexture(map, 96, 96);
    grain.wrapS = grain.wrapT = THREE.RepeatWrapping;
    grain.repeat.set(3, 8);
    grain.magFilter = THREE.LinearFilter;
    grain.needsUpdate = true;
    return grain;
}

function seeded(seed) {
    return () => (seed = Math.imul(seed, 1664525) + 1013904223 >>> 0) / 4294967296;
}

export function materials() {
    const brush = brushedMetal();
    const metal = (color, metalness, roughness) => new THREE.MeshStandardMaterial({
        color, metalness, roughness, bumpMap: brush, bumpScale: .035,
    });
    const lamp = (color, energy) => new THREE.MeshBasicMaterial({
        color: new THREE.Color(color).multiplyScalar(energy),
    });
    return {
        earth: stone('gravel', 0x777c89, .68), cliff: stone('cliff', 0x687681, .9),
        slate: metal(0x253141,.58,.53), titanium: metal(0x8e9bab,.86,.32),
        silver: metal(0xc0ccd1,.82,.24), copper: metal(0x9d684a,.82,.29),
        obsidian: metal(0x161e27,.38,.43),
        ice: lamp(0xbae5ff, 2.4), teal: lamp(0x94ffe2, 2.3), ember: lamp(0xffbf88, 1.95),
        filament: lamp(0x79c8ff, 2.2),
    };
}

function elevation(x, z) {
    const rim = THREE.MathUtils.smoothstep(Math.abs(x + Math.sin(z * .076) * 3), 4.5, 22);
    const spines = .45 + .25 * Math.sin(x * .42 + z * .22) + .19 * Math.cos(z * .32 - x * .56);
    const coarse = Math.sin(x * .21 + z * .13) * Math.cos(z * .18) + .48 * Math.sin(x * .7 - z * .48);
    const ridge = Math.max(0, spines + .17 * Math.sin(x * .91 - z * .69));
    const plain = 1 - .57 * Math.exp(-Math.pow((z + 63) / 13, 2));
    return -2.15 + coarse * .23 + rim * ridge * plain * 8.4;
}

function terrainGeometry() {
    const ground = new THREE.PlaneGeometry(94, 159, 154, 245);
    ground.rotateX(-pi / 2);
    ground.translate(0, 0, -56);
    const positions = ground.getAttribute('position');
    const uv = ground.getAttribute('uv');
    for (let i = 0; i < positions.count; i++) {
        const x = positions.getX(i);
        const z = positions.getZ(i);
        positions.setY(i, elevation(x, z));
        uv.setXY(i, x * .38, z * .38);
    }
    ground.computeVertexNormals();
    return ground;
}

function cliffGeometry(variant) {
    const rock = new THREE.IcosahedronGeometry(1, 4);
    const positions = rock.getAttribute('position');
    for (let i = 0; i < positions.count; i++) {
        const x = positions.getX(i), y = positions.getY(i), z = positions.getZ(i);
        const folds = .16 * Math.sin(x * 7 + z * 3 + variant) * Math.sin(y * 12 + z * 7);
        const facets = 1 + .22 * Math.sin(y * 6 + z * 4 + variant) + folds;
        positions.setXYZ(i, x * facets + .1 * y, y * facets, z * facets);
    }
    rock.computeVertexNormals();
    const normals = rock.getAttribute('normal');
    const shared = new Map();
    const keys = [];
    for (let i = 0; i < positions.count; i++) {
        const key = [positions.getX(i), positions.getY(i), positions.getZ(i)].map(coordinate => Math.round(coordinate * 1e5)).join(',');
        keys.push(key);
        if (!shared.has(key)) shared.set(key, v(0, 0, 0));
        shared.get(key).add(v(normals.getX(i), normals.getY(i), normals.getZ(i)));
    }
    for (const normal of shared.values()) normal.normalize();
    for (let i = 0; i < normals.count; i++) {
        const normal = v(normals.getX(i), normals.getY(i), normals.getZ(i)).lerp(shared.get(keys[i]), .76).normalize();
        normals.setXYZ(i, normal.x, normal.y, normal.z);
    }
    return rock;
}

export function landscape(scene, mat) {
    mesh(scene, terrainGeometry(), mat.earth);
    const random = seeded(1641);
    for (let kind = 0; kind < 3; kind++) {
        const cliffs = new THREE.InstancedMesh(cliffGeometry(kind * 2.9), mat.cliff, 112);
        for (let i = 0; i < cliffs.count; i++) {
            const side = random() < .50 ? -1 : 1;
            const z = random() * -147 + 14;
            const x = side * (i < 22 ? 9 + random() * 25 : 3.6 + random() * 17);
            const range = i < 22 ? 2.7 + random() * 4.9 : .19 + random() ** 2 * 3.4;
            pivot.position.set(x, elevation(x, z) + range * .20 - .135, z);
            pivot.rotation.set(random() * .92, random() * pi * 2, random() * .74);
            pivot.scale.set(range * (1.08 + random() * .3), range * (.59 + random() * .55), range * .83);
            pivot.updateMatrix();
            cliffs.setMatrixAt(i, pivot.matrix);
        }
        scene.add(cliffs);
    }
    // Foreground silhouettes are placed outside the lens path and clear the copy.
    for (const [x, z, size] of [[-5.6,4.1,2.7],[5.6,3,1.5],[-4.3,-18.2,2.4],
        [5.5,-49.6,2.2],[-5.4,-78.7,2.5],[4.7,-89.5,2]]) {
        const foot = mesh(scene, cliffGeometry(x), mat.cliff,
            [x,elevation(x,z)+size*.30,z],[size, size*.84, size*.89]);
        foot.rotation.y = x;
    }
}

export function atmosphere(scene) {
    const sky = mesh(scene, new THREE.SphereGeometry(175, 40, 24), new THREE.ShaderMaterial({
        side: THREE.BackSide,
        depthWrite: false,
        uniforms: {
            zenith: { value: new THREE.Color() }, horizon: { value: new THREE.Color() },
            sunColor: { value: new THREE.Color() }, direction: { value: v(.62,.19,-.76).normalize() },
            clock: { value: 0 }, sunSize: { value: .018 },
        },
        vertexShader: /* glsl */`
            varying vec3 ray;
            void main() {
                ray = position;
                gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.);
            }
        `,
        fragmentShader: /* glsl */`
            varying vec3 ray;
            uniform vec3 zenith, horizon, sunColor, direction;
            uniform float clock, sunSize;
            float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1,311.7))) * 43758.5453); }
            float cloud(vec2 p) {
                vec2 i = floor(p), f = fract(p);
                vec2 q = f*f*(3.-2.*f);
                return mix(mix(hash(i),hash(i+vec2(1.,0.)),q.x),
                    mix(hash(i+vec2(0.,1.)),hash(i+1.),q.x),q.y);
            }
            void main() {
                vec3 d = normalize(ray);
                float h = max(0.,d.y);
                vec3 color = mix(horizon, zenith, smoothstep(.0,.65,pow(h,.71)));
                vec2 p = d.xz / (.085 + abs(d.y)) * 5.5 + vec2(clock*.018,0.);
                float n = cloud(p*.24)*.52 + cloud(p*.56)*.28 + cloud(p*1.36)*.14;
                color *= .88 + .32 * smoothstep(.38,.72,n);
                float beam = max(dot(d,direction),0.);
                float angle = acos(min(1.,beam));
                color += sunColor * (.075 * pow(beam,19.) + .21 * pow(beam,160.));
                float rim = 1.-smoothstep(sunSize*.83,sunSize,angle);
                color += sunColor * rim * (2.15 - n);
                gl_FragColor = vec4(color,1.);
            }
        `,
    }));
    sky.renderOrder = -3;
    sky.frustumCulled = false;

    const seed = seeded(517);
    const dust = [];
    for (let i = 0; i < 3600; i++) {
        dust.push((seed() - .5) * 43, seed() * 10 - 2.0, 13 - seed() * 148);
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(dust, 3));
    const material = new THREE.ShaderMaterial({
        transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
        uniforms: { clock: { value: 0 }, tint: { value: new THREE.Color(0x91bce7) } },
        vertexShader: /* glsl */`
            uniform float clock;
            varying float alpha;
            void main() {
                vec3 p = position;
                p.x += sin(position.z*.33 + clock*.18) * .58;
                p.y += sin(position.x*.85 + clock*.27) * .47;
                vec4 eye = modelViewMatrix * vec4(p,1.);
                float distance = -eye.z;
                gl_Position = projectionMatrix * eye;
                gl_PointSize = clamp(44./distance, .7, 7.);
                alpha = smoothstep(.8,3.,distance) * (1.-smoothstep(9.,35.,distance));
            }
        `,
        fragmentShader: /* glsl */`
            uniform vec3 tint;
            varying float alpha;
            void main() {
                float r = length(gl_PointCoord-.5);
                gl_FragColor = vec4(tint, alpha * (1.-smoothstep(.02,.49,r)) * .27);
            }
        `,
    });
    const dustLayer = new THREE.Points(geometry, material);
    scene.add(dustLayer);

    return {
        update(camera, time, style) {
            sky.position.copy(camera.position);
            const u = sky.material.uniforms;
            u.clock.value = time;
            u.zenith.value.copy(style.sky);
            u.horizon.value.copy(style.horizon);
            u.sunColor.value.copy(style.sun);
            u.direction.value.copy(style.sunDirection);
            u.sunSize.value = style.sunSize;
            material.uniforms.clock.value = time;
            material.uniforms.tint.value.copy(style.sun);
        },
    };
}

function circle(parent, material, at, diameter, depth = 1) {
    return mesh(parent, ring, material, at, [diameter, diameter, depth * diameter]);
}

function ringDetails(parent, mat, start, stop, count, depth) {
    const pieces = new THREE.InstancedMesh(cube, mat, count);
    for (let i = 0; i < count; i++) {
        const angle = i / count * pi * 2;
        const r = (start + stop) * .5;
        pivot.position.set(Math.cos(angle) * r, Math.sin(angle) * r, depth);
        pivot.rotation.set(0, 0, angle);
        pivot.scale.set(stop - start, i % 6 === 0 ? .045 : .018, .03);
        pivot.updateMatrix();
        pieces.setMatrixAt(i,pivot.matrix);
    }
    parent.add(pieces);
}

export function aperture(scene, mat) {
    const chassis = group(scene, [1.85, 1.52, -4.95]);
    chassis.rotation.set(.095, -.27, -.14);
    // Cast frame around a layered acoustic cone, with a visible back wall and fasteners.
    const profile = [[.15,-.45],[2.54,-.45],[2.75,-.14],[2.75,.17],[2.65,.35],[2.33,.40],[2.25,.20],
        [2.11,.16],[1.93,.109],[1.53,-.06],[.97,-.22],[.58,-.23],[.34,-.06],[.0,-.035]];
    const shell = mesh(chassis, new THREE.LatheGeometry(profile.map(([x,y]) => new THREE.Vector2(x,y)), 164), mat.slate);
    shell.rotation.x = pi / 2;
    circle(chassis, mat.titanium, [0,0,.22], 2.71);
    circle(chassis, mat.silver, [0,0,.40], 2.35);
    circle(chassis, mat.ice, [0,0,.405], 2.49, .48);
    circle(chassis, mat.slate, [0,0,.10], 2.15);
    circle(chassis, mat.titanium, [0,0,-.12], 1.43, .65);
    ringDetails(chassis, mat.silver, 2.48, 2.66, 72, .41);
    ringDetails(chassis, mat.slate, 2.34, 2.46, 36, .42);
    const diaphragm = mesh(chassis, orb, mat.titanium, [0,0,-.04], [.47,.47,.20]);
    const cheek = group(chassis, [0,0,.14]);
    cheek.rotation.set(-.10,.128,.3);
    const trim = new THREE.TorusGeometry(2.97,.022,8,100,pi*1.34);
    mesh(cheek, trim, mat.silver);
    mesh(cheek, new THREE.TorusGeometry(3.065,.011,8,88,pi*.83), mat.ice).rotation.z = -1.16;
    for (const x of [-1.70,1.70]) {
        const support = mesh(chassis, cube, mat.obsidian, [x,-2.27,-.64], [.23,2.50,.53]);
        support.rotation.z = x > 0 ? .26 : -.26;
        mesh(chassis, cube, mat.slate, [x,-3.52,-.65], [.78,.22,.87]);
    }
    const pedestal = mesh(scene, new THREE.CylinderGeometry(3.8,4.8,.50,9), mat.cliff, [1.7,-2.02,-5.58]);
    pedestal.rotation.y = .28;
    return {
        update(time) {
            diaphragm.position.z = -.045 + Math.sin(time * 2.3) * .017;
            cheek.rotation.z = .3 + time * .055;
            cheek.rotation.y = .12 + Math.sin(time * .33) * .14;
        },
    };
}

export function scanner(scene, mat) {
    const bay = group(scene, [1.46,-1.34,-31.4]);
    bay.rotation.y = -.34;
    mesh(bay, cube, mat.obsidian, [0,-.21,-1.3], [9.6,.52,9.3]);
    const posts = new THREE.InstancedMesh(cube, mat.titanium, 192);
    const lamps = new THREE.InstancedMesh(cube, mat.teal, posts.count);
    bay.add(posts, lamps);
    for (const side of [-1,1]) {
        for (let i = 0; i < 7; i++) {
            const z = 2.2 - i * 1.02;
            const frame = mesh(bay, cube, mat.obsidian, [side * (3.6 + i * .12),2.08,z], [.18,5.1,.25]);
            frame.rotation.z = side * -.19;
            mesh(bay, cube, mat.teal, [side * (3.56 + i * .12),1.98,z+.14], [.016,3.1,.025]);
        }
    }
    for (let i = 0; i < 6; i++) {
        const beam = mesh(bay, cube, mat.silver, [0,4.52,-i*1.3], [7.5,.12,.23]);
        beam.rotation.z = i % 2 ? -.09 : .07;
    }
    return {
        update(time, progress) {
            for (let i = 0; i < posts.count; i++) {
                const x = (i % 24 - 11.5) * .29;
                const z = -Math.floor(i / 24) * .61;
                const roll = .5 + .5 * Math.cos(x * .78 + z * .41 - time * 1.45 - progress * 12);
                const height = .27 + roll * 1.76;
                pivot.rotation.set(0,0,0);
                pivot.position.set(x,height * .5,z);
                pivot.scale.set(.224,height,.46);
                pivot.updateMatrix();
                posts.setMatrixAt(i, pivot.matrix);
                pivot.scale.set(.218,i % 3 ? .012 : .036,.434);
                pivot.position.y = height;
                pivot.updateMatrix();
                lamps.setMatrixAt(i, pivot.matrix);
            }
            posts.instanceMatrix.needsUpdate = lamps.instanceMatrix.needsUpdate = true;
        },
    };
}

export function archive(scene, mat) {
    const plaza = group(scene, [.9,-1.70,-64.2]);
    const tray = mesh(plaza, new THREE.CylinderGeometry(5.9,6.4,.34,72), mat.cliff, [0,-.19,0]);
    tray.rotation.y = .35;
    const halo = circle(plaza, mat.copper, [0,.22,0], 6.04, .66);
    halo.rotation.x = pi * .5;
    const leaves = new THREE.Group();
    plaza.add(leaves);
    const disk = new THREE.CylinderGeometry(1.25,1.25,.08,88);
    const panels = [];
    for (let i = 0; i < 10; i++) {
        const a = i / 10 * pi * 2;
        const wing = group(leaves,[Math.cos(a)*3.74,2.08+.23*Math.sin(a*2),Math.sin(a)*3.74]);
        wing.rotation.set(.18,-a+.37,.07);
        panels.push(wing);
        const record = mesh(wing,disk,i%3===0?mat.copper:mat.obsidian);
        record.rotation.x = pi*.5;
        circle(wing,mat.silver,[0,0,.05],1.245,.43);
        circle(wing,mat.copper,[0,0,.049],.37,.42);
        ringDetails(wing,mat.titanium, .91,1.12, 36,.055);
        mesh(wing,cube,mat.slate,[0,-1.48,-.080],[.044,1.70,.05]);
    }
    const cap = group(plaza, [0,1.4,0]);
    cap.rotation.x = pi*.5;
    circle(cap,mat.ember,[0,0,.10],2.45,.72);
    circle(cap,mat.copper,[0,0,.08],2.82,.7);
    for (let i = 0; i < 5; i++) {
        const b = mesh(plaza, cube, mat.cliff, [(i-2)*2.5,.34,-6.0-(i%2)], [.81,.72,1.15]);
        b.rotation.y = i * .24;
    }
    return {
        update(time) {
            leaves.rotation.y = time * .058;
            cap.position.y = 1.4 + .13 * Math.sin(time * .71);
            panels.forEach((panel,i) => { panel.rotation.x = .18 + .12 * Math.sin(time*.71+i); });
        },
    };
}

export function linkTowers(scene, mat) {
    const site = group(scene,[1.02,-1.56,-95.6]);
    site.rotation.y = -.18;
    const rings = [];
    for (const side of [-1,1]) {
        const node = group(site,[side*2.36,0,side*-1.8]);
        mesh(node, new THREE.CylinderGeometry(1.03,1.54,.57,8), mat.cliff,[0,-.13,0]);
        const fins = group(node,[0,.14,0]);
        for (let i=0;i<6;i++){
            const angle=i*pi/3;
            const frame=mesh(fins,cube,mat.slate,[Math.cos(angle)*.57,1.8,Math.sin(angle)*.57],[.19,3.65,.12]);
            frame.rotation.set(Math.sin(angle)*.11,angle,Math.cos(angle)*.11);
        }
        mesh(node,orb,mat.titanium,[0,2.72,0],[.61,.66,.61]);
        const head = group(node,[0,2.72,0]);
        circle(head,mat.ice,[0,0,0],.95);
        circle(head,mat.silver,[0,0,0],1.12);
        rings.push(head);
    }
    const stream = new THREE.CatmullRomCurve3([v(-2.36,2.72,1.8),v(-.94,3.83,.7),v(.48,3.65,-.55),v(2.36,2.72,-1.8)]);
    for (let i = 0; i < 3; i++) {
        const bridge=mesh(site,new THREE.TubeGeometry(stream,96,.012+i*.004,7),i===1?mat.filament:mat.ice);
        bridge.position.y = (i - 1) * .12;
    }
    const opening = group(scene,[.10,.60,-114.4]);
    opening.rotation.z = .17;
    for (let i = 0; i < 5; i++) {
        const gate = circle(opening,i===1?mat.ice:i%2?mat.silver:mat.slate,[0,0,-i*.68],2.42 + i*.105,2.3);
        gate.scale.x *= .76;
    }
    return {
        update(time, progress) {
            rings.forEach((head,i) => head.rotation.set(.72 + time*(i?-.21:.16),time*.17 + progress*2,.6*i));
        },
    };
}

export function conductors(scene, mat) {
    const spine = new THREE.CatmullRomCurve3([
        v(6.3,-.65,9),v(5.15,1.1,1.4),v(3.9,4.5,-4.3),v(-.52,3.6,-8.8),
        v(-4.65,-.76,-17.2),v(-4.3,.12,-23.9),v(-1.05,3.05,-28.6),v(4.6,1.14,-36.7),
        v(4.84,-1.35,-44.9),v(.96,-1.42,-52.2),v(-5.1,.55,-61.8),v(-1.49,4.63,-68.6),
        v(3.90,1.1,-78.6),v(4.6,-.48,-86.9),v(4.88,2.5,-92.7),v(1.12,4.45,-99.5),
        v(-2.18,1.1,-106.3),v(.10,.6,-116.1),
    ]);
    const axis=v(0,1,0);
    for(let side of [-1,1]) {
        const samples = [];
        for (let i=0;i<=640;i++) {
            const t=i/640;
            const tangent=spine.getTangent(t);
            const shift=new THREE.Vector3().crossVectors(tangent,axis).normalize()
                .applyAxisAngle(tangent,t*26+Math.sin(t*33)*.43);
            samples.push(spine.getPoint(t).addScaledVector(shift,side*(.048+Math.sin(t*pi)*.12)));
        }
        const strand=new THREE.CatmullRomCurve3(samples);
        mesh(scene,new THREE.TubeGeometry(strand,690,side===1?.023:.012,6),side===1?mat.filament:mat.ice);
    }
    const runner = mesh(scene,orb,mat.ice,null,[.07,.07,.075]);
    return {
        update(progress,time) {
            spine.getPoint(Math.min(.995,progress*.82 + .08 + Math.sin(time *.48)*.019),runner.position);
        },
    };
}

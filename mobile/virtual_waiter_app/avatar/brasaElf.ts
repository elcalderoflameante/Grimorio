import * as THREE from 'three';

export interface ElfPose {
  time: number;
  mouthOpen: number;
  listening: boolean;
  thinking: boolean;
  nod: number;
  greeting: number;
}

// A local, original character. No downloaded likeness, video model or remote assets.
export function createBrasaElf() {
  const root = new THREE.Group();
  root.name = 'Brasa_Hearth_Elf';
  const sphere = new THREE.SphereGeometry(1, 24, 16);
  const material = (color: number, roughness = 0.8, metalness = 0) =>
    new THREE.MeshStandardMaterial({ color, roughness, metalness });
  const skin = material(0xc4ad91);
  const softSkin = material(0xb79b81);
  const earSkin = material(0xaf8177);
  const crease = material(0x8b7563);
  const tunic = material(0x315f59);
  const collar = material(0xd8ddd0);
  const gold = material(0xc9a95c, 0.4, 0.5);
  const white = material(0xeee6cf, 0.28);
  const iris = material(0x6c863f, 0.3);
  const pupil = material(0x18261d, 0.2);
  const shine = new THREE.MeshBasicMaterial({ color: 0xfff9e8 });
  const lips = material(0x9e7566);
  const insideMouth = material(0x392729);

  function ellipsoid(parent: THREE.Object3D, name: string, surface: THREE.Material,
    position: [number, number, number], scale: [number, number, number]) {
    const mesh = new THREE.Mesh(sphere, surface);
    mesh.name = name;
    mesh.position.set(...position);
    mesh.scale.set(...scale);
    parent.add(mesh);
    return mesh;
  }

  function line(parent: THREE.Object3D, name: string, surface: THREE.Material,
    points: [number, number, number][], radius: number) {
    const curve = new THREE.CatmullRomCurve3(points.map(point => new THREE.Vector3(...point)));
    const mesh = new THREE.Mesh(new THREE.TubeGeometry(curve, 16, radius, 5, false), surface);
    mesh.name = name;
    parent.add(mesh);
    return mesh;
  }

  const body = new THREE.Group();
  root.add(body);
  ellipsoid(body, 'Brasa_Tunic', tunic, [0, -0.76, -0.05], [0.57, 0.51, 0.29]);
  ellipsoid(body, 'Brasa_Neck', skin, [0, -0.20, 0], [0.16, 0.30, 0.15]);
  for (const side of [-1, 1]) {
    const sleeve = ellipsoid(body, `Brasa_Sleeve_${side}`, tunic,
      [side * 0.49, -0.66, -0.04], [0.21, 0.32, 0.23]);
    sleeve.rotation.z = side * 0.30;
    const lapel = ellipsoid(body, `Brasa_Collar_${side}`, collar,
      [side * 0.13, -0.40, 0.23], [0.10, 0.24, 0.035]);
    lapel.rotation.z = side * -0.5;
    line(body, `Brasa_Seam_${side}`, softSkin, [
      [side * 0.25, -0.45, 0.21], [side * 0.32, -0.66, 0.24], [side * 0.35, -1.04, 0.18],
    ], 0.008);
  }
  // A tiny cauldron brooch ties the host to the restaurant, not a film costume.
  const brooch = new THREE.Group();
  brooch.position.set(0, -0.54, 0.30);
  body.add(brooch);
  ellipsoid(brooch, 'Brasa_Cauldron', gold, [0, -0.015, 0], [0.075, 0.06, 0.028]);
  line(brooch, 'Brasa_Cauldron_Rim', gold, [[-0.073, 0.03, 0], [0, 0.024, 0.025], [0.073, 0.03, 0]], 0.011);
  for (const side of [-1, 1]) {
    ellipsoid(brooch, `Brasa_Cauldron_Foot_${side}`, gold, [side * 0.04, -0.072, 0], [0.012, 0.02, 0.014]);
  }

  const head = new THREE.Group();
  head.position.y = 0.51;
  body.add(head);
  ellipsoid(head, 'Brasa_Head', skin, [0, 0.07, 0], [0.44, 0.55, 0.33]);
  ellipsoid(head, 'Brasa_Jaw', skin, [0, -0.28, 0.05], [0.32, 0.25, 0.27]);
  ellipsoid(head, 'Brasa_Chin', skin, [0, -0.40, 0.16], [0.18, 0.105, 0.16]);

  function earGeometry(inset: boolean) {
    const shape = new THREE.Shape();
    shape.moveTo(0, -0.23);
    shape.bezierCurveTo(0.33, -0.36, 0.61, -0.10, 0.93, 0.20);
    shape.bezierCurveTo(0.64, 0.17, 0.29, 0.43, 0, 0.22);
    shape.bezierCurveTo(-0.07, 0.13, -0.06, -0.14, 0, -0.23);
    const outline = shape.getPoints(12);
    outline.pop();
    const count = outline.length;
    const center = new THREE.Vector2(0.28, 0.035);
    const positions: number[] = [];
    const indices: number[] = [];
    // Convex front and back shells share a rim; the inset sits just ahead of the skin.
    for (const back of inset ? [false] : [false, true]) {
      const offset = positions.length / 3;
      const depth = back ? -0.05 : 0.095;
      const rings = inset ? [0, 0.56, 0.78] : [0, 0.58, 1];
      for (const ring of rings) {
        for (const point of outline) {
          const p = point.clone().sub(center).multiplyScalar(ring).add(center);
          positions.push(p.x, p.y, depth * (1 - ring * ring) + (inset ? 0.012 : 0));
        }
      }
      for (let ring = 0; ring < rings.length - 1; ring++) {
        for (let i = 0; i < count; i++) {
          const a = offset + ring * count + i;
          const b = offset + ring * count + (i + 1) % count;
          const c = a + count, d = b + count;
          indices.push(...(back ? [a, b, c, b, d, c] : [a, c, b, b, c, d]));
        }
      }
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geometry.setIndex(indices);
    geometry.computeVertexNormals();
    return geometry;
  }
  const outerEar = earGeometry(false);
  const innerEar = earGeometry(true);
  const ears: THREE.Group[] = [];
  const eyes: THREE.Group[] = [];
  const lids: THREE.Mesh[] = [];
  const brows: THREE.Object3D[] = [];
  for (const side of [-1, 1]) {
    const ear = new THREE.Group();
    ear.name = side < 0 ? 'Brasa_Elf_Ear_Left' : 'Brasa_Elf_Ear_Right';
    ear.position.set(side * 0.37, 0.03, -0.03);
    ear.scale.x = side;
    ear.rotation.y = side * -0.12;
    ear.add(new THREE.Mesh(outerEar, skin), new THREE.Mesh(innerEar, earSkin));
    head.add(ear);
    ears.push(ear);
    line(ear, `Brasa_Ear_Fold_${side}`, softSkin,
      [[0.035, -0.15, 0.065], [0.12, 0.09, 0.105], [0.52, 0.12, 0.07]], 0.014);
    ellipsoid(head, `Brasa_Cheek_${side}`, skin, [side * 0.29, -0.18, 0.20], [0.15, 0.14, 0.12]);
    ellipsoid(head, `Brasa_Eye_Socket_${side}`, softSkin, [side * 0.205, 0.04, 0.275], [0.195, 0.22, 0.105]);
    const eye = new THREE.Group();
    eye.position.set(side * 0.205, 0.045, 0.30);
    head.add(eye);
    ellipsoid(eye, `Brasa_Eye_${side}`, white, [0, 0, 0], [0.16, 0.18, 0.105]);
    const gaze = new THREE.Group();
    gaze.position.set(-side * 0.008, 0.005, 0.095);
    eye.add(gaze);
    eyes.push(gaze);
    ellipsoid(gaze, `Brasa_Iris_${side}`, iris, [0, 0, 0], [0.086, 0.106, 0.025]);
    ellipsoid(gaze, `Brasa_Pupil_${side}`, pupil, [0, 0, 0.022], [0.039, 0.067, 0.012]);
    ellipsoid(gaze, `Brasa_Eye_Glint_${side}`, shine, [-0.027, 0.039, 0.035], [0.018, 0.023, 0.008]);
    ellipsoid(gaze, `Brasa_Eye_Glint_Small_${side}`, shine, [0.026, -0.03, 0.03], [0.008, 0.01, 0.005]);
    const lid = ellipsoid(eye, `Brasa_Eyelid_${side}`, skin, [0, 0, 0.003], [0.167, 0.185, 0.115]);
    lid.visible = false;
    lids.push(lid);
    line(eye, `Brasa_Lower_Lid_${side}`, skin,
      [[-0.15, -0.045, 0.035], [-0.10, -0.15, 0.073], [0.07, -0.165, 0.06], [0.15, -0.05, 0.035]], 0.022);
    const brow = line(head, `Brasa_Brow_${side}`, softSkin,
      [[side * 0.07, 0.215, 0.31], [side * 0.20, 0.27, 0.30], [side * 0.36, 0.20, 0.235]], 0.033);
    brows.push(brow);
  }
  for (const [i, y] of [0.36, 0.405].entries()) {
    line(head, `Brasa_Forehead_Crease_${i}`, softSkin,
      [[-0.16, y - 0.01, 0.268], [0, y + 0.015, 0.28 - i * 0.025], [0.16, y - 0.01, 0.268]], 0.006);
  }

  // A curved, tapered nose rather than a human adventurer's face.
  const nosePath = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0.22, 0.27), new THREE.Vector3(0, 0.09, 0.38),
    new THREE.Vector3(0, -0.12, 0.54), new THREE.Vector3(0, -0.245, 0.55),
  ]);
  const nose = new THREE.TubeGeometry(nosePath, 16, 0.07, 12, false);
  const points = nose.attributes.position;
  for (let i = 0; i < points.count; i++) {
    const segment = Math.floor(i / 13) / 16;
    const center = nosePath.getPointAt(segment);
    const taper = 1 - Math.pow(segment, 4) * 0.7;
    points.setXYZ(i, center.x + (points.getX(i) - center.x) * taper,
      center.y + (points.getY(i) - center.y) * taper,
      center.z + (points.getZ(i) - center.z) * taper);
  }
  nose.computeVertexNormals();
  const noseMesh = new THREE.Mesh(nose, skin);
  noseMesh.name = 'Brasa_Long_Nose';
  head.add(noseMesh);
  ellipsoid(head, 'Brasa_Nose_Tip', skin, [0, -0.244, 0.55], [0.025, 0.026, 0.025]);
  for (const side of [-1, 1]) {
    ellipsoid(head, `Brasa_Nostril_Wing_${side}`, skin, [side * 0.065, -0.17, 0.43], [0.066, 0.052, 0.075]);
    ellipsoid(head, `Brasa_Nostril_${side}`, crease, [side * 0.061, -0.20, 0.475], [0.018, 0.012, 0.012]);
  }

  const mouth = ellipsoid(head, 'Brasa_Elf_Mouth', insideMouth, [0, -0.325, 0.331], [0.125, 0.012, 0.017]);
  const upperLip = line(head, 'Brasa_Upper_Lip', lips,
    [[-0.127, -0.323, 0.32], [-0.045, -0.32, 0.35], [0, -0.326, 0.353], [0.045, -0.32, 0.35], [0.127, -0.323, 0.32]], 0.012);
  const lowerLip = line(head, 'Brasa_Lower_Lip', lips,
    [[-0.122, -0.329, 0.32], [0, -0.347, 0.35], [0.122, -0.329, 0.32]], 0.014);
  const chin = head.getObjectByName('Brasa_Chin')!;
  root.updateMatrixWorld(true);
  const bounds = new THREE.Box3().setFromObject(root);
  const center = bounds.getCenter(new THREE.Vector3());
  root.position.sub(center);

  function update(pose: ElfPose) {
    const { time, mouthOpen, listening, thinking, nod, greeting } = pose;
    const breathe = Math.sin(time * 1.6);
    body.position.y = breathe * 0.008;
    head.rotation.y = Math.sin(time * 0.65) * 0.035;
    head.rotation.z = (listening ? 0.055 : thinking ? -0.045 : 0) + Math.sin(time * 0.9) * 0.012;
    head.rotation.x = nod * 0.045 - greeting * 0.10;
    // A bounded double blink, deterministic so pause/reduced-motion never drift.
    const phase = time % 5.3;
    const blink = Math.max(0, 1 - Math.abs(phase - 4.4) / 0.11,
      1 - Math.abs(phase - 4.68) / 0.09);
    for (const lid of lids) {
      lid.visible = blink > 0.02;
      lid.scale.y = 0.185 * blink;
      lid.position.y = 0.18 * (1 - blink);
    }
    for (let i = 0; i < eyes.length; i++) {
      const side = i === 0 ? -1 : 1;
      eyes[i].position.x = -side * 0.008 + Math.sin(time * 0.42) * 0.006;
      eyes[i].position.y = 0.005 + (thinking ? 0.016 : 0);
      brows[i].position.y = (listening ? 0.018 : 0) + greeting * 0.03;
      ears[i].rotation.z = side * (Math.sin(time * 1.1) * 0.012 + greeting * 0.07);
    }
    const opening = THREE.MathUtils.clamp(mouthOpen, 0, 1);
    mouth.scale.y = 0.012 + opening * 0.055;
    mouth.position.y = -0.325 - opening * 0.022;
    mouth.scale.x = 0.125 - opening * 0.015;
    lowerLip.position.y = -opening * 0.065;
    upperLip.position.y = opening * 0.006;
    chin.position.y = -0.40 - opening * 0.018;
    return { blink };
  }

  return { root, mouth, size: bounds.getSize(new THREE.Vector3()), update };
}

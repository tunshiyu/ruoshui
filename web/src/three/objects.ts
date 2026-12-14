import * as THREE from "three";
import { BRANCHES, hourBranchFromSolar } from "../core/bazi";
import { coinFaceTexture } from "./textures";
import { canvas2d, FONT, TAU, texFrom } from "./util";

// 挤出带方孔的铜钱，将两个端面分别映射到字、花纹理，侧壁保留金属倒角。
export function createCoins(mobile: boolean) {
  const shape = new THREE.Shape();
  shape.absarc(0, 0, 0.69, 0, TAU, false);
  const slot = new THREE.Path();
  slot.moveTo(-0.166, -0.166);
  slot.lineTo(-0.166, 0.166);
  slot.lineTo(0.166, 0.166);
  slot.lineTo(0.166, -0.166);
  slot.closePath();
  shape.holes.push(slot);
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: 0.082,
    bevelSize: 0.016,
    bevelThickness: 0.016,
    bevelSegments: mobile ? 2 : 3,
    curveSegments: mobile ? 28 : 40,
  });
  geo.translate(0, 0, -0.041);
  const { position, uv, normal } = geo.attributes;
  geo.clearGroups();
  let prev = -1;
  for (let i = 0; i < position.count; i += 3) {
    const z = normal.getZ(i);
    const m = z > 0.999 ? 1 : z < -0.999 ? 2 : 0;
    if (prev !== m) {
      geo.addGroup(i, 3, m);
      prev = m;
    } else geo.groups[geo.groups.length - 1].count += 3;
    for (let j = i; j < i + 3; j++)
      uv.setXY(j, 0.5 + position.getX(j) / 1.415, 0.5 + (position.getY(j) * (m === 2 ? -1 : 1)) / 1.415);
  }
  geo.rotateX(-Math.PI / 2);
  const rim = new THREE.MeshStandardMaterial({
    color: "#ddb174",
    metalness: mobile ? 0.5 : 0.82,
    roughness: 0.32,
    emissive: "#573617",
    emissiveIntensity: mobile ? 1.12 : 0.47,
  });
  const face = (side: "zi" | "hua") => {
    const map = coinFaceTexture(side);
    const { c, g } = canvas2d(256, 256);
    g.drawImage(map.image, 0, 0);
    g.fillStyle = "rgba(255,255,255,.61)";
    g.fillRect(0, 0, 256, 256);
    return new THREE.MeshStandardMaterial({
      map,
      bumpMap: map,
      bumpScale: 0.048,
      roughnessMap: texFrom(c, { srgb: false }),
      roughness: 0.84,
      metalness: mobile ? 0.28 : 0.49,
      emissive: 0xffdaa0,
      emissiveMap: map,
      envMapIntensity: 0.24,
      emissiveIntensity: mobile ? 0.34 : 0.16,
    });
  };
  const materials = [rim, face("zi"), face("hua")];
  return [0, 1, 2].map(() => {
    const mesh = new THREE.Mesh(geo, materials);
    mesh.castShadow = true;
    return mesh;
  });
}

// 子时从 23 点开始，表盘指向本地时辰，不参与排卦。
export function hourDial() {
  const { c, g } = canvas2d(768, 768);
  g.translate(384, 384);
  g.strokeStyle = "#edcf89";
  g.lineWidth = 2;
  for (const r of [228, 249, 361, 368]) {
    g.beginPath();
    g.arc(0, 0, r, 0, TAU);
    g.stroke();
  }
  for (let i = 0; i < 72; i++) {
    g.beginPath();
    g.moveTo(0, -252);
    g.lineTo(0, i % 6 === 0 ? -279 : -262);
    g.stroke();
    if (i % 6 === 0) {
      g.fillStyle = "#f6da94";
      g.font = `54px ${FONT}`;
      g.textAlign = "center";
      g.fillText(BRANCHES[i / 6], 0, -296);
    }
    g.rotate(TAU / 72);
  }
  const texture = texFrom(c);
  let branch = -1;
  // 空闲时钟面跨时辰更新，提交后锁定起卦时间，复用同一张纹理。
  const pointTo = (date: Date) => {
    const next = hourBranchFromSolar(date.getHours());
    if (next === branch) return;
    branch = next;
    g.save();
    g.beginPath();
    g.arc(0, 0, 227, 0, TAU);
    g.clip();
    g.clearRect(-228, -228, 456, 456);
    g.rotate((branch * TAU) / 12);
    g.fillStyle = "#fcce74";
    g.beginPath();
    g.moveTo(-14, -184);
    g.lineTo(0, -226);
    g.lineTo(14, -184);
    g.fill();
    g.restore();
    texture.needsUpdate = true;
  };
  const dial = new THREE.Mesh(
    new THREE.PlaneGeometry(8.4, 8.4),
    new THREE.MeshBasicMaterial({
      map: texture,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    }),
  );
  dial.rotation.x = -Math.PI / 2;
  dial.position.y = 0.084;
  return { mesh: dial, pointTo };
}

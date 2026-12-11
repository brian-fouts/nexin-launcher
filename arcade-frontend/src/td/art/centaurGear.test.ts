import { describe, expect, it } from "vitest";
import * as THREE from "three";
import { centaurGearNodes, hideCentaurGear } from "./centaurClips";

// the centaur.glb's mesh layout (Centauro by AndresHM99): body parts, then bow (Arco), quiver (Carcaj), arrows
// (Flechas) and shoulder guard (Hombrera), each on its own node named Object_<n>
const MESHES = ["Centauro_CuerpoCaballo_0", "Centauro_CuerpoHumano_0", "Arco_Material #66_0", "Arco_CuerdaArco_0",
  "Carcaj_MaderaArco_0", "Flechas_Dientes_0", "Hombrera_MaderaArco_0", "DientesArriba_Dientes_0"];
const json = { meshes: MESHES.map((name) => ({ name })), nodes: [{ name: "Hub" }, ...MESHES.map((_, i) => ({ name: `Object_${i + 7}`, mesh: i }))] };

describe("centaur gear (melee centaurs carry no bow)", () => {
  it("picks the bow, quiver and arrow nodes, not the body, teeth or shoulder guard", () => {
    expect([...centaurGearNodes(json)].sort()).toEqual(["Object_10", "Object_11", "Object_9", "Object_12"].sort());
  });

  it("hides exactly those meshes in the loaded model", () => {
    const root = new THREE.Group();
    const meshes = json.nodes.slice(1).map((n) => Object.assign(new THREE.Mesh(), { name: n.name }));
    meshes.forEach((m) => root.add(m));
    expect(hideCentaurGear(root, json)).toBe(4);
    expect(meshes.filter((m) => !m.visible).map((m) => m.name).sort()).toEqual(["Object_10", "Object_11", "Object_12", "Object_9"]);
  });
});

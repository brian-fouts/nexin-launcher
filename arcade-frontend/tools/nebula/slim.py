"""Makes our .glb files smaller without losing anything seen: positions as 16-bit whole numbers (KHR_mesh_quantization, finer
than 1/100 px), and no UVs where the texture is one top view: u and v follow from x and z (`uv` in the extras; put
back by loadGlb in src/art/nebulaModels.ts). kit.export() runs it; by hand: python3 tools/nebula/slim.py <file.glb> ..."""
import json, struct, sys
import numpy as np

def slim(path):
    b = open(path, "rb").read(); n = struct.unpack("<I", b[12:16])[0]; j = json.loads(b[20:20 + n]); raw = b[28 + n:]
    if "KHR_mesh_quantization" in j.get("extensionsUsed", []): return
    acc, views, out = j["accessors"], j["bufferViews"], []; new_acc, new_views = [], []
    def read(i, t, k):
        a = acc[i]; v = views[a["bufferView"]]; return np.frombuffer(raw, t, a["count"] * k, v.get("byteOffset", 0) + a.get("byteOffset", 0)).reshape(-1, k)
    def put(data, target, a, stride=None):
        while sum(map(len, out)) % 4: out.append(b"\0")
        new_views.append({"buffer": 0, "byteOffset": sum(map(len, out)), "byteLength": len(data), "target": target, **({"byteStride": stride} if stride else {})})
        out.append(data); new_acc.append({"bufferView": len(new_views) - 1, **a}); return len(new_acc) - 1
    scale = {}
    for m, mesh in enumerate(j["meshes"]):
        p, = mesh["primitives"]; pos = read(p["attributes"]["POSITION"], "<f4", 3); uv = read(p["attributes"]["TEXCOORD_0"], "<f4", 2)
        ia = acc[p["indices"]]; idx = read(p["indices"], {5121: "u1", 5123: "<u2", 5125: "<u4"}[ia["componentType"]], 1).ravel()
        A = np.c_[pos[:, 0], pos[:, 2], np.ones(len(pos))]; fit, *_ = np.linalg.lstsq(A.astype(np.float64), uv.astype(np.float64), rcond=None)
        top = np.abs(A @ fit - uv).max() < 2e-4; assert top or (uv.min() >= 0 and uv.max() <= 1)  # else (parts shown twice, as the dock's pylons): 16-bit UVs
        s = float(np.abs(pos).max()) / 32000; q = np.round(pos / s).astype("<i2")
        if not top: q = np.c_[q, np.round(uv * 65535).astype("<u2").view("<i2")]
        keep, back = np.unique(q, axis=0, return_inverse=True); scale[m] = s
        idx = back.ravel()[idx]; pad = np.zeros((len(keep), 4), "<i2"); pad[:, :3] = keep[:, :3]; wide = len(keep) > 65535
        p["attributes"] = {"POSITION": put(pad.tobytes(), 34962, {"componentType": 5122, "count": len(keep), "type": "VEC3", "min": keep[:, :3].min(0).tolist(), "max": keep[:, :3].max(0).tolist()}, 8)}
        if not top: p["attributes"]["TEXCOORD_0"] = put(np.ascontiguousarray(keep[:, 3:]).tobytes(), 34962, {"componentType": 5123, "normalized": True, "count": len(keep), "type": "VEC2"})
        p["indices"] = put(idx.astype("<u4" if wide else "<u2").tobytes(), 34963, {"componentType": 5125 if wide else 5123, "count": len(idx), "type": "SCALAR"})
        if top: p["extras"] = {"uv": [round(float(x), 7) for x in fit.T.ravel()]}  # u = uv[0] x + uv[1] z + uv[2], v = uv[3] x + uv[4] z + uv[5]
    for node in j["nodes"]:
        if "mesh" in node: assert "scale" not in node and "rotation" not in node; node["scale"] = [scale[node["mesh"]]] * 3
    j["accessors"], j["bufferViews"] = new_acc, new_views; j["extensionsUsed"] = j["extensionsRequired"] = ["KHR_mesh_quantization"]
    data = b"".join(out); data += b"\0" * (-len(data) % 4); j["buffers"] = [{"byteLength": len(data)}]
    t = json.dumps(j, separators=(",", ":")).encode(); t += b" " * (-len(t) % 4)
    open(path, "wb").write(struct.pack("<4sII", b"glTF", 2, 28 + len(t) + len(data)) + struct.pack("<I4s", len(t), b"JSON") + t + struct.pack("<I4s", len(data), b"BIN\0") + data)
    print(f"  {path.rsplit('/', 1)[-1]}: {len(b)} -> {28 + len(t) + len(data)} bytes")

if __name__ == "__main__":
    for f in sys.argv[1:]: slim(f)

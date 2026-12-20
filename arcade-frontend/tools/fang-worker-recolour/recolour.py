"""Of Fire and Fang §17 Step C2: worker clothes to earth tones, in the albedo only (same mesh, rig, clips, UVs).
Each triangle is classed by its dominant bone, height and the median colour of its texels; the texels of the classed
triangles are re-tinted to the target colour keeping their value (folds, wear, weave) relative to the class median.
usage: recolour.py <in.glb> <out.glb> <man|girl|drag-man|drag-girl> [debug.png]"""
import sys, io, colorsys, numpy as np
from PIL import Image, ImageDraw, ImageFilter
sys.path.insert(0, __file__.rsplit('/', 1)[0])
from glb import read, write
from uvmask import acc

def hexrgb(h): return np.array([int(h[i:i+2], 16) for i in (1, 3, 5)], np.float32)
HEADBAND = (0.29, 0.0, 0.69, 0.088)  # u0, v0, u1, v1 of the girl's headband cloth in her atlas (above her brow)
SKIRT = (0.0, 0.36, 0.74, 0.875)  # her skirt and the shawl over it
TARGET = {'tunic': '#a89a7c', 'headband': '#b8a98a', 'shawl': '#5d4632', 'skirt': '#6b4a36'}

def hsv(px):  # px: (n,3) 0..255 -> h deg, s, v
    a = px / 255.0; mx = a.max(1); mn = a.min(1); d = mx - mn + 1e-9
    r, g, b = a[:, 0], a[:, 1], a[:, 2]
    h = np.where(mx == r, (g - b) / d % 6, np.where(mx == g, (b - r) / d + 2, (r - g) / d + 4)) * 60
    return h, np.where(mx > 0, d / (mx + 1e-9), 0), mx

def classify(kind, bone, y, top, h, s, v):
    """the clothing class of one triangle from its dominant bone, mean height and median texel hue/sat/value"""
    prop = bone.startswith('prop_')
    if prop: return None
    rel = y / top
    if kind in ('man', 'drag-man'):
        # the tunic: blue or steel grey cloth on the torso and arms (the trousers below the hips stay brown)
        if kind == 'man' and 0.3 < rel < 0.86 and 150 <= h <= 280 and s > 0.06:
            return 'tunic'
        return None
    # girl: the headband sits above the eyes; the skirt is everything the skirt bones (and the hips below the waist) carry
    # except bare skin; the shawl is the teal cloth over her shoulders
    red = (h < 22 or h > 330) and s > 0.45
    if rel > 0.92 and red and ('Head' in bone or kind == 'drag-girl'): return 'headband'
    if 140 <= h <= 230 and s > 0.08 and 0.45 < rel < 0.88: return 'shawl'
    skin = 12 <= h <= 40 and s > 0.25 and v > 0.55
    if not skin and ('skirt' in bone or ('Hips' in bone or kind == 'drag-girl') and rel < 0.58 and (h < 40 or h > 300)):
        return 'skirt'
    return None

def run(src, dst, kind, debug=None):
    j, b = read(src)
    mat = j['materials'][0]; ti = mat['pbrMetallicRoughness']['baseColorTexture']['index']; tex = j['textures'][ti]
    ii = tex.get('extensions', {}).get('EXT_texture_webp', {}).get('source', tex.get('source'))
    im = j['images'][ii]; bv = j['bufferViews'][im['bufferView']]; o = bv.get('byteOffset', 0)
    img = Image.open(io.BytesIO(bytes(b[o:o + bv['byteLength']]))); mode = img.mode
    arr = np.array(img.convert('RGBA')).astype(np.float32); H, W = arr.shape[:2]
    prim = j['meshes'][0]['primitives'][0]; at = prim['attributes']
    uv = acc(j, b, at['TEXCOORD_0']); idx = acc(j, b, prim['indices']).ravel().reshape(-1, 3); pos = acc(j, b, at['POSITION'])
    if 'JOINTS_0' in at and j.get('skins'):
        jn = acc(j, b, at['JOINTS_0']); w = acc(j, b, at['WEIGHTS_0']); names = [j['nodes'][k].get('name', '?') for k in j['skins'][0]['joints']]
        dom = [names[int(jn[k, w[k].argmax()])] for k in range(len(jn))]
    else: dom = ['(static)'] * len(uv)
    up = 1 if kind.startswith('drag') is False else None
    # height axis: skinned bodies stand on +Y; the drag bodies lie along +X (feet at +X) with the head at -X
    if kind.startswith('drag'):
        hx = -pos[:, 0]; height = (hx - hx.min()); top = height.max()
    else:
        height = pos[:, 1] - pos[:, 1].min(); top = height.max()
    masks = {c: Image.new('L', (W, H), 0) for c in TARGET}; draws = {c: ImageDraw.Draw(m) for c, m in masks.items()}
    body = Image.new('L', (W, H), 0); dbody = ImageDraw.Draw(body); prop = Image.new('L', (W, H), 0); dprop = ImageDraw.Draw(prop); limb = Image.new('L', (W, H), 0); dlimb = ImageDraw.Draw(limb)
    rgb = arr[..., :3]
    par = list(range(len(uv)))
    def f(x):
        while par[x] != x: par[x] = par[par[x]]; x = par[x]
        return x
    key = {}
    for k in range(len(uv)):
        q = (round(float(uv[k, 0]), 5), round(float(uv[k, 1]), 5)); 
        if q in key: par[f(k)] = f(key[q])
        else: key[q] = k
    for t in idx: par[f(t[1])] = f(t[0]); par[f(t[2])] = f(t[0])
    tri_info = []
    for t in idx:
        poly = [(float(uv[k, 0] * W), float(uv[k, 1] * H)) for k in t]
        xs = [q[0] for q in poly]; ys = [q[1] for q in poly]
        x0, y0 = max(int(min(xs)), 0), max(int(min(ys)), 0); x1, y1 = min(int(max(xs)) + 2, W), min(int(max(ys)) + 2, H)
        if x1 <= x0 or y1 <= y0: continue
        tm = Image.new('L', (x1 - x0, y1 - y0), 0); ImageDraw.Draw(tm).polygon([(x - x0, y - y0) for x, y in poly], fill=255)
        sm = np.array(tm) > 0
        if not sm.any(): sm[0, 0] = True
        sub = rgb[y0:y1, x0:x1][sm]
        hh, ss, vv = hsv(sub)
        # circular median of the hue
        ang = np.deg2rad(hh); hm = (np.rad2deg(np.arctan2(np.median(np.sin(ang)), np.median(np.cos(ang)))) + 360) % 360
        bs = [dom[k] for k in t]; bone = max(set(bs), key=bs.count)
        c = classify(kind, bone, float(height[t].mean()), float(top), hm, float(np.median(ss)), float(np.median(vv)))
        tri_info.append((f(int(t[0])), poly, c, sub, bone, float(height[t].mean()) / float(top)))
        if c and c != 'headband': draws[c].polygon(poly, fill=255)
        (dprop if bone.startswith('prop_') else dbody).polygon(poly, fill=255)
        if any(k in bone for k in ('Foot', 'Toe', 'Leg', 'Arm', 'Hand', 'Head', 'Neck')) and 'UpLeg' not in bone: dlimb.polygon(poly, fill=255)
    if kind in ('girl', 'drag-girl'):
        # Her atlas (the same in the full, game and drag models): the headband is the rust cloth above her face, in the
        # UV box HEADBAND; it shares hue with her skin, so it goes by that box and by value (the cloth is darker). The
        # skirt is the box round every skirt-classed triangle: in it, the teal is the shawl and the rest is skirt.
        hA, sA, vA = (x.reshape(H, W) for x in hsv(rgb.reshape(-1, 3)))
        notprop = np.array(prop) == 0
        notlimb = notprop & (np.array(limb) == 0)  # boots, sleeves and hands keep their colours
        x0, y0, x1, y1 = (int(round(v * n)) for v, n in zip(HEADBAND, (W, H, W, H)))
        box = np.zeros((H, W), bool); box[y0:y1, x0:x1] = True
        hb = box & notprop & ((hA < 24) | (hA > 330)) & (sA > 0.42) & (vA < 0.72)
        masks['headband'] = Image.fromarray((hb * 255).astype(np.uint8))
        x0, y0, x1, y1 = (int(round(v * n)) for v, n in zip(SKIRT, (W, H, W, H)))
        box = np.zeros((H, W), bool); box[y0:y1, x0:x1] = True
        teal = (hA >= 140) & (hA <= 230) & (sA > 0.08)
        cloth = ((hA < 22) | (hA > 300) | (sA < 0.3)) & ~teal  # the dotted madder cloth and its pale hem; not the leather bits
        masks['shawl'] = Image.fromarray((((np.array(masks['shawl']) > 0) | (box & notlimb & teal)) * 255).astype(np.uint8))
        masks['skirt'] = Image.fromarray(((box & notlimb & cloth) * 255).astype(np.uint8))
    hA, sA, _ = hsv(rgb.reshape(-1, 3)); hA = hA.reshape(H, W); sA = sA.reshape(H, W); bluish = (hA >= 150) & (hA <= 280)
    unused = (np.array(body) == 0) & (np.array(prop) == 0)  # texels no triangle uses still bleed into the mips
    blue = bluish & (((np.array(body) > 0) & (sA > 0.04)) | (unused & (sA > 0.15)))
    pixel_cls = 'tunic' if kind in ('man', 'drag-man') else 'shawl'
    if pixel_cls == 'shawl': blue &= (np.array(prop) == 0) & (np.array(body) == 0)  # her skin has faint blue veins: only unused texels
    mm = np.array(masks[pixel_cls]) > 0; masks[pixel_cls] = Image.fromarray(((mm | blue) * 255).astype(np.uint8))
    out = arr.copy(); dbg = np.zeros((H, W, 3), np.uint8); COL = {'tunic': (255, 220, 120), 'headband': (255, 255, 255), 'skirt': (200, 60, 60), 'shawl': (60, 200, 90)}
    taken = np.zeros((H, W), bool); stats = {}
    for c, m in masks.items():
        mk = np.array(m.filter(ImageFilter.MaxFilter(3 if W <= 256 else 5))) > 0  # seam padding for mips
        mk &= ~taken
        if not mk.any(): continue
        taken |= mk
        px = rgb[mk]; lum = px @ np.array([0.2126, 0.7152, 0.0722], np.float32)
        _, ss, _ = hsv(px)
        keep = np.zeros(len(px), bool)
        if c == 'tunic':  # stitching and belt bits that are already brown stay
            hh, s2, _ = hsv(px); keep = (hh > 15) & (hh < 60) & (s2 > 0.25)
        ref = np.median(lum[~keep]) if (~keep).any() else 1
        lo, hi = (0.6, 1.2) if c == 'tunic' else (0.45, 1.25)  # the light oat would turn the deep fold shading into a dark fringe
        k = np.clip(lum / max(ref, 1), lo, hi)[:, None]
        tgt = hexrgb(TARGET[c])
        new = np.clip(tgt[None, :] * k, 0, 255)
        new[keep] = px[keep]
        o2 = out[..., :3][mk]; o2[:] = new; tmp = out[..., :3]; tmp[mk] = o2
        dbg[mk] = COL[c]; stats[c] = int(mk.sum())
    # the tunic's roughness: undyed wool 0.85 (G of the metal-roughness map), not metal (B)
    mr = mat['pbrMetallicRoughness'].get('metallicRoughnessTexture')
    if 'tunic' in stats and mr is not None:
        t2 = j['textures'][mr['index']]; i2 = t2.get('extensions', {}).get('EXT_texture_webp', {}).get('source', t2.get('source'))
        set_image(j, b, i2, lambda m: mr_tunic(m, masks['tunic']))
    res = Image.fromarray(out.astype(np.uint8), 'RGBA')
    if mode != 'RGBA': res = res.convert('RGB')
    buf = io.BytesIO()
    if im.get('mimeType') == 'image/webp': res.save(buf, 'WEBP', quality=80, method=6)
    elif im.get('mimeType') == 'image/png': res.save(buf, 'PNG', optimize=True)
    else: res.save(buf, 'JPEG', quality=85)
    data = buf.getvalue()
    # append the new image to the end of the binary chunk and point the image's view at it
    while len(b) % 8: b += b'\0'
    j['bufferViews'].append({'buffer': 0, 'byteOffset': len(b), 'byteLength': len(data)}); b += data
    im['bufferView'] = len(j['bufferViews']) - 1
    # tunic and wool roughness: the man's tunic 0.85 (spec); the girl's material is one factor (0.88) already
    j['buffers'][0]['byteLength'] = len(b)
    compact(j, b, dst)
    if debug:
        Image.fromarray(np.concatenate([arr[..., :3].astype(np.uint8), out[..., :3].astype(np.uint8), dbg], 1)).save(debug)
    return stats, res

def mr_tunic(img, mask):
    a = np.array(img.convert('RGB')); mk = np.array(mask.resize(img.size[::-1] if False else img.size, Image.NEAREST)) > 0
    a[mk, 1] = 217; a[mk, 2] = 0
    return Image.fromarray(a, 'RGB')

def set_image(j, b, i, fn):
    im = j['images'][i]; bv = j['bufferViews'][im['bufferView']]; o = bv.get('byteOffset', 0)
    img = Image.open(io.BytesIO(bytes(b[o:o + bv['byteLength']]))); res = fn(img); buf = io.BytesIO()
    if im.get('mimeType') == 'image/webp': res.save(buf, 'WEBP', quality=90, method=6)
    elif im.get('mimeType') == 'image/png': res.save(buf, 'PNG', optimize=True)
    else: res.save(buf, 'JPEG', quality=92)
    data = buf.getvalue()
    while len(b) % 8: b += b'\0'
    j['bufferViews'].append({'buffer': 0, 'byteOffset': len(b), 'byteLength': len(data)}); b += data
    im['bufferView'] = len(j['bufferViews']) - 1

def compact(j, b, dst):
    """drop buffer views nothing points at (the old image) and repack the binary chunk"""
    used = set()
    for a in j.get('accessors', []):
        if 'bufferView' in a: used.add(a['bufferView'])
        if 'sparse' in a: used.update([a['sparse']['indices']['bufferView'], a['sparse']['values']['bufferView']])
    for im in j.get('images', []):
        if 'bufferView' in im: used.add(im['bufferView'])
    order = sorted(used); remap = {}; nb = bytearray(); views = []
    for old in order:
        v = dict(j['bufferViews'][old]); o = v.get('byteOffset', 0); data = b[o:o + v['byteLength']]
        while len(nb) % 8: nb += b'\0'
        v['byteOffset'] = len(nb); nb += data; remap[old] = len(views); views.append(v)
    j['bufferViews'] = views
    for a in j.get('accessors', []):
        if 'bufferView' in a: a['bufferView'] = remap[a['bufferView']]
        if 'sparse' in a:
            for k in ('indices', 'values'): a['sparse'][k]['bufferView'] = remap[a['sparse'][k]['bufferView']]
    for im in j.get('images', []):
        if 'bufferView' in im: im['bufferView'] = remap[im['bufferView']]
    j['buffers'][0]['byteLength'] = len(nb)
    write(dst, j, nb)

if __name__ == '__main__':
    st, _ = run(sys.argv[1], sys.argv[2], sys.argv[3], sys.argv[4] if len(sys.argv) > 4 else None); print(sys.argv[3], st)

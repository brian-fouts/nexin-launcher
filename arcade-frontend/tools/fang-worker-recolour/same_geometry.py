# the recolour changes only images: every accessor's bytes and every non-image JSON field are the same
import sys, json; sys.path.insert(0, __file__.rsplit('/', 1)[0])
from glb import read
a, ab = read(sys.argv[1]); b, bb = read(sys.argv[2])
def view(j, bin_, i):
    v = j['bufferViews'][i]; o = v.get('byteOffset', 0); return bytes(bin_[o:o + v['byteLength']])
ok = len(a['accessors']) == len(b['accessors'])
for x, y in zip(a['accessors'], b['accessors']):
    ok &= view(a, ab, x['bufferView']) == view(b, bb, y['bufferView']) and {k: v for k, v in x.items() if k != 'bufferView'} == {k: v for k, v in y.items() if k != 'bufferView'}
for k in ('nodes', 'skins', 'animations', 'meshes', 'materials', 'textures', 'samplers', 'scenes'):
    ok &= json.dumps(a.get(k), sort_keys=True) == json.dumps(b.get(k), sort_keys=True)
print('same mesh/rig/clips/materials' if ok else 'DIFFERENT', sys.argv[2].rsplit('/', 2)[-2:])

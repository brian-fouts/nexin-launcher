# per-texel dominant bone name from the skinned mesh (rasterised UV triangles)
import numpy as np, sys
from PIL import Image, ImageDraw
sys.path.insert(0, __file__.rsplit('/',1)[0])
from glb import read
CT={5120:np.int8,5121:np.uint8,5122:np.int16,5123:np.uint16,5125:np.uint32,5126:np.float32}
NC={'SCALAR':1,'VEC2':2,'VEC3':3,'VEC4':4,'MAT4':16}
def acc(j,b,i):
    a=j['accessors'][i]; bv=j['bufferViews'][a['bufferView']]; dt=np.dtype(CT[a['componentType']]); n=NC[a['type']]
    o=bv.get('byteOffset',0)+a.get('byteOffset',0); st=bv.get('byteStride',dt.itemsize*n)
    raw=np.frombuffer(bytes(b[o:o+st*(a['count']-1)+dt.itemsize*n]),dtype=np.uint8)
    out=np.lib.stride_tricks.as_strided(raw,(a['count'],dt.itemsize*n),(st,1)).copy().view(dt).reshape(a['count'],n)
    if a.get('normalized') and dt!=np.float32: out=out.astype(np.float32)/np.iinfo(dt).max
    return out
def bone_map(path, size):
    j,b=read(path); prim=j['meshes'][0]['primitives'][0]; at=prim['attributes']
    uv=acc(j,b,at['TEXCOORD_0']); idx=acc(j,b,prim['indices']).ravel()
    names=['(none)']; dom=np.zeros(len(uv),int); y=None
    pos=acc(j,b,at['POSITION'])
    if 'JOINTS_0' in at and j.get('skins'):
        jn=acc(j,b,at['JOINTS_0']); w=acc(j,b,at['WEIGHTS_0']); names=[j['nodes'][k].get('name','?') for k in j['skins'][0]['joints']]
        dom=jn[np.arange(len(jn)),w.argmax(1)].astype(int)
    lab=Image.new('I',(size,size),-1); d=ImageDraw.Draw(lab)
    hgt=Image.new('F',(size,size),np.nan); dh=ImageDraw.Draw(hgt)
    for t in idx.reshape(-1,3):
        p=[(float(uv[k,0]*size),float(uv[k,1]*size)) for k in t]
        bs=[dom[k] for k in t]; bone=max(set(bs),key=bs.count)
        d.polygon(p,fill=int(bone)); dh.polygon(p,fill=float(pos[t,1].mean()))
    return np.array(lab), names, np.array(hgt), (pos[:,1].min(), pos[:,1].max())
if __name__=='__main__':
    lab,names,h,yr=bone_map(sys.argv[1],int(sys.argv[2]))
    u,c=np.unique(lab,return_counts=True); print(yr)
    for k,n in sorted(zip(u,c),key=lambda x:-x[1])[:40]: print(names[k] if k>=0 else 'empty',n)

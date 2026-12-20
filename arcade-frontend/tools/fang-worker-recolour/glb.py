import json, struct, sys
def read(p):
    b=open(p,'rb').read(); n=struct.unpack_from('<I',b,12)[0]; j=json.loads(b[20:20+n]); o=20+n
    bl=struct.unpack_from('<I',b,o)[0]; bin_=bytearray(b[o+8:o+8+bl]); return j,bin_
def write(p,j,bin_):
    js=json.dumps(j,separators=(',',':')).encode(); js+=b' '*((4-len(js)%4)%4)
    while len(bin_)%4: bin_+=b'\0'
    tot=12+8+len(js)+8+len(bin_)
    open(p,'wb').write(struct.pack('<III',0x46546C67,2,tot)+struct.pack('<II',len(js),0x4E4F534A)+js+struct.pack('<II',len(bin_),0x004E4942)+bytes(bin_))
def image(j,bin_,i):
    bv=j['bufferViews'][j['images'][i]['bufferView']]; o=bv.get('byteOffset',0); return bytes(bin_[o:o+bv['byteLength']]), j['images'][i].get('mimeType')
if __name__=='__main__':
    j,b=read(sys.argv[1])
    print(len(b), [ (m.get('name'), {k:v for k,v in m.items() if k!='name'}) for m in j['materials']])
    print([(i, im.get('mimeType'), j['bufferViews'][im['bufferView']]['byteLength']) for i,im in enumerate(j['images'])])
    print(j.get('textures'), [ (s.get('name')) for s in j.get('skins',[])][:2], len(j['meshes']))

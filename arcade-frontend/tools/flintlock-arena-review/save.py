"""Saves the Flintlock arena review shots (review.ts) from a running arcade-frontend dev server, with the Mac's Chrome
headless (muted), in real time (no virtual time, so the first-frame timings are real). Talks to Chrome over the
DevTools protocol with a tiny stdlib websocket client. Writes a PNG per shot plus report.json.
Usage: python3 save.py <base url, e.g. http://localhost:5300> <out dir> [gpu|swiftshader] [query]
query "cpu=4" throttles the CPU 4x (DevTools Emulation.setCPUThrottlingRate); "gate=1" measures the L9 first frames."""
import base64, json, os, socket, struct, subprocess, sys, tempfile, time, urllib.request
if not os.environ.get("NEXIN_HARNESS"):  # under scripts/harness.sh: no Chrome, profile or temp file outlives this script
    _h = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "..", "..", "scripts", "harness.sh")
    os.execv(_h, [_h, "--max", "2h", "--", sys.executable, os.path.abspath(__file__), *sys.argv[1:]])

CHROME = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"
base, out = sys.argv[1], sys.argv[2]
gl = sys.argv[3] if len(sys.argv) > 3 else "gpu"
query = sys.argv[4] if len(sys.argv) > 4 else ""  # e.g. "levels=1&look=..." (review.ts tuning aids)
flags = ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"] if gl == "swiftshader" else ["--use-angle=metal"]
PORT = 9339
prof = tempfile.mkdtemp()
chrome = subprocess.Popen([CHROME, "--headless=new", "--mute-audio", *flags, f"--remote-debugging-port={PORT}",
                           f"--user-data-dir={prof}", "--window-size=1500,900", "about:blank"],
                          stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)


class WS:
    def __init__(self, url):
        host, path = url[len("ws://"):].split("/", 1)
        h, p = host.split(":")
        self.s = socket.create_connection((h, int(p)))
        key = base64.b64encode(os.urandom(16)).decode()
        self.s.sendall(f"GET /{path} HTTP/1.1\r\nHost: {host}\r\nUpgrade: websocket\r\nConnection: Upgrade\r\n"
                       f"Sec-WebSocket-Key: {key}\r\nSec-WebSocket-Version: 13\r\n\r\n".encode())
        buf = b""
        while b"\r\n\r\n" not in buf:
            buf += self.s.recv(1)
        self.n = 0

    def _recv(self, k):
        b = bytearray(k)  # preallocated: the film output is ~100 MB, and bytes += was quadratic
        view, got = memoryview(b), 0
        while got < k:
            n = self.s.recv_into(view[got:], k - got)
            if not n:
                raise EOFError
            got += n
        return bytes(b)

    def call(self, method, **params):
        self.n += 1
        data = json.dumps({"id": self.n, "method": method, "params": params}).encode()
        mask = os.urandom(4)
        hdr = bytes([0x81])
        L = len(data)
        hdr += bytes([0x80 | L]) if L < 126 else bytes([0x80 | 126]) + struct.pack(">H", L) if L < 65536 else bytes([0x80 | 127]) + struct.pack(">Q", L)
        self.s.sendall(hdr + mask + bytes(b ^ mask[i % 4] for i, b in enumerate(data)))
        while True:
            parts = []
            while True:
                b0, b1 = self._recv(2)
                L = b1 & 0x7F
                if L == 126:
                    L = struct.unpack(">H", self._recv(2))[0]
                elif L == 127:
                    L = struct.unpack(">Q", self._recv(8))[0]
                parts.append(self._recv(L))
                if b0 & 0x80:
                    break
            r = json.loads(b"".join(parts))
            if r.get("id") == self.n:
                return r


try:
    for _ in range(50):
        try:
            pages = json.load(urllib.request.urlopen(f"http://127.0.0.1:{PORT}/json"))
            break
        except OSError:
            time.sleep(0.2)
    page = next(p for p in pages if p["type"] == "page")
    ws = WS(page["webSocketDebuggerUrl"])
    cpu = dict(kv.split("=", 1) for kv in query.split("&") if "=" in kv).get("cpu")
    if cpu:  # CPU throttling (L9 measures 1x and 4x)
        ws.call("Emulation.setCPUThrottlingRate", rate=float(cpu))
    ws.call("Page.navigate", url=f"{base}/tools/flintlock-arena-review/index.html" + (f"?{query}" if query else ""))
    res = None
    for _ in range(600):
        time.sleep(1)
        r = ws.call("Runtime.evaluate", expression="document.getElementById('out')?.textContent ?? ''", returnByValue=True)
        v = r.get("result", {}).get("result", {}).get("value", "")
        if v:
            res = json.loads(v)
            break
    if res is None:
        sys.exit("no review output")
finally:
    chrome.kill()
os.makedirs(out, exist_ok=True)
for k, v in res.items():
    if k == "report":
        with open(os.path.join(out, "report.json"), "w") as f:
            json.dump(v, f, indent=1)
        print(os.path.join(out, "report.json"))
        continue
    with open(os.path.join(out, f"{k}.png"), "wb") as f:
        f.write(base64.b64decode(v.split(",", 1)[1]))
    print(os.path.join(out, f"{k}.png"))

"""Liest Fahrzeug-, Tuning- und Dyno-Daten aus einer NFSU2-Installation (nur lesend).

Quellen:
  GLOBAL/GLOBALB.BUN   unveraendertes Original (2004)  -> Datensatz "original"
  GLOBAL/GlobalB.lzc   vom Spiel geladene (ggf. gemoddete) Datei -> Datensatz "installiert"
  speed2.exe           Konstanten des Dyno-Testlaufs und der Rennmodus-Faktoren

Aufruf:  py tools/extract_cars.py ["C:/Games/NFSU 2"]
Layout des CarTypeInfo-Datensatzes (0x890 Byte): SpeedReflect/Nikki, per speed2.exe geprueft.
"""
import hashlib
import json
import struct
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
GAME = Path(sys.argv[1]) if len(sys.argv) > 1 else ROOT.parent
OUT = ROOT / "src" / "data" / "game.json"
EXE_SHA = "db8f7b6f6c5439a9fec17829efb0cf31771eaf967de08f99f9146d302ec5a680"
REC = 0x890


def walk(buf, off, end, out):
    while off + 8 <= end:
        cid, size = struct.unpack_from("<II", buf, off)
        if off + 8 + size > end:
            return
        out.append((cid, off + 8, size))
        if cid & 0x80000000:
            walk(buf, off + 8, off + 8 + size, out)
        off += 8 + size


def chunks(path):
    buf = path.read_bytes()
    out = []
    walk(buf, 0, len(buf), out)
    return buf, out


def chunk(buf, found, cid):
    for c, off, size in found:
        if c == cid:
            return buf[off:off + size]
    raise SystemExit(f"Chunk {cid:#x} fehlt")


def num(v):
    """Shortest decimal that gives back exactly the single precision value of the game."""
    bits = struct.pack("<f", v)
    for digits in range(6, 10):
        short = float(f"{v:.{digits}g}")
        if struct.pack("<f", short) == bits:
            return short
    return v


def car(r):
    def f(o, n=1):
        v = [num(x) for x in struct.unpack_from(f"<{n}f", r, o)]
        return v[0] if n == 1 else v

    def i(o):
        return struct.unpack_from("<i", r, o)[0]

    def text(o, n):
        return r[o:o + n].split(b"\0")[0].decode("latin1")

    def trans(o):
        return dict(clutch=f(o), shift=f(o + 4), final=f(o + 8), final2=f(o + 12), split=f(o + 16),
                    burnout=f(o + 20), eff=f(o + 28), r=f(o + 32), gears=f(o + 40, 6))

    def tires(o):
        a = f(o, 16)
        return dict(staticGrip=a[0], yawSpeed=a[1], steerAmp=a[2], dynGrip=a[3], steerResp=a[4],
                    driftYaw=a[8], csBuild=a[9], csReduce=a[10], break1=a[11], break2=a[12])

    wheels = [dict(x=f(o), ride=f(o + 8), radius=f(o + 16), width=f(o + 20)) for o in (0x120, 0x150, 0x180, 0x1B0)]
    return dict(
        id=text(0, 0x20), maker=text(0xC0, 0x10), usage=i(0x844),
        aero=f(0x110, 3), wheels=wheels, tires=tires(0x1E0), mass=f(0x220), handling=f(0x270),
        susp=[f(0x280, 8), f(0x2A0, 8)], trans=trans(0x2C0), rpm=f(0x300, 3), engineRefresh=f(0x30C),
        torque=f(0x310, 9), turbo=f(0x334, 9), spool=f(0x358, 3), dragK=f(0x370),
        downforce=f(0x374, 3), steering=f(0x380), brake=f(0x384, 3), limiter=f(0x3A0),
        nos=dict(cap=f(0x3B0), boost=f(0x3BC)),
        unique=dict(weight=f(0x3C0), split=f(0x3C4), nosBoost=f(0x3C8), brake=f(0x3CC), tires=f(0x3D0, 4),
                    engine=f(0x3E0, 9), ecu=f(0x404, 9), turbo=f(0x428, 9)),
        wr=f(0x450, 3),
        transLv=[trans(0x460), trans(0x4A0), trans(0x4E0)],
        engTop=dict(refresh=f(0x52C), torque=f(0x530, 9), extra=f(0x554, 3)),
        rpmLv=[f(0x560, 3), f(0x5A0, 3), f(0x5E0, 3)],
        ecuTop=dict(torque=f(0x5F0, 9), extra=f(0x614, 3)),
        turboTop=f(0x620, 9),
        tiresTop=tires(0x650), nosTop=dict(cap=f(0x690), boost=f(0x69C)),
        aeroBase=f(0x6A0, 3), aeroTop=f(0x6B0, 3),
        brakeTop=f(0x6C0, 3), steeringTop=f(0x6CC),
        suspTop=[f(0x6D0, 8), f(0x6F0, 8)], handlingBuffer=f(0x710), rideReduce=f(0x714, 2),
    )


def dataset(path):
    buf, found = chunks(path)
    raw = chunk(buf, found, 0x00034600)
    pad = len(raw) % REC
    cars = []
    for n in range(len(raw) // REC):
        c = car(raw[pad + n * REC: pad + (n + 1) * REC])
        if c.pop("usage") == 0:
            c["index"] = n
            cars.append(c)
    packs = []
    p = chunk(buf, found, 0x00034A15)
    for n in range(len(p) // 0x17C):
        r = p[n * 0x17C:(n + 1) * 0x17C]
        typ, level, count = struct.unpack_from("<3i", r)
        parts = []
        for k in range(count):
            q = r[12 + k * 0x5C: 12 + (k + 1) * 0x5C]
            ints = struct.unpack("<23i", q)
            weights = [0.0 if w == -1 else num(w) for w in struct.unpack_from("<4f", q, 0x30)]
            parts.append(dict(id=ints[0], cost=ints[2], weights=weights,
                              removes=[x for x in ints[16:21] if x != -1]))
        packs.append(dict(type=typ, level=level, parts=parts))
    s = chunk(buf, found, 0x00034A1A)
    sliders = []
    for n in range(len(s) // 0x18):
        part, prio, stat, mode, _, d8, dc, lo, hi = struct.unpack_from("<IBbBBffff", s, n * 0x18)
        sliders.append(dict(part=part, prio=prio, stat=stat, mode=mode, down=num(d8), up=num(dc),
                            dispMin=num(lo), dispMax=num(hi)))
    return dict(file=path.name, sha256=hashlib.sha256(buf).hexdigest(), cars=cars, packages=packs, sliders=sliders,
                bars=bar_scales(chunk(buf, found, 0x00034A32)))


def bar_scales(raw):
    """Skalen der drei Ergebnisbalken und des Ratings (im Spiel ab 0x86b3d0)."""
    v = [num(x) for x in struct.unpack_from("<30f", raw)]

    def pair(at):
        return [v[at], v[at + 1]]

    return dict(
        top=pair(0), area=pair(2), nos=pair(8), rating=pair(10), springs=pair(12), grip=pair(14),
        brake=pair(16), mass=pair(18), aeroZ=pair(20), handling=pair(22), downF=pair(24), downR=pair(26),
        min=v[28],
    )


def exe_constants(path):
    buf = path.read_bytes()
    sha = hashlib.sha256(buf).hexdigest()
    if sha != EXE_SHA:
        print(f"WARNUNG: speed2.exe hat SHA-256 {sha}; die Adressen wurden fuer {EXE_SHA} ermittelt.")
    pe = struct.unpack_from("<I", buf, 0x3C)[0]
    nsec = struct.unpack_from("<H", buf, pe + 6)[0]
    opt = struct.unpack_from("<H", buf, pe + 20)[0]
    base = struct.unpack_from("<I", buf, pe + 52)[0]
    secs = []
    for n in range(nsec):
        _, va, rsize, roff = struct.unpack_from("<IIII", buf, pe + 24 + opt + n * 40 + 8)
        secs.append((base + va, rsize, roff))

    def floats(va, n):
        for start, size, off in secs:
            if start <= va < start + size:
                return [num(x) for x in struct.unpack_from(f"<{n}f", buf, off + va - start)]
        raise SystemExit(f"Adresse {va:#x} liegt in keiner Sektion")

    # Je Antriebsart (0 FWD, 1 AWD, 2 RWD) ein Block von 0x144 Byte, darin je Modus 22 Faktoren.
    modes = {name: [floats(addr + d * 0x144, 22) for d in range(3)]
             for name, addr in (("drift", 0x7FC2E4), ("streetx", 0x7FC33C), ("drag", 0x7FC394))}
    names = []
    for n in range(68):
        ptr = None
        for start, size, off in secs:
            if start <= 0x803570 + n * 4 < start + size:
                ptr = struct.unpack_from("<I", buf, off + 0x803570 + n * 4 - start)[0]
                break
        for start, size, off in secs:
            if start <= ptr < start + size:
                o = off + ptr - start
                names.append(buf[o:buf.index(b"\0", o)].decode("latin1"))
                break
    return dict(
        sha256=sha, verified=sha == EXE_SHA, partNames=names, modes=modes,
        dt=floats(0x7A1AC4, 1)[0], shiftOffset=floats(0x7FC294, 1)[0], clutchOut=floats(0x7FC298, 1)[0],
        clutchIn=floats(0x7FC2A0, 1)[0], quarterMile=floats(0x7A20B8, 1)[0], mph=floats(0x78426C, 1)[0],
        rpmFactor=floats(0x7A1D28, 1)[0], hpPerKw=floats(0x7A1A80, 1)[0],
        redistribute=floats(0x7FC674, 9), cal60=floats(0x7FC120, 31), cal100=floats(0x7FC1D8, 31),
    )


def main():
    data = dict(
        original=dataset(GAME / "GLOBAL" / "GLOBALB.BUN"),
        installed=dataset(GAME / "GLOBAL" / "GlobalB.lzc"),
        exe=exe_constants(GAME / "speed2.exe"),
    )
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(json.dumps(data, separators=(",", ":")), encoding="utf-8")
    for key in ("original", "installed"):
        d = data[key]
        print(f"{key}: {d['file']} -> {len(d['cars'])} Fahrzeuge, {len(d['packages'])} Pakete, {len(d['sliders'])} Slider-Regeln")
    print(f"speed2.exe geprueft: {data['exe']['verified']}, {len(data['exe']['partNames'])} Teilenamen")
    print(f"geschrieben: {OUT} ({OUT.stat().st_size} Byte)")


if __name__ == "__main__":
    main()

"""Reads the car models and textures of a Need for Speed Underground 2 installation (read only).

CARS/<car>/GEOMETRY.BIN   one block per part and level of detail, found by the hash of its name
CARS/<car>/TEXTURES.BIN   one block per texture: image data followed by a 156 byte description
Blocks are usually packed with JDLZ.
"""
import io
import struct

from PIL import Image


def u32(data, at):
    return struct.unpack_from("<I", data, at)[0]


def name_hash(text):
    h = 0xFFFFFFFF
    for c in text.encode("latin1"):
        h = (h * 33 + c) & 0xFFFFFFFF
    return h


def jdlz(data):
    size = u32(data, 8)
    out = bytearray(size)
    i, o, lit, long = 16, 0, 1, 1
    while i < len(data) and o < size:
        if lit == 1:
            lit = data[i] | 0x100
            i += 1
        if long == 1:
            long = data[i] | 0x100
            i += 1
        if lit & 1:
            if long & 1:
                length = (data[i + 1] | ((data[i] & 0xF0) << 4)) + 3
                back = (data[i] & 0x0F) + 1
            else:
                back = (data[i + 1] | ((data[i] & 0xE0) << 3)) + 17
                length = (data[i] & 0x1F) + 3
            i += 2
            for k in range(min(length, size - o)):
                out[o + k] = out[o + k - back]
            o += length
            long >>= 1
        else:
            out[o] = data[i]
            o += 1
            i += 1
        lit >>= 1
    return bytes(out)


def walk(data, at=0, end=None, out=None):
    """All chunks as (id, offset of the content, size), containers included."""
    end = len(data) if end is None else end
    out = [] if out is None else out
    while at + 8 <= end:
        cid, size = struct.unpack_from("<II", data, at)
        if at + 8 + size > end:
            break
        out.append((cid, at + 8, size))
        if cid & 0x80000000:
            walk(data, at + 8, at + 8 + size, out)
        at += 8 + size
    return out


class Pack:
    """The blocks of a geometry or texture file by hash."""

    def __init__(self, path, table):
        self.data = path.read_bytes() if path.exists() else b""
        self.entries = {}
        for cid, at, size in walk(self.data):
            if cid == table:
                for i in range(0, size, 24):
                    key, off, packed, unpacked = struct.unpack_from("<4I", self.data, at + i)
                    self.entries[key] = (off, packed)

    def __contains__(self, key):
        return key in self.entries

    def block(self, key):
        """The unpacked block, or None if it is packed in a way not read here."""
        off, size = self.entries[key]
        raw = self.data[off:off + size]
        if raw[:4] == b"JDLZ":
            return jdlz(raw)
        return None if raw[:4] == b"HUFF" else raw


def geometry(path):
    return Pack(path, 0x134004)


def textures(path):
    return Pack(path, 0x33310003)


def image(block):
    """(name, RGBA image) of a texture block, or None for an unknown format."""
    info = block[-156:]
    name = info[12:36].split(b"\0")[0].decode("latin1")
    size = u32(info, 56)
    width, height = struct.unpack_from("<2H", info, 68)
    fmt = info[-12:-8]
    pixels = block[:size]
    if fmt in (b"DXT1", b"DXT3", b"DXT5"):
        header = struct.pack("<4s7I44x2I4s20x5I", b"DDS ", 124, 0x1007, height, width, 0, 0, 1, 32, 4, fmt, 0x1000, 0, 0, 0, 0)
        return name, Image.open(io.BytesIO(header + pixels)).convert("RGBA")
    if u32(fmt, 0) == 21:  # D3DFMT_A8R8G8B8
        return name, Image.frombytes("RGBA", (width, height), pixels[:width * height * 4], "raw", "BGRA")
    return None


def part(block):
    """A model part: its name, vertices (position, normal, colour, texture position) and groups."""
    found = walk(block)

    def chunks(cid):
        return [(at, size) for c, at, size in found if c == cid]

    at, size = chunks(0x134011)[0]
    name = block[at + 164:at + size].split(b"\0")[0].decode("latin1")

    def keys(cid):
        return [u32(block, at + i) for at, size in chunks(cid) for i in range(0, size, 8)]

    tex, shaders = keys(0x134012), keys(0x134013)
    count = u32(block, chunks(0x134900)[0][0] + 13 * 4)
    at, size = chunks(0x134B02)[0]
    while block[at:at + 4] == b"\x11\x11\x11\x11":
        at, size = at + 4, size - 4
    groups = []
    for k in range(size // 60):
        g = at + 60 * k
        n = u32(block, g + 12)
        ti, si = struct.unpack_from("<2I", block, g + 28)
        groups.append((tex[ti], shaders[si], u32(block, g + 52), n))
    iat, isize = chunks(0x134B03)[0]
    while block[iat:iat + 2] == b"":  # alignment filler in front of the indices
        iat, isize = iat + 2, isize - 2
    vat, vsize = chunks(0x134B01)[0]
    vertices = block[vat + vsize - count * 36:vat + vsize]
    return dict(name=name, count=count, vertices=vertices, indices=block[iat:iat + isize], groups=groups)

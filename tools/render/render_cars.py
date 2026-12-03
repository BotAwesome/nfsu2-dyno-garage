"""Renders a picture of every car from the game's own models (read only on the game).

Only the finished pictures are written into the project; models and textures never are.

Usage:  python tools/render/render_cars.py [CAR ...] [--out DIR] [--game "C:/Games/NFSU 2"]
Needs:  numpy, Pillow
"""
import argparse
import json
import struct
import sys
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFilter

sys.path.insert(0, str(Path(__file__).parent))
import nfs  # noqa: E402

ROOT = Path(__file__).resolve().parents[2]
WIDTH, HEIGHT, SS = 400, 225, 3

# Parts of a car as it leaves the dealer, highest level of detail.
PARTS = ["BASE_A"] + ["KIT00_" + p + "_A" for p in (
    "BODY FRONT_BUMPER REAR_BUMPER SKIRT FENDER QUARTER DOOR_LEFT DOOR_RIGHT HOOD TRUNK ROOF HEADLIGHT_LEFT "
    "HEADLIGHT_RIGHT BRAKELIGHT LEFT_SIDE_MIRROR RIGHT_SIDE_MIRROR ATTACHMENT1 ATTACHMENT2").split()]
# The exhaust is left out: its model sits at its own origin and is hardly seen from the front.
WHEEL = "KIT00_FRONT_WHEEL_A"

PAINT = {
    "COROLLA": (150, 20, 28), "MIATA": (30, 95, 190), "240SX": (225, 225, 230), "FOCUS": (20, 70, 170),
    "CIVIC": (235, 180, 20), "PEUGOT106": (200, 30, 30), "CORSA": (30, 140, 80), "PEUGOT": (170, 175, 185),
    "SUPRA": (230, 110, 15), "SKYLINE": (35, 80, 180), "RX7": (190, 25, 25), "RX8": (100, 25, 40),
    "350Z": (225, 100, 20), "G35": (60, 70, 85), "3000GT": (160, 20, 20), "ECLIPSE": (40, 150, 90),
    "LANCEREVO8": (230, 230, 235), "IMPREZAWRX": (25, 60, 160), "GTO": (190, 30, 30), "MUSTANGGT": (25, 55, 140),
    "CELICA": (215, 200, 25), "IS300": (180, 185, 195), "TT": (150, 155, 165), "A3": (20, 90, 100),
    "RSX": (35, 45, 60), "GOLF": (45, 45, 50), "SENTRA": (215, 170, 20), "TIBURON": (235, 130, 25),
    "HUMMER": (225, 175, 20), "NAVIGATOR": (40, 40, 45), "ESCALADE": (110, 115, 125),
}

# Material by shader: colour (None: from the texture), gloss, mirror, whether a texture is used.
MATERIALS = {
    "CARSKIN": ("paint", 90, 0.30, False),
    "DULLPLASTIC": ((26, 27, 29), 12, 0.03, False),
    "PLAINNOTHING": ((10, 10, 11), 4, 0.0, False),
    "GRILL": ((20, 20, 22), 10, 0.02, False),
    "RUBBER": ((70, 70, 72), 6, 0.0, True),
    "MAGSILVER": ((255, 255, 255), 60, 0.22, True),
    "ALUMINUM": ((150, 153, 158), 45, 0.30, False),
    "CHROME": ((190, 195, 200), 80, 0.55, False),
    "WINDSHIELD": ((16, 22, 28), 140, 0.38, False),
    "WINDOWMASK": ((8, 8, 9), 20, 0.05, False),
    "DECAL": ((255, 255, 255), 30, 0.05, True),
    "HEADLIGHTGLASS": ((255, 255, 255), 140, 0.30, True),
    "BRAKEDISC": ((110, 110, 112), 30, 0.2, False),
    "CALIPER": ((60, 60, 64), 20, 0.1, False),
}
UNKNOWN = ((22, 23, 25), 14, 0.05, False)
SHADERS = {nfs.name_hash(n): n for n in MATERIALS}
LENS_RED = ((120, 12, 14), 110, 0.22, False)


def wheel_places(game):
    """{car: four (x, y, z) wheel positions} from the car type table the game loads."""
    data = (game / "GLOBAL" / "GlobalB.lzc").read_bytes()
    out = {}
    for cid, at, size in nfs.walk(data):
        if cid == 0x34600:
            raw = data[at:at + size]
            pad = len(raw) % 0x890
            for n in range(len(raw) // 0x890):
                record = raw[pad + n * 0x890:pad + (n + 1) * 0x890]
                name = record[:32].split(b"\0")[0].decode("latin1")
                out[name] = [struct.unpack_from("<3f", record, 0x120 + k * 0x30) for k in range(4)]
    return out


class Car:
    def __init__(self, game, car):
        folder = game / "CARS" / car
        self.car = car
        self.models = nfs.geometry(folder / "GEOMETRY.BIN")
        self.packs = [nfs.textures(folder / "TEXTURES.BIN"), nfs.textures(game / "CARS" / "TEXTURES.BIN")]
        self.lamps = {}
        for key in self.packs[0].entries:
            block = self.packs[0].block(key)
            if block:
                info = block[-156:]
                name = info[12:36].split(b"\0")[0].decode("latin1")
                for lamp in ("HEADLIGHT", "BRAKELIGHT"):
                    # The name field cuts long names off.
                    if len(name) > len(car) + 7 and f"{car}_KIT00_{lamp}".startswith(name):
                        self.lamps[(lamp, info[-12:-8])] = key
        self.cache = {}

    def part(self, name):
        key = nfs.name_hash(f"{self.car}_{name}")
        return nfs.part(self.models.block(key)) if key in self.models else None

    def texture(self, key):
        if key not in self.cache:
            found = next((p for p in self.packs if key in p), None)
            block = found.block(key) if found else None
            result = nfs.image(block) if block else None
            self.cache[key] = np.asarray(result[1], np.float32) / 255 if result else None
        return self.cache[key]

    def lamp(self, kind, formats):
        for fmt in formats:
            if (kind, fmt) in self.lamps:
                return self.texture(self.lamps[(kind, fmt)])
        return None


def triangles(car, name, model, paint):
    """The groups of a part as (positions, normals, uvs, material, texture) with one row per corner."""
    v = np.frombuffer(model["vertices"], np.float32).reshape(-1, 9)
    position, normal, uv = v[:, 0:3].copy(), v[:, 3:6].copy(), v[:, 7:9].copy()
    index = np.frombuffer(model["indices"], np.uint16)
    for tex, shader, start, count in model["groups"]:
        kind = SHADERS.get(shader)
        colour, gloss, mirror, textured = MATERIALS.get(kind, UNKNOWN)
        texture = car.texture(tex) if textured else None
        if "HEADLIGHT" in name and kind != "CARSKIN":
            glass = kind == "HEADLIGHTGLASS"
            texture = car.lamp("HEADLIGHT", (b"DXT3", b"DXT1") if glass else (b"DXT1", b"DXT3"))
            colour, gloss, mirror = (255, 255, 255) if texture is not None else (150, 160, 170), 120, 0.28
        elif "BRAKELIGHT" in name:
            texture = car.lamp("BRAKELIGHT", (b"DXT1", b"DXT3"))
            colour, gloss, mirror = ((255, 255, 255), 100, 0.2) if texture is not None else LENS_RED[:3]
        if colour == "paint":
            colour = paint
        i = index[start:start + count].astype(int)
        if len(i) < 3:
            continue
        yield position[i], normal[i], uv[i], (np.array(colour, np.float32) / 255, gloss, mirror, kind), texture


def scene(game, car_id, wheels):
    car = Car(game, car_id)
    paint = PAINT.get(car_id, (160, 20, 25))
    groups = []
    for name in PARTS:
        model = car.part(name)
        if model:
            groups += list(triangles(car, name, model, paint))
    model = car.part(WHEEL)
    if model:
        # The plain group of a wheel is the flat card the game blurs a spinning rim on.
        model["groups"] = [g for g in model["groups"] if SHADERS.get(g[1]) != "PLAINNOTHING"]
        wheel = list(triangles(car, WHEEL, model, paint))
        everything = np.concatenate([g[0] for g in wheel])
        middle = (everything[:, 1].min() + everything[:, 1].max()) / 2
        for x, y, z in wheels:
            side = 1 if y > 0 else -1
            for p, n, uv, material, texture in wheel:
                # The model shows its face towards -y: turned around for the left side (y > 0).
                turn = np.array([-side, -side, 1], np.float32)
                groups.append(((p - [0, middle, 0]) * turn + [x, y - side * 0.01, z], n * turn, uv, material, texture))
    return groups


def sample(texture, uv):
    h, w = texture.shape[:2]
    x = (uv[:, 0] % 1) * w - 0.5
    y = (uv[:, 1] % 1) * h - 0.5
    x0, y0 = np.floor(x).astype(int), np.floor(y).astype(int)
    fx, fy = (x - x0)[:, None], (y - y0)[:, None]
    x1, y1 = (x0 + 1) % w, (y0 + 1) % h
    x0, y0 = x0 % w, y0 % h
    top = texture[y0, x0] * (1 - fx) + texture[y0, x1] * fx
    bottom = texture[y1, x0] * (1 - fx) + texture[y1, x1] * fx
    return top * (1 - fy) + bottom * fy


def unit(v):
    return v / np.maximum(np.linalg.norm(v, axis=-1, keepdims=True), 1e-9)


def shade(point, normal, eye, material, texel):
    colour, gloss, mirror, kind = material
    view = unit(eye - point)
    normal = unit(normal)
    normal = np.where((np.sum(normal * view, axis=1) < 0)[:, None], -normal, normal)
    base = np.broadcast_to(colour, point.shape).astype(np.float32)
    if texel is not None:
        base = base * texel[:, :3]
    key = unit(np.array([0.45, -0.55, 0.75]))
    fill = unit(np.array([0.6, 0.5, 0.25]))
    light = (0.34 + 0.16 * normal[:, 2] + 0.72 * np.clip(normal @ key, 0, 1) + 0.20 * np.clip(normal @ fill, 0, 1))[:, None]
    result = base * light
    shine = np.clip(np.sum(normal * unit(view + key), axis=1), 0, 1) ** gloss
    result += (shine * min(gloss / 110, 1) * 0.75)[:, None]
    # A made-up studio around the car: dark floor, bright band above the horizon, dim ceiling.
    reflected = 2 * np.sum(normal * view, axis=1)[:, None] * normal - view
    z = reflected[:, 2]
    studio = np.where(z < 0, 0.04, 0.22 + 0.75 * np.exp(-((z - 0.28) / 0.16) ** 2) + 0.35 * np.exp(-((z - 0.85) / 0.2) ** 2))
    fresnel = mirror * (0.45 + 0.9 * (1 - np.clip(np.sum(normal * view, axis=1), 0, 1)) ** 3)
    result = result * (1 - fresnel[:, None] * 0.5) + (studio * fresnel)[:, None] * np.array([0.92, 0.97, 1.05])
    return np.clip(result, 0, 1)


def render(groups, azimuth=48, elevation=11, fov=17):
    width, height = WIDTH * SS, HEIGHT * SS
    corners = np.concatenate([g[0] for g in groups])
    low, high = corners.min(0), corners.max(0)
    target = (low + high) / 2
    a, e = np.radians(azimuth), np.radians(elevation)
    back = np.array([np.cos(e) * np.cos(a), -np.cos(e) * np.sin(a), np.sin(e)])
    right = unit(np.cross(-back, [0, 0, 1]))
    up = np.cross(right, -back)
    eye = target + back * 22
    focal = 1 / np.tan(np.radians(fov) / 2)

    def project(p):
        rel = p - eye
        depth = -(rel @ back)
        return np.stack([(rel @ right) / depth * focal, (rel @ up) / depth * focal], axis=1), depth

    flat, _ = project(corners)
    ground = corners.copy()
    ground[:, 2] = low[2]
    both = np.concatenate([flat, project(ground)[0]])
    centre = (both.min(0) + both.max(0)) / 2
    scale = min(width * 0.94 / np.ptp(both[:, 0]), height * 0.92 / np.ptp(both[:, 1]))

    def screen(p):
        xy, depth = project(p)
        return np.stack([(xy[:, 0] - centre[0]) * scale + width / 2, height / 2 - (xy[:, 1] - centre[1]) * scale], axis=1), depth

    colour = np.zeros((height, width, 3), np.float32)
    alpha = np.zeros((height, width), np.float32)
    nearest = np.full((height, width), np.inf)
    # Decals last, on top of the finished paint.
    for positions, normals, uvs, material, texture in sorted(groups, key=lambda g: g[3][3] == "DECAL"):
        xy, depth = screen(positions)
        decal = material[3] == "DECAL"
        for t in range(0, len(positions) - 2, 3):
            p, d = xy[t:t + 3], depth[t:t + 3]
            x0, y0 = np.maximum(np.floor(p.min(0)).astype(int), 0)
            x1, y1 = np.minimum(np.ceil(p.max(0)).astype(int) + 1, [width, height])
            area = (p[1, 0] - p[0, 0]) * (p[2, 1] - p[0, 1]) - (p[2, 0] - p[0, 0]) * (p[1, 1] - p[0, 1])
            if x1 <= x0 or y1 <= y0 or abs(area) < 1e-6:
                continue
            gx, gy = np.meshgrid(np.arange(x0, x1) + 0.5, np.arange(y0, y1) + 0.5)
            w1 = ((gx - p[0, 0]) * (p[2, 1] - p[0, 1]) - (p[2, 0] - p[0, 0]) * (gy - p[0, 1])) / area
            w2 = ((p[1, 0] - p[0, 0]) * (gy - p[0, 1]) - (gx - p[0, 0]) * (p[1, 1] - p[0, 1])) / area
            w0 = 1 - w1 - w2
            inside = (w0 >= -1e-6) & (w1 >= -1e-6) & (w2 >= -1e-6)
            if not inside.any():
                continue
            weights = np.stack([w0[inside], w1[inside], w2[inside]], axis=1) / d
            z = 1 / weights.sum(1)
            weights *= z[:, None]
            rows, cols = np.nonzero(inside)
            rows, cols = rows + y0, cols + x0
            visible = z - (0.012 if decal else 0) < nearest[rows, cols]
            if not visible.any():
                continue
            rows, cols, z, weights = rows[visible], cols[visible], z[visible], weights[visible]
            texel = sample(texture, weights @ uvs[t:t + 3]) if texture is not None else None
            result = shade(weights @ positions[t:t + 3], weights @ normals[t:t + 3], eye, material, texel)
            if decal and texel is not None:
                cover = texel[:, 3:4]
                colour[rows, cols] = colour[rows, cols] * (1 - cover) + result * cover
                continue
            colour[rows, cols] = result
            alpha[rows, cols] = 1
            nearest[rows, cols] = z

    # A soft shadow: the footprint of the car on the floor.
    shadow = Image.new("L", (width, height), 0)
    draw = ImageDraw.Draw(shadow)
    inset = (high - low) * [0.04, 0.06, 0]
    floor = np.array([[low[0] + inset[0], low[1] + inset[1], low[2]], [high[0] - inset[0], low[1] + inset[1], low[2]],
                      [high[0] - inset[0], high[1] - inset[1], low[2]], [low[0] + inset[0], high[1] - inset[1], low[2]]])
    draw.polygon([tuple(p) for p in screen(floor)[0]], fill=200)
    soft = np.asarray(shadow.filter(ImageFilter.GaussianBlur(7 * SS)), np.float32) / 255

    total = alpha + soft * (1 - alpha)
    rgb = colour * (alpha / np.maximum(total, 1e-6))[:, :, None]
    full = np.dstack([rgb, total])
    # Average with coverage as weight, so edges keep their colour.
    full[:, :, :3] *= full[:, :, 3:]
    small = full.reshape(HEIGHT, SS, WIDTH, SS, 4).mean((1, 3))
    small[:, :, :3] /= np.maximum(small[:, :, 3:], 1e-6)
    return Image.fromarray((np.clip(small, 0, 1) * 255).round().astype(np.uint8), "RGBA")


def main():
    args = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    args.add_argument("cars", nargs="*")
    args.add_argument("--game", type=Path, default=ROOT.parent)
    args.add_argument("--out", type=Path, default=ROOT / "src" / "assets" / "cars")
    options = args.parse_args()
    known = [c["id"] for c in json.loads((ROOT / "src" / "data" / "game.json").read_text(encoding="utf-8"))["installed"]["cars"]]
    places = wheel_places(options.game)
    options.out.mkdir(parents=True, exist_ok=True)
    for car in options.cars or known:
        picture = render(scene(options.game, car, places[car]))
        target = options.out / f"{car}.webp"
        picture.save(target, "WEBP", quality=82, method=6)
        print(f"{car}: {target.stat().st_size / 1024:.1f} KB", flush=True)


if __name__ == "__main__":
    main()

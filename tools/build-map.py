"""Builds the board and the two map pictures from Overture Maps data (release 2026-12-16.0).

  python3 tools/build-map.py <folder with places, water, building, segment, land_use, division_area .parquet>

Writes src/engine/board.json, public/map-day.webp and public/map-night.webp. Needs pyarrow, shapely, scipy, matplotlib and pillow.
Not part of the normal build: run it only when the map itself has to change.
"""
import sys, math, json, collections, pathlib
import numpy as np, pyarrow.parquet as pq, pyarrow.compute as pc, shapely
import matplotlib; matplotlib.use("Agg")
import matplotlib.pyplot as plt
from matplotlib.collections import PolyCollection, LineCollection
from scipy.spatial import cKDTree
from PIL import Image
DATA = sys.argv[1]; ROOT = pathlib.Path(__file__).resolve().parent.parent
WEST, EAST, SOUTH, NORTH = 18.975, 19.125, 47.46539, 47.5225
KX = math.cos(math.radians(47.494)) * 111320; KY = 110574 * 1.0055
PX = 1920 / ((EAST - WEST) * KX); R = 175 * PX  # 175 m from centre to corner
W, H = 1920, 1080
def px(a): return np.c_[(a[:, 0] - WEST) * KX * PX, H - (a[:, 1] - SOUTH) * KY * PX]
def load(name, cols):
    t = pq.read_table(f"{DATA}/{name}.parquet", columns=["geometry", "bbox"] + cols)
    b = lambda f: pc.struct_field(t["bbox"], f)
    t = t.filter(pc.and_(pc.and_(pc.less(b("xmin"), EAST), pc.greater(b("xmax"), WEST)), pc.and_(pc.less(b("ymin"), NORTH), pc.greater(b("ymax"), SOUTH))))
    g = shapely.transform(shapely.from_wkb(t["geometry"].to_numpy(zero_copy_only=False)), px)
    return g, t.drop(["geometry", "bbox"]).to_pylist()
places = load("places", ["names", "addresses", "taxonomy", "confidence"]); water = load("water", ["names", "class", "subtype"])
roads = load("segment", ["names", "class", "subtype"]); green = load("land_use", ["names", "class", "subtype"]); areas = load("division_area", ["names", "subtype"])
name = lambda r: ((r.get("names") or {}).get("primary") or "").strip()

# Grid. A hex whose centre is in the Danube is river, unless a bridge passes there.
grid = [(i * R * 1.5, H - (j + (i % 2) / 2) * R * 3 ** .5) for i in range(-1, int(W / (R * 1.5)) + 3) for j in range(-1, int(H / (R * 3 ** .5)) + 3)]
grid = [h for h in grid if 0 <= h[0] <= W and 0 <= h[1] <= H]
river = shapely.union_all([g for g, r in zip(*water) if g.geom_type in ("Polygon", "MultiPolygon") and g.area > 9000]).buffer(0)
bridge_names = ["Margit híd", "Széchenyi lánchíd", "Erzsébet híd", "Szabadság híd", "Petőfi híd", "Rákóczi híd"]
hexagon = lambda h, s=1: shapely.Polygon([(h[0] + R * s * math.cos(t * math.pi / 3), h[1] + R * s * math.sin(t * math.pi / 3)) for t in range(6)])
wet = {h for h in grid if river.contains(shapely.Point(h))}
spans = {}
for n in bridge_names:
    line = shapely.union_all([g for g, r in zip(*roads) if name(r) == n and r["subtype"] == "road"])
    spans[n] = [h for h in wet if hexagon(h).intersection(line).length > R * .35]
    print(n, len(spans[n]), [round(v) for v in line.centroid.coords[0]])
over = {h: n for n, hs in spans.items() for h in hs}
land = [h for h in grid if h not in wet or h in over]; idx = {h: i for i, h in enumerate(land)}
bank = river.buffer(-R * .12)
def linked(a, b):
    if a in over and b in over: return over[a] == over[b]
    if a in over or b in over:
        span, side = (a, b) if a in over else (b, a)
        return hexagon(side).intersection(shapely.union_all([g for g, r in zip(*roads) if name(r) == over[span] and r["subtype"] == "road"]).buffer(R * .8)).area > 0
    return shapely.LineString([a, b]).intersection(bank).length < R * .35
nb = [[idx[b] for b in land if 0 < math.dist(a, b) < R * 1.9 and linked(a, b)] for a in land]
nb = [[j for j in ns if i in nb[j]] for i, ns in enumerate(nb)]
seen = {0}; todo = [0]
best = set()
left = set(range(len(land)))
while left:
    s = left.pop(); comp = {s}; todo = [s]
    while todo:
        for j in nb[todo.pop()]:
            if j not in comp: comp.add(j); todo.append(j)
    left -= comp
    print("part", len(comp), [round(v) for v in land[s]]) if len(comp) < 800 else None
    if len(comp) > len(best): best = comp
keep = sorted(best); renum = {o: n for n, o in enumerate(keep)}; land = [land[i] for i in keep]; nb = [[renum[j] for j in nb[i]] for i in keep]
tree = cKDTree(land); at = lambda x, y: int(tree.query((x, y))[1])
print("playable", len(land))

LOOT = dict(grocery_store="food", pharmacy="medicine", gas_station="fuel", hardware_store="tools", police_station="weapons", gun_and_ammo_store="weapons",
    hunting_and_fishing_store="weapons", sporting_goods_store="gear", outdoor_store="gear", hospital="medicine", fire_station="tools")
found = [[] for _ in land]; busy = [0] * len(land); seen = set()
for g, r in zip(*places):
    if r["confidence"] < .6 or not (0 <= g.x <= W and 0 <= g.y <= H): continue
    i = at(g.x, g.y); busy[i] += 1
    kind = (r["taxonomy"] or {}).get("primary"); label = name(r)
    if kind not in LOOT or not label: continue
    street = ((r["addresses"] or [{}])[0] or {}).get("freeform") or ""
    key = (label.lower(), street.lower() or i)
    if key in seen: continue
    seen.add(key); found[i].append((r["confidence"], [label[:48], LOOT[kind], street[:48], round(g.x, 1), round(g.y, 1), kind]))
rank = {"primary": 3, "trunk": 3, "secondary": 2.4, "tertiary": 1.7}
rt = shapely.STRtree(roads[0]); parks = [(g, name(r)) for g, r in zip(*green) if g.geom_type in ("Polygon", "MultiPolygon") and (r["subtype"] in ("park", "recreation", "protected") or r["class"] in ("park", "forest"))]
pt = shapely.STRtree([p[0] for p in parks]); dist = [(g, name(r)) for g, r in zip(*areas) if name(r).endswith("kerület") and g.geom_type in ("Polygon", "MultiPolygon")]
hoods = sorted([(g, name(r)) for g, r in zip(*areas) if r["subtype"] in ("macrohood", "neighborhood") and not name(r).endswith("kerület") and g.geom_type in ("Polygon", "MultiPolygon")], key=lambda a: a[0].area)
out = []
for i, h in enumerate(land):
    shape = hexagon(h); score = collections.Counter(); tram = rail = 0
    for q in rt.query(shape):
        r = roads[1][q]; length = roads[0][q].intersection(shape).length
        if r["subtype"] == "rail": tram += length if r["class"] == "tram" else 0; rail += length if r["class"] == "standard_gauge" else 0
        elif r["subtype"] == "road" and name(r) and length:
            n = name(r); score[n] += length * rank.get(r["class"], 1) * (2.2 if n.endswith((" tér", "körtér")) else 1)
    pk = [(parks[q][0].intersection(shape).area / shape.area, parks[q][1]) for q in pt.query(shape)]; green_share = min(1, sum(a for a, _ in pk)); named = max([p for p in pk if p[1]], default=(0, ""))
    point = shapely.Point(h)
    hood = next((n for g, n in hoods if g.contains(point)), ""); district = next((n for g, n in dist if g.contains(point)), "")
    bridge = over.get(h)
    label = bridge or (named[1] if named[0] > .45 else "") or (score.most_common(1)[0][0] if score else hood or named[1] or "Budapest")
    kind = "bridge" if bridge else "park" if green_share > .5 else "station" if rail > R * 5 else "shops" if busy[i] >= 45 else "tram" if tram > R else "homes"
    ps = [p for _, p in sorted(found[i], key=lambda a: (-a[0], a[1][0]))][:18]
    out.append(dict(x=round(h[0], 1), y=round(h[1], 1), name=label[:40], area=hood or district, kind=kind, busy=busy[i], near=nb[i], places=ps))
bridges = [dict(name=n, hexes=[i for i, h in enumerate(land) if over.get(h) == n]) for n in bridge_names]
# Open places where a helicopter can land, found by name in the data.
def spot(label, table):
    c = [g.centroid for g, r in zip(*table) if name(r) == label and (r.get("confidence") or 1) >= .6]
    return (c[0].x, c[0].y) if c else None
exits = []
for label in ["Puskás Aréna", "Vérmező", "Népliget", "Városliget", "Kopaszi-gát", "Tabán", "Bikás park", "Millenáris Park", "Budai Arborétum", "Nehru part"]:
    p = spot(label, places) or spot(label, green)
    if p and 0 < p[0] < W and 0 < p[1] < H: exits.append((label, at(*p), [round(v) for v in p]))
    else: print("no spot", label, p)
print(exits); print(collections.Counter(o["kind"] for o in out)); print(collections.Counter(p[1] for o in out for p in o["places"]))
json.dump(dict(width=W, height=H, radius=round(R, 3), hexes=out, bridges=bridges, exits=[dict(name=n, hex=i) for n, i, _ in exits]), open(ROOT / "src/engine/board.json", "w"), ensure_ascii=False, separators=(",", ":"))

if "--no-pictures" not in sys.argv:
    buildings = load("building", ["class"])
    rings = lambda gs: [shapely.get_coordinates(p.exterior) for g in gs for p in shapely.get_parts(g) if p.geom_type == "Polygon"]
    lines = lambda gs: [shapely.get_coordinates(p) for g in gs for p in shapely.get_parts(g)]
    looks = dict(day=dict(bg="#c9cbc2", park="#a3b08c", water="#4f8791", bank="#3f727c", bld="#aeb1a7", be="#999d92", res="#e4e5de", ter="#f0f0ea", sec="#fbfbf7", pri="#ffffff", rail="#83867c"),
        night=dict(bg="#161916", park="#1d271c", water="#17353b", bank="#2b5860", bld="#262a26", be="#343933", res="#464b44", ter="#5b6057", sec="#777b6f", pri="#a3a593", rail="#40453f"))
    for look, p in looks.items():
        fig = plt.figure(figsize=(19.2, 10.8), dpi=200); ax = fig.add_axes([0, 0, 1, 1]); ax.set_xlim(0, W); ax.set_ylim(H, 0); ax.axis("off"); fig.patch.set_facecolor(p["bg"])
        ax.add_collection(PolyCollection(rings([a for a, b in zip(*green) if b["subtype"] in ("park", "recreation", "cemetery", "horticulture", "protected") or b["class"] in ("park", "garden", "cemetery", "grass", "forest")]), fc=p["park"], ec="none"))
        ax.add_collection(PolyCollection(rings(water[0]), fc=p["water"], ec=p["bank"], lw=1))
        ax.add_collection(PolyCollection(rings(buildings[0]), fc=p["bld"], ec=p["be"], lw=.3))
        ax.add_collection(LineCollection(lines([a for a, b in zip(*roads) if b["subtype"] == "rail" and b["class"] == "standard_gauge"]), colors=p["rail"], linewidths=1))
        for classes, colour, width in [(("residential", "living_street", "unclassified", "pedestrian"), p["res"], .8), (("tertiary",), p["ter"], 1.3), (("secondary",), p["sec"], 2), (("primary", "trunk", "motorway"), p["pri"], 3)]:
            ax.add_collection(LineCollection(lines([a for a, b in zip(*roads) if b["subtype"] == "road" and b["class"] in classes]), colors=colour, linewidths=width, capstyle="round"))
        fig.canvas.draw(); Image.fromarray(np.asarray(fig.canvas.buffer_rgba())[..., :3]).save(ROOT / f"public/map-{look}.webp", quality=72, method=6); plt.close(fig)

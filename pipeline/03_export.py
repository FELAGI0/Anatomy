"""Export one anatomical system from Z-Anatomy into a single glTF file.

Per-vertex float attributes:
  _SID  instance id (global, stable across systems)
  _TIS  tissue id

Instances are keyed by (concept, side) where side comes from geometry,
because the source file stores many left-side bones as mirrored duplicates.

Usage:
  blender --background --factory-startup --python pipeline/03_export.py -- --system=skeleton [--meshopt]
"""
import bpy, json, os, sys, time

BLEND = r"D:\Anatomi\_assets\Z-Anatomy\Z-Anatomy.blend"
SELECTION = r"D:\Anatomi\_assets\selection.json"
OUT_DIR = r"D:\Anatomi\data\models"
META_DIR = r"D:\Anatomi\data\systems"

TISSUES = {
    "Bone": 1, "Cartilage": 2, "Teeth": 3, "Ligament": 4,
    "Muscles": 5, "Muscular origin": 6, "Muscular ending": 7,
    "Artery": 8, "Vein": 9,
    "Nerve": 10, "Brain": 11, "Nucleus": 12, "White matter": 13,
    "Cerebellum": 14, "LCR": 15,
    "Organ": 16, "Mucosa": 17, "Gland": 18, "Intestine": 19,
    "Lung": 20, "Bronchi": 21, "Ductus": 22, "Peritoneum": 23,
    "Skin": 24, "Skin-in": 25, "Eye": 26, "Cornea": 27, "Black": 28,
    "Default": 29, "Movement": 30, "Direction": 31, "Planes": 32,
}

SYSTEMS = {
    "osteology":      ("skeleton",   1.00),
    "arthrology":     ("joints",     1.00),
    "insertions":     ("insertions", 1.00),
    "muscular":       ("muscles",    0.22),
    "cardiovascular": ("vessels",    0.35),
    "nervous":        ("nervous",    0.70),
    "visceral":       ("viscera",    0.85),
    "regions":        ("regions",    0.60),
}

argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
system = None
use_meshopt = "--meshopt" in argv
for a in argv:
    if a.startswith("--system="):
        system = a.split("=", 1)[1]
if system not in SYSTEMS:
    print("BAD_SYSTEM", system)
    sys.exit(3)
outname, ratio = SYSTEMS[system]
os.makedirs(OUT_DIR, exist_ok=True)
os.makedirs(META_DIR, exist_ok=True)

sel = json.load(open(SELECTION, encoding="utf-8"))["kept"]
by_key = {}
for o in sel:
    k = o["key"]
    e = by_key.setdefault(k, {
        "key": k, "concept": o["concept"], "side": o["side"], "system": o["system"],
        "mats": set(), "parts": [], "tris": 0, "sys_tris": {},
        "bbMin": [1e9] * 3, "bbMax": [-1e9] * 3,
    })
    e["parts"].append(o["name"])
    e["tris"] += o["t"]
    e["sys_tris"][o["system"]] = e["sys_tris"].get(o["system"], 0) + o["t"]
    for i in range(3):
        e["bbMin"][i] = min(e["bbMin"][i], o["bb"][0][i])
        e["bbMax"][i] = max(e["bbMax"][i], o["bb"][1][i])
    for m in o["mats"]:
        if m:
            e["mats"].add(m)

instances = [by_key[k] for k in sorted(by_key)]

# A structure can be spread over several source collections (a bone plus its
# attachment patches). The layer is decided by the bulk of its geometry,
# otherwise a whole bone can end up hidden inside a layer that is off by default.
for e in instances:
    if e["sys_tris"]:
        e["system"] = max(e["sys_tris"], key=e["sys_tris"].get)

# Ids are namespaced per system so that a single system can be re-exported
# without invalidating the others.
SYSTEM_INDEX = {name: i for i, name in enumerate(SYSTEMS)}
for i, e in enumerate(instances):
    e["sid"] = i  # temporary global index, replaced below
per_system_counter = {}
for e in instances:
    idx = SYSTEM_INDEX[e["system"]]
    n = per_system_counter.get(e["system"], 0)
    per_system_counter[e["system"]] = n + 1
    e["sid"] = idx * 10000 + n

mine = [e for e in instances if e["system"] == system]
print(f"SYSTEM {system} instances={len(mine)} ratio={ratio} meshopt={use_meshopt}", flush=True)

bpy.ops.wm.open_mainfile(filepath=BLEND, load_ui=False)
scene = bpy.context.scene


def to_scene(o):
    for m in list(o.modifiers):
        o.modifiers.remove(m)
    o.hide_viewport = False
    o.hide_render = False
    try:
        o.hide_set(False)
    except Exception:
        pass
    if o.name not in scene.objects:
        for c in list(o.users_collection):
            c.objects.unlink(o)
        scene.collection.objects.link(o)


def set_attr(me, name, value):
    old = me.attributes.get(name)
    if old:
        me.attributes.remove(old)
    a = me.attributes.new(name=name, type='FLOAT', domain='POINT')
    a.data.foreach_set("value", [value] * len(me.vertices))


def apply_transform(o):
    with bpy.context.temp_override(object=o, active_object=o,
                                   selected_objects=[o], selected_editable_objects=[o]):
        bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)


def decimate(o, ratio):
    if ratio >= 0.999 or len(o.data.polygons) < 400:
        return
    mod = o.modifiers.new("dec", 'DECIMATE')
    mod.decimate_type = 'COLLAPSE'
    mod.ratio = ratio
    mod.use_collapse_triangulate = True
    bpy.context.view_layer.objects.active = o
    with bpy.context.temp_override(object=o, active_object=o,
                                   selected_objects=[o], selected_editable_objects=[o]):
        bpy.ops.object.modifier_apply(modifier=mod.name)


t0 = time.time()
prepared = []
for e in mine:
    for pname in e["parts"]:
        o = bpy.data.objects.get(pname)
        if not o or o.type != 'MESH' or len(o.data.polygons) == 0:
            continue
        to_scene(o)
        if o.data.users > 1:
            o.data = o.data.copy()
        tis = 29
        for slot in o.material_slots:
            if slot.material and slot.material.name in TISSUES:
                tis = TISSUES[slot.material.name]
                break
        set_attr(o.data, "_sid", float(e["sid"]))
        set_attr(o.data, "_tis", float(tis))
        prepared.append((o, e))

print(f"COLLECTED {len(prepared)} objects in {time.time()-t0:.1f}s", flush=True)
if not prepared:
    print("NOTHING_TO_EXPORT")
    sys.exit(4)

# modifier_apply / transform_apply re-evaluate the depsgraph:
# a scene with 2.5k objects makes per-object work unusably slow.
keep_set = {o for o, _ in prepared}
for o in list(bpy.data.objects):
    if o not in keep_set:
        bpy.data.objects.remove(o, do_unlink=True)
print(f"PRUNED in {time.time()-t0:.1f}s", flush=True)

# bake transforms; mirrored duplicates have a negative determinant and need flipped normals
flipped = 0
for o, _ in prepared:
    neg = o.matrix_world.to_3x3().determinant() < 0
    apply_transform(o)
    if neg:
        o.data.flip_normals()
        flipped += 1
print(f"TRANSFORMS in {time.time()-t0:.1f}s (flipped {flipped})", flush=True)

t1 = time.time()
for o, _ in prepared:
    decimate(o, ratio)
print(f"DECIMATED in {time.time()-t1:.1f}s", flush=True)

objs = [o for o, _ in prepared]
for o in bpy.context.view_layer.objects:
    o.select_set(False)
for o in objs:
    o.select_set(True)
active = objs[0]
bpy.context.view_layer.objects.active = active
with bpy.context.temp_override(active_object=active, selected_objects=objs,
                               selected_editable_objects=objs, scene=scene):
    bpy.ops.object.join()

joined = bpy.context.view_layer.objects.active
joined.name = outname
print("JOINED verts", len(joined.data.vertices), flush=True)

bpy.ops.object.select_all(action='DESELECT')
joined.select_set(True)
for o in list(bpy.data.objects):
    if o is not joined:
        bpy.data.objects.remove(o, do_unlink=True)
bpy.context.view_layer.objects.active = joined

joined.data.calc_loop_triangles()
tris = len(joined.data.loop_triangles)
verts = len(joined.data.vertices)

path = os.path.join(OUT_DIR, outname + ".glb")
bpy.ops.export_scene.gltf(
    filepath=path,
    export_format='GLB',
    use_selection=False,
    export_apply=False,
    export_yup=True,
    export_normals=True,
    export_texcoords=False,
    export_tangents=False,
    export_attributes=True,
    export_materials='NONE',
    export_cameras=False,
    export_lights=False,
    export_extras=False,
    export_animations=False,
    export_meshopt_compression_enable=use_meshopt,
)
size = os.path.getsize(path)
print(f"EXPORTED {outname}.glb tris={tris} verts={verts} bytes={size}", flush=True)

meta = {
    "system": system,
    "file": outname + ".glb",
    "tris": tris,
    "verts": verts,
    "bytes": size,
    "decimate": ratio,
    "meshopt": use_meshopt,
    "instances": [{
        "sid": e["sid"],
        "key": e["key"],
        "concept": e["concept"],
        "side": e["side"],
        "system": e["system"],
        "materials": sorted(e["mats"]),
        "parts": len(e["parts"]),
        "srcTris": e["tris"],
        "bbMin": [round(x, 4) for x in e["bbMin"]],
        "bbMax": [round(x, 4) for x in e["bbMax"]],
    } for e in mine],
}
json.dump(meta, open(os.path.join(META_DIR, outname + ".json"), "w", encoding="utf-8"), ensure_ascii=False)
print("DONE", outname, flush=True)

"""Inventory Z-Anatomy: dump every mesh with its collection chain, materials, size.
Writes JSON to D:\\Anatomi\\_assets\\inventory.json and prints a short summary.
"""
import bpy, json, sys
from mathutils import Vector

BLEND = r"D:\Anatomi\_assets\Z-Anatomy\Z-Anatomy.blend"
OUT = r"D:\Anatomi\_assets\inventory.json"

bpy.ops.wm.open_mainfile(filepath=BLEND, load_ui=False)

# parent map for collections
parent_of = {}
for c in bpy.data.collections:
    for ch in c.children:
        parent_of[ch.name] = c.name

def chain(name):
    out = []
    cur = name
    seen = set()
    while cur and cur not in seen:
        seen.add(cur)
        out.append(cur)
        cur = parent_of.get(cur)
    return list(reversed(out))

objs = []
for o in bpy.data.objects:
    if o.type != 'MESH':
        continue
    me = o.data
    me.calc_loop_triangles()
    bb = [o.matrix_world @ Vector(c) for c in o.bound_box]
    mn = [min(v[i] for v in bb) for i in range(3)]
    mx = [max(v[i] for v in bb) for i in range(3)]
    mats = []
    for slot in o.material_slots:
        mats.append(slot.material.name if slot.material else None)
    objs.append({
        "name": o.name,
        "data": me.name,
        "colls": [chain(c.name) for c in o.users_collection],
        "root_coll": o.users_collection[0].name if o.users_collection else None,
        "mats": mats,
        "v": len(me.vertices),
        "t": len(me.loop_triangles),
        "bb_min": [round(x, 5) for x in mn],
        "bb_max": [round(x, 5) for x in mx],
        "parent": o.parent.name if o.parent else None,
        "mods": [m.type for m in o.modifiers],
        "hide_render": o.hide_render,
        "props": [k for k in o.keys()],
        "uv": len(me.uv_layers),
    })

mats = {}
for m in bpy.data.materials:
    col = None
    try:
        col = [round(x, 4) for x in m.diffuse_color]
    except Exception:
        pass
    mats[m.name] = {"diffuse": col, "nodes": m.use_nodes}

data = {"objects": objs, "materials": mats}
with open(OUT, "w", encoding="utf-8") as f:
    json.dump(data, f, ensure_ascii=False)

print("WROTE", OUT, len(objs))
print("MATERIALS_WITH_COLOR", sum(1 for v in mats.values() if v["diffuse"]))

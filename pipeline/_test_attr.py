"""Smoke test: join 3 objects, add a per-vertex 'sid' attribute, export glb.
Then we inspect whether the attribute survives and how it is named.
"""
import bpy, json, struct, os
from mathutils import Vector

bpy.ops.wm.open_mainfile(filepath=r"D:\Anatomi\_assets\Z-Anatomy\Z-Anatomy.blend", load_ui=False)

names = ["Scapula.r", "Scapula.l", "Clavicle.r"]
objs = [bpy.data.objects.get(n) for n in names]
print("FOUND", [o.name if o else None for o in objs])

# clear scene, keep only those
keep = set()
for o in objs:
    if o:
        keep.add(o.name)
for o in list(bpy.data.objects):
    if o.name not in keep:
        bpy.data.objects.remove(o, do_unlink=True)

for i, o in enumerate([x for x in objs if x]):
    me = o.data
    attr = me.attributes.new(name="sid", type='FLOAT', domain='POINT')
    vals = [float(1000 + i)] * len(me.vertices)
    attr.data.foreach_set("value", vals)

bpy.context.view_layer.objects.active = [x for x in objs if x][0]
for o in [x for x in objs if x]:
    o.select_set(True)

with bpy.context.temp_override(active_object=[x for x in objs if x][0], selected_objects=[x for x in objs if x], selected_editable_objects=[x for x in objs if x]):
    bpy.ops.object.join()

joined = bpy.context.view_layer.objects.active
print("JOINED", joined.name, "verts", len(joined.data.vertices), "mats", [m.name for m in joined.data.materials])
print("ATTRS", [(a.name, a.data_type, a.domain) for a in joined.data.attributes])

out = r"D:\Anatomi\_assets\test.glb"
for o in bpy.context.scene.objects:
    o.select_set(o == joined)
bpy.ops.export_scene.gltf(
    filepath=out,
    export_format='GLB',
    use_selection=True,
    export_attributes=True,
    export_apply=True,
    export_yup=True,
    export_texcoords=False,
    export_normals=True,
)
print("EXPORTED", os.path.getsize(out))

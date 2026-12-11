import bpy, os

SRC = r"D:\Anatomi\_assets\Z-Anatomy\Z-Anatomy.blend"

def build(attr_name, out):
    bpy.ops.wm.open_mainfile(filepath=SRC, load_ui=False)
    names = ["Scapula.r", "Clavicle.r"]
    keep = [n for n in names if bpy.data.objects.get(n)]
    for o in list(bpy.data.objects):
        if o.name not in keep:
            bpy.data.objects.remove(o, do_unlink=True)
    for o in bpy.data.objects:
        o.modifiers.clear()

    objs = [bpy.data.objects[n] for n in keep]
    for i, o in enumerate(objs):
        me = o.data
        a = me.attributes.new(name=attr_name, type='FLOAT', domain='POINT')
        a.data.foreach_set("value", [float(1000 + i)] * len(me.vertices))

    bpy.context.view_layer.objects.active = objs[0]
    for o in objs:
        o.select_set(True)
    with bpy.context.temp_override(active_object=objs[0], selected_objects=objs,
                                   selected_editable_objects=objs):
        bpy.ops.object.join()
    joined = bpy.context.view_layer.objects.active
    print("JOINED", joined.name, len(joined.data.vertices), [a.name for a in joined.data.attributes])
    bpy.ops.export_scene.gltf(
        filepath=out, export_format='GLB', use_selection=True,
        export_attributes=True, export_apply=False, export_yup=True,
        export_texcoords=False, export_normals=True,
    )
    print("EXPORTED", out, os.path.getsize(out))
    return joined

build("sid", r"D:\Anatomi\_assets\test_sid.glb")
build("_sid", r"D:\Anatomi\_assets\test_usid.glb")

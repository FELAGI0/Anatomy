import bpy
props = bpy.ops.export_scene.gltf.get_rna_type().properties
names = [p.identifier for p in props if 'attr' in p.identifier.lower() or 'extras' in p.identifier.lower() or 'custom' in p.identifier.lower()]
print("MATCHING_PROPS", names)
print("ALL_COUNT", len(props))
attrs = [p.identifier for p in props]
print("HAS_export_attributes", 'export_attributes' in attrs)
print("SAMPLE", [a for a in attrs if a.startswith('export_')][:60])

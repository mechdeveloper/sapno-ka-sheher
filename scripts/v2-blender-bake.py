# Bakes the pack's IK legs into plain bone rotations and exports a master GLB with only Idle, Walk and Run.
#   /Applications/Blender.app/Contents/MacOS/Blender -b <pack.blend> --python scripts/v2-blender-bake.py -- <out.glb>
# The pack rig drives each leg with an IK constraint on LowerLeg.L/R (target Foot.L/R, pole PT.L/R). FBX and glTF cannot carry
# constraints, so the old clips had no knee bend. This script visual-keys every frame (constraints evaluated), clears the
# constraints, drops all other clips and exports. Then: node scripts/v2-pack-characters.mjs <out.glb> <outDir> <names...>
import bpy, sys

out = sys.argv[sys.argv.index('--') + 1]
KEEP = ['Idle_Neutral', 'Walk', 'Run']
arm = bpy.data.objects['CharacterArmature']
bpy.context.view_layer.objects.active = arm
for o in bpy.context.view_layer.objects: o.select_set(o == arm)
bpy.ops.object.mode_set(mode='POSE')
if arm.animation_data is None: arm.animation_data_create()

iks = [(pb.name, c.type) for pb in arm.pose.bones for c in pb.constraints]
print('CONSTRAINTS BEFORE', iks)
baked = {}
for name in KEEP:
    src = bpy.data.actions[name]
    arm.animation_data.action = src
    f0, f1 = int(src.frame_range[0]), int(src.frame_range[1])
    bpy.context.scene.frame_start, bpy.context.scene.frame_end = f0, f1
    bpy.ops.nla.bake(frame_start=f0, frame_end=f1, step=1, only_selected=False, visual_keying=True,
                     clear_constraints=False, clear_parents=False, use_current_action=False, clean_curves=False,
                     bake_types={'POSE'})
    baked[name] = arm.animation_data.action
    print('BAKED', name, '->', baked[name].name, f0, f1)

# constraints off: the baked rotations already contain their effect
for pb in arm.pose.bones:
    for c in list(pb.constraints): pb.constraints.remove(c)
bpy.ops.object.mode_set(mode='OBJECT')

# only the three baked actions survive, under the clean names
arm.animation_data.action = None
for a in list(bpy.data.actions):
    if a not in baked.values(): bpy.data.actions.remove(a)
for name, a in baked.items(): a.name = name; a.use_fake_user = True
print('ACTIONS AFTER', [a.name for a in bpy.data.actions])

# Some pack meshes (the women's bodies, legs, feet) are half meshes with a Mirror modifier that is off in the viewport, and the
# exporter only applies viewport modifiers of visible objects: unhide and switch every Mirror on so the full body is exported (the FBX had them applied).
for o in bpy.data.objects:
    if o.type != 'MESH': continue
    o.hide_viewport = False; o.hide_set(False)      # hidden objects are not evaluated, so their Mirror would do nothing
    for m in o.modifiers:
        if m.type == 'MIRROR': m.show_viewport = True; m.show_render = True

# The pack materials have several Material Output nodes, so the glTF exporter picks the wrong shader and writes white.
# Rebuild each material as one Principled BSDF with its own colour (diffuse_color = the colour the pack artist set).
for m in bpy.data.materials:
    if not m.use_nodes or m.node_tree is None: continue
    col = tuple(m.diffuse_color)
    nt = m.node_tree; nt.nodes.clear()
    out_n = nt.nodes.new('ShaderNodeOutputMaterial'); bsdf = nt.nodes.new('ShaderNodeBsdfPrincipled')
    bsdf.inputs['Base Color'].default_value = col; bsdf.inputs['Roughness'].default_value = 0.85
    nt.links.new(bsdf.outputs['BSDF'], out_n.inputs['Surface'])

bpy.ops.export_scene.gltf(filepath=out, export_format='GLB', export_apply=True, export_animations=True,
                          export_animation_mode='ACTIONS', export_force_sampling=True, export_yup=True,
                          export_cameras=False, export_lights=False, export_image_format='NONE')
print('EXPORTED', out)

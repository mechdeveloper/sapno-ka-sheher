# Builds the Mumbai auto rickshaw (black body, yellow canvas hood) from code and exports a GLB. Optional preview renders.
#   /Applications/Blender.app/Contents/MacOS/Blender -b --factory-startup --python scripts/v2-blender-auto.py -- \
#       public/assets/sapno/auto-rickshaw.glb [--render test-screenshots/v2]
# All numbers below are in GAME space: x = right, y = up, z = forward (the nose), metres, origin on the ground between
# the axles. P() converts to Blender (x, -z, y), which the glTF exporter (+Y up) turns back into game space.
# Nodes: body, fork (front mudguard, turns with the steering), wheelF, wheelL, wheelR, lights (head lamp, indicators), tail.
# The physics numbers in src/v2/config.ts (PLAY.drive) depend on the wheel positions and the outer size: see the asserts.
import bpy, bmesh, sys, math, os
from mathutils import Vector

argv = sys.argv[sys.argv.index('--') + 1:]
OUT = argv[0]
RENDER = argv[argv.index('--render') + 1] if '--render' in argv else None

def lin(h):
    def f(c):
        c /= 255.0
        return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4
    return (f((h >> 16) & 255), f((h >> 8) & 255), f(h & 255), 1.0)

BODY, BODY2, INNER = 0x1b1b1e, 0x26262b, 0x2c2c31      # black paint, engine cover, floor and frames
HOOD, HOOD_IN = 0xf2c21a, 0xc99d12                      # yellow canvas
SEAT, TYRE, HUB, CHROME, GREY = 0x6a3a2a, 0x0e0e0f, 0x9a9da2, 0xb4b6ba, 0x4a4b50
PLATE, INK = 0xf2c21a, 0x141414
HEAD, AMBER, RED = 0xfff2c0, 0xffa020, 0xe0201a

WHEEL_R, WHEEL_W = 0.22, 0.12
WHEELS = {'wheelF': (0.0, WHEEL_R, 1.05), 'wheelL': (-0.58, WHEEL_R, -0.70), 'wheelR': (0.58, WHEEL_R, -0.70)}

class Part:
    def __init__(self, name, pivot=(0, 0, 0)):
        self.name, self.pivot = name, Vector(pivot)
        self.bm = bmesh.new()
        self.col = self.bm.loops.layers.float_color.new('Col')
        self.sheets = []   # (faces, inside point): open surfaces whose normals must point away from that point

    def P(self, x, y, z):
        x, y, z = x - self.pivot.x, y - self.pivot.y, z - self.pivot.z
        return Vector((x, -z, y))

    def v(self, p): return self.bm.verts.new(self.P(*p))

    def face(self, verts, color, smooth=False):
        f = self.bm.faces.new(verts)
        c = lin(color)
        for l in f.loops: l[self.col] = c
        f.smooth = smooth
        return f

    def solid(self, faces):
        bmesh.ops.recalc_face_normals(self.bm, faces=faces)

    # box from two opposite corners; `colors` may give another colour per face: -x +x -y +y -z +z
    def box(self, x0, x1, y0, y1, z0, z1, color, faces=None):
        c = [self.v((x, y, z)) for x in (x0, x1) for y in (y0, y1) for z in (z0, z1)]   # index = xi*4 + yi*2 + zi
        quads = [(0, 1, 3, 2), (4, 6, 7, 5), (0, 4, 5, 1), (2, 3, 7, 6), (0, 2, 6, 4), (1, 5, 7, 3)]
        fs = [self.face([c[i] for i in q], (faces or {}).get(n, color)) for n, q in enumerate(quads)]
        self.solid(fs)
        return fs

    # a straight bar of square section from a to b
    def beam(self, a, b, t, color):
        a, b = Vector(a), Vector(b)
        d = (b - a).normalized()
        s = d.cross(Vector((1, 0, 0)))
        if s.length < 1e-4: s = d.cross(Vector((0, 0, 1)))
        s.normalize(); u = d.cross(s).normalized()
        ring = lambda o: [self.v(o + s * i * t / 2 + u * j * t / 2) for i, j in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
        r0, r1 = ring(a), ring(b)
        fs = [self.face([r0[i], r0[(i + 1) % 4], r1[(i + 1) % 4], r1[i]], color) for i in range(4)]
        fs += [self.face(r0[::-1], color), self.face(r1, color)]
        self.solid(fs)

    # polygon in the (z, y) plane pushed from x0 to x1
    def prism(self, profile, x0, x1, color):
        a = [self.v((x0, y, z)) for z, y in profile]
        b = [self.v((x1, y, z)) for z, y in profile]
        n = len(profile)
        fs = [self.face([a[i], a[(i + 1) % n], b[(i + 1) % n], b[i]], color) for i in range(n)]
        fs += [self.face(a[::-1], color), self.face(b, color)]
        self.solid(fs)

    # sections: lists of points with the same length. ring = each section is a closed loop. skip = {(section, column)} holes.
    def loft(self, sections, color, ring=False, caps=False, smooth=True, skip=(), inside=None, color2=None):
        grid = [[self.v(p) for p in s] for s in sections]
        n = len(sections[0]); fs = []
        for i in range(len(grid) - 1):
            for j in range(n if ring else n - 1):
                if (i, j) in skip: continue
                k = (j + 1) % n
                fs.append(self.face([grid[i][j], grid[i][k], grid[i + 1][k], grid[i + 1][j]], color, smooth))
        if caps:
            fs.append(self.face(grid[0][::-1], color2 or color)); fs.append(self.face(grid[-1], color2 or color))
        if inside is None: self.solid(fs)
        else: self.sheets.append((fs, Vector(inside)))
        return fs

    def cyl(self, c, r, length, seg, axis, side, cap, smooth=True):
        c = Vector(c); rings = []
        for s in (-0.5, 0.5):
            ring = []
            for i in range(seg):
                a = 2 * math.pi * i / seg
                o = (s * length, r * math.cos(a), r * math.sin(a)) if axis == 'x' else (r * math.cos(a), r * math.sin(a), s * length)
                ring.append(tuple(c + Vector(o)))
            rings.append(ring)
        grid = [[self.v(p) for p in ring] for ring in rings]
        fs = [self.face([grid[0][j], grid[0][(j + 1) % seg], grid[1][(j + 1) % seg], grid[1][j]], side, smooth) for j in range(seg)]
        fs += [self.face(grid[0][::-1], cap), self.face(grid[1], cap)]
        self.solid(fs)

    def finish(self, material):
        bm = self.bm
        bm.normal_update()
        for fs, inside in self.sheets:
            ref = self.P(*inside)
            for f in fs:
                if f.normal.dot(f.calc_center_median() - ref) < 0: f.normal_flip()
        bmesh.ops.triangulate(bm, faces=bm.faces[:])
        me = bpy.data.meshes.new(self.name)
        bm.to_mesh(me); bm.free()
        me.color_attributes.active_color = me.color_attributes['Col']
        me.color_attributes.render_color_index = 0
        me.materials.append(material)
        ob = bpy.data.objects.new(self.name, me)
        ob.location = Vector((self.pivot.x, -self.pivot.z, self.pivot.y))
        bpy.context.scene.collection.objects.link(ob)
        return ob

def material(name, emission=0.0):
    m = bpy.data.materials.new(name)
    try: m.use_nodes = True
    except Exception: pass
    nt = m.node_tree; nt.nodes.clear()
    out = nt.nodes.new('ShaderNodeOutputMaterial'); bsdf = nt.nodes.new('ShaderNodeBsdfPrincipled')
    col = nt.nodes.new('ShaderNodeVertexColor'); col.layer_name = 'Col'
    nt.links.new(col.outputs['Color'], bsdf.inputs['Base Color'])
    bsdf.inputs['Roughness'].default_value = 0.6
    nt.links.new(col.outputs['Color'], bsdf.inputs['Emission Color'])      # strength 0 = plain paint; the preview renders raise it on the lights
    bsdf.inputs['Emission Strength'].default_value = emission
    nt.links.new(bsdf.outputs['BSDF'], out.inputs['Surface'])
    m.use_backface_culling = False
    return m

for o in list(bpy.data.objects): bpy.data.objects.remove(o, do_unlink=True)
paint, glow, glow_tail = material('auto-paint'), material('auto-lights'), material('auto-tail')

# ------------------------------------------------------------------ body
b = Part('body')
b.box(-0.60, 0.60, 0.28, 0.34, -1.28, 0.80, INNER)                               # floor
# side panels: low sill beside the driver, rising to the passenger tub, with an arch over the rear wheel
arch = [(-0.70 + 0.30 * math.cos(a), 0.22 + 0.30 * math.sin(a)) for a in [math.radians(164.5 - i * 149 / 6) for i in range(7)]]
#   The panels are closed from the front cowl back to the tail, from the skirt (y 0.22, below the floor) up to just under the driver
#   seat line (0.80), rising to 0.97 at the passenger tub, with a cut-out for each rear wheel: nothing see-through below the seat line.
side = [(0.80, 0.22), (0.80, 0.80), (0.20, 0.80), (-0.20, 0.97), (-1.30, 0.97), (-1.30, 0.22), (-0.99, 0.22)] + arch + [(-0.41, 0.22)]
b.box(-0.60, 0.60, 0.21, 0.27, -1.28, 0.80, BODY)                                # belly pan under the floor: no daylight below the body
b.box(-0.60, 0.60, 0.22, 0.56, 0.74, 0.80, BODY)                                 # toe board: closes the front of the driver footwell
for s in (-1, 1):
    b.prism(side, s * 0.60, s * 0.64, BODY)
    b.box(s * 0.64, s * 0.65, 0.87, 0.91, -1.30, -0.22, HOOD)                    # yellow trim line
    b.box(s * 0.64, s * 0.648, 0.36, 0.40, -0.30, 0.76, HOOD)                    # sill stripe
b.box(-0.64, 0.64, 0.22, 0.97, -1.30, -1.26, BODY)                               # rear panel
b.box(-0.64, 0.64, 0.87, 0.91, -1.31, -1.30, HOOD)                               # trim across the back
b.box(-0.46, 0.46, 0.38, 0.82, -1.325, -1.30, BODY2)                             # engine cover
for y in (0.66, 0.71, 0.76): b.box(-0.30, 0.30, y, y + 0.02, -1.332, -1.325, GREY)   # vent slats
b.box(-0.62, 0.62, 0.27, 0.35, -1.35, -1.28, GREY)                               # bumper
b.box(-0.17, 0.17, 0.46, 0.58, -1.338, -1.325, PLATE)                            # number plate
for i, w in enumerate((0.035, 0.035, 0.02, 0.035, 0.035, 0.035, 0.035)):         # its letters, as blocks
    x = -0.135 + i * 0.043
    b.box(x, x + w, 0.49, 0.55, -1.342, -1.338, INK)
for s in (-1, 1): b.box(s * 0.50, s * 0.62, 0.62, 0.84, -1.312, -1.30, GREY)     # tail light housings
# passenger bench
b.box(-0.58, 0.58, 0.34, 0.70, -1.26, -0.62, BODY2)
b.box(-0.56, 0.56, 0.70, 0.82, -1.12, -0.58, SEAT)
b.box(-0.56, 0.56, 0.82, 1.20, -1.24, -1.13, SEAT)
# driver seat: the top stays at y 0.90, z 0.25 (PLAY.drive.seat)
b.box(-0.22, 0.22, 0.34, 0.78, 0.08, 0.42, BODY2)
b.box(-0.28, 0.28, 0.78, 0.90, 0.04, 0.46, SEAT)
b.box(-0.26, 0.26, 0.90, 1.22, -0.05, 0.02, SEAT)
b.box(-0.62, 0.62, 1.00, 1.04, -0.09, -0.05, INNER)                              # rail behind the driver
for s in (-1, 1): b.box(s * 0.585, s * 0.62, 0.50, 1.56, -0.09, -0.05, INNER)    # middle posts
# nose shield: horizontal slices, wide under the windscreen, tucking in to the fork
def slice_at(y, hw, zc, ze):
    arc = [(hw * t, y, ze + (zc - ze) * (1 - t * t)) for t in (-1, -0.72, -0.4, 0, 0.4, 0.72, 1)]
    return arc + [(hw, y, ze - 0.05), (-hw, y, ze - 0.05)]
# front apron: solid from under the head lamp (0.89) down to 5 cm above the mudguard (its top is 0.485)
b.loft([slice_at(0.54, 0.30, 1.04, 0.80), slice_at(0.64, 0.44, 1.11, 0.80), slice_at(0.80, 0.55, 1.10, 0.80), slice_at(1.02, 0.59, 0.98, 0.78)],
       BODY, ring=True, caps=True)
b.box(-0.15, 0.15, 0.60, 0.70, 1.10, 1.15, PLATE)                                # front number plate
for i in range(5): b.box(-0.115 + i * 0.05, -0.08 + i * 0.05, 0.62, 0.68, 1.15, 1.154, INK)
b.cyl((0, 0.89, 1.06), 0.105, 0.10, 12, 'z', CHROME, GREY)                       # head lamp housing
# windscreen frame (no glass, so the driver shows from the front), wiper, mirrors
for s in (-1, 1):
    b.box(s * 0.56, s * 0.60, 1.02, 1.52, 0.76, 0.80, INNER)
    b.box(s * 0.60, s * 0.65, 1.20, 1.31, 0.83, 0.85, INNER)
    b.box(s * 0.602, s * 0.648, 1.21, 1.30, 0.826, 0.83, CHROME)
b.box(-0.60, 0.60, 1.02, 1.06, 0.76, 0.80, INNER)
b.beam((0.05, 1.07, 0.81), (0.30, 1.30, 0.81), 0.015, GREY)
# handlebar, column and meter
b.beam((0, 0.50, 0.80), (0, 1.06, 0.62), 0.05, INNER)
b.box(-0.30, 0.30, 1.04, 1.08, 0.60, 0.64, INK)
b.box(-0.08, 0.08, 1.08, 1.15, 0.63, 0.70, BODY2)
# canvas hood: arched sections from the front lip to the rear, open sides in front, wrapped rear quarter, rear window
ZS = [0.88, 0.80, 0.45, 0.00, -0.45, -0.75, -1.00, -1.14, -1.27, -1.33]
TOP = [1.57, 1.66, 1.73, 1.75, 1.745, 1.72, 1.66, 1.56, 1.26, 1.00]
DROP = [0.10, 0.13, 0.14, 0.14, 0.14, 0.14, 0.13, 0.11, 0.06, 0.02]
HW = [0.60, 0.63, 0.645, 0.65, 0.65, 0.65, 0.65, 0.645, 0.64, 0.635]
HEM = [None, None, None, None, None, 1.22, 0.97, 0.97, 0.97, 0.97]              # None = a 10 cm valance
hood = []
for z, top, drop, hw, hem in zip(ZS, TOP, DROP, HW, HEM):
    eave = top - drop
    hem = eave - 0.10 if hem is None else min(hem, eave - 0.01)
    pts = [(-hw, hem), (-hw, eave), (-0.85 * hw, top - 0.45 * drop), (-0.5 * hw, top - 0.1 * drop), (0, top),
           (0.5 * hw, top - 0.1 * drop), (0.85 * hw, top - 0.45 * drop), (hw, eave), (hw, hem)]
    hood.append([(x, y, z) for x, y in pts])
b.loft(hood, HOOD, skip={(7, 3), (7, 4)}, inside=(0, 1.0, -0.2))
body = b.finish(paint)

# ------------------------------------------------------------------ fork: front mudguard and fork legs, pivot at the wheel centre
f = Part('fork', WHEELS['wheelF'])
wx, wy, wz = WHEELS['wheelF']
guard = [[(x, wy + 0.265 * math.sin(a), wz + 0.265 * math.cos(a)) for x in (-0.095, -0.075, 0.075, 0.095)]
         for a in [math.radians(-12 + i * 204 / 8) for i in range(9)]]
for row in guard:   # the two outer columns turn down, like a real mudguard lip
    for k in (0, 3): row[k] = (row[k][0], wy + (row[k][1] - wy) * 0.9, wz + (row[k][2] - wz) * 0.9)
f.loft(guard, BODY, inside=WHEELS['wheelF'])
for s in (-1, 1): f.box(s * 0.075, s * 0.10, wy - 0.02, 0.56, wz - 0.025, wz + 0.025, GREY)
fork = f.finish(paint)

# ------------------------------------------------------------------ wheels
wheels = []
for name, c in WHEELS.items():
    w = Part(name, c)
    w.cyl(c, WHEEL_R, WHEEL_W, 16, 'x', TYRE, TYRE)
    w.cyl(c, 0.115, WHEEL_W + 0.012, 12, 'x', HUB, HUB, smooth=False)
    wheels.append(w.finish(paint))

# ------------------------------------------------------------------ lights (unlit in the game so they glow at night)
l = Part('lights')
l.cyl((0, 0.89, 1.118), 0.085, 0.016, 12, 'z', HEAD, HEAD, smooth=False)
for s in (-1, 1):
    l.box(s * 0.36, s * 0.46, 0.87, 0.93, 0.90, 0.955, AMBER)
    l.box(s * 0.515, s * 0.605, 0.635, 0.70, -1.322, -1.312, AMBER)
lights = l.finish(glow)
t = Part('tail')
for s in (-1, 1): t.box(s * 0.515, s * 0.605, 0.715, 0.825, -1.322, -1.312, RED)
tail = t.finish(glow_tail)

model = [body, fork, *wheels, lights, tail]

# ------------------------------------------------------------------ checks: size and wheel positions the physics relies on
lo, hi, tris = Vector((1e9,) * 3), Vector((-1e9,) * 3), 0
for o in model:
    tris += len(o.data.polygons)
    for v in o.data.vertices:
        p = o.location + v.co; g = Vector((p.x, p.z, -p.y))
        lo = Vector(map(min, lo, g)); hi = Vector(map(max, hi, g))
print('AUTO triangles', tris, 'min', [round(c, 3) for c in lo], 'max', [round(c, 3) for c in hi])
assert tris < 3000, tris
assert -0.651 <= lo.x and hi.x <= 0.651 and -1.351 <= lo.z and hi.z <= 1.351 and hi.y <= 1.751 and lo.y >= -0.001, (lo, hi)
for o in wheels:
    c = WHEELS[o.name]; assert (Vector((o.location.x, o.location.z, -o.location.y)) - Vector(c)).length < 1e-6

# ------------------------------------------------------------------ export
os.makedirs(os.path.dirname(os.path.abspath(OUT)), exist_ok=True)
for o in bpy.data.objects: o.select_set(o in model)
bpy.context.view_layer.objects.active = body
base = dict(filepath=OUT, export_format='GLB', use_selection=True, export_apply=True, export_yup=True, export_animations=False)
for extra in (dict(export_vertex_color='ACTIVE', export_all_vertex_colors=False), dict(export_vertex_color='MATERIAL'), dict()):
    try:
        bpy.ops.export_scene.gltf(**base, **extra); print('EXPORTED', OUT, extra); break
    except TypeError as e:
        print('export option not accepted, retrying:', e)

# ------------------------------------------------------------------ preview renders
if RENDER:
    sc = bpy.context.scene
    for eng in ('BLENDER_EEVEE', 'BLENDER_EEVEE_NEXT'):
        try: sc.render.engine = eng; break
        except TypeError: pass
    sc.render.resolution_x, sc.render.resolution_y = 1200, 800
    sc.view_settings.view_transform = 'Standard'
    G = lambda x, y, z: Vector((x, -z, y))
    gm = bpy.data.materials.new('ground'); gm.diffuse_color = (0.30, 0.29, 0.28, 1)
    try: gm.use_nodes = True
    except Exception: pass
    gb = gm.node_tree.nodes.get('Principled BSDF')
    if gb: gb.inputs['Base Color'].default_value = (0.30, 0.29, 0.28, 1); gb.inputs['Roughness'].default_value = 0.9
    bpy.ops.mesh.primitive_plane_add(size=60); bpy.context.object.data.materials.append(gm)
    world = bpy.data.worlds.new('w'); sc.world = world
    try: world.use_nodes = True
    except Exception: pass
    bg = world.node_tree.nodes.get('Background')
    sun = bpy.data.objects.new('sun', bpy.data.lights.new('sun', 'SUN')); sc.collection.objects.link(sun)
    sun.rotation_euler = (math.radians(50), 0, math.radians(35))
    target = bpy.data.objects.new('target', None); sc.collection.objects.link(target); target.location = G(0, 0.85, 0)
    cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam')); sc.collection.objects.link(cam); sc.camera = cam
    cam.data.lens = 50
    tr = cam.constraints.new('TRACK_TO'); tr.target = target; tr.track_axis = 'TRACK_NEGATIVE_Z'; tr.up_axis = 'UP_Y'
    VIEWS = {'front': (0, 1.1, 6.5), 'side': (-6.5, 1.1, 0), 'back': (0, 1.3, -6.5), 'threequarter-front': (-4.2, 2.2, 4.6),
             'threequarter-back': (4.0, 2.6, -4.8), 'chase': (0, 3.67, -7.2)}
    TIMES = {'day': ((0.75, 0.86, 0.95, 1), 1.0, 3.0, 1.0), 'night': ((0.02, 0.03, 0.08, 1), 1.0, 0.25, 12.0)}
    for tk, (sky, sky_i, sun_i, emit) in TIMES.items():
        if bg: bg.inputs['Color'].default_value = sky; bg.inputs['Strength'].default_value = sky_i
        sun.data.energy = sun_i
        for m in (glow, glow_tail): m.node_tree.nodes['Principled BSDF'].inputs['Emission Strength'].default_value = emit
        for vk, pos in VIEWS.items():
            cam.location = G(*pos)
            sc.render.filepath = os.path.abspath(os.path.join(RENDER, 'e3-auto-blender-%s-%s.png' % (vk, tk)))
            bpy.ops.render.render(write_still=True)
            print('RENDERED', sc.render.filepath)

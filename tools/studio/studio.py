"""CoinPeel virtual photo studio (Blender 4.2, Cycles, headless).
A room with a floor/table surface, a real two-metal ₹10 coin (aluminium-bronze ring, cupronickel core, 27 mm),
an item (cloth with folds, or a book/wallet with real thickness), real lights, and a phone camera
(focal ~ 26 mm equivalent, tilt, height, roll). Every render comes with exact sizes and the phone's gravity reading.

Run:  blender -b -P tools/studio/studio.py -- SPEC.json OUTDIR [START END]
SPEC.json: list of scenes, see tools/studio/make_spec.py."""
import bpy, bmesh, sys, json, math, os, random
from mathutils import Vector, Matrix

argv = sys.argv[sys.argv.index('--') + 1:]
SPEC, OUT = argv[0], argv[1]
specs = json.load(open(SPEC)); a0 = int(argv[2]) if len(argv) > 2 else 0; a1 = int(argv[3]) if len(argv) > 3 else len(specs)
os.makedirs(OUT, exist_ok=True)
MM = 0.001

# ---------------- outlines (mm, y down like the 2D synth, origin top-left) ----------------
def garment(L, Wd, kind):
    if kind == 'tshirt':
        sl = Wd * 0.38
        return [[sl, 0], [sl + Wd * .35, 0], [sl + Wd * .5, Wd * .1], [sl + Wd * .65, 0], [sl + Wd, 0], [sl * 2 + Wd, L * .22],
                [sl * 1.6 + Wd, L * .33], [sl + Wd, L * .25], [sl + Wd, L], [sl, L], [sl, L * .25], [sl * .4, L * .33], [0, L * .22]]
    if kind == 'kurta':
        sl = Wd * 0.55
        return [[sl, 0], [sl + Wd * .4, 0], [sl + Wd * .5, Wd * .15], [sl + Wd * .6, 0], [sl + Wd, 0], [sl * 2 + Wd, L * .18],
                [sl * 1.85 + Wd, L * .26], [sl + Wd, L * .2], [sl + Wd * 1.04, L], [sl - Wd * .04, L], [sl, L * .2], [sl * .15, L * .26], [0, L * .18]]
    return [[0, 0], [Wd, 0], [Wd, L], [0, L]]

# ---------------- materials ----------------
def mat(name):
    m = bpy.data.materials.new(name); m.use_nodes = True; nt = m.node_tree
    return m, nt, nt.nodes['Principled BSDF']
def link(nt, a, b): nt.links.new(a, b)
def ramp(nt, cols):
    r = nt.nodes.new('ShaderNodeValToRGB'); e = r.color_ramp.elements
    e[0].position, e[0].color = cols[0][0], (*cols[0][1], 1); e[1].position, e[1].color = cols[-1][0], (*cols[-1][1], 1)
    for p, c in cols[1:-1]: x = e.new(p); x.color = (*c, 1)
    return r
def srgb(c): return tuple(((v / 255) ** 2.2) for v in c)

def surface_material(kind, rng):
    m, nt, bs = mat('surface_' + kind); tc = nt.nodes.new('ShaderNodeTexCoord'); mp = nt.nodes.new('ShaderNodeMapping'); link(nt, tc.outputs['Object'], mp.inputs['Vector'])
    bs.inputs['Roughness'].default_value = 0.6
    if kind == 'wood':
        w = nt.nodes.new('ShaderNodeTexWave'); w.wave_type = 'BANDS'; w.inputs['Scale'].default_value = 2.5; w.inputs['Distortion'].default_value = 1.5; w.inputs['Detail'].default_value = 4
        w.inputs['Detail Scale'].default_value = 2; mp.inputs['Scale'].default_value = (0.25, 3, 1); link(nt, mp.outputs['Vector'], w.inputs['Vector'])
        r = ramp(nt, [(0, srgb([128, 88, 58])), (1, srgb([160, 114, 76]))]); link(nt, w.outputs['Fac'], r.inputs['Fac']); link(nt, r.outputs['Color'], bs.inputs['Base Color'])
        bs.inputs['Roughness'].default_value = 0.35
    elif kind == 'tiles':
        b = nt.nodes.new('ShaderNodeTexBrick'); b.inputs['Scale'].default_value = 3.3; b.inputs['Mortar Size'].default_value = 0.012; b.offset = 0
        b.inputs['Color1'].default_value = (*srgb([205, 200, 192]), 1); b.inputs['Color2'].default_value = (*srgb([196, 190, 182]), 1); b.inputs['Mortar'].default_value = (*srgb([140, 136, 130]), 1)
        link(nt, mp.outputs['Vector'], b.inputs['Vector']); link(nt, b.outputs['Color'], bs.inputs['Base Color']); bs.inputs['Roughness'].default_value = 0.25
    elif kind == 'marble':
        n = nt.nodes.new('ShaderNodeTexNoise'); n.inputs['Scale'].default_value = 3; n.inputs['Detail'].default_value = 8; n.inputs['Distortion'].default_value = 4
        link(nt, mp.outputs['Vector'], n.inputs['Vector']); r = ramp(nt, [(0.45, srgb([235, 235, 232])), (0.5, srgb([160, 160, 165])), (0.55, srgb([232, 232, 230]))])
        link(nt, n.outputs['Fac'], r.inputs['Fac']); link(nt, r.outputs['Color'], bs.inputs['Base Color']); bs.inputs['Roughness'].default_value = 0.15
    elif kind == 'print':                                   # printed bedsheet: small flowers on cream
        v = nt.nodes.new('ShaderNodeTexVoronoi'); v.inputs['Scale'].default_value = 28; link(nt, mp.outputs['Vector'], v.inputs['Vector'])
        r = ramp(nt, [(0.0, srgb([190, 90, 110])), (0.18, srgb([190, 90, 110])), (0.22, srgb([236, 226, 208])), (1, srgb([236, 226, 208]))])
        r.color_ramp.interpolation = 'CONSTANT'; link(nt, v.outputs['Distance'], r.inputs['Fac']); link(nt, r.outputs['Color'], bs.inputs['Base Color']); bs.inputs['Roughness'].default_value = 0.8
    elif kind == 'dark':
        bs.inputs['Base Color'].default_value = (*srgb([40, 40, 46]), 1); bs.inputs['Roughness'].default_value = 0.9
    else:                                                    # plain bedsheet
        n = nt.nodes.new('ShaderNodeTexNoise'); n.inputs['Scale'].default_value = 400; link(nt, mp.outputs['Vector'], n.inputs['Vector'])
        r = ramp(nt, [(0.3, srgb([226, 224, 218])), (0.7, srgb([238, 236, 230]))]); link(nt, n.outputs['Fac'], r.inputs['Fac']); link(nt, r.outputs['Color'], bs.inputs['Base Color'])
        bs.inputs['Roughness'].default_value = 0.85
    return m

def fabric_material(rgb, pattern, rng):
    m, nt, bs = mat('fabric'); c1 = (*srgb(rgb), 1); bs.inputs['Roughness'].default_value = 0.75
    bs.inputs['Sheen Weight'].default_value = 0.4
    if pattern == 'stripes':
        tc = nt.nodes.new('ShaderNodeTexCoord'); w = nt.nodes.new('ShaderNodeTexWave'); w.inputs['Scale'].default_value = 25; link(nt, tc.outputs['Object'], w.inputs['Vector'])
        r = ramp(nt, [(0.5, srgb(rgb)), (0.52, srgb([240, 240, 235]))]); r.color_ramp.interpolation = 'CONSTANT'; link(nt, w.outputs['Fac'], r.inputs['Fac']); link(nt, r.outputs['Color'], bs.inputs['Base Color'])
    elif pattern == 'print':
        tc = nt.nodes.new('ShaderNodeTexCoord'); v = nt.nodes.new('ShaderNodeTexVoronoi'); v.inputs['Scale'].default_value = 40; link(nt, tc.outputs['Object'], v.inputs['Vector'])
        r = ramp(nt, [(0.15, srgb([250, 220, 120])), (0.2, srgb(rgb))]); r.color_ramp.interpolation = 'CONSTANT'; link(nt, v.outputs['Distance'], r.inputs['Fac']); link(nt, r.outputs['Color'], bs.inputs['Base Color'])
    else:
        bs.inputs['Base Color'].default_value = c1
    n = nt.nodes.new('ShaderNodeTexNoise'); n.inputs['Scale'].default_value = 900; bump = nt.nodes.new('ShaderNodeBump'); bump.inputs['Strength'].default_value = 0.15
    link(nt, n.outputs['Fac'], bump.inputs['Height']); link(nt, bump.outputs['Normal'], bs.inputs['Normal'])
    return m

def metal(name, rgb, rough):
    m, nt, bs = mat(name); bs.inputs['Base Color'].default_value = (*srgb(rgb), 1); bs.inputs['Metallic'].default_value = 1.0; bs.inputs['Roughness'].default_value = rough
    n = nt.nodes.new('ShaderNodeTexNoise'); n.inputs['Scale'].default_value = 3000; bump = nt.nodes.new('ShaderNodeBump'); bump.inputs['Strength'].default_value = 0.25
    link(nt, n.outputs['Fac'], bump.inputs['Height']); link(nt, bump.outputs['Normal'], bs.inputs['Normal'])
    return m

# ---------------- geometry ----------------
def poly_object(name, pts_mm, z0, thickness_mm, subdiv):
    bm = bmesh.new(); vs = [bm.verts.new((x * MM, -y * MM, z0)) for x, y in pts_mm]; f = bm.faces.new(vs)
    f.normal_update()
    if f.normal.z < 0: f.normal_flip()               # face up, so thickness grows upwards (books sit ON the floor)
    bmesh.ops.triangulate(bm, faces=[f])
    for _ in range(subdiv): bmesh.ops.subdivide_edges(bm, edges=bm.edges[:], cuts=1, use_grid_fill=True)
    me = bpy.data.meshes.new(name); bm.to_mesh(me); bm.free(); ob = bpy.data.objects.new(name, me); bpy.context.collection.objects.link(ob)
    if thickness_mm: s = ob.modifiers.new('solid', 'SOLIDIFY'); s.thickness = thickness_mm * MM; s.offset = 1
    return ob

def cloth_folds(ob, rng, amp_mm):
    """Low folds and wrinkles in z only (a garment laid flat): the outline seen from above stays the true outline."""
    tex = bpy.data.textures.new('folds', 'CLOUDS'); tex.noise_scale = rng.uniform(0.08, 0.18); tex.noise_depth = 2
    d = ob.modifiers.new('folds', 'DISPLACE'); d.texture = tex; d.strength = amp_mm * MM; d.direction = 'Z'; d.mid_level = 0.0
    ob.modifiers.move(len(ob.modifiers) - 1, 0)

def coin(cx_mm, cy_mm, rng):
    r_out, r_in, h = 13.5, 13.5 * 0.68, 2.0
    bpy.ops.mesh.primitive_cylinder_add(vertices=128, radius=r_out * MM, depth=h * MM, location=(cx_mm * MM, -cy_mm * MM, h / 2 * MM))
    ring = bpy.context.active_object; ring.data.materials.append(metal('ring', [214, 170, 90], 0.32))
    bv = ring.modifiers.new('bevel', 'BEVEL'); bv.width = 0.3 * MM; bv.segments = 3
    bpy.ops.mesh.primitive_cylinder_add(vertices=96, radius=r_in * MM, depth=0.06 * MM, location=(cx_mm * MM, -cy_mm * MM, (h + 0.02) * MM))
    core = bpy.context.active_object; core.data.materials.append(metal('core', [200, 200, 204], 0.28))

def photo_sheet(sp, ang, cx, cy, n=120):
    """The cut-out photo on a fine grid; its alpha cuts the outline (Cycles renders the transparent part as floor)."""
    Wmm, Hmm = sp['tw'] * sp['mmpx'], sp['th'] * sp['mmpx']; ca, sa = math.cos(ang), math.sin(ang)
    nx, ny = (n, max(2, round(n * Hmm / Wmm))) if Wmm >= Hmm else (max(2, round(n * Wmm / Hmm)), n)
    bm = bmesh.new(); V = []
    for j in range(ny + 1):
        for i in range(nx + 1):
            x, y = Wmm * i / nx, Hmm * j / ny; X, Y = (x - cx) * ca - (y - cy) * sa, (x - cx) * sa + (y - cy) * ca
            V.append(bm.verts.new((X * MM, -Y * MM, 0.0005)))
    uvl = bm.loops.layers.uv.new('UVMap')
    for j in range(ny):
        for i in range(nx):
            q = [j * (nx + 1) + i, j * (nx + 1) + i + 1, (j + 1) * (nx + 1) + i + 1, (j + 1) * (nx + 1) + i]
            f = bm.faces.new([V[k] for k in q])
            for lp, k in zip(f.loops, q): lp[uvl].uv = ((k % (nx + 1)) / nx, 1 - (k // (nx + 1)) / ny)
    for f in bm.faces:
        f.normal_update()
        if f.normal.z < 0: f.normal_flip()
    me = bpy.data.meshes.new('item'); bm.to_mesh(me); bm.free(); ob = bpy.data.objects.new('item', me); bpy.context.collection.objects.link(ob)
    m, nt, bs = mat('photo'); tx = nt.nodes.new('ShaderNodeTexImage'); tx.image = bpy.data.images.load(sp['tex']); tx.extension = 'CLIP'
    link(nt, tx.outputs['Color'], bs.inputs['Base Color']); link(nt, tx.outputs['Alpha'], bs.inputs['Alpha'])
    bs.inputs['Roughness'].default_value = 0.9; bs.inputs['Sheen Weight'].default_value = 0.05; me.materials.append(m)
    return ob

# ---------------- lights ----------------
def kelvin(k):
    k /= 100; r = 255 if k <= 66 else 329.7 * (k - 60) ** -0.1332; g = 99.47 * math.log(k) - 161.1 if k <= 66 else 288.1 * (k - 60) ** -0.0755
    b = 255 if k >= 66 else (0 if k <= 19 else 138.5 * math.log(k - 10) - 305.0); return tuple(max(0, min(255, v)) / 255 for v in (r, g, b))
def light(kind, loc, energy, kelvin_k, size=(0.3, 0.3), rot=None):
    if kind == 'AREA':
        ld = bpy.data.lights.new('l', 'AREA'); ld.shape = 'RECTANGLE'; ld.size, ld.size_y = size
    else: ld = bpy.data.lights.new('l', kind)
    if kind == 'POINT': ld.shadow_soft_size = size[0]
    ld.energy = energy; ld.color = kelvin(kelvin_k); ob = bpy.data.objects.new('l', ld); bpy.context.collection.objects.link(ob); ob.location = loc
    tgt = Vector((0, 0, 0)); dirv = (tgt - Vector(loc)).normalized(); ob.rotation_euler = dirv.to_track_quat('-Z', 'Y').to_euler()
    return ob

def world(strength, kelvin_k):
    w = bpy.data.worlds.new('w'); w.use_nodes = True; bg = w.node_tree.nodes['Background']; bg.inputs['Color'].default_value = (*kelvin(kelvin_k), 1); bg.inputs['Strength'].default_value = strength
    bpy.context.scene.world = w

def lighting(name, rng, span):
    """span = scene size in m, so lights sit at room-like distances."""
    h = 2.2  # ceiling, m above the floor
    if name == 'tube':      world(0.15, 6500); light('AREA', (rng.uniform(-.5, .5), rng.uniform(-.5, .5), h), 260, 6500, (1.2, 0.04))
    elif name == 'window':  world(0.25, 6500); light('AREA', (-2.2, rng.uniform(-1, 1), 1.1), 900, 6000, (1.2, 1.4))
    elif name == 'side':    world(0.05, 6000); light('AREA', (-1.8, 0.3, 0.5), 700, 5500, (0.5, 0.5))          # low, raking, long shadows
    elif name == 'bulb':    world(0.05, 3000); light('POINT', (rng.uniform(-.4, .4), rng.uniform(-.4, .4), h), 260, 2700, (0.05, 0.05))
    elif name == 'dim':     world(0.03, 3500); light('POINT', (0.6, -0.4, h), 45, 2900, (0.05, 0.05))
    elif name == 'mixed':   world(0.15, 6500); light('AREA', (-2.0, 0.5, 1.2), 500, 6500, (1.0, 1.2)); light('POINT', (0.8, -0.6, h), 150, 2700, (0.05, 0.05))
    elif name == 'hardshadow':                                                                                  # bare bulb + a person leaning in
        world(0.1, 5000); light('POINT', (0.3, 0.2, h), 300, 4500, (0.01, 0.01))
        bpy.ops.mesh.primitive_cube_add(size=1, location=(rng.uniform(-.15, .15), 0.05, 1.2)); b = bpy.context.active_object; b.scale = (0.12, 1.0, 0.05)
        b.visible_camera = False
    else:                   world(0.6, 6500); light('AREA', (0.2, 0.3, h), 400, 6000, (1.0, 1.0))                # soft daylight room

# ---------------- one scene ----------------
def build(sp):
    rng = random.Random(sp['seed'])
    bpy.ops.wm.read_factory_settings(use_empty=True)
    sc = bpy.context.scene; sc.render.engine = 'CYCLES'; sc.cycles.device = 'CPU'; sc.cycles.samples = sp.get('samples', 32)
    sc.cycles.use_denoising = True; sc.cycles.max_bounces = 4; sc.view_settings.view_transform = 'AgX'; sc.view_settings.look = 'AgX - Base Contrast'
    sc.view_settings.exposure = sp.get('exposure', 0.0)
    kind = sp['kind']; L, Wd = sp['L'], sp['W']
    pts = sp['pts'] if 'pts' in sp else garment(L, Wd, kind if kind in ('tshirt', 'kurta') else 'rect')
    xs, ys = [p[0] for p in pts], [p[1] for p in pts]; pw, ph = max(xs), max(ys)
    ang = math.radians(sp.get('angle', rng.uniform(-20, 20))); ca, sa = math.cos(ang), math.sin(ang)
    cx, cy = pw / 2, ph / 2; P = [[(x - cx) * ca - (y - cy) * sa, (x - cx) * sa + (y - cy) * ca] for x, y in pts]
    # floor
    span = max(pw, ph) * MM * 3 + 0.8
    bpy.ops.mesh.primitive_plane_add(size=span * 2, location=(0, 0, 0)); fl = bpy.context.active_object; fl.data.materials.append(surface_material(sp['surface'], rng))
    # item
    if 'tex' in sp:                            # a real garment photo (cut out), laid flat at a known size
        ob = photo_sheet(sp, ang, cx, cy); cloth_folds(ob, rng, sp.get('folds', rng.uniform(2, 6)))
    elif kind in ('tshirt', 'kurta', 'scarf'):
        ob = poly_object('item', P, 0.0005, 1.5, 4); cloth_folds(ob, rng, sp.get('folds', rng.uniform(5, 14)))
        ob.data.materials.append(fabric_material(sp['rgb'], sp.get('pattern', 'solid'), rng))
    else:                                      # book / wallet: a real block with thickness, measured on its top face
        th = sp['thick']; ob = poly_object('item', P, 0.0, th, 0); bev = ob.modifiers.new('bevel', 'BEVEL'); bev.width = min(0.8, th / 6) * MM; bev.segments = 2
        m, nt, bs = mat('cover'); bs.inputs['Base Color'].default_value = (*srgb(sp['rgb']), 1); bs.inputs['Roughness'].default_value = 0.45; ob.data.materials.append(m)
    # coin: beside the item, gap ~ a quarter of the item
    ext = max(abs(v) for p in P for v in p); gap = ext * 0.1 + 30
    cang = rng.uniform(0, 2 * math.pi); bx = max(abs(p[0]) for p in P); by = max(abs(p[1]) for p in P)
    ccx, ccy = (bx + gap) * (1 if rng.random() < .5 else -1), rng.uniform(-by, by) * 0.6
    if sp.get('coin_side') == 'y': ccx, ccy = rng.uniform(-bx, bx) * 0.6, (by + gap) * (1 if rng.random() < .5 else -1)
    coin(ccx, ccy, rng)
    lighting(sp['light'], rng, span)
    # camera: phone looks at the middle of item+coin, tilted from straight-down
    W_, H_ = tuple(sp.get('res', (2000, 1500))); sc.render.resolution_x, sc.render.resolution_y = W_, H_; sc.render.resolution_percentage = 100
    cam_d = bpy.data.cameras.new('cam'); cam_d.sensor_fit = 'HORIZONTAL'; cam_d.sensor_width = 36; cam_d.lens = 36 * sp['f_rel']
    cam = bpy.data.objects.new('cam', cam_d); sc.collection.objects.link(cam); sc.camera = cam
    allx = [p[0] for p in P] + [ccx - 14, ccx + 14]; ally = [p[1] for p in P] + [ccy - 14, ccy + 14]
    tx, ty = (min(allx) + max(allx)) / 2 * MM, -(min(ally) + max(ally)) / 2 * MM; target = Vector((tx, ty, 0))
    t, az = math.radians(sp['tilt']), math.radians(sp['azim'])
    dirv = Vector((math.sin(t) * math.cos(az), math.sin(t) * math.sin(az), math.cos(t)))
    corners = [Vector((x * MM, -y * MM, 0)) for x, y in zip(allx, ally)]
    lo, hi = 0.2, 20.0
    for _ in range(40):                                                  # distance so everything fits with a margin
        D = (lo + hi) / 2; cam.location = target + dirv * D
        q = (target - cam.location).to_track_quat('-Z', 'Y'); cam.rotation_euler = q.to_euler()
        cam.rotation_euler.rotate_axis('Z', math.radians(sp.get('roll', 0)))
        bpy.context.view_layer.update(); Mi = cam.matrix_world.inverted(); fx = cam_d.lens / 36 * W_; ok = True
        for c in corners:
            v = Mi @ c; u, w = W_ / 2 + fx * v.x / -v.z, H_ / 2 - fx * v.y / -v.z; mg = W_ * sp.get('margin', 0.12)
            if u < mg or u > W_ - mg or w < mg or w > H_ - mg: ok = False; break
        if ok: hi = D
        else: lo = D
    cam.location = target + dirv * hi; cam.rotation_euler = (target - cam.location).to_track_quat('-Z', 'Y').to_euler(); cam.rotation_euler.rotate_axis('Z', math.radians(sp.get('roll', 0)))
    bpy.context.view_layer.update()
    Rb = cam.matrix_world.to_3x3().transposed(); g = Rb @ Vector((0, 0, -1)); sensor = [g.x, -g.y, -g.z]   # OpenCV camera axes
    sc.render.image_settings.file_format = 'JPEG'; sc.render.image_settings.quality = 92
    name = f"s_{sp['id']:04d}_{kind}_{sp['surface']}_{sp['light']}_t{int(round(sp['tilt'])):02d}.jpg"; sc.render.filepath = os.path.join(OUT, name)
    if sp.get('auto_exposure'):              # a phone meters the scene: aim the average at mid-grey, like its auto-exposure
        full = (sc.render.resolution_percentage, sc.cycles.samples, sc.render.filepath); sc.render.resolution_percentage, sc.cycles.samples = 10, 4
        for _ in range(2):
            sc.render.filepath = os.path.join(OUT, '_ae.jpg'); bpy.ops.render.render(write_still=True)
            im = bpy.data.images.load(sc.render.filepath, check_existing=False); px = im.pixels[:]; bpy.data.images.remove(im)
            lum = sum(0.2126 * px[i] + 0.7152 * px[i + 1] + 0.0722 * px[i + 2] for i in range(0, len(px), 4)) / (len(px) / 4)
            sc.view_settings.exposure = max(-3, min(2, sc.view_settings.exposure + math.log2(max(1e-3, 0.46 / max(lum, 1e-3)) ** 2.2) * 0.8))
        sc.render.resolution_percentage, sc.cycles.samples, sc.render.filepath = full
    bpy.ops.render.render(write_still=True)
    truth = dict(file=name, kind=kind, surface=sp['surface'], light=sp['light'], tilt_deg=sp['tilt'], f_rel=sp['f_rel'], sensor=[round(x, 4) for x in sensor],
                 cam_height_m=round(cam.location.z, 3), exposure=round(sc.view_settings.exposure, 2), length_cm=round(max(pw, ph) / 10, 1), width_cm=round(min(pw, ph) / 10, 1),
                 body_width_cm=round(Wd / 10, 1) if kind in ('tshirt', 'kurta') else None, thick_mm=sp.get('thick'),
                 **({k: sp[k] for k in ('name', 'cat', 'hint', 'truth', 'auto_kind') if k in sp}))
    return truth

rows = []
tp = os.path.join(OUT, f'truth_{a0}_{a1}.json')
for sp in specs[a0:a1]:
    rows.append(build(sp)); json.dump(rows, open(tp, 'w'), indent=1); print('RENDERED', rows[-1]['file'], flush=True)

"""Original silver ripple sculpture, rendered with free Blender/Cycles.

Run: blender --background --python scripts/render-assurance-ripple.py
This is decorative geometry, never ledger data or a financial chart.
"""
import math
import subprocess
import tempfile
from pathlib import Path
import bpy
from mathutils import Vector

ROOT = Path(__file__).resolve().parents[1]
bpy.ops.object.select_all(action='SELECT')
bpy.ops.object.delete(use_global=False)
vertices, faces = [], []
RADIAL, ANGULAR, RADIUS = 112, 256, 3.4
for row in range(RADIAL + 1):
    radius = 0.001 + RADIUS * row / RADIAL
    height = 0.25 * math.cos(radius * 7.6) * math.exp(-radius * 0.42)
    for column in range(ANGULAR):
        angle = column * 2 * math.pi / ANGULAR
        vertices.append((radius * math.cos(angle), radius * math.sin(angle), height))
for row in range(RADIAL):
    for column in range(ANGULAR):
        nxt = (column + 1) % ANGULAR
        faces.append((row * ANGULAR + column, row * ANGULAR + nxt,
                      (row + 1) * ANGULAR + nxt, (row + 1) * ANGULAR + column))
mesh = bpy.data.meshes.new('Radial water surface')
mesh.from_pydata(vertices, [], faces)
mesh.update()
surface = bpy.data.objects.new('Assurance ripple', mesh)
bpy.context.collection.objects.link(surface)
for polygon in mesh.polygons:
    polygon.use_smooth = True
solid = surface.modifiers.new('Fine silver edge', 'SOLIDIFY')
solid.thickness = 0.025
material = bpy.data.materials.new('Graphite silver')
material.use_nodes = True
shader = material.node_tree.nodes.get('Principled BSDF')
shader.inputs['Base Color'].default_value = (0.48, 0.49, 0.52, 1)
shader.inputs['Metallic'].default_value = 0.92
shader.inputs['Roughness'].default_value = 0.23
surface.data.materials.append(material)

def aim(obj, point=(0, 0, 0)):
    obj.rotation_euler = (Vector(point) - obj.location).to_track_quat('-Z', 'Y').to_euler()

def area(name, location, power, size, size_y):
    light = bpy.data.lights.new(name, 'AREA')
    light.energy, light.shape, light.size, light.size_y = power, 'RECTANGLE', size, size_y
    obj = bpy.data.objects.new(name, light)
    bpy.context.collection.objects.link(obj)
    obj.location = location
    aim(obj)

area('Wide softbox', (0, 1, 7), 1800, 8, 3)
area('Silver edge', (-5, -1, 4), 1200, 3, 7)
area('Rear reflection', (3, 5, 3), 1600, 7, 2)
camera_data = bpy.data.cameras.new('Sculpture camera')
camera = bpy.data.objects.new('Sculpture camera', camera_data)
bpy.context.collection.objects.link(camera)
camera.location = (5, -8, 5.4)
camera_data.type, camera_data.ortho_scale = 'ORTHO', 8.8
aim(camera)
scene = bpy.context.scene
scene.camera = camera
scene.render.engine = 'CYCLES'
scene.cycles.samples = 64
scene.cycles.use_denoising = False
scene.world.color = (0.18, 0.18, 0.18)
scene.render.film_transparent = True
scene.render.resolution_x, scene.render.resolution_y = 1400, 600
scene.render.resolution_percentage = 100
scene.render.image_settings.file_format = 'PNG'
scene.render.image_settings.color_mode = 'RGBA'
scene.render.filepath = str(Path(tempfile.gettempdir()) / 'noshashi-assurance-ripple.png')
scene.view_settings.view_transform = 'AgX'
bpy.ops.render.render(write_still=True)
# Encode the original render for delivery; requires system Python/Pillow.
subprocess.run(['python3', '-c',
    'from PIL import Image; import sys; Image.open(sys.argv[1]).save(sys.argv[2], "WEBP", quality=85, method=6)',
    scene.render.filepath, str(ROOT / 'site/assets/assurance-ripple.webp')], check=True)

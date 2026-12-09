import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { RotateCw, Sun, ChevronDown, ChevronUp, Compass } from 'lucide-react';

type RelicId = 'greathelm' | 'excalibur' | 'aegis' | 'astrolabe';
type LightingPreset = 'torchlight' | 'moonlight' | 'forge';

interface RelicMeta {
  id: RelicId;
  name: string;
  subtitle: string;
  material: string;
}

const RELICS: RelicMeta[] = [
  {
    id: 'greathelm',
    name: 'Obsidian Greathelm',
    subtitle: 'Sovereign Vanguard Crest',
    material: 'Forged Obsidian Steel · 24K Gold Filigree',
  },
  {
    id: 'excalibur',
    name: 'Excalibur Broadsword',
    subtitle: 'Ceremonial Blade of Camelot',
    material: 'Damascus Fuller · Chased Gold Crossguard',
  },
  {
    id: 'aegis',
    name: 'Aegis Heater Shield',
    subtitle: 'Bastion Heraldic Plate',
    material: 'Layered Slate Plate · Hammered Gold Rim',
  },
  {
    id: 'astrolabe',
    name: 'Celestial Astrolabe',
    subtitle: 'Merlin Orbital Telemetry Sphere',
    material: 'Gimbaled Brass-Gold · Obsidian Core',
  },
];

function createBrushedMetalTexture(baseHex: string, streakHex: string): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = baseHex;
    ctx.fillRect(0, 0, 256, 256);
    for (let y = 0; y < 256; y += 2) {
      ctx.fillStyle = streakHex;
      ctx.globalAlpha = 0.06 + (y % 7) * 0.015;
      ctx.fillRect(0, y, 256, 1);
    }
    ctx.globalAlpha = 1;
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(2, 2);
  return tex;
}

function tagPart<T extends THREE.Object3D>(obj: T, partName: string, partLore: string): T {
  obj.userData.partName = partName;
  obj.userData.partLore = partLore;
  return obj;
}

function buildRelicGroup(
  relicId: RelicId,
  obsidianMat: THREE.MeshStandardMaterial,
  goldMat: THREE.MeshStandardMaterial,
  steelMat: THREE.MeshStandardMaterial,
  leatherMat: THREE.MeshStandardMaterial
): THREE.Group {
  const group = new THREE.Group();

  if (relicId === 'greathelm') {
    const barrel = tagPart(
      new THREE.Mesh(new THREE.CylinderGeometry(0.92, 1.02, 1.65, 36), obsidianMat),
      'Obsidian Helm Barrel',
      'Sloped cylindrical obsidian-steel shell engineered to deflect overhead strikes.'
    );
    barrel.position.y = 0.1;
    group.add(barrel);

    const crown = tagPart(
      new THREE.Mesh(new THREE.SphereGeometry(0.92, 32, 20, 0, Math.PI * 2, 0, Math.PI * 0.5), obsidianMat),
      'Reinforced Dome Crown',
      'Domed cranial plate forged from a single seamless billet.'
    );
    crown.position.y = 0.92;
    group.add(crown);

    const browBand = tagPart(
      new THREE.Mesh(new THREE.TorusGeometry(0.95, 0.055, 14, 48), goldMat),
      'Gilded Brow Reinforcer',
      'Chased antique gold band distributing frontal impact across the crown.'
    );
    browBand.rotation.x = Math.PI / 2;
    browBand.position.y = 0.72;
    group.add(browBand);

    const visorBand = tagPart(
      new THREE.Mesh(new THREE.BoxGeometry(1.48, 0.18, 0.25), steelMat),
      'Ocular Visor Slit',
      'Narrow optical slit shielding the wearer while preserving panoramic sightlines.'
    );
    visorBand.position.set(0, 0.42, 0.88);
    group.add(visorBand);

    const verticalCross = tagPart(
      new THREE.Mesh(new THREE.BoxGeometry(0.16, 1.55, 0.14), goldMat),
      'Cruciform Nasal Rib',
      'Central sovereign gold rib reinforcing the faceplate.'
    );
    verticalCross.position.set(0, 0.2, 0.96);
    group.add(verticalCross);

    const horizontalCross = tagPart(
      new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.14, 0.14), goldMat),
      'Visor Crossbeam',
      'Lateral gold bridge framing the optical aperture.'
    );
    horizontalCross.position.set(0, 0.42, 0.97);
    group.add(horizontalCross);

    const gorget = tagPart(
      new THREE.Mesh(new THREE.CylinderGeometry(1.04, 1.24, 0.36, 36), steelMat),
      'Flared Gorget Rim',
      'Beveled shoulder collar locking seamlessly into the breastplate.'
    );
    gorget.position.y = -0.82;
    group.add(gorget);

    const crestFin = tagPart(
      new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.52, 1.35), goldMat),
      'Royal Crest Ridge',
      'Dorsal ceremonial keel designating Round Table command authority.'
    );
    crestFin.position.set(0, 1.72, -0.05);
    group.add(crestFin);

    // Ventilation ports & studs
    [-0.45, -0.28, 0.28, 0.45].forEach((x, idx) => {
      const rivet = tagPart(
        new THREE.Mesh(new THREE.SphereGeometry(0.04, 12, 12), goldMat),
        `Faceplate Stud #${idx + 1}`,
        'Hand-peened brass-gold rivet anchoring the inner liner.'
      );
      rivet.position.set(x, -0.15, 0.96);
      group.add(rivet);
    });
  } else if (relicId === 'excalibur') {
    const blade = tagPart(
      new THREE.Mesh(new THREE.BoxGeometry(0.32, 3.05, 0.06), steelMat),
      'Tempered Damascus Blade',
      'Double-edged broadsword blade balanced for sweeping tactical arcs.'
    );
    blade.position.y = 0.85;
    group.add(blade);

    const tip = tagPart(
      new THREE.Mesh(new THREE.ConeGeometry(0.225, 0.58, 4), steelMat),
      'Diamond-Section Point',
      'Reinforced four-facet thrusting point forged for armor penetration.'
    );
    tip.rotation.y = Math.PI / 4;
    tip.scale.set(1, 1, 0.25);
    tip.position.y = 2.66;
    group.add(tip);

    const fuller = tagPart(
      new THREE.Mesh(new THREE.BoxGeometry(0.08, 2.3, 0.075), obsidianMat),
      'Obsidian Blood Fuller',
      'Central recessed groove reducing mass while preserving torsional rigidity.'
    );
    fuller.position.y = 0.65;
    group.add(fuller);

    const crossguard = tagPart(
      new THREE.Mesh(new THREE.BoxGeometry(1.55, 0.16, 0.2), goldMat),
      'Sovereign Crossguard',
      'Engraved gold quillon bar deflecting opposing blades away from the hilt.'
    );
    crossguard.position.y = -0.68;
    group.add(crossguard);

    [-0.78, 0.78].forEach((x, i) => {
      const finial = tagPart(
        new THREE.Mesh(new THREE.OctahedronGeometry(0.14, 0), goldMat),
        i === 0 ? 'Left Quillon Finial' : 'Right Quillon Finial',
        'Faceted gold counterweight crowning the crossguard tips.'
      );
      finial.position.set(x, -0.68, 0);
      group.add(finial);
    });

    const grip = tagPart(
      new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.12, 0.98, 20), leatherMat),
      'Cord-Wrapped Grip',
      'Obsidian-dyed leather grip spiraled for high-traction two-handed control.'
    );
    grip.position.y = -1.25;
    group.add(grip);

    [-0.95, -1.25, -1.55].forEach((y) => {
      const ring = tagPart(
        new THREE.Mesh(new THREE.TorusGeometry(0.125, 0.022, 10, 24), goldMat),
        'Grip Binding Ring',
        'Gold riser ring indexing the commander hand placement.'
      );
      ring.rotation.x = Math.PI / 2;
      ring.position.y = y;
      group.add(ring);
    });

    const pommel = tagPart(
      new THREE.Mesh(new THREE.OctahedronGeometry(0.24, 1), goldMat),
      'Faceted Sovereign Pommel',
      'Counterbalancing pommel housing an inlaid obsidian crest jewel.'
    );
    pommel.position.y = -1.88;
    group.add(pommel);

    group.rotation.z = -0.22;
    group.position.y = -0.15;
  } else if (relicId === 'aegis') {
    const body = tagPart(
      new THREE.Mesh(new THREE.BoxGeometry(1.75, 2.25, 0.16), obsidianMat),
      'Obsidian Bastion Plate',
      'Curved composite slate-steel face forged to absorb kinetic shock.'
    );
    body.position.y = 0.2;
    group.add(body);

    const lowerPoint = tagPart(
      new THREE.Mesh(new THREE.ConeGeometry(1.24, 1.05, 4), obsidianMat),
      'Heater Shield Taper',
      'Iconic pointed lower profile channeling deflected blows downward.'
    );
    lowerPoint.rotation.z = Math.PI;
    lowerPoint.rotation.y = Math.PI / 4;
    lowerPoint.scale.set(1, 1, 0.12);
    lowerPoint.position.y = -1.42;
    group.add(lowerPoint);

    const topRim = tagPart(
      new THREE.Mesh(new THREE.BoxGeometry(1.86, 0.12, 0.22), goldMat),
      'Gilded Upper Rim',
      'Hammered gold edging reinforcing the shield crest.'
    );
    topRim.position.y = 1.32;
    group.add(topRim);

    const boss = tagPart(
      new THREE.Mesh(new THREE.SphereGeometry(0.32, 24, 16, 0, Math.PI * 2, 0, Math.PI * 0.5), goldMat),
      'Central Shield Boss (Umbo)',
      'Domed gold centerpiece engineered to shatter incoming lances.'
    );
    boss.rotation.x = Math.PI / 2;
    boss.position.set(0, 0.2, 0.08);
    group.add(boss);

    const verticalBar = tagPart(
      new THREE.Mesh(new THREE.BoxGeometry(0.14, 2.35, 0.2), goldMat),
      'Heraldic Pale',
      'Vertical gilded spine symbolizing sovereign constancy.'
    );
    verticalBar.position.set(0, -0.05, 0.03);
    group.add(verticalBar);

    const horizontalBar = tagPart(
      new THREE.Mesh(new THREE.BoxGeometry(1.75, 0.14, 0.2), goldMat),
      'Heraldic Fess',
      'Horizontal gilded bar dividing the four quadrants of Camelot.'
    );
    horizontalBar.position.set(0, 0.2, 0.03);
    group.add(horizontalBar);

    [
      [-0.65, 0.95],
      [0.65, 0.95],
      [-0.65, -0.55],
      [0.65, -0.55],
    ].forEach(([x, y], idx) => {
      const stud = tagPart(
        new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.24, 14), steelMat),
        `Quadrant Anchor Stud #${idx + 1}`,
        'Hardened steel bolt coupling the front armor plate to the rear harness.'
      );
      stud.rotation.x = Math.PI / 2;
      stud.position.set(x, y, 0.02);
      group.add(stud);
    });
  } else {
    // Celestial Astrolabe
    const outerRing = tagPart(
      new THREE.Mesh(new THREE.TorusGeometry(1.42, 0.075, 16, 64), goldMat),
      'Outer Meridian Ring',
      'Graduated brass-gold meridian tracking global VPS relay arcs.'
    );
    group.add(outerRing);

    const midRing = tagPart(
      new THREE.Mesh(new THREE.TorusGeometry(1.12, 0.06, 16, 56), steelMat),
      'Ecliptic Gimbal Ring',
      'Counter-rotating steel gimbal calibrated to orbital synchronization.'
    );
    midRing.rotation.y = Math.PI / 3;
    midRing.rotation.x = Math.PI / 5;
    group.add(midRing);

    const innerRing = tagPart(
      new THREE.Mesh(new THREE.TorusGeometry(0.82, 0.05, 16, 48), goldMat),
      'Inner Equatorial Ring',
      'Fine-precision ring aligning Knight telemetry vectors.'
    );
    innerRing.rotation.x = Math.PI / 2.4;
    innerRing.rotation.z = Math.PI / 6;
    group.add(innerRing);

    const core = tagPart(
      new THREE.Mesh(new THREE.IcosahedronGeometry(0.42, 1), obsidianMat),
      'Obsidian Sovereign Core',
      'Faceted obsidian kernel representing the Camelot Cloud Brain.'
    );
    group.add(core);

    const needle = tagPart(
      new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 3.1, 14), goldMat),
      'Polar Axis Spindle',
      'Central sighting rod piercing all three concentric gimbals.'
    );
    needle.rotation.z = Math.PI / 4;
    group.add(needle);

    const pedestal = tagPart(
      new THREE.Mesh(new THREE.CylinderGeometry(0.62, 0.88, 0.34, 24), obsidianMat),
      'Tiered Obsidian Plinth',
      'Weighted architectural base anchoring the astrolabe on the war table.'
    );
    pedestal.position.y = -1.68;
    group.add(pedestal);

    const collar = tagPart(
      new THREE.Mesh(new THREE.TorusGeometry(0.68, 0.045, 12, 36), goldMat),
      'Plinth Gold Collar',
      'Engraved bezel separating the astrolabe cradle from its plinth.'
    );
    collar.rotation.x = Math.PI / 2;
    collar.position.y = -1.5;
    group.add(collar);
  }

  return group;
}

export function ThreeKnightArmory() {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const [selectedRelic, setSelectedRelic] = useState<RelicId>('greathelm');
  const [lightingPreset, setLightingPreset] = useState<LightingPreset>('torchlight');
  const [autoRotate, setAutoRotate] = useState(true);
  const [dockExpanded, setDockExpanded] = useState(true);
  const [inspectedPart, setInspectedPart] = useState<{ name: string; lore: string } | null>(null);

  const autoRotateRef = useRef(autoRotate);
  useEffect(() => {
    autoRotateRef.current = autoRotate;
  }, [autoRotate]);

  const lightingPresetRef = useRef(lightingPreset);
  useEffect(() => {
    lightingPresetRef.current = lightingPreset;
  }, [lightingPreset]);

  const sceneRefs = useRef<{
    relicGroup: THREE.Group | null;
    keyLight: THREE.DirectionalLight | null;
    fillLight: THREE.DirectionalLight | null;
    rimLight: THREE.PointLight | null;
    scene: THREE.Scene | null;
    obsidianMat: THREE.MeshStandardMaterial | null;
    goldMat: THREE.MeshStandardMaterial | null;
    steelMat: THREE.MeshStandardMaterial | null;
    leatherMat: THREE.MeshStandardMaterial | null;
  }>({
    relicGroup: null,
    keyLight: null,
    fillLight: null,
    rimLight: null,
    scene: null,
    obsidianMat: null,
    goldMat: null,
    steelMat: null,
    leatherMat: null,
  });

  // Update lighting dynamically without recreating WebGL context
  useEffect(() => {
    const { keyLight, fillLight, rimLight } = sceneRefs.current;
    if (!keyLight || !fillLight || !rimLight) return;

    if (lightingPreset === 'torchlight') {
      keyLight.color.set('#ffe4b8');
      keyLight.intensity = 2.8;
      fillLight.color.set('#7fa2c9');
      fillLight.intensity = 0.85;
      rimLight.color.set('#f5c06b');
      rimLight.intensity = 3.2;
    } else if (lightingPreset === 'moonlight') {
      keyLight.color.set('#cce3ff');
      keyLight.intensity = 2.3;
      fillLight.color.set('#475569');
      fillLight.intensity = 1.0;
      rimLight.color.set('#38bdf8');
      rimLight.intensity = 3.4;
    } else {
      keyLight.color.set('#ffffff');
      keyLight.intensity = 3.1;
      fillLight.color.set('#e2e8f0');
      fillLight.intensity = 1.3;
      rimLight.color.set('#d0b27a');
      rimLight.intensity = 2.2;
    }
  }, [lightingPreset]);

  // Swap relic mesh cleanly inside existing scene
  useEffect(() => {
    const { scene, obsidianMat, goldMat, steelMat, leatherMat } = sceneRefs.current;
    if (!scene || !obsidianMat || !goldMat || !steelMat || !leatherMat) return;

    if (sceneRefs.current.relicGroup) {
      sceneRefs.current.relicGroup.traverse((child) => {
        if ((child as THREE.Mesh).isMesh) {
          (child as THREE.Mesh).geometry.dispose();
        }
      });
      scene.remove(sceneRefs.current.relicGroup);
    }

    const nextGroup = buildRelicGroup(selectedRelic, obsidianMat, goldMat, steelMat, leatherMat);
    scene.add(nextGroup);
    sceneRefs.current.relicGroup = nextGroup;
    setInspectedPart(null);
  }, [selectedRelic]);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const width = container.clientWidth || 800;
    const height = container.clientHeight || 520;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#080b10');
    scene.fog = new THREE.FogExp2('#080b10', 0.065);

    const camera = new THREE.PerspectiveCamera(42, width / height, 0.1, 100);
    camera.position.set(0, 1.0, 5.4);

    const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(width, height);
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.08;
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    // Check software WebGL before running PMREMGenerator (prevents slow SwiftShader stalls)
    const gl = renderer.getContext();
    const debugExt = gl.getExtension('WEBGL_debug_renderer_info');
    const rendererInfo = debugExt ? String(gl.getParameter(debugExt.UNMASKED_RENDERER_WEBGL) || '') : '';
    const isSoftwareGl = /SwiftShader|llvmpipe|Mesa|Software/i.test(rendererInfo);

    let pmremRT: THREE.WebGLRenderTarget | null = null;
    if (!isSoftwareGl) {
      const pmrem = new THREE.PMREMGenerator(renderer);
      pmremRT = pmrem.fromScene(new RoomEnvironment(), 0.04);
      scene.environment = pmremRT.texture;
      pmrem.dispose();
    }

    // Procedural brushed textures
    const obsidianTex = createBrushedMetalTexture('#1a202c', '#3b475c');
    const goldTex = createBrushedMetalTexture('#d0b27a', '#fff1c9');
    const steelTex = createBrushedMetalTexture('#7d8796', '#cbd5e1');

    const obsidianMat = new THREE.MeshStandardMaterial({
      color: '#1e2532',
      map: obsidianTex,
      bumpMap: obsidianTex,
      bumpScale: 0.015,
      metalness: 0.78,
      roughness: 0.34,
    });
    const goldMat = new THREE.MeshStandardMaterial({
      color: '#d8ba82',
      map: goldTex,
      bumpMap: goldTex,
      bumpScale: 0.012,
      metalness: 0.92,
      roughness: 0.22,
    });
    const steelMat = new THREE.MeshStandardMaterial({
      color: '#9aa4b2',
      map: steelTex,
      bumpMap: steelTex,
      bumpScale: 0.015,
      metalness: 0.88,
      roughness: 0.28,
    });
    const leatherMat = new THREE.MeshStandardMaterial({
      color: '#251d18',
      metalness: 0.1,
      roughness: 0.82,
    });

    // Three-point cathedral lighting rig
    const hemi = new THREE.HemisphereLight('#cbd5e1', '#080b10', 0.65);
    scene.add(hemi);

    const keyLight = new THREE.DirectionalLight('#ffe4b8', 2.8);
    keyLight.position.set(4, 6, 5);
    scene.add(keyLight);

    const fillLight = new THREE.DirectionalLight('#7fa2c9', 0.85);
    fillLight.position.set(-5, 2, 3);
    scene.add(fillLight);

    const rimLight = new THREE.PointLight('#f5c06b', 3.2, 14);
    rimLight.position.set(0, 2.5, -4);
    scene.add(rimLight);

    // Subtle reflective dais pedestal ring under relic
    const daisGeo = new THREE.CylinderGeometry(1.75, 1.95, 0.14, 48);
    const daisMat = new THREE.MeshStandardMaterial({
      color: '#0e131b',
      metalness: 0.55,
      roughness: 0.45,
    });
    const dais = new THREE.Mesh(daisGeo, daisMat);
    dais.position.y = -2.15;
    scene.add(dais);

    const daisRingGeo = new THREE.TorusGeometry(1.76, 0.02, 10, 64);
    const daisRing = new THREE.Mesh(daisRingGeo, goldMat);
    daisRing.rotation.x = Math.PI / 2;
    daisRing.position.y = -2.07;
    scene.add(daisRing);

    const initialGroup = buildRelicGroup(selectedRelic, obsidianMat, goldMat, steelMat, leatherMat);
    scene.add(initialGroup);

    sceneRefs.current = {
      relicGroup: initialGroup,
      keyLight,
      fillLight,
      rimLight,
      scene,
      obsidianMat,
      goldMat,
      steelMat,
      leatherMat,
    };

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.06;
    controls.minDistance = 2.8;
    controls.maxDistance = 9.5;
    controls.target.set(0, 0, 0);

    // Raycast click-to-inspect relic sub-parts
    const raycaster = new THREE.Raycaster();
    const pointer = new THREE.Vector2();
    let pointerDownPos = { x: 0, y: 0 };

    const handlePointerDown = (e: PointerEvent) => {
      pointerDownPos = { x: e.clientX, y: e.clientY };
    };

    const handlePointerUp = (e: PointerEvent) => {
      const dist = Math.hypot(e.clientX - pointerDownPos.x, e.clientY - pointerDownPos.y);
      if (dist > 6 || !sceneRefs.current.relicGroup) return;

      const rect = renderer.domElement.getBoundingClientRect();
      pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;

      raycaster.setFromCamera(pointer, camera);
      const hits = raycaster.intersectObjects(sceneRefs.current.relicGroup.children, true);
      if (hits.length > 0) {
        const hitObj = hits[0].object;
        if (hitObj.userData?.partName) {
          setInspectedPart({
            name: hitObj.userData.partName,
            lore: hitObj.userData.partLore,
          });
        }
      }
    };

    renderer.domElement.addEventListener('pointerdown', handlePointerDown);
    renderer.domElement.addEventListener('pointerup', handlePointerUp);

    const resizeObserver = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const w = Math.max(300, entry.contentRect.width);
        const h = Math.max(300, entry.contentRect.height);
        camera.aspect = w / h;
        camera.updateProjectionMatrix();
        renderer.setSize(w, h);
      }
    });
    resizeObserver.observe(container);

    let rafId = 0;
    const clock = new THREE.Clock();
    const animate = () => {
      rafId = requestAnimationFrame(animate);
      const delta = Math.min(clock.getDelta(), 0.05);
      if (sceneRefs.current.relicGroup && autoRotateRef.current) {
        sceneRefs.current.relicGroup.rotation.y += delta * 0.42;
      }
      controls.update();
      renderer.render(scene, camera);
    };
    animate();

    return () => {
      cancelAnimationFrame(rafId);
      resizeObserver.disconnect();
      renderer.domElement.removeEventListener('pointerdown', handlePointerDown);
      renderer.domElement.removeEventListener('pointerup', handlePointerUp);
      controls.dispose();

      if (sceneRefs.current.relicGroup) {
        sceneRefs.current.relicGroup.traverse((child) => {
          if ((child as THREE.Mesh).isMesh) {
            (child as THREE.Mesh).geometry.dispose();
          }
        });
      }
      daisGeo.dispose();
      daisMat.dispose();
      daisRingGeo.dispose();
      obsidianMat.dispose();
      goldMat.dispose();
      steelMat.dispose();
      leatherMat.dispose();
      obsidianTex.dispose();
      goldTex.dispose();
      steelTex.dispose();
      pmremRT?.dispose();
      renderer.dispose();
    };
  }, []);

  const currentRelicMeta = RELICS.find((r) => r.id === selectedRelic) || RELICS[0];

  return (
    <div className="relative rounded-lg border border-white/15 overflow-hidden bg-[#080b10]">
      {/* Isolated WebGL Canvas — Zero backdrop-filter overlays over canvas */}
      <div ref={mountRef} className="w-full h-[540px] cursor-grab active:cursor-grabbing" />

      {/* Minimal Top-Left Relic Title Readout */}
      <div className="pointer-events-none absolute top-4 left-4 bg-[#0d1117]/90 border border-white/15 rounded-md px-3.5 py-2.5 max-w-xs">
        <p className="text-[10px] font-mono uppercase tracking-[0.18em] text-[#d0b27a]">
          {currentRelicMeta.subtitle}
        </p>
        <h3 className="font-serif text-lg text-[#f0eee8] leading-snug">{currentRelicMeta.name}</h3>
        <p className="text-[11px] text-[#939ba9] mt-0.5">{currentRelicMeta.material}</p>
      </div>

      {/* Top-Right Raycast Part Inspector Callout */}
      <div className="absolute top-4 right-4 bg-[#0d1117]/90 border border-white/15 rounded-md px-3.5 py-2.5 max-w-xs">
        {inspectedPart ? (
          <div className="space-y-1">
            <div className="flex items-center justify-between gap-3">
              <span className="text-[10px] font-mono uppercase text-[#d0b27a]">Part Inspected</span>
              <button
                type="button"
                onClick={() => setInspectedPart(null)}
                className="text-[10px] text-[#939ba9] hover:text-[#f0eee8]"
              >
                Clear
              </button>
            </div>
            <div className="text-xs font-medium text-[#efdaab]">{inspectedPart.name}</div>
            <p className="text-[11px] text-[#939ba9] leading-relaxed">{inspectedPart.lore}</p>
          </div>
        ) : (
          <div className="flex items-center gap-2 text-[11px] text-[#939ba9]">
            <Compass className="w-3.5 h-3.5 text-[#d0b27a] shrink-0" />
            <span>Drag to orbit · Scroll to zoom · Click any metal component to inspect</span>
          </div>
        )}
      </div>

      {/* Collapsible Bottom Control Dock (solid obsidian surface, no backdrop-filter) */}
      <div className="absolute bottom-3 left-3 right-3 bg-[#0d1117]/95 border border-white/15 rounded-md">
        <div className="px-3.5 py-2 flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 overflow-x-auto">
            {RELICS.map((r) => (
              <button
                key={r.id}
                type="button"
                onClick={() => setSelectedRelic(r.id)}
                className={`px-2.5 py-1 rounded text-xs font-medium whitespace-nowrap transition-colors ${
                  selectedRelic === r.id
                    ? 'bg-[#d0b27a] text-[#080b10]'
                    : 'text-[#939ba9] hover:text-[#f0eee8] bg-white/[0.04]'
                }`}
              >
                {r.name}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => setDockExpanded((v) => !v)}
            className="inline-flex items-center gap-1 text-[11px] text-[#939ba9] hover:text-[#f0eee8] shrink-0"
          >
            <span>Rig</span>
            {dockExpanded ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronUp className="w-3.5 h-3.5" />}
          </button>
        </div>

        {dockExpanded && (
          <div className="px-3.5 py-2 border-t border-white/10 flex flex-wrap items-center justify-between gap-3 text-xs">
            <div className="flex items-center gap-1.5">
              <Sun className="w-3.5 h-3.5 text-[#d0b27a]" />
              <span className="text-[#939ba9] mr-1">Lighting:</span>
              {(
                [
                  { id: 'torchlight', label: 'Citadel Torch' },
                  { id: 'moonlight', label: 'Cathedral Moon' },
                  { id: 'forge', label: 'Forge Studio' },
                ] as const
              ).map((preset) => (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => setLightingPreset(preset.id)}
                  className={`px-2 py-0.5 rounded text-[11px] border ${
                    lightingPreset === preset.id
                      ? 'border-[#d0b27a] text-[#efdaab] bg-[#d0b27a]/15'
                      : 'border-white/10 text-[#939ba9] hover:text-[#f0eee8]'
                  }`}
                >
                  {preset.label}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={() => setAutoRotate((v) => !v)}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded text-[11px] border ${
                autoRotate
                  ? 'border-[#d0b27a]/50 text-[#efdaab] bg-[#d0b27a]/10'
                  : 'border-white/10 text-[#939ba9]'
              }`}
            >
              <RotateCw className="w-3 h-3" />
              <span>{autoRotate ? 'Auto-Orbit On' : 'Auto-Orbit Paused'}</span>
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

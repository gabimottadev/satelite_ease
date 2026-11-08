import { useEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import {
  Crosshair,
  Globe2,
  LoaderCircle,
  Minus,
  Plus,
  RotateCcw,
} from "lucide-react";
import "./OrbitalGlobe.css";

export interface OrbitalObject {
  id: string;
  name: string;
  lat: number;
  lon: number;
  /** Altitude geocêntrica aproximada acima do raio médio da Terra, em km. */
  altitude: number;
  kind: "satellite" | "aircraft";
  color?: string;
  orbit?: Array<{ lat: number; lon: number; altitude: number }>;
}

interface OrbitalGlobeProps {
  objects: OrbitalObject[];
  selectedId: string | null;
  onSelect: (object: OrbitalObject) => void;
  focus: { lat: number; lon: number; nonce?: number };
  showOrbits: boolean;
}

export const EARTH_RADIUS_KM = 6371;
const EARTH_TEXTURE = "/earth-blue-marble.png";
const KIND_LABEL = { satellite: "Satélite", aircraft: "Aeronave" };
const DEFAULT_COLOR = { satellite: "#72e6d4", aircraft: "#ffc779" };

function validPosition(lat: number, lon: number, altitude: number) {
  return (
    Number.isFinite(lat) &&
    Math.abs(lat) <= 90 &&
    Number.isFinite(lon) &&
    Math.abs(lon) <= 180 &&
    Number.isFinite(altitude) &&
    altitude > -EARTH_RADIUS_KM
  );
}

/** Equiretangular: Greenwich +X, norte +Y, longitude leste −Z. */
export function orbitalPosition(lat: number, lon: number, altitude = 0) {
  if (!validPosition(lat, lon, altitude))
    throw new RangeError("Coordenadas orbitais inválidas.");
  const latitude = THREE.MathUtils.degToRad(lat);
  const longitude = THREE.MathUtils.degToRad(lon);
  const radius = 1 + altitude / EARTH_RADIUS_KM;
  return new THREE.Vector3(
    radius * Math.cos(latitude) * Math.cos(longitude),
    radius * Math.sin(latitude),
    -radius * Math.cos(latitude) * Math.sin(longitude),
  );
}

function displayAltitude(altitude: number) {
  return altitude.toLocaleString("pt-BR", {
    maximumFractionDigits: altitude < 100 ? 2 : 0,
  });
}

function markerTexture(
  kind: OrbitalObject["kind"],
  color: string,
  selected = false,
) {
  const canvas = document.createElement("canvas");
  canvas.width = 96;
  canvas.height = 96;
  const context = canvas.getContext("2d");
  if (!context) return null;
  context.translate(48, 48);
  const glow = context.createRadialGradient(0, 0, 1, 0, 0, 44);
  glow.addColorStop(0, `${color}77`);
  glow.addColorStop(1, `${color}00`);
  context.fillStyle = glow;
  context.fillRect(-48, -48, 96, 96);
  context.strokeStyle = selected ? "#ffffff" : color;
  context.fillStyle = selected ? "#ffffff" : color;
  context.lineWidth = 3;
  context.lineJoin = "round";
  context.shadowColor = color;
  context.shadowBlur = 8;
  if (kind === "satellite") {
    context.rotate(-Math.PI / 4);
    context.fillRect(-7, -8, 14, 16);
    context.strokeRect(-30, -12, 17, 24);
    context.strokeRect(13, -12, 17, 24);
    context.beginPath();
    context.moveTo(-13, 0);
    context.lineTo(13, 0);
    context.moveTo(0, -8);
    context.lineTo(0, -18);
    context.stroke();
  } else {
    context.beginPath();
    context.moveTo(0, -29);
    context.lineTo(6, -9);
    context.lineTo(29, 5);
    context.lineTo(29, 11);
    context.lineTo(6, 5);
    context.lineTo(5, 23);
    context.lineTo(13, 29);
    context.lineTo(13, 33);
    context.lineTo(0, 29);
    context.lineTo(-13, 33);
    context.lineTo(-13, 29);
    context.lineTo(-5, 23);
    context.lineTo(-6, 5);
    context.lineTo(-29, 11);
    context.lineTo(-29, 5);
    context.lineTo(-6, -9);
    context.closePath();
    context.fill();
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

function disposeGroup(group: THREE.Object3D) {
  const geometries = new Set<THREE.BufferGeometry>();
  const materials = new Set<THREE.Material>();
  const textures = new Set<THREE.Texture>();
  group.traverse((object) => {
    if ("geometry" in object && object.geometry instanceof THREE.BufferGeometry)
      geometries.add(object.geometry);
    if ("material" in object) {
      const material = object.material as THREE.Material | THREE.Material[];
      (Array.isArray(material) ? material : [material]).forEach((item) => {
        materials.add(item);
        Object.values(item).forEach((value) => {
          if (value instanceof THREE.Texture) textures.add(value);
        });
      });
    }
  });
  textures.forEach((texture) => texture.dispose());
  materials.forEach((material) => material.dispose());
  geometries.forEach((geometry) => geometry.dispose());
  group.clear();
}

interface Runtime {
  sync: (
    objects: OrbitalObject[],
    selectedId: string | null,
    showOrbits: boolean,
  ) => void;
  focus: (lat: number, lon: number) => void;
  zoom: (factor: number) => void;
  reset: () => void;
}

export default function OrbitalGlobe({
  objects,
  selectedId,
  onSelect,
  focus,
  showOrbits,
}: OrbitalGlobeProps) {
  const hostRef = useRef<HTMLDivElement>(null);
  const labelRef = useRef<HTMLDivElement>(null);
  const runtime = useRef<Runtime | null>(null);
  const callbacks = useRef({ onSelect, focus });
  callbacks.current = { onSelect, focus };
  const [error, setError] = useState<string | null>(null);
  const [textureState, setTextureState] = useState<
    "loading" | "ready" | "fallback"
  >("loading");
  const [hovered, setHovered] = useState<{
    object: OrbitalObject;
    x: number;
    y: number;
  } | null>(null);
  const selected = useMemo(
    () => objects.find((object) => object.id === selectedId) ?? null,
    [objects, selectedId],
  );
  const satelliteCount = objects.filter(
    (object) => object.kind === "satellite",
  ).length;
  const aircraftCount = objects.length - satelliteCount;

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: true,
        alpha: true,
        powerPreference: "high-performance",
      });
    } catch {
      setError(
        "Seu navegador não disponibilizou WebGL para o globo 3D. Os dados e o mapa 2D continuam disponíveis.",
      );
      return;
    }
    let alive = true;
    let contextUnavailable = false;
    let frame = 0;
    let sprites: THREE.Sprite[] = [];
    let currentObjects: OrbitalObject[] = [];
    let currentSelected: string | null = null;
    let needsInitialFit = true;
    let framedRadius = 0;
    let userAdjustedView = false;
    let selectedSprite: THREE.Sprite | null = null;
    let bitmap: ImageBitmap | null = null;
    let flight: {
      from: THREE.Vector3;
      rotation: THREE.Quaternion;
      fromDistance: number;
      distance: number;
      started: number;
    } | null = null;
    const reduceMotion = window.matchMedia(
      "(prefers-reduced-motion: reduce)",
    ).matches;
    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(42, 1, 0.01, 500);
    const initial = callbacks.current.focus;
    camera.position.copy(
      orbitalPosition(
        validPosition(initial.lat, initial.lon, 0) ? initial.lat : -12.97,
        validPosition(initial.lat, initial.lon, 0) ? initial.lon : -38.5,
      ).multiplyScalar(3.6),
    );
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.05;
    const canvas = renderer.domElement;
    canvas.className = "orbital-globe-canvas";
    canvas.tabIndex = 0;
    canvas.setAttribute("role", "img");
    canvas.setAttribute(
      "aria-label",
      "Globo 3D interativo. Arraste para girar, use a roda para ampliar. Com o foco no globo, use as setas para girar, mais e menos para zoom e R para recentralizar.",
    );
    host.appendChild(canvas);
    const controls = new OrbitControls(camera, canvas);
    controls.enableDamping = !reduceMotion;
    controls.dampingFactor = 0.07;
    controls.enablePan = false;
    controls.minDistance = 1.35;
    controls.maxDistance = 180;
    controls.rotateSpeed = 0.5;
    controls.zoomSpeed = 0.7;
    controls.update();

    scene.add(new THREE.AmbientLight("#c6e1ef", 1.4));
    const sunlight = new THREE.DirectionalLight("#effaff", 2.6);
    scene.add(sunlight);
    const earthMaterial = new THREE.MeshPhongMaterial({
      color: "#0b4351",
      shininess: 8,
      specular: "#142f39",
    });
    const earth = new THREE.Mesh(
      new THREE.SphereGeometry(1, 96, 64),
      earthMaterial,
    );
    scene.add(earth);

    // A rim shader supplies a restrained visual atmosphere, not atmospheric measurements.
    const atmosphere = new THREE.Mesh(
      new THREE.SphereGeometry(1.025, 72, 48),
      new THREE.ShaderMaterial({
        uniforms: { color: { value: new THREE.Color("#279bc2") } },
        vertexShader:
          "varying vec3 vNormal; varying vec3 vView; void main(){vec4 mv=modelViewMatrix*vec4(position,1.0);vNormal=normalize(normalMatrix*normal);vView=normalize(-mv.xyz);gl_Position=projectionMatrix*mv;}",
        fragmentShader:
          "uniform vec3 color; varying vec3 vNormal; varying vec3 vView; void main(){float rim=pow(1.0-max(dot(normalize(vNormal),normalize(vView)),0.0),3.0);gl_FragColor=vec4(color,rim*0.55);}",
        transparent: true,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    );
    scene.add(atmosphere);

    const grid = new THREE.Group();
    const gridMaterial = new THREE.LineBasicMaterial({
      color: "#6dbecb",
      transparent: true,
      opacity: 0.11,
      depthWrite: false,
    });
    for (let lat = -60; lat <= 60; lat += 30) {
      const points = Array.from({ length: 181 }, (_, index) =>
        orbitalPosition(lat, -180 + index * 2, 6),
      );
      grid.add(
        new THREE.Line(
          new THREE.BufferGeometry().setFromPoints(points),
          gridMaterial,
        ),
      );
    }
    for (let lon = -180; lon < 180; lon += 30) {
      const points = Array.from({ length: 91 }, (_, index) =>
        orbitalPosition(-90 + index * 2, lon, 6),
      );
      grid.add(
        new THREE.Line(
          new THREE.BufferGeometry().setFromPoints(points),
          gridMaterial,
        ),
      );
    }
    scene.add(grid);

    const starPositions = new Float32Array(1500 * 3);
    let seed = 48371;
    function random() {
      seed = (seed * 16807) % 2147483647;
      return seed / 2147483647;
    }
    for (let index = 0; index < 1500; index++) {
      const theta = random() * Math.PI * 2;
      const cosPhi = random() * 2 - 1;
      const sinPhi = Math.sqrt(1 - cosPhi * cosPhi);
      const radius = 220 + random() * 40;
      starPositions.set(
        [
          radius * sinPhi * Math.cos(theta),
          radius * cosPhi,
          radius * sinPhi * Math.sin(theta),
        ],
        index * 3,
      );
    }
    const starGeometry = new THREE.BufferGeometry();
    starGeometry.setAttribute(
      "position",
      new THREE.BufferAttribute(starPositions, 3),
    );
    scene.add(
      new THREE.Points(
        starGeometry,
        new THREE.PointsMaterial({
          color: "#a3bdcf",
          size: 1.1,
          sizeAttenuation: false,
          transparent: true,
          opacity: 0.5,
          depthWrite: false,
        }),
      ),
    );
    const objectGroup = new THREE.Group();
    const orbitGroup = new THREE.Group();
    const markerTextures = new Map<string, THREE.Texture | null>();
    const spriteById = new Map<string, { sprite: THREE.Sprite; appearance: string }>();
    const orbitById = new Map<string, { line: THREE.Line<THREE.BufferGeometry, THREE.LineBasicMaterial>; coordinates: NonNullable<OrbitalObject['orbit']> }>();
    scene.add(objectGroup, orbitGroup);

    const abort = new AbortController();
    const textureTimeout = window.setTimeout(() => abort.abort(), 18000);
    void fetch(EARTH_TEXTURE, { signal: abort.signal, mode: "cors" })
      .then((response) => {
        if (!response.ok) throw new Error("Textura indisponível.");
        return response.blob();
      })
      .then((blob) =>
        createImageBitmap(blob, {
          imageOrientation: "flipY",
          resizeWidth: 2048,
          resizeHeight: 1024,
          resizeQuality: "high",
        }),
      )
      .then((image) => {
        if (!alive) {
          image.close();
          return;
        }
        bitmap = image;
        const texture = new THREE.Texture(image);
        texture.flipY = false;
        texture.colorSpace = THREE.SRGBColorSpace;
        texture.anisotropy = Math.min(
          8,
          renderer.capabilities.getMaxAnisotropy(),
        );
        texture.needsUpdate = true;
        earthMaterial.map = texture;
        earthMaterial.color.set("#ffffff");
        earthMaterial.needsUpdate = true;
        setTextureState("ready");
      })
      .catch(() => {
        if (alive) setTextureState("fallback");
      })
      .finally(() => window.clearTimeout(textureTimeout));

    function fitDistance() {
      const largestRadius = currentObjects.reduce(
        (largest, object) =>
          Math.max(largest, 1 + object.altitude / EARTH_RADIUS_KM),
        1,
      );
      const verticalHalfFov = THREE.MathUtils.degToRad(camera.fov / 2);
      const limitingHalfFov = Math.min(
        verticalHalfFov,
        Math.atan(Math.tan(verticalHalfFov) * camera.aspect),
      );
      return Math.min(
        175,
        Math.max(3.6, (largestRadius / Math.sin(limitingHalfFov)) * 1.12),
      );
    }

    function flyTo(lat: number, lon: number, overview = false) {
      if (!validPosition(lat, lon, 0)) return;
      const object = currentObjects.find(
        (item) =>
          item.id === currentSelected &&
          Math.abs(item.lat - lat) < 1 &&
          Math.abs(item.lon - lon) < 1,
      );
      const distance = overview
        ? fitDistance()
        : object
          ? Math.min(
              175,
              Math.max(
                3.6,
                1 + Math.max(0, object.altitude) / EARTH_RADIUS_KM + 2.1,
              ),
            )
          : Math.max(3.6, camera.position.length());
      const from = camera.position.clone().normalize();
      const to = orbitalPosition(lat, lon).normalize();
      if (reduceMotion) {
        camera.position.copy(to.multiplyScalar(distance));
        controls.update();
        return;
      }
      flight = {
        from,
        rotation: new THREE.Quaternion().setFromUnitVectors(from, to),
        fromDistance: camera.position.length(),
        distance,
        started: performance.now(),
      };
    }

    runtime.current = {
      sync(nextObjects, nextSelectedId, orbitsVisible) {
        const changedSelection = nextSelectedId !== currentSelected;
        currentObjects = nextObjects.filter((object) =>
          validPosition(object.lat, object.lon, object.altitude),
        );
        setHovered((previous) => {
          if (!previous) return null;
          const latest = currentObjects.find(
            (object) => object.id === previous.object.id,
          );
          return latest ? { ...previous, object: latest } : null;
        });
        currentSelected = nextSelectedId;
        selectedSprite = null;
        const activeIds = new Set(currentObjects.map(object => object.id));
        for (const [id, entry] of spriteById) {
          if (activeIds.has(id)) continue;
          objectGroup.remove(entry.sprite);
          entry.sprite.material.dispose();
          spriteById.delete(id);
        }
        for (const object of currentObjects) {
          const isSelected = object.id === currentSelected;
          const color = /^#[\da-f]{6}$/i.test(object.color ?? "")
            ? object.color!
            : DEFAULT_COLOR[object.kind];
          const key = `${object.kind}:${color}:${isSelected}`;
          if (!markerTextures.has(key))
            markerTextures.set(
              key,
              markerTexture(object.kind, color, isSelected),
            );
          let entry = spriteById.get(object.id);
          if (!entry) {
            const material = new THREE.SpriteMaterial({
              map: markerTextures.get(key)!,
              color: '#ffffff', transparent: true,
              depthTest: true, depthWrite: false, sizeAttenuation: false,
            });
            entry = { sprite: new THREE.Sprite(material), appearance: key };
            spriteById.set(object.id, entry);
            objectGroup.add(entry.sprite);
          } else if (entry.appearance !== key) {
            // The sprite and material survive selection/color changes; only its cached map changes.
            entry.sprite.material.map = markerTextures.get(key)!;
            entry.sprite.material.needsUpdate = true;
            entry.appearance = key;
          }
          const sprite = entry.sprite;
          sprite.position.copy(
            orbitalPosition(object.lat, object.lon, object.altitude),
          );
          sprite.scale.setScalar(
            isSelected ? 0.027 : object.kind === "satellite" ? 0.022 : 0.017,
          );
          sprite.userData.object = object;
          if (isSelected) selectedSprite = sprite;
        }
        sprites = Array.from(spriteById.values(), entry => entry.sprite);
        const shownOrbitIds = new Set<string>();
        if (orbitsVisible) {
          const eligible = currentObjects.filter(
            (object) =>
              object.kind === "satellite" &&
              object.orbit &&
              object.orbit.length > 1,
          );
          const selectedOrbit = eligible.find(
            (object) => object.id === currentSelected,
          );
          const shown = selectedOrbit
            ? [
                selectedOrbit,
                ...eligible
                  .filter((object) => object !== selectedOrbit)
                  .slice(0, 7),
              ]
            : eligible.slice(0, 8);
          for (const object of shown) {
            let entry = orbitById.get(object.id);
            if (!entry || entry.coordinates !== object.orbit) {
              const points = object.orbit!.filter(point => validPosition(point.lat, point.lon, point.altitude)).map(point => orbitalPosition(point.lat, point.lon, point.altitude));
              if (points.length < 2) continue;
              const geometry = new THREE.BufferGeometry().setFromPoints(points);
              if (entry) {
                entry.line.geometry.dispose();
                entry.line.geometry = geometry;
                entry.coordinates = object.orbit!;
              } else {
                const material = new THREE.LineBasicMaterial({ transparent: true, depthWrite: false });
                entry = { line: new THREE.Line(geometry, material), coordinates: object.orbit! };
                orbitById.set(object.id, entry);
                orbitGroup.add(entry.line);
              }
            }
            entry.line.material.color.set(object.id === currentSelected ? '#c5fff1' : '#4ab5b4');
            entry.line.material.opacity = object.id === currentSelected ? 0.8 : 0.25;
            shownOrbitIds.add(object.id);
          }
        }
        for (const [id, entry] of orbitById) {
          if (shownOrbitIds.has(id)) continue;
          orbitGroup.remove(entry.line);
          entry.line.geometry.dispose();
          entry.line.material.dispose();
          orbitById.delete(id);
        }
        if (changedSelection) {
          const chosen = currentObjects.find(
            (object) => object.id === currentSelected,
          );
          if (chosen) flyTo(chosen.lat, chosen.lon);
        } else if (
          !currentSelected &&
          !userAdjustedView &&
          currentObjects.length &&
          (needsInitialFit ||
            currentObjects.some(
              (object) =>
                1 + object.altitude / EARTH_RADIUS_KM > framedRadius + 0.05,
            ))
        ) {
          flight = null;
          camera.position.setLength(fitDistance());
          controls.update();
          framedRadius = currentObjects.reduce(
            (radius, object) =>
              Math.max(radius, 1 + object.altitude / EARTH_RADIUS_KM),
            1,
          );
          needsInitialFit = false;
        }
      },
      focus: flyTo,
      zoom(factor) {
        flight = null;
        userAdjustedView = true;
        camera.position.setLength(
          THREE.MathUtils.clamp(
            camera.position.length() * factor,
            controls.minDistance,
            controls.maxDistance,
          ),
        );
        controls.update();
      },
      reset() {
        const next = callbacks.current.focus;
        flyTo(next.lat, next.lon, true);
      },
    };

    function resize() {
      const width = Math.max(1, host!.clientWidth);
      const height = Math.max(1, host!.clientHeight);
      camera.aspect = width / height;
      camera.updateProjectionMatrix();
      renderer.setSize(width, height, false);
    }
    const observer = new ResizeObserver(resize);
    observer.observe(host);
    resize();
    const raycaster = new THREE.Raycaster();
    const pointer = new THREE.Vector2();
    const pickingSphere = new THREE.Sphere(new THREE.Vector3(), 1);
    const pickingCenterRay = new THREE.Ray();
    const pickingDirection = new THREE.Vector3();
    const pickingEarthHit = new THREE.Vector3();
    let pointerStart: { x: number; y: number } | null = null;
    function pick(event: PointerEvent) {
      const rect = canvas.getBoundingClientRect();
      pointer.set(
        ((event.clientX - rect.left) / rect.width) * 2 - 1,
        (-(event.clientY - rect.top) / rect.height) * 2 + 1,
      );
      raycaster.setFromCamera(pointer, camera);
      // Include Earth in the hit test so objects on the far side cannot be selected through it.
      const intersections = raycaster.intersectObjects(
        [earth, ...sprites],
        false,
      );
      for (const intersection of intersections) {
        if (intersection.object === earth) return undefined;
        const sprite = intersection.object;
        // Enlarged icons can extend beyond Earth's limb; their actual center must also be visible.
        pickingDirection.copy(sprite.position).sub(camera.position).normalize();
        pickingCenterRay.set(camera.position, pickingDirection);
        const earthHit = pickingCenterRay.intersectSphere(pickingSphere, pickingEarthHit);
        if (earthHit && camera.position.distanceTo(earthHit) + 0.00001 < camera.position.distanceTo(sprite.position)) continue;
        return sprite.userData.object as OrbitalObject | undefined;
      }
      return undefined;
    }
    function pointerDown(event: PointerEvent) {
      pointerStart = { x: event.clientX, y: event.clientY };
    }
    function pointerUp(event: PointerEvent) {
      if (
        pointerStart &&
        Math.hypot(
          event.clientX - pointerStart.x,
          event.clientY - pointerStart.y,
        ) < 6
      ) {
        const object = pick(event);
        if (object) callbacks.current.onSelect(object);
      }
      pointerStart = null;
    }
    function pointerMove(event: PointerEvent) {
      if (event.buttons || event.pointerType === "touch") {
        setHovered(null);
        return;
      }
      const object = pick(event);
      canvas.style.cursor = object ? "pointer" : "grab";
      if (!object) {
        setHovered((previous) => (previous ? null : previous));
        return;
      }
      const rect = canvas.getBoundingClientRect();
      setHovered({
        object,
        x: Math.min(
          rect.width - 210,
          Math.max(12, event.clientX - rect.left + 15),
        ),
        y: Math.max(12, event.clientY - rect.top - 68),
      });
    }
    function pointerLeave() {
      setHovered(null);
      pointerStart = null;
    }
    function interactionStart() {
      flight = null;
      userAdjustedView = true;
      setHovered(null);
    }
    function keyboard(event: KeyboardEvent) {
      if (event.altKey || event.ctrlKey || event.metaKey) return;
      if (event.key === "+" || event.key === "=") runtime.current?.zoom(0.85);
      else if (event.key === "-" || event.key === "_")
        runtime.current?.zoom(1.15);
      else if (event.key.toLowerCase() === "r") runtime.current?.reset();
      else if (event.key.startsWith("Arrow")) {
        flight = null;
        const spherical = new THREE.Spherical().setFromVector3(camera.position);
        if (event.key === "ArrowLeft") spherical.theta -= 0.09;
        else if (event.key === "ArrowRight") spherical.theta += 0.09;
        else if (event.key === "ArrowUp") spherical.phi -= 0.09;
        else if (event.key === "ArrowDown") spherical.phi += 0.09;
        spherical.makeSafe();
        camera.position.setFromSpherical(spherical);
        controls.update();
      } else return;
      event.preventDefault();
      event.stopPropagation();
    }
    function contextLost(event: Event) {
      event.preventDefault();
      contextUnavailable = true;
      cancelAnimationFrame(frame);
      abort.abort();
      setError(
        "O contexto gráfico foi interrompido. Reabra esta visualização para carregar o globo novamente.",
      );
    }
    canvas.addEventListener("pointerdown", pointerDown);
    canvas.addEventListener("pointerup", pointerUp);
    canvas.addEventListener("pointermove", pointerMove);
    canvas.addEventListener("pointerleave", pointerLeave);
    canvas.addEventListener("keydown", keyboard);
    canvas.addEventListener("webglcontextlost", contextLost);
    controls.addEventListener("start", interactionStart);

    const projected = new THREE.Vector3();
    const eyeRay = new THREE.Ray();
    const earthSphere = new THREE.Sphere(new THREE.Vector3(), 1);
    const intersection = new THREE.Vector3();
    function animate(time: number) {
      if (!alive || contextUnavailable) return;
      frame = requestAnimationFrame(animate);
      if (document.hidden) return;
      if (flight) {
        const progress = Math.min(1, (time - flight.started) / 1000);
        const eased = progress * progress * (3 - 2 * progress);
        const rotation = new THREE.Quaternion().slerpQuaternions(
          new THREE.Quaternion(),
          flight.rotation,
          eased,
        );
        camera.position
          .copy(flight.from)
          .applyQuaternion(rotation)
          .multiplyScalar(
            THREE.MathUtils.lerp(flight.fromDistance, flight.distance, eased),
          );
        if (progress >= 1) flight = null;
      }
      controls.update();
      sunlight.position
        .copy(camera.position)
        .add(new THREE.Vector3(-1.7, 2.2, 0));
      renderer.render(scene, camera);
      const label = labelRef.current;
      if (label && selectedSprite) {
        const position = selectedSprite.position;
        eyeRay.set(
          camera.position,
          position.clone().sub(camera.position).normalize(),
        );
        const earthHit = eyeRay.intersectSphere(earthSphere, intersection);
        const obscured = Boolean(
          earthHit &&
          camera.position.distanceTo(earthHit) + 0.004 <
            camera.position.distanceTo(position),
        );
        projected.copy(position).project(camera);
        label.hidden =
          obscured ||
          projected.z > 1 ||
          projected.z < -1 ||
          Math.abs(projected.x) > 1 ||
          Math.abs(projected.y) > 1;
        label.style.left = `${(projected.x * 0.5 + 0.5) * host!.clientWidth}px`;
        label.style.top = `${(-projected.y * 0.5 + 0.5) * host!.clientHeight}px`;
      } else if (label) label.hidden = true;
    }
    frame = requestAnimationFrame(animate);

    return () => {
      alive = false;
      abort.abort();
      window.clearTimeout(textureTimeout);
      cancelAnimationFrame(frame);
      observer.disconnect();
      controls.removeEventListener("start", interactionStart);
      controls.dispose();
      canvas.removeEventListener("pointerdown", pointerDown);
      canvas.removeEventListener("pointerup", pointerUp);
      canvas.removeEventListener("pointermove", pointerMove);
      canvas.removeEventListener("pointerleave", pointerLeave);
      canvas.removeEventListener("keydown", keyboard);
      canvas.removeEventListener("webglcontextlost", contextLost);
      // Marker textures are shared across sprites and remain cached until this renderer unmounts.
      spriteById.forEach(({ sprite }) => { sprite.material.map = null; });
      disposeGroup(scene);
      markerTextures.forEach(texture => texture?.dispose());
      markerTextures.clear();
      spriteById.clear();
      orbitById.clear();
      bitmap?.close();
      renderer.dispose();
      renderer.forceContextLoss();
      canvas.remove();
      runtime.current = null;
    };
  }, []);

  useEffect(() => {
    runtime.current?.sync(objects, selectedId, showOrbits);
  }, [objects, selectedId, showOrbits]);
  useEffect(() => {
    runtime.current?.focus(focus.lat, focus.lon);
  }, [focus.lat, focus.lon, focus.nonce]);

  return (
    <div className="orbital-globe">
      <div ref={hostRef} className="orbital-globe-renderer" />
      <div className="orbital-globe-vignette" aria-hidden="true" />
      <div className="orbital-globe-caption">
        <span className="orbital-globe-caption-dot" />
        <div>
          <strong>PERSPECTIVA ORBITAL</strong>
          <span>Terra 3D · altitudes em escala real</span>
        </div>
      </div>
      {!error && (
        <div className="orbital-globe-controls" aria-label="Controles do globo">
          <button
            type="button"
            title="Aproximar globo"
            aria-label="Aproximar globo"
            onClick={() => runtime.current?.zoom(0.8)}
          >
            <Plus size={17} />
          </button>
          <button
            type="button"
            title="Afastar globo"
            aria-label="Afastar globo"
            onClick={() => runtime.current?.zoom(1.25)}
          >
            <Minus size={17} />
          </button>
          <span />
          <button
            type="button"
            title="Recentralizar no local selecionado"
            aria-label="Recentralizar no local selecionado"
            onClick={() => runtime.current?.focus(focus.lat, focus.lon)}
          >
            <Crosshair size={17} />
          </button>
          <button
            type="button"
            title="Restaurar perspectiva"
            aria-label="Restaurar perspectiva"
            onClick={() => {
              runtime.current?.reset();
            }}
          >
            <RotateCcw size={16} />
          </button>
        </div>
      )}
      <div className="orbital-globe-instructions">
        Arraste para girar <i /> Role para ampliar
      </div>
      <div className="orbital-globe-legend">
        <span>
          <b className="orbital-globe-dot orbital-globe-dot--satellite" />
          {satelliteCount.toLocaleString("pt-BR")} satélites
        </span>
        <span>
          <b className="orbital-globe-dot orbital-globe-dot--aircraft" />
          {aircraftCount.toLocaleString("pt-BR")} aeronaves
        </span>
      </div>
      <div className="orbital-globe-provenance">
        <span>Marcadores ampliados · iluminação ilustrativa</span>
        {textureState === "ready" ? (
          <a
            href="https://svs.gsfc.nasa.gov/2915/"
            target="_blank"
            rel="noreferrer"
          >
            NASA/Goddard SVS · Blue Marble
          </a>
        ) : textureState === "loading" ? (
          <span className="orbital-globe-loading">
            <LoaderCircle size={11} />
            Carregando mosaico NASA…
          </span>
        ) : (
          <span>Textura indisponível · globo esquemático</span>
        )}
      </div>
      {selected && (
        <div
          ref={labelRef}
          className={`orbital-globe-selection ${selected.kind}`}
          hidden
        >
          <span>{KIND_LABEL[selected.kind]}</span>
          <strong>{selected.name}</strong>
          <small>{displayAltitude(selected.altitude)} km de altitude</small>
        </div>
      )}
      {hovered && !error && (
        <div
          className="orbital-globe-tooltip"
          style={{ left: hovered.x, top: hovered.y }}
        >
          <span>{KIND_LABEL[hovered.object.kind]}</span>
          <strong>{hovered.object.name}</strong>
          <small>
            {displayAltitude(hovered.object.altitude)} km · clique para
            inspecionar
          </small>
        </div>
      )}
      {error && (
        <div className="orbital-globe-error" role="status">
          <Globe2 size={38} />
          <strong>Visualização 3D indisponível</strong>
          <p>{error}</p>
        </div>
      )}
    </div>
  );
}

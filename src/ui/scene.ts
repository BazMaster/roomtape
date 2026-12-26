import {
    BufferGeometry,
    CanvasTexture,
    Color,
    DirectionalLight,
    EdgesGeometry,
    Float32BufferAttribute,
    Group,
    HemisphereLight,
    Line,
    LineBasicMaterial,
    LineLoop,
    LineSegments,
    Mesh,
    MeshLambertMaterial,
    PerspectiveCamera,
    Raycaster,
    Scene,
    Spherical,
    Sprite,
    SpriteMaterial,
    SRGBColorSpace,
    Vector2,
    Vector3,
    WebGLRenderer,
} from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { centre } from '../core/geometry';
import type { Part, Vertex } from '../core/mesh';
import type { Outline } from '../core/outline';

/**
 * The 3D view. This file is loaded only when somebody opens it, because Three.js
 * is larger than the rest of the app.
 *
 * Near walls are hidden: a wall is shown, with everything on it, only while the camera
 * is on its inner side. Otherwise you would see the room from behind its walls.
 */

export interface Picked {
    wall: string;
    object: string | null;
}

/** One wall with everything on it, and the line that says which side is inside. */
interface WallGroup {
    group: Group;
    start: Vector3;
    /** Points into the room. */
    inside: Vector3;
}

export interface SceneContent {
    parts: Part[];
    outline: Outline;
    height: number;
    selected: Picked | null;
}

/** Metres are friendlier than millimetres for the camera. Y is up in Three.js. */
const toWorld = ([x, y, z]: Vertex): Vector3 => new Vector3(x / 1000, z / 1000, -y / 1000);

/** Colours come from the page, so the 3D view follows the light and dark theme. */
function themeColour(name: string): Color {
    return new Color(getComputedStyle(document.documentElement).getPropertyValue(name).trim());
}

function geometryOf(part: Part): BufferGeometry {
    const positions: number[] = [];
    for (const face of part.faces) {
        // Faces are convex, so a fan from the first corner cuts them into triangles.
        for (let i = 1; i + 1 < face.length; i += 1) {
            for (const index of [face[0]!, face[i]!, face[i + 1]!]) {
                positions.push(...toWorld(part.vertices[index]!).toArray());
            }
        }
    }
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new Float32BufferAttribute(positions, 3));
    geometry.computeVertexNormals();
    return geometry;
}

function letterSprite(letter: string, colour: Color): Sprite {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 64;
    const context = canvas.getContext('2d')!;
    context.fillStyle = `#${colour.getHexString()}`;
    context.font = '600 44px system-ui, sans-serif';
    context.textAlign = 'center';
    context.textBaseline = 'middle';
    context.fillText(letter, 32, 34);
    const texture = new CanvasTexture(canvas);
    texture.colorSpace = SRGBColorSpace;
    const sprite = new Sprite(new SpriteMaterial({ map: texture, transparent: true }));
    sprite.scale.setScalar(0.32);
    return sprite;
}

export class RoomScene {
    private readonly renderer: WebGLRenderer;
    private readonly scene = new Scene();
    private readonly camera = new PerspectiveCamera(42, 1, 0.05, 200);
    private readonly controls: OrbitControls;
    private walls = new Map<string, WallGroup>();
    private frame = 0;
    private placed = false;

    constructor(
        canvas: HTMLCanvasElement,
        private readonly onPick: (picked: Picked | null) => void,
    ) {
        this.renderer = new WebGLRenderer({ canvas, antialias: true, alpha: true });
        this.controls = new OrbitControls(this.camera, canvas);
        // Do not go under the floor.
        this.controls.maxPolarAngle = Math.PI / 2 - 0.03;
        this.controls.minDistance = 0.8;
        this.controls.maxDistance = 80;
        this.controls.addEventListener('change', this.requestDraw);
        canvas.addEventListener('pointerdown', this.rememberPress);
        canvas.addEventListener('click', this.pick);
    }

    show({ parts, outline, height, selected }: SceneContent): void {
        this.clear();
        const ink = themeColour('--ink');
        const light = new HemisphereLight(0xffffff, 0xb9c4c1, 2.6);
        const sun = new DirectionalLight(0xffffff, 1.1);
        sun.position.set(4, 9, 6);
        this.scene.add(light, sun);
        this.addWalls(parts, outline, height, ink);
        const floor = new BufferGeometry().setFromPoints(outline.corners.map((p) => toWorld([p.x, p.y, 0])));
        this.scene.add(new LineLoop(floor, new LineBasicMaterial({ color: ink })));

        for (const part of parts) {
            const isSelected =
                part.wall !== null && part.wall === selected?.wall && (selected.object ?? null) === part.object;
            const material = new MeshLambertMaterial({ color: this.colourOf(part, isSelected) });
            if (part.kind === 'window' || part.kind === 'door') {
                material.transparent = true;
                material.opacity = isSelected ? 0.75 : part.kind === 'window' ? 0.35 : 0.6;
                material.depthWrite = false;
            }
            const mesh = new Mesh(geometryOf(part), material);
            mesh.userData = { wall: part.wall, object: part.object };
            const place = part.wall === null ? this.scene : this.walls.get(part.wall)!.group;
            place.add(mesh);
            if (part.object) {
                const edges = new EdgesGeometry(mesh.geometry);
                place.add(new LineSegments(edges, new LineBasicMaterial({ color: ink })));
            }
        }
        const middle = centre(outline.corners);
        this.controls.target.copy(toWorld([middle.x, middle.y, height * 0.35]));
        if (!this.placed) this.placeCamera(outline, height);
        this.requestDraw();
    }

    resize(width: number, height: number): void {
        if (width === 0 || height === 0) return;
        this.renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
        this.renderer.setSize(width, height, false);
        this.camera.aspect = width / height;
        this.camera.updateProjectionMatrix();
        this.requestDraw();
    }

    /** For the buttons: the same movement as with a mouse or finger, in steps. Angles in radians. */
    turn(sideways: number, up: number, closer = 1): void {
        const offset = this.camera.position.clone().sub(this.controls.target);
        const place = new Spherical().setFromVector3(offset);
        place.theta += sideways;
        place.phi = Math.min(Math.max(place.phi - up, 0.05), this.controls.maxPolarAngle);
        place.radius = Math.min(Math.max(place.radius * closer, 0.8), 80);
        this.camera.position.copy(this.controls.target).add(new Vector3().setFromSpherical(place));
        this.controls.update();
        this.requestDraw();
    }

    destroy(): void {
        cancelAnimationFrame(this.frame);
        this.controls.dispose();
        this.clear();
        this.renderer.dispose();
    }

    private colourOf(part: Part, selected: boolean): Color {
        if (selected) return themeColour('--tape');
        if (part.kind === 'floor') return themeColour('--line');
        if (part.kind === 'wall') return themeColour('--wall');
        if (part.kind === 'window') return themeColour('--derived');
        if (part.kind === 'door' || part.kind === 'pipebox' || part.kind === 'custom') return themeColour('--line-strong');
        return themeColour('--ink');
    }

    /** A group for every wall with its thin outline and its letter. */
    private addWalls(parts: Part[], outline: Outline, height: number, ink: Color): void {
        const ids = parts.filter((part) => part.kind === 'wall').map((part) => part.wall!);
        ids.forEach((id, i) => {
            const a = outline.corners[i]!;
            const b = outline.corners[(i + 1) % outline.corners.length]!;
            const length = Math.max(outline.lengths[i]!, 1);
            // The room is clockwise, so the inside is on the right-hand side.
            const inside = { x: (b.y - a.y) / length, y: -(b.x - a.x) / length };
            const frame = [
                toWorld([a.x, a.y, 0]),
                toWorld([b.x, b.y, 0]),
                toWorld([b.x, b.y, height]),
                toWorld([a.x, a.y, height]),
            ];
            const lines = new BufferGeometry().setFromPoints(
                frame.flatMap((point, k) => [point, frame[(k + 1) % 4]!]),
            );
            const letter = letterSprite(String.fromCharCode(65 + i), ink);
            letter.position.copy(
                toWorld([(a.x + b.x) / 2 - inside.x * 120, (a.y + b.y) / 2 - inside.y * 120, height + 180]),
            );
            const group = new Group();
            group.add(new LineSegments(lines, new LineBasicMaterial({ color: ink })), letter);
            this.scene.add(group);
            this.walls.set(id, { group, start: frame[0]!, inside: toWorld([inside.x, inside.y, 0]) });
        });
    }

    private hideNearWalls(): void {
        for (const { group, start, inside } of this.walls.values()) {
            group.visible = this.camera.position.clone().sub(start).dot(inside) > 0;
        }
    }

    private placeCamera(outline: Outline, height: number): void {
        const middle = centre(outline.corners);
        const reach = Math.max(...outline.corners.map((p) => Math.hypot(p.x - middle.x, p.y - middle.y)), height);
        // A narrow window sees less from side to side, so step back further.
        const distance = ((reach / 1000) * 3.1) / Math.min(1, this.camera.aspect);
        const direction = new Vector3(0.5, 0.95, 1).normalize();
        this.camera.position.copy(this.controls.target).addScaledVector(direction, distance);
        this.controls.update();
        this.placed = true;
    }

    private clear(): void {
        this.scene.traverse((item) => {
            if (item instanceof Mesh || item instanceof Line) {
                item.geometry.dispose();
                item.material.dispose();
            } else if (item instanceof Sprite) {
                item.material.map?.dispose();
                item.material.dispose();
            }
        });
        this.scene.clear();
        this.walls.clear();
    }

    /** Draws only when something has changed. A phone battery does not like 60 pictures a second. */
    private readonly requestDraw = (): void => {
        cancelAnimationFrame(this.frame);
        this.frame = requestAnimationFrame(() => {
            this.hideNearWalls();
            this.renderer.render(this.scene, this.camera);
        });
    };

    private press = { x: 0, y: 0 };

    private readonly rememberPress = (event: PointerEvent): void => {
        this.press = { x: event.clientX, y: event.clientY };
    };

    private readonly pick = (event: MouseEvent): void => {
        // The end of turning the room is not a click on a wall.
        if (Math.hypot(event.clientX - this.press.x, event.clientY - this.press.y) > 6) return;
        const canvas = this.renderer.domElement;
        const place = new Vector2(
            (event.offsetX / canvas.clientWidth) * 2 - 1,
            1 - (event.offsetY / canvas.clientHeight) * 2,
        );
        const ray = new Raycaster();
        ray.setFromCamera(place, this.camera);
        const shown = [...this.walls.values()].filter(({ group }) => group.visible);
        const meshes = shown.flatMap(({ group }) => group.children.filter((item) => item instanceof Mesh));
        const [hit] = ray.intersectObjects(meshes, false);
        this.onPick(hit ? (hit.object.userData as Picked) : null);
    };
}

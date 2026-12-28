// ============================================================
// ElementCodec — Único lugar que traduce un elemento del diseño
// entre datos y 3D: persona, volumen o carpeta.
//
// REGLA: si agregas una propiedad que deba guardarse, va en
// serializeElement() Y en applyElement(). Crear y actualizar pasan
// por el mismo applyElement(), así que no hay más sitios que tocar.
// ============================================================

import * as THREE from 'three';
import { scene } from '../engine/SceneManager.js';
import { Registry } from '../core/Registry.js';
import { PersonasEngine } from '../engine/PersonasEngine.js';
import { createStruct } from './StructureBuilder.js';

const DEFAULT_PERSONA_HEIGHT = 1.70;

// ---- 3D → datos -------------------------------------------------

/**
 * @param {THREE.Object3D} m
 * @returns {Object} datos planos, listos para JSON
 */
export function serializeElement(m) {
    const ud = m.userData;
    const base = { id: ud.id, g: ud.group, name: ud.name, vis: ud.layerVisible !== false, lock: !!ud.locked };

    if (ud.isFolder) return { ...base, isFolder: true, col: ud.color };

    const wire = Registry.findWireById(ud.id);
    const placed = {
        ...base,
        p: m.position.toArray(),
        rot: [m.rotation.x, m.rotation.y, m.rotation.z],
        wire: wire ? wire.userData.baseColor.getHex() : 0xffffff
    };

    if (ud.isPersona) {
        // Mientras cae al entrar en escena, se guarda dónde va a quedar: en el piso.
        if (!ud.spawnComplete && !ud.hasBeenMoved) placed.p[1] = floorY(m);
        return {
            ...placed,
            isP: true,
            pT: ud.personaType,
            h: ud.height,
            cSkin: !!ud.useCustomSkin,
            cColor: ud.customSkinColor || null,
            act: ud.currentAction ? { k: ud.currentActionKind, f: ud.currentAction } : null
        };
    }

    return {
        ...placed,
        edit: ud.editable,
        type: ud.geoType,
        geo: { ...ud.geoParams },
        mat: {
            c: m.material.color.getHex(),
            o: m.material.opacity,
            r: m.material.roughness || 0,
            met: m.material.metalness || 0,
            pre: ud.materialPreset || 'custom'
        }
    };
}

function floorY(m) {
    const container = Registry.getContainer();
    return container && m.parent === container ? -container.userData.containerHeight / 2 : 0;
}

// ---- datos → 3D -------------------------------------------------

/**
 * Comprueba los datos antes de tocar la escena, para que un elemento
 * dañado no quede a medio crear.
 * @throws {Error} si no se puede representar
 */
export function assertReadable(d) {
    const numbers = (list, n) => Array.isArray(list) && list.length >= n && list.slice(0, n).every(Number.isFinite);
    if (!d || !d.id) throw new Error('Elemento sin identificador');
    if (d.isFolder) return;
    if (!numbers(d.p, 3)) throw new Error(`Posición no válida en ${d.id}`);
    if (d.rot && !numbers(d.rot, 3)) throw new Error(`Rotación no válida en ${d.id}`);
    if (d.isP) return;
    if (!d.mat || !Number.isFinite(d.mat.c)) throw new Error(`Material no válido en ${d.id}`);
    const needs = { box: ['w', 'h', 'd'], cylinder: ['r', 'h'], cone: ['r', 'h'], sphere: ['r'] }[d.type];
    if (!needs) throw new Error(`Tipo de volumen desconocido en ${d.id}: ${d.type}`);
    if (!d.geo || !needs.every(k => Number.isFinite(d.geo[k]))) throw new Error(`Medidas no válidas en ${d.id}`);
}

/**
 * Crea el objeto 3D y lo registra. Deja los valores a applyElement().
 * @returns {Promise<THREE.Object3D>}
 */
export async function createElement(d) {
    if (d.isFolder) {
        const folder = new THREE.Object3D();
        folder.userData = { id: d.id, isFolder: true };
        Registry.addStructure(folder);
        return folder;
    }

    if (d.isP) {
        const persona = await PersonasEngine.createPersona(d.pT, d.name);
        persona.userData.id = d.id;
        persona.userData.spawnComplete = true; // Restaurada: ya no cae al entrar

        const wire = new THREE.LineSegments(
            new THREE.EdgesGeometry(new THREE.BoxGeometry(0.5, 1.7, 0.5)),
            new THREE.LineBasicMaterial({ color: d.wire ?? 0xffffff })
        );
        wire.userData = { id: d.id, baseColor: new THREE.Color(d.wire ?? 0xffffff), isPersonaWire: true };
        wire.visible = false;

        Registry.addStructure(persona);
        Registry.addWire(wire);
        return persona;
    }

    return createStruct(
        createGeoFromParams(d.type, d.geo),
        new THREE.MeshStandardMaterial(),
        '#ffffff', d.id, d.g, 0, 0, 0, 0, d.type, { ...d.geo }, true
    );
}

/**
 * Lleva un elemento (nuevo o existente) exactamente al estado guardado.
 */
export function applyElement(m, d) {
    const ud = m.userData;
    ud.group = d.g;
    ud.name = d.name;
    ud.layerVisible = d.vis !== false;
    ud.locked = !!d.lock;

    if (d.isFolder) {
        ud.color = d.col;
        return;
    }

    const wire = Registry.findWireById(d.id);
    const parent = Registry.getContainer() || scene;
    if (m.parent !== parent) parent.add(m);
    if (wire && wire.parent !== parent) parent.add(wire);

    if (d.isP) applyPersona(m, d);
    else applyVolume(m, d, wire);

    m.position.fromArray(d.p);
    if (d.rot) m.rotation.set(d.rot[0], d.rot[1], d.rot[2]);
    else m.rotation.set(0, 0, d.rz || 0); // Formato antiguo

    if (wire) {
        wire.position.copy(m.position);
        wire.rotation.copy(m.rotation);
        wire.userData.group = d.g;
        wire.userData.layerVisible = ud.layerVisible;
        wire.userData.baseColor.setHex(d.wire ?? 0xffffff);
    }
}

function applyPersona(m, d) {
    const ud = m.userData;
    PersonasEngine.cancelSpawn(m);

    const height = d.h || DEFAULT_PERSONA_HEIGHT;
    if (ud.height !== height) {
        m.rotation.set(0, 0, 0); // La estatura se mide de pie
        PersonasEngine.updateAllometry(m, height);
        forgetBounds(m);
    }

    ud.useCustomSkin = !!d.cSkin;
    ud.customSkinColor = d.cColor || null;
    PersonasEngine.updatePersonaMaterial(m);

    const kind = d.act?.k || null;
    const file = d.act?.f || null;
    if ((ud.currentAction || null) !== file || (ud.currentActionKind || null) !== kind) {
        PersonasEngine.setAction(m, kind, file); // Carga en segundo plano
    }
}

function applyVolume(m, d, wire) {
    const ud = m.userData;
    ud.editable = d.edit !== false;
    ud.materialPreset = d.mat.pre || 'custom';

    m.material.color.setHex(d.mat.c);
    m.material.opacity = d.mat.o ?? 1;
    m.material.transparent = m.material.opacity < 1;
    m.material.roughness = d.mat.r ?? 0;
    m.material.metalness = d.mat.met ?? 0;

    if (ud.geoType !== d.type || JSON.stringify(ud.geoParams) !== JSON.stringify(d.geo)) {
        ud.geoType = d.type;
        ud.geoParams = { ...d.geo };
        m.geometry.dispose();
        m.geometry = createGeoFromParams(d.type, d.geo);
        if (wire) {
            wire.geometry.dispose();
            wire.geometry = new THREE.EdgesGeometry(m.geometry);
        }
        forgetBounds(m);
    }
}

/** Los límites se cachean en userData; hay que olvidarlos si cambia el tamaño. */
function forgetBounds(m) {
    delete m.userData._localCenter;
    delete m.userData._localSize;
}

/**
 * Quita un elemento y su wire de la escena, del registro y de la memoria.
 */
export function removeElement(m) {
    const { id, isPersona } = m.userData;
    if (isPersona) PersonasEngine.removePersona(m);

    [m, Registry.findWireById(id)].forEach(obj => {
        if (!obj) return;
        obj.removeFromParent();
        if (obj.geometry) obj.geometry.dispose();
        if (obj.material) [].concat(obj.material).forEach(mat => mat.dispose());
    });
    Registry.removeById(id);
}

/**
 * @param {'box'|'cylinder'|'cone'|'sphere'} type
 * @param {Object} geo
 */
export function createGeoFromParams(type, geo) {
    if (type === 'cylinder') return new THREE.CylinderGeometry(geo.r, geo.r, geo.h, 16);
    if (type === 'cone') return new THREE.ConeGeometry(geo.r, geo.h, 16);
    if (type === 'sphere') return new THREE.SphereGeometry(geo.r, 16, 16);
    return new THREE.BoxGeometry(geo.w, geo.h, geo.d);
}

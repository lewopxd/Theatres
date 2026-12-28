// ============================================================
// CatalogController — Maneja la vista del catálogo, selección de 
// teatro, reconstrucción del 3D y motor de verificación.
// ============================================================
import * as THREE from 'three';
import { THEATRES_CATALOG, DEFAULT_CONTAINER } from '../data/catalogs/theatres.catalog.js';
import { State } from '../core/State.js';
import { EventBus } from '../core/EventBus.js';
import { rebuildActiveTheatre } from '../theatre/TheatreFactory.js';
import { runVerification } from '../engine/VerifyEngine.js';
import { ProjectManager } from '../core/ProjectManager.js';
import { History } from '../core/History.js';

/**
 * Llena el dropdown de selección de teatros
 */
export function populateTeatroSelect() {
    const select = document.getElementById('teatro-select');
    if (!select) return;
    
    // Evitar duplicados
    select.innerHTML = '<option value="ninguno">Ninguno</option>';
    
    THEATRES_CATALOG.forEach(t => {
        const opt = document.createElement('option');
        opt.value = t.id;
        opt.textContent = `${t.name} (${t.city})`;
        select.appendChild(opt);
    });

    initContainerUI(true);
}

/**
 * Maneja el cambio de teatro desde el dropdown
 */
export function onTeatroChange(theaterId) {
    ProjectManager.setActiveTheatreId(theaterId);
    rebuildActiveTheatre();
    syncTheatreUI();

    // Forzar actualización del árbol (cambia de genérico a específico o viceversa)
    if (window._switchCategory) {
        window._switchCategory('arquitectura');
    }
    History.save();
}

/**
 * Refleja en la interfaz el teatro activo del proyecto
 */
function syncTheatreUI() {
    const theatre = THEATRES_CATALOG.find(x => x.id === ProjectManager.getActiveTheatreId());

    const select = document.getElementById('teatro-select');
    if (select) select.value = theatre ? theatre.id : 'ninguno';

    const banner = document.getElementById('sync-banner');
    if (banner) banner.style.display = theatre ? 'block' : 'none';
    if (theatre) document.getElementById('sync-theater-name').textContent = theatre.name;

    const brandTitle = document.getElementById('brand-title');
    if (brandTitle) {
        brandTitle.innerHTML = theatre
            ? `SkeneCAD <span style="color:var(--text-dim); margin-left:4px;">| ${theatre.name}</span>`
            : 'SkeneCAD';
    }
}

/**
 * Refleja en los campos las medidas del contenedor del proyecto
 */
function syncContainerInputs() {
    const theatre = ProjectManager.currentProject.theatre;
    const fields = { 'c-ancho': 'width', 'c-profundidad': 'depth', 'c-alto': 'height', 'c-parrilla': 'grid' };
    Object.entries(fields).forEach(([id, key]) => {
        const input = document.getElementById(id);
        if (input) input.value = theatre[key] || DEFAULT_CONTAINER[key];
    });
}

/**
 * Sincroniza las medidas del contenedor escénico con el teatro activo
 */
export function syncContainerFromActive(shouldSync) {
    const banner = document.getElementById('sync-banner');
    
    const t = THEATRES_CATALOG.find(x => x.id === ProjectManager.getActiveTheatreId());
    if (shouldSync && t) {
        document.getElementById('c-ancho').value = t.stage.width;
        document.getElementById('c-profundidad').value = t.stage.depth;
        document.getElementById('c-alto').value = t.stage.height;
        document.getElementById('c-parrilla').value = t.stage.grid;
        applyContainer({ resetContainer: true }); // Alinearlo con el teatro
    }
    banner.style.display = 'none';
}

export function applyContainer({ resetContainer = false } = {}) {
    DEFAULT_CONTAINER.width = parseFloat(document.getElementById('c-ancho').value) || DEFAULT_CONTAINER.width;
    DEFAULT_CONTAINER.depth = parseFloat(document.getElementById('c-profundidad').value) || DEFAULT_CONTAINER.depth;
    DEFAULT_CONTAINER.height = parseFloat(document.getElementById('c-alto').value) || DEFAULT_CONTAINER.height;
    DEFAULT_CONTAINER.grid = parseFloat(document.getElementById('c-parrilla').value) || DEFAULT_CONTAINER.grid;
    
    // Sincronizar en ProjectManager
    ProjectManager.currentProject.theatre.width = DEFAULT_CONTAINER.width;
    ProjectManager.currentProject.theatre.depth = DEFAULT_CONTAINER.depth;
    ProjectManager.currentProject.theatre.height = DEFAULT_CONTAINER.height;
    ProjectManager.currentProject.theatre.grid = DEFAULT_CONTAINER.grid;
    ProjectManager.currentProject.theatre.hasContainer = true;
    
    // Actualizar UI del contenedor (sin colapsar la pestaña)
    initContainerUI(false);

    // Reconstruimos la escena: el teatro activo, si lo hay, más el contenedor.
    rebuildActiveTheatre({ resetContainer });

    // Actualizar el árbol de nodos
    if (window._switchCategory) {
        window._switchCategory(State.get('activeCategory') || 'arquitectura');
    }
    History.save();
}

/**
 * Renderiza la lista de tarjetas en la vista de Catálogo
 */
export function renderCatalog() {
    const wrap = document.getElementById('catalog-container');
    if (!wrap) return;
    wrap.innerHTML = '';
    
    THEATRES_CATALOG.forEach(theater => {
        const card = document.createElement('div');
        card.className = 'theater-card';
        card.innerHTML = `
            <div class="tc-top">
                <div>
                    <div class="tc-name">${theater.name}</div>
                    <div class="tc-city">${theater.city}</div>
                </div>
                <i class="ph ph-bank" style="color:#777; font-size: 20px;"></i>
            </div>
            <div class="tc-dims">
                <span>Boca: ${theater.stage.width}m</span><span>Prof: ${theater.stage.depth}m</span>
                <span>Alto: ${theater.stage.height}m</span><span>Parrilla: ${theater.stage.grid}m</span>
            </div>
            <div class="tc-actions">
                <button class="btn-verify" data-theater-id="${theater.id}">Verificar diseño</button>
            </div>`;
        wrap.appendChild(card);
    });
    
    // Agregar event listeners a botones Verify
    wrap.querySelectorAll('.btn-verify').forEach(btn => {
        btn.addEventListener('click', () => {
            verifyAgainst(btn.dataset.theaterId);
        });
    });
}

/**
 * Inicia el proceso de verificación contra un teatro
 */
function verifyAgainst(theaterId) {
    const theater = THEATRES_CATALOG.find(t => t.id === theaterId);
    if (!theater) return;
    
    const results = runVerification({
        ancho: theater.stage.width,
        profundidad: theater.stage.depth,
        alto: theater.stage.height,
        parrilla: theater.stage.grid
    });
    const okCount = results.filter(r => r.ok).length;

    document.getElementById('verify-theater-name').textContent = `${theater.name} · ${theater.city}`;
    
    const statusClass = okCount === results.length ? 'status-ok' : 'status-fail';
    
    document.getElementById('verify-summary').innerHTML = `
        <span class="${statusClass}" style="font-weight:600">${okCount} de ${results.length} elementos caben</span>
        <span style="color:var(--text-muted)"> · el contenedor no se modifica</span>`;

    const list = document.getElementById('verify-list');
    list.innerHTML = '';
    
    results.forEach(r => {
        const row = document.createElement('div');
        row.className = 'vitem';
        
        const iconHtml = r.ok 
            ? '<i class="ph ph-check-circle status-ok" style="font-size:16px;"></i>'
            : '<i class="ph ph-warning-circle status-fail" style="font-size:16px;"></i>';
            
        let htmlStr = `
            <div class="row">
                ${iconHtml}
                <span class="name">${r.name}</span>
            </div>
        `;
        if (!r.ok) {
            htmlStr += `<div class="detail">${r.issues.join(' · ')}</div>`;
        }
        row.innerHTML = htmlStr;
        list.appendChild(row);
    });

    // Abrir Drawer y superponer UI en canvas
    document.getElementById('verify-drawer').classList.add('open');
    
    const canvasIcon = document.getElementById('canvas-icon');
    canvasIcon.className = `ph ${okCount === results.length ? 'ph-check-circle status-ok' : 'ph-warning-circle status-fail'}`;
    canvasIcon.style.fontSize = '56px';
    canvasIcon.style.marginBottom = '10px';
    
    document.getElementById('canvas-overlay-center').style.display = 'block';
    document.getElementById('canvas-text').textContent = 'MODO VERIFICACIÓN';
    document.getElementById('canvas-subtext').textContent = `Contenedor superpuesto sobre ${theater.name}`;
    
    const modeIndicator = document.getElementById('mode-indicator');
    modeIndicator.style.display = 'flex';
    modeIndicator.innerHTML = `<i class="ph ph-magnifying-glass"></i> Verificando: ${theater.name}`;

    // Si estamos en Arquitectura, pasar a Escena temporalmente para que se vea el diseño
    if (State.get('activeCategory') === 'arquitectura' && window._switchCategory) {
        window._switchCategory('escena');
    }
}

/**
 * Cierra la vista de verificación
 */
export function closeVerify() {
    document.getElementById('verify-drawer').classList.remove('open');
    document.getElementById('canvas-overlay-center').style.display = 'none';
    document.getElementById('mode-indicator').style.display = 'none';
}

/**
 * Muestra u oculta los campos del contenedor escénico
 */
export function toggleContenedor() {
    const body = document.getElementById('contenedor-body');
    const chev = document.getElementById('contenedor-chevron');
    if (body.style.display === 'none') {
        body.style.display = 'block';
        chev.classList.remove('collapsed');
    } else {
        body.style.display = 'none';
        chev.classList.add('collapsed');
    }
}

/**
 * Alterna el panel de catálogo
 */
export function toggleCatalog() {
    const catalogoEl = document.getElementById('catalogo-panel');
    if (!catalogoEl) return;
    
    const willOpen = !catalogoEl.classList.contains('open');
    catalogoEl.classList.toggle('open');
    
    const railBtn = document.getElementById('nav-catalogo');
    if (railBtn) railBtn.classList.toggle('active', willOpen);
    
    if (willOpen) EventBus.emit('ui:closeOthers', 'catalogo');
}

/**
 * Abre el panel de catálogo explícitamente
 */
export function openCatalog() {
    const catalogoEl = document.getElementById('catalogo-panel');
    if (!catalogoEl) return;
    
    if (!catalogoEl.classList.contains('open')) {
        catalogoEl.classList.add('open');
        const railBtn = document.getElementById('nav-catalogo');
        if (railBtn) railBtn.classList.add('active');
        EventBus.emit('ui:closeOthers', 'catalogo');
    }
}

/**
 * Inicializa el panel colapsable del contenedor escénico según si existe o no
 */
export function initContainerUI(collapse = false) {
    const hasContainer = ProjectManager.currentProject.theatre.hasContainer;
    const body = document.getElementById('contenedor-body');
    const chev = document.getElementById('contenedor-chevron');
    const btn = document.getElementById('btn-apply-container');
    
    if (body && chev && btn) {
        if (hasContainer) {
            if (collapse) {
                body.style.display = 'none';
                chev.classList.add('collapsed');
            }
            btn.textContent = 'Actualizar contenedor';
        } else {
            body.style.display = 'block';
            chev.classList.remove('collapsed');
            btn.textContent = 'Crear contenedor';
        }
    }
}

// Global functions for inline HTML onclick handlers
window._onTeatroChange = onTeatroChange;
window._syncContainerFromActive = syncContainerFromActive;
window._applyContainer = () => applyContainer();
window._closeVerify = closeVerify;
window._toggleContenedor = toggleContenedor;
window._toggleCatalog = toggleCatalog;
window._openCatalog = openCatalog;
window._initContainerUI = initContainerUI;

// Al abrir el proyecto, deshacer o rehacer
EventBus.on('project:restored', ({ initial }) => {
    syncTheatreUI();
    syncContainerInputs();
    initContainerUI(initial);
});

// Listen to closeOthers
EventBus.on('ui:closeOthers', (source) => {
    if (source !== 'catalogo') {
        const catalogoEl = document.getElementById('catalogo-panel');
        if (catalogoEl) catalogoEl.classList.remove('open');
        const railBtn = document.getElementById('nav-catalogo');
        if (railBtn) railBtn.classList.remove('active');
    }
});

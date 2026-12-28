// ============================================================
// SaveNotices — Avisos sobre el guardado del proyecto
// ============================================================

import { EventBus } from '../core/EventBus.js';
import { MessageDialog } from './MessageDialog.js';

let errorShown = false;

EventBus.on('storage:error', () => {
    if (errorShown) return; // Un aviso por sesión basta
    errorShown = true;
    MessageDialog.show({
        title: 'No se pudo guardar',
        message: 'El navegador rechazó el guardado; quizá no queda espacio. Los cambios que hagas ahora podrían perderse al cerrar.',
        icon: 'error'
    });
});

/**
 * Informa de lo que no se pudo abrir al arrancar.
 * @param {{unreadable: number, backup: string|null, writable: boolean}} report
 */
export async function showRestoreReport({ unreadable, backup, writable }) {
    if (backup) {
        const download = await MessageDialog.show({
            title: 'No se pudo abrir el proyecto',
            message: writable
                ? 'Tu proyecto no se borró: guardamos una copia aparte en este navegador. Descárgala también como archivo para tenerla segura.'
                : 'Tu proyecto no se borró, pero no pudimos hacer una copia. Descárgalo ahora. En esta sesión no se guardará nada, para no sobrescribirlo.',
            icon: 'warning',
            buttons: [
                { text: 'Ahora no', value: false, type: 'secondary' },
                { text: 'Descargar copia', value: true, type: 'primary' }
            ]
        });
        if (download) downloadText(backup, `skenecad-copia-${new Date().toISOString().slice(0, 10)}.json`);
    } else if (unreadable > 0) {
        MessageDialog.show({
            title: 'Elementos sin mostrar',
            message: `${unreadable === 1 ? 'Un elemento no se pudo leer' : `${unreadable} elementos no se pudieron leer`}. El resto del diseño está completo y lo que falta sigue guardado en el proyecto.`,
            icon: 'warning'
        });
    }
}

function downloadText(text, filename) {
    const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
}

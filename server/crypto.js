// Tokens, códigos y resúmenes

const hex = buffer => [...new Uint8Array(buffer)].map(b => b.toString(16).padStart(2, '0')).join('');

export const sha256 = async text => hex(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)));

export const randomHex = (bytes = 32) => hex(crypto.getRandomValues(new Uint8Array(bytes)).buffer);

export function sameText(a, b) {
    if (a.length !== b.length) return false;
    let diff = 0;
    for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
    return diff === 0;
}

// Sin I, L, O ni U: se confunden al copiarlas a mano
const ALPHABET = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';

/** Código de recuperación: 100 bits, imposible de adivinar. Ej.: 7K4M-... (5 grupos de 4) */
export function newRecoveryCode() {
    const chars = [...crypto.getRandomValues(new Uint8Array(20))].map(b => ALPHABET[b % 32]).join('');
    return chars.match(/.{4}/g).join('-');
}

/** Acepta el código como lo escriba el usuario: minúsculas, espacios, O por 0… */
export const cleanRecoveryCode = text => String(text || '').toUpperCase()
    .replace(/O/g, '0').replace(/[IL]/g, '1').replace(/[^0-9A-Z]/g, '');

/**
 * `key` ya viene del navegador con 600 000 rondas de PBKDF2 (public/js/portal/password.js).
 * Aquí basta un resumen con sal: quien robe la base no puede entrar con él, y para
 * adivinar una contraseña tendría que repetir todas esas rondas por intento.
 */
export const PASSWORD_SCHEME = 'pbkdf2-600k-cliente+sha256';
export const hashKey = (key, salt) => sha256(`${salt}:${key}`);

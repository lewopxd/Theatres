// ============================================================
// password — Convierte la contraseña en una clave antes de enviarla
//
// La contraseña nunca sale del dispositivo. Las 600 000 rondas hacen
// lentísimo adivinarla, y se hacen aquí porque el plan gratuito del
// servidor no da para tanto cálculo.
// Cambiar estos valores deja sin acceso a las cuentas existentes.
// ============================================================

const ROUNDS = 600_000;
const encode = text => new TextEncoder().encode(text);

export async function deriveKey(email, password) {
    const material = await crypto.subtle.importKey('raw', encode(password.normalize('NFKC')), 'PBKDF2', false, ['deriveBits']);
    const bits = await crypto.subtle.deriveBits(
        { name: 'PBKDF2', hash: 'SHA-256', salt: encode(`skenecad:v1:${email.trim().toLowerCase()}`), iterations: ROUNDS },
        material, 256
    );
    return [...new Uint8Array(bits)].map(b => b.toString(16).padStart(2, '0')).join('');
}

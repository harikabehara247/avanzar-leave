/**
 * Prototype sign-in check. Everyone shares one starting password, stored here only as a
 * salted hash. This runs in the browser, so it is not real security: production must
 * check a separate password for each person on the server.
 */
const SALT = 'b7f1c04e9a2d4b6888e35d10fa27c96e';
const HASH = '6bc6666e4a36661455065dc7a7d7bdeb451d3e68e1d95e235a45438043d8eaed';
const ITERATIONS = 210_000;

const toBytes = (hex: string) => Uint8Array.from(hex.match(/../g)!, (b) => parseInt(b, 16));

export async function isStartingPassword(password: string): Promise<boolean> {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: toBytes(SALT), iterations: ITERATIONS }, key, 256);
  return [...new Uint8Array(bits)].map((b) => b.toString(16).padStart(2, '0')).join('') === HASH;
}

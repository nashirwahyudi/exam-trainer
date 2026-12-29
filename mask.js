// Scrambles the question pack so it can't be read at a glance, by people or search engines.
// This is not encryption: the key is right here, so anyone technical can undo it.
const KEY = [173, 58, 211, 94, 17, 236, 129, 72, 201, 35, 150];

// Running it twice gives the original bytes back.
export const mask = (bytes) => bytes.map((b, i) => b ^ KEY[i % KEY.length] ^ ((i * 7) & 255));

export const readPack = (buffer) => JSON.parse(new TextDecoder().decode(mask(new Uint8Array(buffer))));

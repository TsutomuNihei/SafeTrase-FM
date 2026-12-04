// Bundle the small, MIT-licensed QR encoder with the site. No external
// image service ever sees a private pairing link. Keep its license header.
import { copyFile, mkdir } from 'node:fs/promises';
const dir = new URL('../public/vendor/', import.meta.url);
await mkdir(dir, {recursive:true});
await copyFile(new URL('../node_modules/qrcode-generator/qrcode.js', import.meta.url), new URL('qrcode.js', dir));

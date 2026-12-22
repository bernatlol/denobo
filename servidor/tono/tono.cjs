// Detecta el tono de una canción con essentia.js (KeyExtractor, WASM).
// Uso: node tono.cjs <archivo.f32> [perfil]
// El archivo son muestras float32 mono a 44,1 kHz (lo prepara el servidor).
"use strict";
const fs = require("node:fs");
const path = require("node:path");

const modulos = path.resolve(__dirname, "..", "..", "app", "node_modules", "essentia.js");
const { Essentia, EssentiaWASM } = require(modulos);

const [archivo, perfil = "bgate"] = process.argv.slice(2);
const bytes = fs.readFileSync(archivo);
const muestras = new Float32Array(bytes.buffer, bytes.byteOffset, Math.floor(bytes.byteLength / 4));

const wasm = EssentiaWASM.EssentiaWASM || EssentiaWASM;
const essentia = new Essentia(wasm);
const vector = essentia.arrayToVector(muestras);
const r = essentia.KeyExtractor(vector, true, 4096, 4096, 12, 3500, 60, 25, 0.2, perfil, 44100);
process.stdout.write(JSON.stringify({ tonica: r.key, modo: r.scale, fuerza: r.strength }));

// Copia signalsmith-stretch (MIT) a src/audio/stretch y corrige un fallo de la v1.3.2:
// al programar un cambio en el futuro, `schedule` borraba los cambios anteriores que aún
// no habían sonado (movía el mapa de tiempos hasta la hora del cambio nuevo).
// Aquí solo se calcula el tiempo de entrada para el aviso, sin tocar el mapa.
// También acepta `output` como sinónimo de `outputTime`, como dice su README.
// Y un tercer fallo: con el nodo parado leía `inputs.length` aunque el nodo no tuviera entradas,
// el procesador se rompía en el primer bloque y la pista quedaba muda para siempre.
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const aqui = dirname(fileURLToPath(import.meta.url));
const origen = resolve(aqui, "../node_modules/signalsmith-stretch/SignalsmithStretch.mjs");
const destino = resolve(aqui, "../src/audio/stretch/SignalsmithStretch.mjs");
let codigo = readFileSync(origen, "utf8");

const cambios = [
	[
		"let outputTime = ('outputTime' in objIn) ? objIn.outputTime : currentTime;",
		"let outputTime = ('outputTime' in objIn) ? objIn.outputTime : ('output' in objIn) ? objIn.output : currentTime;",
	],
	[
		`let currentMapSegment = this.timeMap[0];
					while (this.timeMap.length > 1 && this.timeMap[1].output <= outputTime) {
						this.timeMap.shift();
						currentMapSegment = this.timeMap[0];
					}`,
		`let currentMapSegment = this.timeMap[0];
					for (let k = 1; k < this.timeMap.length && this.timeMap[k].output <= outputTime; ++k) {
						currentMapSegment = this.timeMap[k];
					}`,
	],
	["let channelBuffer = inputs[c%inputs.length];", "let channelBuffer = inputs?.[c%(inputs?.length || 1)];", 2],
];
for (const [antes, despues, veces = 1] of cambios) {
	const n = codigo.split(antes).length - 1;
	if (n !== veces) throw new Error(`El parche no encaja (${n} coincidencias). ¿Ha cambiado signalsmith-stretch?\n${antes}`);
	codigo = codigo.split(antes).join(despues);
}
// La licencia MIT pide que su aviso vaya en cada copia
const licencias = readFileSync(resolve(aqui, "../../windows/licencias/otras.txt"), "utf8").replaceAll("\r\n", "\n");
const mit = licencias.slice(licencias.indexOf("Copyright (c) 2022 Geraint Luff"), licencias.indexOf("\n\n====")).trim();
if (!mit.startsWith("Copyright") || !mit.endsWith("SOFTWARE.")) throw new Error("No encuentro la licencia de signalsmith-stretch");
writeFileSync(
	destino,
	`// Copia corregida de signalsmith-stretch 1.3.2 (MIT). No editar: la genera scripts/parchear-stretch.mjs\n/*!\n${mit}\n*/\n${codigo}`,
);
console.log("signalsmith-stretch parcheado en", destino);

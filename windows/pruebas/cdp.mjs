// Mira por dentro un Denobo.exe abierto con --remote-debugging-port=9333 (ver LEEME.md).
// --preparar recarga la página y deja en window.__oidos un AnalyserNode por cada salida de sonido.
// uso: node cdp.mjs <expresion> [captura.png] [--preparar]
const [expr, captura, prep] = process.argv.slice(2);
const p = (await (await fetch("http://127.0.0.1:9333/json")).json()).find((x) => x.type === "page");
const ws = new WebSocket(p.webSocketDebuggerUrl);
await new Promise((r) => (ws.onopen = r));
let n = 0; const espera = new Map();
ws.onmessage = (m) => { const d = JSON.parse(m.data); if (espera.has(d.id)) { espera.get(d.id)(d); espera.delete(d.id); } };
const cdp = (method, params = {}) => new Promise((r) => { espera.set(++n, r); ws.send(JSON.stringify({ id: n, method, params })); });
if (prep) {
	await cdp("Page.enable");
	await cdp("Page.addScriptToEvaluateOnNewDocument", { source: `
		const c0 = AudioNode.prototype.connect;
		AudioNode.prototype.connect = function (d, ...r) {
			if (d instanceof AudioDestinationNode && !(this.context instanceof OfflineAudioContext)) {
				const a = this.context.createAnalyser(); a.fftSize = 2048; c0.call(this, a); (window.__oidos ??= []).push(a);
			}
			return c0.call(this, d, ...r);
		};` });
	await cdp("Page.reload");
	await new Promise((r) => setTimeout(r, 2500));
}
const r = await cdp("Runtime.evaluate", { expression: expr, awaitPromise: true, returnByValue: true, userGesture: true });
console.log(JSON.stringify(r.result?.exceptionDetails?.exception?.description ?? r.result?.result?.value ?? r.result ?? r.error));
if (captura && captura !== "-") { const { data } = (await cdp("Page.captureScreenshot", { format: "png" })).result; (await import("node:fs")).writeFileSync(captura, Buffer.from(data, "base64")); }
ws.close();

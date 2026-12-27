// Projektformat, Prüfung fremder Dateien und Rückgängig. Klänge liegen getrennt als unveränderliche Samples {id, name, rate, l, r}.
import { TAKT } from './uhr.mjs'

export const BAENKE = ['A', 'B', 'C', 'D']
export const RASTER = { '1/4': 96, '1/8': 48, '1/8T': 32, '1/16': 24, '1/16T': 16, '1/32': 12, frei: 0 }
export const BASS = { welle: 0, cutoff: 0.35, resonanz: 0.55, huelle: 0.5, abfall: 0.4, akzent: 0.6, zerre: 0.15, oktave: 0, laut: 0.7 }
const zahl = (w, min, max, sonst) => (Number.isFinite(w) ? Math.max(min, Math.min(max, w)) : sonst)
const text = (w, sonst = '') => (typeof w === 'string' ? w.replace(/[\u0000-\u001f<>]/g, '').slice(0, 60) : sonst)
const id = (w) => (typeof w === 'string' && /^[a-z0-9-]{1,48}$/.test(w) ? w : null)

export function neuesPad(ton = null) {
	return { ton, laut: 0.8, pan: 0, stimmung: 0, von: 0, bis: 1, an: 0.001, aus: 1, filter: 1, art: 'schlag', rueck: false, choke: 0, echo: 0, hall: 0 }
}

export function neueSequenz() { return { takte: 2, ereignisse: [], bass: [] } }

export function neuesProjekt(kits, name = 'Mein erster Beat') {
	const pads = Array.from({ length: 64 }, (_, n) => {
		const kit = kits[Math.floor(n / 16) % kits.length], k = kit?.klaenge[n % 16]
		return Object.assign(neuesPad(k ? { art: 'kit', kit: kit.id, klang: k.id } : null), k?.choke ? { choke: 1 } : {})
	})
	return { v: 1, id: neueId('p'), name, bpm: 90, swing: 58, pads, sequenzen: Array.from({ length: 8 }, neueSequenz), lied: [], bass: { ...BASS },
		band: Array.from({ length: 4 }, () => ({ ton: null, start: 0, laut: 0.8, pan: 0, stumm: false })) }
}

export function neueId(vor = 's') {
	return vor + '-' + Array.from(globalThis.crypto.getRandomValues(new Uint8Array(9)), (b) => b.toString(16).padStart(2, '0')).join('')
}

// Baut ein sauberes Projekt nur aus bekannten Feldern. Wirft bei falschem Grundaufbau, kürzt und begrenzt alles andere.
export function pruefe(p, sampleIds) {
	if (!p || p.v !== 1 || !Array.isArray(p.pads) || p.pads.length !== 64 || !Array.isArray(p.sequenzen) || p.sequenzen.length !== 8) throw new Error('Das ist kein Studio-Projekt.')
	const ton = (t) => {
		if (t?.art === 'kit' && id(t.kit) && id(t.klang)) return { art: 'kit', kit: t.kit, klang: t.klang }
		if (t?.art === 'sample' && id(t.id) && sampleIds.has(t.id)) return { art: 'sample', id: t.id }
		return null
	}
	const pads = p.pads.map((x) => {
		const q = neuesPad(ton(x?.ton))
		q.laut = zahl(x?.laut, 0, 1, 0.8); q.pan = zahl(x?.pan, -1, 1, 0); q.stimmung = zahl(x?.stimmung, -24, 24, 0)
		q.von = zahl(x?.von, 0, 0.999, 0); q.bis = Math.max(q.von + 0.0005, zahl(x?.bis, 0, 1, 1))
		q.an = zahl(x?.an, 0.001, 2, 0.001); q.aus = zahl(x?.aus, 0, 1, 1); q.filter = zahl(x?.filter, 0, 1, 1)
		q.art = ['schlag', 'halten', 'schleife'].includes(x?.art) ? x.art : 'schlag'
		q.rueck = x?.rueck === true; q.choke = Math.round(zahl(x?.choke, 0, 8, 0)); q.echo = zahl(x?.echo, 0, 1, 0); q.hall = zahl(x?.hall, 0, 1, 0)
		return q
	})
	const sequenzen = p.sequenzen.map((s) => {
		const takte = [1, 2, 4, 8].includes(s?.takte) ? s.takte : 2, L = takte * TAKT
		return { takte,
			ereignisse: (Array.isArray(s?.ereignisse) ? s.ereignisse : []).slice(0, 4000).filter((e) => e && Number.isInteger(e.pad) && e.pad >= 0 && e.pad < 64 && e.t >= 0 && e.t < L)
				.map((e) => ({ t: Math.round(e.t), pad: e.pad, v: Math.round(zahl(e.v, 1, 127, 100)), d: Math.round(zahl(e.d, 1, L, 24)) })),
			bass: (Array.isArray(s?.bass) ? s.bass : []).slice(0, 1000).filter((e) => e && Number.isInteger(e.n) && e.n >= 12 && e.n <= 96 && e.t >= 0 && e.t < L)
				.map((e) => ({ t: Math.round(e.t), n: e.n, v: Math.round(zahl(e.v, 1, 127, 100)), d: Math.round(zahl(e.d, 1, L, 24)), gleiten: e.gleiten === true })) }
	})
	const bass = Object.fromEntries(Object.entries(BASS).map(([k, w]) => [k, k === 'oktave' ? Math.round(zahl(p.bass?.[k], -1, 1, w)) : zahl(p.bass?.[k], 0, 1, w)]))
	const band = Array.from({ length: 4 }, (_, n) => {
		const b = p.band?.[n]
		return { ton: ton(b?.ton), start: zahl(b?.start, 0, 600, 0), laut: zahl(b?.laut, 0, 1, 0.8), pan: zahl(b?.pan, -1, 1, 0), stumm: b?.stumm === true }
	})
	const lied = (Array.isArray(p.lied) ? p.lied : []).slice(0, 64).filter((x) => Number.isInteger(x?.seq) && x.seq >= 0 && x.seq < 8).map((x) => ({ seq: x.seq, mal: Math.round(zahl(x.mal, 1, 16, 1)) }))
	return { v: 1, id: id(p.id) || neueId('p'), name: text(p.name, 'Ohne Namen') || 'Ohne Namen', bpm: zahl(p.bpm, 50, 200, 90), swing: zahl(p.swing, 50, 75, 50), pads, sequenzen, lied, bass, band }
}

export function benutzteSamples(p) {
	return new Set([...p.pads.map((x) => x.ton), ...p.band.map((x) => x.ton)].filter((t) => t?.art === 'sample').map((t) => t.id))
}

// Rückgängig: ganze Stände, Klänge sind nur über ihre Nummer enthalten und kosten deshalb nichts.
export class Verlauf {
	constructor(stand, tiefe = 60) { this.tiefe = tiefe; this.zurueck = []; this.vor = []; this.jetzt = JSON.stringify(stand) }
	merke(stand) {
		const s = JSON.stringify(stand)
		if (s === this.jetzt) return false
		this.zurueck.push(this.jetzt); if (this.zurueck.length > this.tiefe) this.zurueck.shift()
		this.jetzt = s; this.vor = []
		return true
	}
	rueck() { if (!this.zurueck.length) return null; this.vor.push(this.jetzt); this.jetzt = this.zurueck.pop(); return JSON.parse(this.jetzt) }
	wieder() { if (!this.vor.length) return null; this.zurueck.push(this.jetzt); this.jetzt = this.vor.pop(); return JSON.parse(this.jetzt) }
}

// Zerschneiden: an den Anschlägen (Transienten) oder in gleiche Teile. Ergebnis: Grenzen 0…1.
export function schnitte(daten, rate, { art = 'gleich', teile = 16, empfindlich = 0.5 } = {}) {
	if (art === 'gleich') return Array.from({ length: teile + 1 }, (_, n) => n / teile)
	const h = Math.max(1, Math.round(rate * 0.005)), n = Math.floor(daten.length / h), e = new Float32Array(n)
	for (let i = 0; i < n; i++) { let s = 0; for (let k = 0; k < h; k++) { const d = daten[i * h + k] - (daten[i * h + k - 1] || 0); s += d * d } e[i] = Math.log10(1e-9 + s / h) }
	const punkte = [], schwelle = 1.6 - 1.2 * empfindlich
	for (let i = 2, zuletzt = -99; i < n - 1; i++) {
		const vor = Math.min(e[i - 1], e[i - 2], e[Math.max(0, i - 4)]), stieg = e[i] - vor
		if (stieg > schwelle && e[i] > -7 && i - zuletzt > 12) { punkte.push(Math.max(0, i * h - Math.round(rate * 0.003)) / daten.length); zuletzt = i }
	}
	if (!punkte.length || punkte[0] > 0.02) punkte.unshift(0)
	else punkte[0] = 0
	return [...punkte.slice(0, teile), punkte[teile] ?? 1]
}

export function wavKopf(n, k, rate) {
	const b = new ArrayBuffer(44), d = new DataView(b), wort = (o, s) => [...s].forEach((c, i) => d.setUint8(o + i, c.charCodeAt(0)))
	wort(0, 'RIFF'); d.setUint32(4, 36 + n * k * 2, true); wort(8, 'WAVEfmt '); d.setUint32(16, 16, true); d.setUint16(20, 1, true); d.setUint16(22, k, true)
	d.setUint32(24, rate, true); d.setUint32(28, rate * k * 2, true); d.setUint16(32, k * 2, true); d.setUint16(34, 16, true); wort(36, 'data'); d.setUint32(40, n * k * 2, true)
	return b
}
export function verschraenkt(kanaele) {
	const n = kanaele[0].length, k = kanaele.length, aus = new Int16Array(n * k)
	for (let i = 0, o = 0; i < n; i++) for (let c = 0; c < k; c++) aus[o++] = Math.max(-32768, Math.min(32767, Math.round(kanaele[c][i] * 32767)))
	return aus
}
export function wav(kanaele, rate) {
	const d = verschraenkt(kanaele), b = new Uint8Array(44 + d.byteLength)
	b.set(new Uint8Array(wavKopf(kanaele[0].length, kanaele.length, rate))); b.set(new Uint8Array(d.buffer), 44)
	return b.buffer
}

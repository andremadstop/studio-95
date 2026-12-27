// Projekte und eigene Klänge liegen nur in diesem Browser (IndexedDB `studio95`).
import { allesLoeschen as abendLoeschen } from './abendspeicher.mjs'
import { benutzteSamples, neueId, pruefe } from './kern/projekt.mjs'

let db, zu = false
function oeffnen() {
	if (zu) return Promise.reject(new Error('In einem anderen Tab wurde alles gelöscht.'))
	return (db ||= new Promise((ja, nein) => {
		const a = indexedDB.open('studio95', 1)
		a.onupgradeneeded = () => { a.result.createObjectStore('projekte', { keyPath: 'id' }); a.result.createObjectStore('samples', { keyPath: 'id' }); a.result.createObjectStore('titel', { keyPath: 'id' }) }
		a.onsuccess = () => {
			// Löscht ein anderer Tab alles, darf dieser hier weder blockieren noch danach wieder etwas hineinschreiben.
			a.result.onversionchange = () => { zu = true; a.result.close(); location.reload() }
			ja(a.result)
		}; a.onerror = () => { db = null; nein(a.error) }
	}))
}
async function tu(laeden, art, f) {
	const t = (await oeffnen()).transaction(laeden, art), e = f(t)
	return new Promise((ja, nein) => { t.oncomplete = () => ja(e?.result); t.onerror = t.onabort = () => nein(t.error || new Error('Speicher voll')) })
}

export const liste = async () => (await tu(['projekte'], 'readonly', (t) => t.objectStore('projekte').getAll())).sort((a, b) => b.zeit - a.zeit).map((x) => ({ id: x.id, name: x.projekt.name, bpm: x.projekt.bpm, zeit: x.zeit }))
export const sichern = (projekt) => tu(['projekte'], 'readwrite', (t) => t.objectStore('projekte').put({ id: projekt.id, projekt: structuredClone(projekt), zeit: Date.now() }))
export const sampleSichern = (s) => tu(['samples'], 'readwrite', (t) => t.objectStore('samples').put(s))
export async function laden(id, klaenge) {
	const x = await tu(['projekte'], 'readonly', (t) => t.objectStore('projekte').get(id)); if (!x) return null
	for (const i of benutzteSamples(x.projekt)) if (!klaenge.samples.has(i)) { const s = await tu(['samples'], 'readonly', (t) => t.objectStore('samples').get(i)); if (s) klaenge.setze(s) }
	return pruefe(x.projekt, klaenge.samples)
}
export const loeschen = (id) => tu(['projekte'], 'readwrite', (t) => t.objectStore('projekte').delete(id))
// Samples, die kein gespeichertes Projekt mehr braucht, verschwinden beim nächsten Start.
export async function aufraeumen() {
	const alle = await tu(['projekte'], 'readonly', (t) => t.objectStore('projekte').getAll()), da = new Set(alle.flatMap((x) => [...benutzteSamples(x.projekt)]))
	const ids = await tu(['samples'], 'readonly', (t) => t.objectStore('samples').getAllKeys())
	await tu(['samples'], 'readwrite', (t) => { for (const i of ids) if (!da.has(i)) t.objectStore('samples').delete(i) })
}
export async function allesLoeschen() { await abendLoeschen(); const d = await oeffnen(); d.close(); db = null; await new Promise((ja, nein) => { const a = indexedDB.deleteDatabase('studio95'); a.onsuccess = ja; a.onerror = a.onblocked = nein }) }
// Gemerkte Hotcues und Gitter je Titel
export const titelMerken = (id, d) => tu(['titel'], 'readwrite', (t) => t.objectStore('titel').put({ id, ...d }))
export const titelHolen = (id) => tu(['titel'], 'readonly', (t) => t.objectStore('titel').get(id))

// Projektdatei: eine Kopfzeile JSON, dahinter die Klänge als 16-Bit-Zahlen.
export function packe(projekt, klaenge) {
	const ids = [...benutzteSamples(projekt)].filter((i) => klaenge.samples.has(i)), teile = [], kopf = { art: 'studio95', v: 1, projekt, samples: [] }
	for (const i of ids) {
		const s = klaenge.samples.get(i), k = [s.l, ...(s.r ? [s.r] : [])]
		kopf.samples.push({ id: s.id, name: s.name, rate: s.rate, n: s.l.length, kanaele: k.length })
		for (const f of k) teile.push(Int16Array.from(f, (x) => Math.max(-32768, Math.min(32767, Math.round(x * 32767)))))
	}
	const j = new TextEncoder().encode(JSON.stringify(kopf)), rand = (4 - (j.length + 1) % 4) % 4
	return new Blob([j, ' '.repeat(rand), '\n', ...teile], { type: 'application/octet-stream' })
}
export async function entpacke(datei, klaenge) {
	if (datei.size > 120e6) throw new Error('Die Datei ist zu groß.')
	const b = await datei.arrayBuffer(), u = new Uint8Array(b), ende = u.indexOf(10)
	if (ende < 0 || ende > 5e6) throw new Error('Das ist kein Studio-Projekt.')
	let k; try { k = JSON.parse(new TextDecoder().decode(u.subarray(0, ende))) } catch { throw new Error('Das ist kein Studio-Projekt.') }
	if (k?.art !== 'studio95' || k.v !== 1 || !Array.isArray(k.samples)) throw new Error('Das ist kein Studio-Projekt.')
	let o = ende + 1; const neu = [], namen = new Map() // eigene Nummern, sonst überschreibt eine fremde Datei vorhandene Aufnahmen
	for (const s of k.samples.slice(0, 200)) {
		if (!/^[a-z0-9-]{1,48}$/.test(s?.id) || !Number.isInteger(s.n) || s.n < 1 || ![1, 2].includes(s.kanaele) || !(s.rate >= 8000 && s.rate <= 96000) || o + s.n * 2 * s.kanaele > b.byteLength) throw new Error('Die Projektdatei ist beschädigt.')
		const lies = () => { const f = Float32Array.from(new Int16Array(b, o, s.n), (x) => x / 32768); o += s.n * 2; return f }
		namen.set(s.id, neueId('s'))
		neu.push({ id: namen.get(s.id), name: String(s.name || 'Sample').slice(0, 60), rate: s.rate, l: lies(), r: s.kanaele === 2 ? lies() : null })
	}
	for (const x of [k.projekt?.pads, k.projekt?.band]) if (Array.isArray(x)) for (const e of x) if (e?.ton?.art === 'sample') e.ton.id = namen.get(e.ton.id) || ''
	const p = pruefe(k.projekt, new Set(neu.map((s) => s.id)))
	await tu(['samples'], 'readwrite', (t) => { for (const s of neu) t.objectStore('samples').put(s) })
	for (const s of neu) klaenge.setze(s)
	return p
}

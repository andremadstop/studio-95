// Kisten, Schlange und Stand des Abends. Eigene Datenbank: Die Projekte brauchen dafür keinen Umbau,
// und ein zweiter Tab darf den Tab, der gerade spielt, nie zum Neuladen bringen.
const NAME = 'studio95-abend'
let db

function oeffnen() {
	return (db ||= new Promise((ja, nein) => {
		const a = indexedDB.open(NAME, 1)
		a.onupgradeneeded = () => a.result.createObjectStore('ablage')
		a.onsuccess = () => { a.result.onversionchange = () => { a.result.close(); db = null }; ja(a.result) }
		a.onerror = () => { db = null; nein(a.error) }
	}))
}
async function tu(art, f) {
	const t = (await oeffnen()).transaction('ablage', art), e = f(t.objectStore('ablage'))
	return new Promise((ja, nein) => { t.oncomplete = () => ja(e?.result); t.onerror = t.onabort = () => nein(t.error || new Error('Speicher voll')) })
}
export const lies = (was) => tu('readonly', (l) => l.get(was))
// Was zuletzt nicht gespeichert werden konnte. Je Fach gemerkt: Der kleine Stand passt oft noch, wenn die Kisten es nicht mehr tun.
const offen = new Set()
export const allesGesichert = () => !offen.size
export async function schreibe(werte) {
	const was = Object.keys(werte)
	try { await tu('readwrite', (l) => { for (const [k, w] of Object.entries(werte)) l.put(w, k) }) } catch (e) { for (const k of was) offen.add(k); throw e }
	for (const k of was) offen.delete(k)
}
export async function allesLoeschen() { (await oeffnen()).close(); db = null; await new Promise((ja, nein) => { const a = indexedDB.deleteDatabase(NAME); a.onsuccess = ja; a.onerror = a.onblocked = nein }) }

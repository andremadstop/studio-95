// Deine Musik: Dateien, die du selbst hinzufügst. Sie liegen nur in diesem Browser (IndexedDB `studio95-musik`), nichts wird hochgeladen.
// Wer eine andere Quelle anbinden will, ersetzt diese eine Datei und behält ihre Funktionen: titel, suche, zufall, erreichbar, ton, hinzufuegen,
// entfernen, allesLoeschen. Ein Titel ist { id: 32 Hexziffern, titel, kuenstler, album, genre, bild: '', jahr, dauer }, `ton(id)` liefert einen ArrayBuffer.
const NAME = 'studio95-musik', SEITE = 60
let db

function oeffnen() {
	return (db ||= new Promise((ja, nein) => {
		const a = indexedDB.open(NAME, 1)
		a.onupgradeneeded = () => { a.result.createObjectStore('titel', { keyPath: 'id' }); a.result.createObjectStore('dateien') }
		a.onsuccess = () => { a.result.onversionchange = () => { a.result.close(); db = null }; ja(a.result) }
		a.onerror = () => { db = null; nein(a.error) }
	}))
}
async function tu(laeden, art, f) {
	const t = (await oeffnen()).transaction(laeden, art), e = f(t)
	return new Promise((ja, nein) => { t.oncomplete = () => ja(e?.result); t.onerror = t.onabort = () => nein(t.error || new Error('Speicher voll')) })
}

// „Künstler - Titel.mp3“ ist die übliche Schreibweise. Eine Zahl davor ist die Nummer auf dem Album.
export function ausName(name) {
	const x = name.replace(/\.[^.]+$/, '').replaceAll('_', ' ').replace(/^\d{1,3}(?:\.\s+|\s*-\s+)|^0\d\s+/, '').trim(), i = x.search(/\s[-–]\s/)
	const kurz = (s) => [...s.trim()].slice(0, 200).join('')
	return i > 0 ? { kuenstler: kurz(x.slice(0, i)), titel: kurz(x.slice(i + 3)) || 'Ohne Titel' } : { kuenstler: '', titel: kurz(x) || 'Ohne Titel' }
}
// Dieselbe Datei bekommt immer dieselbe Kennung. So bleiben Cues und Taktgitter erhalten, auch wenn sie noch einmal dazukommt.
async function kennung(f) {
	const h = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`${f.name}|${f.size}|${f.lastModified}`))
	return [...new Uint8Array(h)].slice(0, 16).map((x) => x.toString(16).padStart(2, '0')).join('')
}
function dauer(f) {
	return new Promise((ja, nein) => {
		const a = new Audio(), url = URL.createObjectURL(f), ende = (g) => { clearTimeout(uhr); URL.revokeObjectURL(url); a.removeAttribute('src'); g() }
		const uhr = setTimeout(() => ende(() => nein(new Error('zu langsam'))), 15000)
		a.preload = 'metadata'
		a.onloadedmetadata = () => { const d = a.duration; ende(() => ja(Number.isFinite(d) ? Math.round(d) : 0)) }
		a.onerror = () => ende(() => nein(new Error('kein Ton')))
		a.src = url
	})
}
// Gibt zurück, was dazugekommen ist und was nicht ging. Eine kaputte Datei hält die anderen nicht auf.
export async function hinzufuegen(dateien, fortschritt = () => {}) {
	const neu = [], fehlt = []
	for (const [i, f] of [...dateien].entries()) {
		fortschritt(i + 1, dateien.length)
		if (f.size > 200e6) { fehlt.push([f.name, 'größer als 200 MB']); continue }
		let d; try { d = await dauer(f) } catch { fehlt.push([f.name, 'kann der Browser nicht abspielen']); continue }
		if (d > 900) { fehlt.push([f.name, 'länger als 15 Minuten']); continue }
		const t = { id: await kennung(f), ...ausName(f.name), album: '', genre: '', bild: '', jahr: 0, dauer: d }
		try { await tu(['titel', 'dateien'], 'readwrite', (x) => { x.objectStore('titel').put({ ...t, zeit: Date.now() }); x.objectStore('dateien').put(f, t.id) }) } catch (e) {
			const warum = e?.name === 'QuotaExceededError' ? 'der Speicher des Browsers ist voll' : 'der Browser speichert hier nichts'
			for (const x of [...dateien].slice(i)) fehlt.push([x.name, warum]) // Für die übrigen gilt dasselbe.
			break
		}
		neu.push(t)
	}
	if (neu.length) navigator.storage?.persist?.().catch(() => {}) // Sonst darf der Browser bei Platzmangel aufräumen.
	return { neu, fehlt }
}
export const entfernen = (id) => tu(['titel', 'dateien'], 'readwrite', (x) => { x.objectStore('titel').delete(id); x.objectStore('dateien').delete(id) })
export async function allesLoeschen() { (await oeffnen()).close(); db = null; await new Promise((ja, nein) => { const a = indexedDB.deleteDatabase(NAME); a.onsuccess = ja; a.onerror = a.onblocked = nein }) }

const alle = () => tu(['titel'], 'readonly', (t) => t.objectStore('titel').getAll())
const glatt = (s) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()
export function filtere(titel, wort) { const w = glatt(wort).split(/\s+/).filter(Boolean); return titel.filter((t) => { const x = glatt(`${t.titel} ${t.kuenstler}`); return w.every((y) => x.includes(y)) }) }
export function mische(l, zufall = Math.random) { l = [...l]; for (let i = l.length - 1; i > 0; i--) { const j = Math.floor(zufall() * (i + 1));[l[i], l[j]] = [l[j], l[i]] } return l }

export const suche = async (wort) => ({ titel: filtere(await alle(), wort) })
export async function titel({ seite = 0 } = {}) { const l = (await alle()).sort((a, b) => b.zeit - a.zeit); return { titel: l.slice(seite * SEITE, (seite + 1) * SEITE), mehr: l.length > (seite + 1) * SEITE } }
export const zufall = async () => ({ titel: mische(await alle()).slice(0, SEITE) })
export const erreichbar = async () => { await alle(); return true }
export async function ton(id, fortschritt = () => {}, signal) {
	// `netz` heißt für die Automatik: Der Titel ist in Ordnung, gerade geht nur gar nichts.
	const f = await tu(['dateien'], 'readonly', (t) => t.objectStore('dateien').get(id)).catch((e) => { throw Object.assign(new Error('Deine Musik lässt sich gerade nicht lesen.', { cause: e }), { netz: true }) })
	signal?.throwIfAborted()
	if (!f) throw new Error('Diese Datei liegt nicht mehr im Studio. Füg sie noch einmal hinzu.')
	const b = await f.arrayBuffer(); signal?.throwIfAborted(); fortschritt(1)
	return b
}

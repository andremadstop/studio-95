// Eine Sequenz als kurzer Text zum Weitergeben. Festes Byteformat mit Prüfsumme, damit aus einem fremden Code nie etwas anderes werden kann als ein Beat.
// Aufbau: Version, Tempo ×10, Swing, Takte, Pads mit Klang und Reglern, Schläge, Basstöne, Basseinstellung, CRC32.
import { KITS } from './trommeln.mjs'
import { BASS, neuesProjekt, pruefe } from './projekt.mjs'

const ARTEN = ['schlag', 'halten', 'schleife'], VOR = 'BEAT2-', HOECHSTENS = 12000
const REGLER = [['laut', 0, 1], ['pan', -1, 1], ['stimmung', -24, 24], ['filter', 0, 1], ['echo', 0, 1], ['hall', 0, 1], ['von', 0, 1], ['bis', 0, 1], ['an', 0, 2], ['aus', 0, 1]] // je zwei Bytes

export function crc32(bytes) {
	let c = 0xffffffff
	for (const b of bytes) { c ^= b; for (let i = 0; i < 8; i++) c = (c >>> 1) ^ (c & 1 ? 0xedb88320 : 0) }
	return (c ^ 0xffffffff) >>> 0
}
export const base64 = (bytes) => btoa(Array.from(bytes, (b) => String.fromCharCode(b)).join('')).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
export const bytesAus = (text) => Uint8Array.from(atob(text.replace(/-/g, '+').replace(/_/g, '/')), (z) => z.charCodeAt(0))

// Aus einem Link zählt nur, was hinter „#beat=“ steht. Aufgerufen wird die Adresse nie.
export function codeAus(eingabe) {
	const t = String(eingabe).trim()
	return t.includes('#beat=') ? t.slice(t.indexOf('#beat=') + 6) : t
}

// Gibt {code, ohne} zurück. `ohne`: So viele Pads mit eigenen Aufnahmen fehlen im Code.
export function packe(projekt, seq) {
	const s = projekt.sequenzen[seq], alle = [...new Set(s.ereignisse.map((e) => e.pad))].sort((a, b) => a - b), da = alle.filter((n) => projekt.pads[n].ton?.art === 'kit'), aus = []
	const u8 = (x) => aus.push(x & 255), u16 = (x) => { u8(x >> 8); u8(x) }, wort = (w) => { const b = new TextEncoder().encode(w); u8(b.length); aus.push(...b) }
	const anteil = (x, von, bis) => u16(Math.round((Math.max(von, Math.min(bis, x)) - von) / (bis - von) * 65534)) // gerade Zahl, damit die Mitte genau die Mitte bleibt
	const schlaege = s.ereignisse.filter((e) => da.includes(e.pad))
	if (!schlaege.length && !s.bass.length) throw new Error(alle.length ? 'In diesem Beat stecken nur eigene Aufnahmen. Sicher ihn als Datei, die nimmt sie mit.' : 'Diese Sequenz ist noch leer.')
	u8(2); u16(Math.round(projekt.bpm * 10)); u8(Math.round(projekt.swing)); u8(s.takte); u8(da.length)
	for (const n of da) { const p = projekt.pads[n]; u8(n); wort(p.ton.kit); wort(p.ton.klang); u8(p.choke | (p.rueck ? 16 : 0) | Math.max(0, ARTEN.indexOf(p.art)) << 5); for (const [k, von, bis] of REGLER) anteil(p[k], von, bis) }
	u16(schlaege.length); for (const e of schlaege) { u16(e.t); u8(da.indexOf(e.pad)); u8(e.v); u16(e.d) }
	u16(s.bass.length); for (const e of s.bass) { u16(e.t); u8(e.n | (e.gleiten ? 128 : 0)); u8(e.v); u16(e.d) }
	if (s.bass.length) for (const k of Object.keys(BASS)) k === 'oktave' ? u8(projekt.bass[k] + 1) : anteil(projekt.bass[k], 0, 1)
	const c = crc32(aus); u16(c >>> 16); u16(c & 65535)
	const code = VOR + base64(aus)
	if (code.length > HOECHSTENS) throw new Error('Dieser Beat ist zu lang für einen Code. Sicher ihn als Datei.')
	return { code, ohne: alle.length - da.length }
}

// Ein neues, geprüftes Projekt. Wirft bei allem, was kein heiler Code ist.
export function entpacke(eingabe) {
	const falsch = () => { throw new Error('Das ist kein heiler Beat-Code. Kopier ihn noch einmal ganz.') }, code = codeAus(eingabe)
	if (code.length > HOECHSTENS || !/^BEAT2-[A-Za-z0-9_-]{20,}$/.test(code)) falsch()
	let b; try { b = bytesAus(code.slice(VOR.length)) } catch { falsch() }
	let o = 0
	const ende = b.length - 4, u8 = () => (o < ende ? b[o++] : falsch()), u16 = () => u8() * 256 + u8(), wort = () => { const n = u8(); if (o + n > ende) falsch(); return new TextDecoder().decode(b.subarray(o, o += n)) }
	const anteil = (von, bis) => von + Math.min(1, u16() / 65534) * (bis - von)
	if (ende < 1 || new DataView(b.buffer).getUint32(ende) !== crc32(b.subarray(0, ende)) || u8() !== 2) falsch()
	const p = neuesProjekt(KITS, 'Geteilter Beat'); p.bpm = u16() / 10; p.swing = u8()
	const s = p.sequenzen[0]; s.takte = u8()
	const nummern = Array.from({ length: u8() }, () => {
		const n = u8(), kit = wort(), klang = wort(), marke = u8(), regler = Object.fromEntries(REGLER.map(([k, von, bis]) => [k, anteil(von, bis)]))
		if (n > 63 || !KITS.find((k) => k.id === kit)?.klaenge.some((k) => k.id === klang)) falsch()
		Object.assign(p.pads[n], { ton: { art: 'kit', kit, klang }, choke: marke & 15, rueck: !!(marke & 16), art: ARTEN[marke >> 5], ...regler, stimmung: Math.round(regler.stimmung * 100) / 100 })
		return n
	})
	s.ereignisse = Array.from({ length: u16() }, () => ({ t: u16(), pad: nummern[u8()], v: u8(), d: u16() }))
	s.bass = Array.from({ length: u16() }, () => { const t = u16(), n = u8(), v = u8(), d = u16(); return { t, n: n & 127, v, d, gleiten: n > 127 } })
	if (s.bass.length) for (const k of Object.keys(BASS)) p.bass[k] = k === 'oktave' ? u8() - 1 : anteil(0, 1)
	if (o !== ende) falsch()
	return pruefe(p, new Set())
}

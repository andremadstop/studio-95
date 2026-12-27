// Nur Noten im Projektformat. Die Uhr kümmert sich beim Abspielen um Swing.
import { TAKT } from './uhr.mjs'

export const SCHRITT = TAKT / 16
export const LEITERN = {
	moll: [0, 2, 3, 5, 7, 8, 10],
	dur: [0, 2, 4, 5, 7, 9, 11],
	pentatonik: [0, 2, 4, 7, 9],
	chromatisch: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11],
}

// Neue Anschläge lösen den vorherigen Ton ab. Übermalte Anschläge fallen
// ganz weg, damit am Ende einer langen Note kein alter Ton wieder einsetzt.
export function einsetzen(linie, neu) {
	const aus = []
	for (const e of linie) {
		if (e.t >= neu.t && e.t < neu.t + neu.d) continue
		aus.push(e.t < neu.t && e.t + e.d > neu.t ? { ...e, d: neu.t - e.t } : e)
	}
	return [...aus, neu].sort((a, b) => a.t - b.t)
}

// Eigene Motive: Schritt ab null, Halbtonabstand, Länge, Akzent und Gleiten.
export const VORLAGEN = [
	{ id: 'boom-bap', name: 'Boom-Bap', motiv: [
		[0, 0, 3, 'a'], [5, 0, 1], [6, 3, 2], [9, 7, 2, 'a'], [12, 5, 1], [13, 3, 2, 'g'],
	] },
	{ id: 'funk', name: 'Funk', motiv: [
		[0, 0, 1, 'a'], [2, 12, 1], [3, 10, 1, 'g'], [6, 0, 1, 'a'], [7, 3, 1],
		[9, 5, 1], [10, 7, 2, 'ag'], [13, 12, 1], [15, 7, 1],
	] },
	{ id: 'acid', name: 'Acid', motiv: [
		[0, 0, 2, 'a'], [2, 7, 1, 'g'], [3, 12, 1, 'g'], [4, 0, 1], [6, 3, 2, 'a'],
		[8, 10, 1, 'g'], [9, 7, 1], [10, 0, 2], [12, 12, 1, 'ag'], [14, 5, 1], [15, 2, 1, 'g'],
	] },
	{ id: 'dub', name: 'Dub', motiv: [
		[0, 0, 5, 'a'], [7, 7, 1], [8, 3, 3, 'g'], [14, 0, 2],
	] },
	{ id: 'house', name: 'House', motiv: [
		[0, 0, 1], [2, 0, 2, 'a'], [6, 7, 2, 'a'], [9, 10, 1], [10, 12, 2, 'ag'], [14, 7, 1, 'a'],
	] },
	{ id: 'g-funk', name: 'G-Funk-artig', motiv: [
		[0, 0, 3, 'a'], [3, 7, 2, 'g'], [6, 10, 1], [7, 12, 3, 'ag'], [11, 7, 1], [12, 5, 2, 'g'], [14, 3, 1, 'g'],
	] },
]

function linie({ grundton = 0, leiter = 'moll', takte = 1 }, motiv) {
	if (!Number.isInteger(grundton) || grundton < 0 || grundton > 11) throw new RangeError('Grundton')
	if (!Object.hasOwn(LEITERN, leiter)) throw new RangeError('Tonleiter')
	if (![1, 2, 4, 8].includes(takte)) throw new RangeError('Taktzahl')
	// Die Motive stehen in Moll. Bei gleichem Abstand die höhere Stufe nehmen.
	const stufen = [...LEITERN[leiter], 12]
	const passeAn = (x) => stufen.reduce((a, b) => Math.abs(x - a) < Math.abs(x - b) ? a : b)
	const aus = []
	for (let i = 0; i < takte; i++) {
		for (const [schritt, ton, dauer, art = ''] of motiv(i)) {
			aus.push({ t: i * TAKT + schritt * SCHRITT, n: 36 + grundton + passeAn(ton),
				v: art.includes('a') ? 120 : 85, d: dauer * SCHRITT, gleiten: art.includes('g') })
		}
	}
	return aus
}

export function vorlage(id, optionen = {}) {
	const muster = VORLAGEN.find((v) => v.id === id)
	if (!muster) throw new RangeError('Bassvorlage')
	return linie(optionen, () => muster.motiv)
}

// Zwei Takte als Frage und Antwort. Der Anfang bleibt gleich, am Schluss
// löst sich der Quartvorhalt zur Terz auf. Auch bei voller Dichte bleibt Luft.
export function erfinde({ dichte = 0.55, zufall = Math.random, ...optionen } = {}) {
	if (!Number.isFinite(dichte) || dichte < 0 || dichte > 1) throw new RangeError('Dichte')
	const wahl = (...werte) => werte[Math.floor(zufall() * werte.length)]
	const eins = wahl(2, 3, 4), sprung = wahl(7, 12), einsatz = wahl(5, 6)
	const rhythmus = [0, 2, 3, einsatz, 7, 8, 9, 10, 12, 14, 15]
		.filter((s) => s === 0 || s === einsatz || s === 12 || s === 14 || zufall() < dichte)
	const motiv = rhythmus.map((s, i) => {
		const abstand = (rhythmus[i + 1] ?? 16) - s
		const ton = s === 0 ? 0 : s === einsatz ? sprung : s === 12 ? 5 : s === 14 ? 3 : wahl(0, 0, 3, 7, 10, 12)
		const dauer = Math.min(abstand, s === 0 ? eins : s === 12 ? 2 : wahl(1, 1, 2))
		const art = s === 0 || s === 8 || s === einsatz ? 'a' : s === 14 ? 'g' : ''
		return [s, ton, dauer, art]
	})
	return linie(optionen, (i) => i % 2 === 0 ? motiv : motiv.map(([s, ton, d, art]) => {
		if (s === einsatz) ton = sprung === 7 ? 12 : 7
		if (s === 12) ton = 7
		if (s === 14) ton = 2
		if (s === 15) ton = 0
		return [s, ton, d, art]
	}))
}

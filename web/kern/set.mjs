// Kisten und Abend teilen unveränderte Einträge. Nur neue Listen werden umgebaut.
const MAX_EINTRAEGE = 3000
const MAX_ABSCHNITTE = 40
const MIN_SPIELZEIT = 30_000

function fordere(ok) {
	if (!ok) throw new TypeError('Ungültige Daten für das Set.')
}

function text(s) {
	// Nur bei langen UTF-16-Texten die tatsächlichen Zeichen zählen.
	fordere(typeof s === 'string' && (s.length <= 200 || (s.length <= 400 && [...s].length <= 200)))
	return s
}

function kennung(id) {
	fordere(/^(?:[0-9a-f]{32}|datei-[a-zA-Z0-9_-]+)$/.test(text(id)))
	return id
}

function titelDaten(t) {
	fordere(Number.isInteger(t?.jahr) && t.jahr >= 0 && t.jahr <= 9999)
	fordere(Number.isFinite(t.dauer) && t.dauer >= 0 && t.dauer <= Number.MAX_SAFE_INTEGER)
	return {
		id: kennung(t.id), titel: text(t.titel), kuenstler: text(t.kuenstler), album: text(t.album),
		jahr: t.jahr, dauer: t.dauer, genre: text(t.genre), bild: t.bild === '' ? '' : kennung(t.bild)
	}
}

function liste(x, grenze) {
	fordere(Array.isArray(x) && x.length <= grenze)
	return x
}

function einmal(menge, id) {
	fordere(!menge.has(id))
	menge.add(id)
	return id
}

function eintraege(daten, nummern) {
	return Array.from(liste(daten, MAX_EINTRAEGE - nummern.size), (x) => {
		fordere(Number.isSafeInteger(x?.e) && x.e > 0)
		return { e: einmal(nummern, x.e), t: titelDaten(x.t), notiz: text(x.notiz) }
	})
}

// Fremde Dateien nur aus den bekannten Feldern neu aufbauen.
export function pruefeKiste(x) {
	fordere(x?.v === 1 && liste(x.abschnitte, MAX_ABSCHNITTE).length > 0)
	const ids = new Set(), nummern = new Set()
	return {
		v: 1, id: kennung(x.id), name: text(x.name),
		abschnitte: Array.from(x.abschnitte, (a) => ({
			id: einmal(ids, kennung(a?.id)), name: text(a.name), titel: eintraege(a.titel, nummern)
		}))
	}
}

function start({ t, rille, von }) {
	fordere(rille === 'a' || rille === 'b')
	fordere(Number.isSafeInteger(von) && von >= 0)
	return { t: titelDaten(t), rille, von, bis: null }
}

export function pruefeAbend(x) {
	fordere(x?.v === 1)
	const schlange = eintraege(x.schlange, new Set())
	let ende = 0
	const verlauf = Array.from(liste(x.verlauf, MAX_EINTRAEGE - schlange.length), (v, i) => {
		const eintrag = start(v)
		fordere(v.von >= ende)
		if (v.bis === null) fordere(i === x.verlauf.length - 1)
		else {
			fordere(Number.isSafeInteger(v.bis) && v.bis - v.von >= MIN_SPIELZEIT)
			ende = v.bis
			eintrag.bis = v.bis
		}
		return eintrag
	})
	return { v: 1, schlange, verlauf }
}

// Eintragsnummer oder Eintrag, auch nach dem Neuladen.
const nummer = (x) => x?.e ?? x
const alsListe = (x) => Array.isArray(x) ? x : [x]

// Gewürfelt statt gezählt: Eine Nummer kommt nie wieder, auch nicht nach dem Entfernen oder Neuladen.
// Sonst träfe ein alter Verweis aus einem Fenster oder einer eingelesenen Liste einen neuen Eintrag.
function neueNummer(belegt) {
	for (;;) {
		const [oben, unten] = crypto.getRandomValues(new Uint32Array(2)), e = (oben >>> 11) * 2 ** 32 + unten
		if (e && !belegt.has(e)) { belegt.add(e); return e }
	}
}

function neueEintraege(bisher, auswahl) {
	const neu = alsListe(auswahl)
	fordere(bisher.length + neu.length <= MAX_EINTRAEGE)
	const belegt = new Set(bisher.map((x) => x.e))
	return neu.map((x) => x.t
		? { e: neueNummer(belegt), t: titelDaten(x.t), notiz: text(x.notiz) }
		: { e: neueNummer(belegt), t: titelDaten(x), notiz: '' })
}

// Stelle zählt ab null, beim Verschieben in der fertigen Liste.
function setze(alt, neu, stelle = alt.length) {
	fordere(Number.isInteger(stelle))
	const i = Math.max(0, Math.min(alt.length, stelle))
	return [...alt.slice(0, i), ...neu, ...alt.slice(i)]
}

function aendere(kiste, fn) {
	return { ...kiste, abschnitte: kiste.abschnitte.map(fn) }
}

export function neueKiste(id, name) {
	return abschnittNeu({ v: 1, id: kennung(id), name: text(name), abschnitte: [] }, 'Start')
}

export function abschnittNeu(kiste, name) {
	const { abschnitte } = kiste
	fordere(abschnitte.length < MAX_ABSCHNITTE)
	// Lokale Kennungen im selben Format wie die importierten.
	const belegt = new Set(abschnitte.map((a) => a.id))
	let id, n = 0
	do {
		id = (++n).toString(16).padStart(32, '0')
	} while (belegt.has(id))
	return { ...kiste, abschnitte: [...abschnitte, { id, name: text(name), titel: [] }] }
}

export function abschnittName(kiste, id, name) {
	return aendere(kiste, (a) => a.id === id ? { ...a, name: text(name) } : a)
}

export function abschnittWeg(kiste, id) {
	const abschnitte = kiste.abschnitte.filter((a) => a.id !== id)
	return { ...kiste, abschnitte: abschnitte.length ? abschnitte : [...kiste.abschnitte] }
}

export function einfuegen(kiste, abschnittId, titel, stelle) {
	const neu = neueEintraege(kiste.abschnitte.flatMap((a) => a.titel), titel)
	return aendere(kiste, (a) => a.id === abschnittId ? { ...a, titel: setze(a.titel, neu, stelle) } : a)
}

export function verschieben(kiste, eintrag, abschnittId, stelle) {
	const x = kiste.abschnitte.flatMap((a) => a.titel).find((t) => t.e === nummer(eintrag))
	if (!x || !kiste.abschnitte.some((a) => a.id === abschnittId)) return { ...kiste }
	return aendere(kiste, (a) => {
		const titel = a.titel.filter((t) => t.e !== x.e)
		return { ...a, titel: a.id === abschnittId ? setze(titel, [x], stelle) : titel }
	})
}

function behalten(auswahl) {
	const weg = new Set(alsListe(auswahl).map(nummer))
	return (x) => !weg.has(x.e)
}

export function entfernen(kiste, auswahl) {
	const bleibt = behalten(auswahl)
	return aendere(kiste, (a) => ({ ...a, titel: a.titel.filter(bleibt) }))
}

export function notiz(kiste, eintrag, inhalt) {
	return aendere(kiste, (a) => ({
		...a, titel: a.titel.map((x) => x.e === nummer(eintrag) ? { ...x, notiz: text(inhalt) } : x)
	}))
}

export function neuerAbend() {
	return { v: 1, schlange: [], verlauf: [] }
}

function einreihen(abend, auswahl, stelle) {
	const neu = neueEintraege(abend.schlange, auswahl)
	fordere(abend.schlange.length + neu.length + abend.verlauf.length <= MAX_EINTRAEGE)
	return { ...abend, schlange: setze(abend.schlange, neu, stelle) }
}

export function anhaengen(abend, auswahl) {
	return einreihen(abend, auswahl, abend.schlange.length)
}

export function alsNaechstes(abend, auswahl) {
	return einreihen(abend, auswahl, 0)
}

export function ausSchlange(abend, auswahl) {
	return { ...abend, schlange: abend.schlange.filter(behalten(auswahl)) }
}

export function schlangeVerschieben(abend, eintrag, stelle) {
	const x = abend.schlange.find((t) => t.e === nummer(eintrag))
	if (!x) return { ...abend }
	return { ...abend, schlange: setze(abend.schlange.filter((t) => t.e !== x.e), [x], stelle) }
}

// Ein offener Titel bleibt für den Wiederanlauf erhalten. Erst der Abschluss zählt.
export function gespielt(abend, daten) {
	const neu = start(daten)
	const { verlauf } = beendet(abend, neu.von)
	fordere(abend.schlange.length + verlauf.length < MAX_EINTRAEGE)
	return { ...abend, verlauf: [...verlauf, neu] }
}

export function beendet(abend, zeit) {
	const letzter = abend.verlauf.at(-1)
	fordere(Number.isSafeInteger(zeit) && zeit >= (letzter?.bis ?? letzter?.von ?? 0))
	if (letzter?.bis !== null) return { ...abend }
	const verlauf = abend.verlauf.slice(0, -1)
	if (zeit - letzter.von >= MIN_SPIELZEIT) verlauf.push({ ...letzter, bis: zeit })
	return { ...abend, verlauf }
}

function zaehlt(v) {
	return v.bis !== null && v.bis - v.von >= MIN_SPIELZEIT
}

export function liefSchon(abend, titelId) {
	let anzahl = 0, zuletzt = null
	for (const v of abend.verlauf) {
		if (v.t.id !== titelId || !zaehlt(v)) continue
		anzahl++
		zuletzt = v.von
	}
	return { anzahl, zuletzt }
}

export function restzeit(eintraege, { ueberblendung = 0 } = {}) {
	let summe = 0, frei = 0
	for (const { t } of eintraege) {
		// Bei kurzen Titeln bleibt nach der ersten Blende weniger für die zweite.
		const blende = Math.min(frei, t.dauer, Math.max(0, ueberblendung))
		frei = t.dauer - blende
		summe += frei
	}
	return summe
}

function rad(s) {
	const treffer = typeof s === 'string' && /^(1[0-2]|[1-9])([AB])$/.exec(s)
	return treffer ? { zahl: Number(treffer[1]), seite: treffer[2] } : null
}

function tonart(a, b) {
	if (!a || !b) return null
	const schritte = (b.zahl - a.zahl + 12) % 12
	if (!schritte) return a.seite === b.seite ? 'gleich' : 'nachbar'
	if (a.seite !== b.seite) return 'fern'
	if (schritte === 1 || schritte === 11) return 'nachbar'
	// Ein oder zwei Halbtöne aufwärts auf derselben Seite.
	if (schritte === 7 || schritte === 2) return 'energie'
	return 'fern'
}

function merkmale(b) {
	const bpm = Number.isFinite(b?.bpm) && b.bpm > 0 ? b.bpm : null
	return { bpm, rad: rad(b?.camelot) }
}

const harmonie = { gleich: 1, nachbar: 0.9, energie: 0.65, fern: 0 }

function vergleich(a, b) {
	let tempo = null, faktor = 1
	if (a.bpm && b.bpm) {
		// An den Grenzen sind zwei Zählweisen gleich nah am Ausgangstempo.
		const anteil = b.bpm / a.bpm
		if (anteil < 2 / 3) faktor = 2
		if (anteil > 4 / 3) faktor = 0.5
		tempo = Math.abs(b.bpm * faktor - a.bpm) / a.bpm * 100
	}
	const art = tonart(a.rad, b.rad)
	// Tempo wiegt 60 %, bei 6 % Abweichung bleibt die Hälfte davon.
	const wert = (tempo === null ? 0 : 0.6 * Math.max(0, 1 - tempo / 12)) + 0.4 * (harmonie[art] ?? 0)
	return { tempo, faktor, tonart: art, wert }
}

export function passt(von, zu) {
	return vergleich(merkmale(von), merkmale(zu))
}

function falte(bpm) {
	if (!bpm) return null
	while (bpm < 70) bpm *= 2
	while (bpm > 140) bpm /= 2
	return bpm
}

function befund(befunde, id) {
	return befunde instanceof Map ? befunde.get(id) : befunde?.[id]
}

function fluss(offen) {
	const kette = []
	let i = 0
	while (offen.length) {
		const [vor] = offen.splice(i, 1)
		kette.push(vor.x)
		let bester = -1
		for (let j = 0; j < offen.length; j++) {
			const { wert } = vergleich(vor, offen[j])
			if (wert > bester) {
				bester = wert
				i = j
			}
		}
	}
	return kette
}

const alphabet = new Intl.Collator('de', { numeric: true, sensitivity: 'base' })

export function ordne(eintraege, befunde, art) {
	const offen = [], rest = []
	for (const x of eintraege) {
		const { bpm, rad } = merkmale(befund(befunde, x.t.id))
		if (art === 'fluss') {
			if (!offen.length || bpm || rad) offen.push({ x, bpm, rad })
			else rest.push(x)
			continue
		}
		let wert
		switch (art) {
			case 'bpm': wert = falte(bpm); break
			case 'tonart': wert = rad && rad.zahl * 2 + Number(rad.seite === 'B'); break
			case 'jahr': wert = x.t.jahr; break
			case 'titel': case 'kuenstler': wert = x.t[art]; break
			default: throw new TypeError('Unbekannte Sortierung.')
		}
		if (wert && (bpm || rad)) offen.push({ x, wert })
		else rest.push(x)
	}
	if (art === 'fluss') return fluss(offen).concat(rest)
	offen.sort((a, b) => typeof a.wert === 'string' ? alphabet.compare(a.wert, b.wert) : a.wert - b.wert)
	return offen.map((p) => p.x).concat(rest)
}

const klein = (s) => s.normalize().toLowerCase()
const gesetzt = (x) => x != null && x !== ''

function imBereich(wert, von, bis) {
	if (!gesetzt(von) && !gesetzt(bis)) return true
	return !!wert && (!gesetzt(von) || wert >= von) && (!gesetzt(bis) || wert <= bis)
}

export function filtere(eintraege, befunde, filter = {}, abend = neuerAbend()) {
	const { wort = '', bpmVon, bpmBis, camelot, genre, jahrVon, jahrBis, ohneGespielte } = filter
	const suche = klein(wort.trim())
	const lief = ohneGespielte && new Set(abend.verlauf.filter(zaehlt).map((v) => v.t.id))
	// Im üblichen Suchbereich gilt dieselbe Faltung wie in der Liste.
	const roh = [bpmVon, bpmBis].some((x) => gesetzt(x) && (x < 70 || x > 140))
	return eintraege.filter(({ t, notiz }) => {
		if (lief && lief.has(t.id)) return false
		if (genre && klein(t.genre) !== klein(genre)) return false
		if (!imBereich(t.jahr, jahrVon, jahrBis)) return false
		if (suche && ![t.titel, t.kuenstler, t.album, notiz].some((s) => klein(s).includes(suche))) return false
		const b = befund(befunde, t.id)
		if (camelot && b?.camelot !== camelot) return false
		const { bpm } = merkmale(b)
		return imBereich(roh ? bpm : falte(bpm), bpmVon, bpmBis)
	})
}

const zeile = (s) => s.replace(/[\u0000-\u001f\u007f-\u009f\u2028\u2029]+/g, ' ')

// Referenzen bleiben lokale Kennungen, nie Adressen oder Dateipfade.
export function alsM3u(kiste) {
	const aus = ['#EXTM3U', '#PLAYLIST:' + zeile(kiste.name)]
	for (const a of kiste.abschnitte) {
		for (const { t } of a.titel) {
			const name = [t.kuenstler, t.titel].filter(Boolean).join(' - ')
			aus.push('#EXTINF:' + Math.round(t.dauer) + ',' + zeile(name), '#EXTGRP:' + zeile(a.name), kennung(t.id))
		}
	}
	return aus.join('\n') + '\n'
}

function zelle(wert) {
	let s = zeile(String(wert))
	if (/^[\s\p{Cf}]*[=+@\-＝＋＠－]/u.test(s)) s = "'" + s
	return '"' + s.replaceAll('"', '""') + '"'
}

export function alsCsv(verlauf) {
	const aus = ['Von (ms);Bis (ms);Rille;Titel;Künstler;Album;Jahr;Genre;ID']
	for (const v of verlauf) {
		if (!zaehlt(v)) continue
		const { t } = v
		aus.push([v.von, v.bis, v.rille, t.titel, t.kuenstler, t.album, t.jahr, t.genre, t.id].map(zelle).join(';'))
	}
	return aus.join('\r\n') + '\r\n'
}

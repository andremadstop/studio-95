// Alle Zeiten in Sekunden. Das Original bleibt für andere Spuren unverändert.
export const MAX_DAUER = 6 * 60

// Eine gemeinsame Spitze je Abschnitt, auch bei gegenphasigen Kanälen.
export function spitzen({ l, r }, anzahl) {
	if (!Number.isInteger(anzahl) || anzahl < 1) throw new RangeError('Ungültige Anzahl der Spitzen')
	const aus = new Float32Array(anzahl)
	for (let k = 0; k < anzahl; k++) {
		const von = Math.floor(k * l.length / anzahl), bis = Math.ceil((k + 1) * l.length / anzahl)
		let p = 0
		for (let i = von; i < bis; i++) p = Math.max(p, Math.abs(l[i]), r ? Math.abs(r[i]) : 0)
		aus[k] = p
	}
	return aus
}

// Positiv holt die Aufnahme nach vorn, negativ stellt Stille voran.
// Erst die hörbaren Ränder blenden, dann beide Kanäle gemeinsam normalisieren.
// Maximal vierfach verstärken, damit leises Rauschen leise bleibt.
export function zuschnitt({ l, r, rate }, ausgleich = 0) {
	if (!Number.isFinite(rate) || rate <= 0 || !Number.isFinite(ausgleich) || (r && r.length !== l.length))
		throw new RangeError('Ungültige Aufnahme oder Laufzeit')
	const grenze = Math.floor(rate * MAX_DAUER), versatz = Math.round(ausgleich * rate)
	const von = Math.max(0, versatz), vorlauf = Math.max(0, -versatz)
	const n = Math.max(0, Math.min(l.length - von, grenze - von - vorlauf))
	const rand = Math.max(1, Math.min(Math.round(rate * 0.004), Math.floor((n - 1) / 2)))
	let spitze = 0
	function kanal(ein) {
		const aus = new Float32Array(n ? vorlauf + n : 0)
		for (let i = 0; i < n; i++) {
			const x = ein[von + i]
			const wert = Number.isFinite(x) ? x * Math.min(rand, i, n - 1 - i) / rand : 0
			aus[vorlauf + i] = wert
			spitze = Math.max(spitze, Math.abs(wert))
		}
		return aus
	}
	const links = kanal(l), rechts = r ? kanal(r) : null
	const faktor = spitze ? Math.min(4, 0.95 / spitze) : 1
	for (let i = vorlauf; i < links.length; i++) {
		links[i] *= faktor
		if (rechts) rechts[i] *= faktor
	}
	return { l: links, r: rechts, rate }
}

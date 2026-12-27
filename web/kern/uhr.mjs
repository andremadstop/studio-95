// Die eine Uhr des Studios: rechnet zwischen Sekunden (AudioContext) und Ticks um. 96 Ticks je Viertel.
export const PPQN = 96
export const TAKT = 4 * PPQN

export class Uhr {
	constructor(bpm = 90) { this.bpm = bpm; this.zeit0 = 0; this.tick0 = 0; this.laeuft = false }
	get jeSekunde() { return this.bpm * PPQN / 60 }
	start(zeit, tick = 0) { this.zeit0 = zeit; this.tick0 = tick; this.laeuft = true }
	stopp() { this.laeuft = false }
	tick(zeit) { return this.tick0 + (zeit - this.zeit0) * this.jeSekunde }
	zeit(tick) { return this.zeit0 + (tick - this.tick0) / this.jeSekunde }
	// Ab `zeit` gilt das neue Tempo, die Stelle im Takt bleibt.
	tempo(bpm, zeit) {
		if (this.laeuft) { this.tick0 = this.tick(zeit); this.zeit0 = zeit }
		this.bpm = Math.max(50, Math.min(200, bpm))
	}
}

// Swing wie an den alten Pad-Samplern: 50 = gerade, 66 = Triole. Verschiebt die zweite Hälfte jedes Achtels stufenlos.
export function swing(tick, wert) {
	const paar = PPQN / 2, basis = Math.floor(tick / paar) * paar, x = tick - basis, mitte = paar * wert / 100
	return basis + (x < paar / 2 ? x * mitte / (paar / 2) : mitte + (x - paar / 2) * (paar - mitte) / (paar / 2))
}

// Umkehrung: Was mit Swing auf `tick` klingt, steht gerade auf …
export function entswinge(tick, wert) {
	const paar = PPQN / 2, basis = Math.floor(tick / paar) * paar, x = tick - basis, mitte = paar * wert / 100
	return basis + (x < mitte ? x * (paar / 2) / mitte : paar / 2 + (x - mitte) * (paar / 2) / (paar - mitte))
}

export function quantisiere(tick, raster, laenge, staerke = 1) {
	if (!raster) return ((Math.round(tick) % laenge) + laenge) % laenge
	const ziel = Math.round(tick / raster) * raster
	return ((Math.round(tick + (ziel - tick) * staerke) % laenge) + laenge) % laenge
}

// Alle Ereignisse einer umlaufenden Sequenz, deren Klangzeitpunkt (mit Swing) in [von, bis) liegt.
export function faellig(ereignisse, laenge, von, bis, swingwert = 50) {
	const treffer = []
	for (let runde = Math.max(0, Math.floor(von / laenge) - 1); runde * laenge < bis; runde++) {
		for (const e of ereignisse) {
			if (e.t >= laenge) continue
			const t = runde * laenge + swing(e.t, swingwert)
			if (t >= von && t < bis) treffer.push({ ...e, wann: t, gerade: runde * laenge + e.t, quelle: e })
		}
	}
	return treffer.sort((a, b) => a.wann - b.wann)
}

// Lied: Liste von Abschnitten [{seq, mal}] → welche Sequenz an welchem Tick läuft.
export function liedplan(lied, sequenzen) {
	const plan = []
	let tick = 0
	for (const { seq, mal } of lied) {
		const laenge = sequenzen[seq].takte * TAKT
		for (let n = 0; n < mal; n++) { plan.push({ seq, von: tick, bis: tick + laenge }); tick += laenge }
	}
	return { plan, laenge: tick }
}

// Gleichlauf: um wie viele Sekunden muss Platte B springen, damit ihre Schläge auf denen von A liegen?
export function phase(stelleA, gitterA, stelleB, gitterB) {
	const a = ((stelleA - gitterA.versatz) / (60 / gitterA.bpm)) % 1, schlagB = 60 / gitterB.bpm
	const b = ((stelleB - gitterB.versatz) / schlagB) % 1
	let d = (a - b) % 1
	if (d > 0.5) d -= 1
	if (d < -0.5) d += 1
	return d * schlagB
}

// Halbes und doppeltes Tempo passen auch zusammen: das Verhältnis suchen, das den Pitch am wenigsten verbiegt.
export function tempoPassend(bpm, ziel) {
	return [0.5, 1, 2].map((f) => ziel * f / bpm).sort((a, b) => Math.abs(Math.log(a)) - Math.abs(Math.log(b)))[0]
}

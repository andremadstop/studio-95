// Der Takt als Kreis: Die Eins steht oben, 16 Schritte laufen im Uhrzeigersinn. Schläge eines Klangs verbinden sich zu einer Form,
// vier gleichmäßige ergeben eine Raute. Laute und leise Schläge bekommen je ihre eigene Form.
export const SCHRITTE = 16

// Alle Maße in Prozent der Fläche, Mitte 50/50.
export function punkt(schritt, radius) {
	const w = schritt / SCHRITTE * 2 * Math.PI - Math.PI / 2
	return [50 + Math.cos(w) * radius, 50 + Math.sin(w) * radius]
}
export const zaehlzeit = (i) => `${Math.floor(i / 4) + 1}.${i % 4 + 1}`

// `zeilen`: je Klang die Anschläge der 16 Schritte (0 = aus, unter 80 = leise). Jeder klingende Klang rückt ein Stück nach innen,
// damit gleiche Formen nebeneinander liegen statt aufeinander.
export function formen(zeilen, aussen = 32, innen = 12) {
	const da = zeilen.map((v, z) => ({ z, v })).filter(({ v }) => v.some((x) => x > 0)), enger = Math.min(3, (aussen - innen) / Math.max(1, da.length - 1))
	return da.flatMap(({ z, v }, n) => [false, true].flatMap((leise) => {
		const schritte = v.flatMap((x, i) => (x > 0 && (x < 80) === leise ? [i] : [])), radius = aussen - n * enger
		return schritte.length ? [{ z, leise, schritte, punkte: schritte.map((i) => punkt(i, radius)) }] : []
	}))
}

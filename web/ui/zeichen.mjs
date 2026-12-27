// Zeichen statt Wörter. Alle in 48×48, gezeichnet mit der Farbe der Schrift. Der Name steht immer im aria-label des Knopfs.
const SVG = 'http://www.w3.org/2000/svg'
const P = (d, voll) => ['path', { d, ...(voll && { class: 'voll' }) }], K = (cx, cy, r, voll) => ['circle', { cx, cy, r, ...(voll && { class: 'voll' }) }]
const R = (x, y, width, height, rx, voll) => ['rect', { x, y, width, height, rx, ...(voll && { class: 'voll' }) }]
const reihe = (y, klasse) => ['g', { class: klasse }, ...[8, 19, 30, 41].map((x) => K(x, y, 4, 1))]
const welle = P('M4 24h5l4-12 6 26 6-32 6 30 5-16 3 4h5')
const Z = {
	platten: [K(17, 25, 12), K(17, 25, 2.5, 1), P('M32 8h9v14l-9 11')], musik: [P('M18 34V12l21-5v22'), ['ellipse', { class: 'voll', cx: 13, cy: 35, rx: 6, ry: 5 }], ['ellipse', { class: 'voll', cx: 34, cy: 30, rx: 6, ry: 5 }]],
	pads: [0, 1, 2].flatMap((i) => [0, 1, 2].map((j) => R(6 + i * 12.6, 6 + j * 12.6, 10.4, 10.4, 3, 1))), bass: [P('M4 24c4-20 11-20 15 0s11 20 15 0 7-14 10-8')], mikro: [R(17, 5, 14, 24, 7), P('M10 23a14 14 0 0 0 28 0M24 37v6M17 43h14')],
	mond: [P('M39 29A17 17 0 1 1 20 8a14 14 0 0 0 19 21z')], mischer: [P('M12 6v36M24 6v36M36 6v36'), R(7, 26, 10, 7, 2, 1), R(19, 12, 10, 7, 2, 1), R(31, 21, 10, 7, 2, 1)],
	an: [P('M15 7.5v33a2 2 0 0 0 3 1.7l26-16.5a2 2 0 0 0 0-3.4l-26-16.5a2 2 0 0 0-3 1.7z', 1)], aus: [R(10, 8, 10, 32, 3, 1), R(28, 8, 10, 32, 3, 1)], halt: [R(10, 10, 28, 28, 4, 1)], aufnahme: [K(24, 24, 17), K(24, 24, 9, 1)],
	gleich: [reihe(15, 'z-a'), reihe(33, 'z-b')], schleife: [P('M12 30a14 14 0 0 1 24-14l4 4M40 9v11H29M36 18a14 14 0 0 1-24 14l-4-4M8 39V28h11')], cue: [P('M12 6v36'), P('M12 8h26l-7 9 7 9H12z', 1)], aufpad: [P('M24 4v20M15 16l9 9 9-9'), R(7, 31, 34, 12, 4)],
	plus: [P('M24 8v32M8 24h32')], minus: [P('M8 24h32')], zu: [P('M11 11l26 26M37 11L11 37')], hoch: [P('M10 8h28M24 42V18M13 28l11-11 11 11')], mehr: [K(10, 24, 4.5, 1), K(24, 24, 4.5, 1), K(38, 24, 4.5, 1)], regler: [P('M6 14h20M38 14h4M6 34h4M22 34h20'), K(32, 14, 5), K(16, 34, 5)],
	voll: [P('M7 17V7h10M31 7h10v10M41 31v10H31M17 41H7V31')], fenster: [R(5, 8, 26, 20, 3), P('M17 34v6h26V19h-6')], ohr: [P('M7 30v-6a17 17 0 0 1 34 0v6'), R(5, 27, 10, 15, 4, 1), R(33, 27, 10, 15, 4, 1)], auge: [P('M4 24c10-17 30-17 40 0-10 17-30 17-40 0z'), K(24, 24, 6, 1)],
	stecker: [K(24, 24, 18), K(15, 26, 2, 1), K(33, 26, 2, 1), K(24, 32, 2, 1), K(18, 17.5, 2, 1), K(30, 17.5, 2, 1)], laut: [P('M6 18h8l11-10v32L14 30H6z', 1), P('M32 17a10 10 0 0 1 0 14M38 11a18 18 0 0 1 0 26')], stumm: [P('M6 18h8l11-10v32L14 30H6z', 1), P('M32 18l12 12M44 18L32 30')],
	zurueck: [P('M17 8L7 18l10 10M8 18h20a12 12 0 0 1 0 24h-9')], vor: [P('M31 8l10 10-10 10M40 18H20a12 12 0 0 0 0 24h9')], hinaus: [P('M6 23L24 7l18 16M11 20v21h26V20M20 41V29h8v12')], hut: [P('M3 18L24 8l21 10-21 10z'), P('M12 23v11c6 6 18 6 24 0V23M45 18v13')], lupe: [K(20, 20, 13), P('M30 30l12 12')],
	wuerfel: [R(7, 7, 34, 34, 7), K(17, 17, 3, 1), K(31, 31, 3, 1), K(31, 17, 3, 1), K(17, 31, 3, 1)], datei: [P('M11 5h17l10 10v28H11zM27 6v10h10M24 22v13M18 29l6-7 6 7')], ordner: [P('M5 13v26h38V17H24l-5-6H5z')], kopieren: [R(6, 14, 26, 28, 4), P('M16 14V6h26v28H32')], muell: [P('M8 13h32M19 12V6h10v6M12 13l3 29h18l3-29M20 21v13M28 21v13')], zauber: [P('M6 42L30 18'), P('M34 3l2.5 8.5L45 14l-8.5 2.5L34 25l-2.5-8.5L23 14l8.5-2.5zM13 5l1.5 5L19 11.5 14.5 13 13 18l-1.5-5L7 11.5 11.5 10z', 1)],
	kreis: [K(24, 24, 19), P('M24 5l19 19-19 19L5 24z'), K(24, 5, 3, 1), K(43, 24, 3, 1), K(24, 43, 3, 1), K(5, 24, 3, 1)],
	raster: [0, 1, 2].flatMap((j) => [0, 1, 2, 3].map((i) => R(4 + i * 10.5, 9 + j * 10.5, 8, 8, 2, (i * 3 + j * 2) % 4 === 0))), klang: [P('M10 6v10M10 28v14M24 6v20M24 38v4M38 6v4M38 22v20'), K(10, 22, 5), K(24, 32, 5), K(38, 16, 5)], schere: [K(11, 12, 6), K(11, 36, 6), P('M16 16l26 20M16 32L42 12')], lied: [R(4, 9, 17, 12, 3, 1), R(25, 9, 19, 12, 3), R(4, 27, 26, 12, 3), R(34, 27, 10, 12, 3, 1)], noten: [R(5, 9, 15, 7, 2, 1), R(18, 21, 12, 7, 2, 1), R(30, 33, 13, 7, 2, 1)], tasten: [R(5, 8, 38, 32, 4), P('M18 40V26M30 40V26'), R(13.5, 8, 8, 18, 1, 1), R(26.5, 8, 8, 18, 1, 1)], band: [R(4, 10, 40, 28, 5), K(16, 23, 5), K(32, 23, 5), P('M13 38l3-6h16l3 6')],
	liste: [P('M18 12h25M18 24h25M18 36h25M6 7v10l7-5zM7 24h2M7 36h2')], uhr: [K(24, 24, 18), P('M24 13v11l8 6')], stift: [P('M8 40l3-11L33 7l8 8-22 22z')],
	kick: [K(24, 22, 16), K(24, 22, 6, 1), P('M12 34l-5 9M36 34l5 9')], snare: [['ellipse', { cx: 24, cy: 24, rx: 16, ry: 6 }], P('M8 24v12c0 3 7 6 16 6s16-3 16-6V24M14 5l9 14M36 5l-8 14')], becken: [P('M5 13c12-6 26-6 38 0M5 18c12 6 26 6 38 0M24 5v30M24 35l-10 9M24 35l10 9M24 35v9')], klatschen: [P('M14 44c-6-4-8-14-7-24M12 26L22 9l4 3-6 12M20 24L33 8l4 4-11 15M26 27l13-9 3 4-13 12c-3 6-8 10-15 10')], ton: [P('M4 24c5-22 10-22 14 0s9 22 14 0 8-16 12-8')], welle: [welle],
}
export function zeichen(name) {
	const bau = ([tag, werte, ...kinder]) => { const e = document.createElementNS(SVG, tag); for (const [k, w] of Object.entries(werte || {})) e.setAttribute(k, w); e.append(...kinder.map(bau)); return e }
	return bau(['svg', { viewBox: '0 0 48 48', class: 'zeichen', 'aria-hidden': 'true' }, ...(Z[name] || Z.welle)])
}
export const ZEICHEN = Object.keys(Z)

// Womit ein Pad klingt, zeigt seine Farbe und sein Zeichen. Erkannt wird es am Namen des Klangs.
const ARTEN = [['kick', /kick|bass ?drum/i], ['klatschen', /klatsch|clap/i], ['snare', /snare|rim|holzblock|clave/i], ['becken', /hat|becken|ride|crash|tamburin|shaker|kuhglocke|metall/i]]
export const klangart = (ton, name) => !ton ? 'leer' : ton.art === 'sample' ? 'eigen' : ARTEN.find(([, r]) => r.test(name))?.[0] || 'ton'
export const ZU_ART = { eigen: 'welle', leer: 'plus' }

// Hülle für Titel ohne Bild: aus dem Namen gerechnet, damit derselbe Titel immer gleich aussieht. A-Orange und B-Blau kommen nicht vor.
const PAARE = [['#f3c74b', '#5b2a86'], ['#e8708a', '#2b2140'], ['#8fd6b4', '#6b2a4a'], ['#c9b6ff', '#1e3b4d'], ['#ffe9c2', '#a83a52'], ['#b8e04a', '#33323a'], ['#f5a6c9', '#40356f']]
const FORMEN = [[K(14, 14, 10, 1), K(36, 34, 17, 1)], [P('M0 48V36h12V24h12V12h12V0h12v48z', 1)], [P('M0 6h48v7H0zM0 21h48v7H0zM0 36h48v7H0z', 1)], [P('M0 0l48 48H0zM30 0h18v18z', 1)]]
export const nummer = (text) => { let n = 7; for (const z of String(text)) n = (n * 31 + z.codePointAt(0)) >>> 0; return n }
export function huelle(titel, bild) {
	const n = nummer(titel), [grund, form] = PAARE[n % PAARE.length], s = zeichen('welle')
	s.setAttribute('class', ''); s.replaceChildren()
	const rechteck = document.createElementNS(SVG, 'rect'); for (const [k, w] of [['width', 48], ['height', 48], ['fill', grund]]) rechteck.setAttribute(k, w)
	s.append(rechteck)
	for (const [tag, werte] of FORMEN[(n >>> 5) % FORMEN.length]) { const e = document.createElementNS(SVG, tag); for (const [k, w] of Object.entries(werte)) if (k !== 'class') e.setAttribute(k, w); e.setAttribute('fill', form); s.append(e) }
	const e = document.createElement('span'); e.className = 'huelle'; e.append(s)
	if (bild) { const b = new Image(); b.loading = 'lazy'; b.decoding = 'async'; b.alt = ''; b.width = b.height = 48; b.onerror = () => b.remove(); b.src = bild; e.append(b) }
	return e
}

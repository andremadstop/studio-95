import test, { before } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { KITS, rechne as trommel } from '../web/kern/trommeln.mjs';
import { TOENE, rechne } from '../web/kern/toene.mjs';

const rate = 48000;
const neu = KITS.slice(4);
const pads = new Map(), stereo = new Map(), zeiten = [];
const alt = '4c01026f529481048b62effc3fafd826dd1eda0f0ed2c010727bf2f4f870ec79';

function messen(name, lang, render) {
	const start = performance.now();
	const klang = render();
	zeiten.push({ name, lang, ms: performance.now() - start });
	return klang;
}

before(() => {
	for (const kit of KITS) {
		for (const p of kit.klaenge) {
			const name = kit.id + '/' + p.id;
			const render = () => trommel(kit.id, p.id, rate);
			pads.set(name, neu.includes(kit) ? messen(name, false, render) : render());
		}
	}
	for (const t of TOENE) {
		stereo.set(t.id, messen(t.id, t.art === 'effekt' && t.dauer > 4, () => rechne(t.id, rate)));
	}
});

function hash(klangliste) {
	const h = createHash('sha256');
	for (const a of klangliste) h.update(a);
	return h.digest('hex');
}

test('Prüfsumme der ersten vier Bänke über alle 64 Float32-Signale', () => {
	const erste = [...pads.values()].slice(0, 64);
	assert.equal(hash(erste), alt);
	assert.notEqual(hash(erste.reverse()), alt);
});

test('Banken, Pad-Plätze, Dämpfung und vollständiger Katalog', () => {
	assert.equal(KITS.length, 12);
	assert.equal(pads.size, 192);
	for (const kit of neu) {
		assert.deepEqual(kit.klaenge.map(p => [p.id, p.choke]), KITS[0].klaenge.map(p => [p.id, p.choke]));
		assert.equal(new Set(kit.klaenge.map(p => p.name)).size, 16);
	}
	assert.ok(TOENE.length >= 40);
	assert.equal(stereo.size, TOENE.length);
	assert.deepEqual(new Set(TOENE.map(t => t.art)), new Set(['akkord', 'flaeche', 'melodie', 'stimme', 'effekt']));
	for (const t of TOENE) {
		assert.ok(t.name && t.id && t.dauer > 0);
		assert.ok(t.art === 'effekt' ? t.grundton === null : Number.isInteger(t.grundton));
	}
	for (const id of ['luftalarm', 'sirene', 'aufstieg-4', 'aufstieg-8', 'einschlag', 'rueckwaertsbecken', 'bandstopp', 'scratch', 'rauschfahrt']) {
		assert.ok(stereo.has(id), id);
	}
	for (const takte of [4, 8]) assert.equal(stereo.get('aufstieg-' + takte).l.length, takte * 2 * rate);
	assert.throws(() => rechne('constructor', rate), RangeError);
	assert.throws(() => trommel('trap', 'leer', rate), RangeError);
	for (const f of [7999, 384001, NaN, Infinity, '48000']) {
		assert.throws(() => rechne('sirene', f), RangeError);
		assert.throws(() => trommel('house', 'kick', f), RangeError);
	}
});

function signal(a) {
	assert.ok(a instanceof Float32Array && a.length > 100);
	let max = 0, summe = 0;
	for (let i = 0; i < a.length; i++) {
		max = Math.max(max, Math.abs(a[i]));
		summe += a[i];
	}
	assert.ok(max > 0.01 && max <= 0.95, 'Spitze ' + max);
	assert.ok(a[0] === 0 && a.at(-1) === 0 && Math.abs(a[1]) < 0.03 && Math.abs(a.at(-2)) < 0.003, 'Rand');
	assert.ok(Math.abs(summe / a.length) < 1e-7, 'Gleichanteil');
	return { max, dc: Math.abs(summe / a.length) };
}

test('Spitze, Gleichanteil, Ränder, Stereo und Reproduzierbarkeit', t => {
	let spitze = 0, dc = 0;
	function pruefe(a) {
		const m = signal(a);
		spitze = Math.max(spitze, m.max);
		dc = Math.max(dc, m.dc);
	}
	for (const kit of neu) {
		for (const p of kit.klaenge) {
			const a = pads.get(kit.id + '/' + p.id);
			pruefe(a);
			assert.deepEqual(a, trommel(kit.id, p.id, rate));
		}
	}
	for (const ton of TOENE) {
		const { l, r } = stereo.get(ton.id);
		assert.equal(l.length, Math.round(ton.dauer * rate));
		assert.equal(r.length, l.length);
		pruefe(l);
		pruefe(r);
		assert.notDeepEqual(l, r);
		assert.deepEqual({ l, r }, rechne(ton.id, rate));
	}
	const kopie = pads.get('house/kick').slice();
	for (const [i, x] of [[0, 0.4], [1, 0.3], [kopie.length - 1, -0.5], [500, NaN], [500, 0.96]]) {
		assert.throws(() => signal(kopie.with(i, x)));
	}
	assert.throws(() => signal(kopie.map((x, i) => i > 50 && i < 5000 ? x + 0.002 : x)), /Gleichanteil/);
	assert.throws(() => signal(new Float32Array(400)), /Spitze/);
	t.diagnostic('Spitze ' + spitze.toFixed(3) + ', höchster absoluter Mittelwert ' + dc.toExponential(2));
});

// K-Gewichtung bei 48 kHz, lautestes 400-ms-Fenster mit Stille am Ende.
function gewichtet(a) {
	const y = new Float64Array(a);
	for (const [b0, b1, b2, a1, a2] of [
		[1.53512485958697, -2.69169618940638, 1.19839281085285, -1.69065929318241, 0.73248077421585],
		[1, -2, 1, -1.99004745483398, 0.99007225036621]
	]) {
		let u = 0, v = 0;
		for (let i = 0; i < y.length; i++) {
			const x = y[i];
			y[i] = b0 * x + u;
			u = b1 * x - a1 * y[i] + v;
			v = b2 * x - a2 * y[i];
		}
	}
	let summe = 0, max = 0;
	const n = 19200;
	for (let i = 0; i < y.length; i++) {
		summe += y[i] ** 2 - (i < n ? 0 : y[i - n] ** 2);
		max = Math.max(max, summe);
	}
	return 10 * Math.log10(max / n) - 0.691;
}

function spanne(signale) {
	const db = signale.map(gewichtet);
	return Math.max(...db) - Math.min(...db);
}

test('K-gewichtete Lautheit beider Kicks, Snares und Hats pro Kit', t => {
	for (const kit of neu) {
		const a = kit.klaenge.slice(0, 6).map(p => pads.get(kit.id + '/' + p.id));
		const db = spanne(a);
		assert.ok(db <= 8, kit.id);
		assert.ok(spanne([...a, a[0].map(x => x / 5)]) > 8);
		t.diagnostic(kit.id + ' ' + db.toFixed(2) + ' dB');
	}
});

// Wurzel der Energie in breiter werdenden Zeitfenstern sowie Terzbändern.
// Beide Vektoren auf Länge eins bringen, damit andere Pegel nichts vortäuschen.
function signatur(a) {
	const zeit = [], spektrum = [];
	for (let ab = 0, breite = 192; ab < 16 * rate; breite = Math.ceil(breite * 1.18)) {
		let e = 0;
		const ende = Math.min(ab + breite, a.length);
		for (let i = ab; i < ende; i++) e += a[i] ** 2;
		zeit.push(Math.sqrt(e));
		ab += breite;
	}
	for (let f = 40; f < 19000; f *= 2 ** (1 / 3)) {
		const w = 2 * Math.PI * f / rate, alpha = Math.sin(w) / 8;
		const b = alpha / (1 + alpha), c = 2 * Math.cos(w) / (1 + alpha), d = (alpha - 1) / (1 + alpha);
		let u = 0, v = 0, e = 0;
		for (let i = 0; i < a.length; i++) {
			const x = b * a[i], y = x + u;
			u = c * y + v;
			v = d * y - x;
			e += y * y;
		}
		spektrum.push(Math.sqrt(e));
	}
	function norm(v) {
		const laenge = Math.hypot(...v);
		return v.map(x => x / laenge);
	}
	return [norm(spektrum), norm(zeit)];
}

function abstand(a, b) {
	return a.map((v, k) => Math.hypot(...v.map((x, i) => x - b[k][i])));
}

function verschieden([spektrum, zeit], gleicherPlatz) {
	return Math.hypot(spektrum, zeit) >= 0.2 && (!gleicherPlatz || Math.min(spektrum, zeit) >= 0.03);
}

function vergleiche(t, liste, start) {
	let min = Infinity, paar, anzahl = 0;
	for (let i = start; i < liste.length; i++) {
		const [name, a] = liste[i];
		for (let j = 0; j < i; j++) {
			const [titel, b] = liste[j];
			const [spektrum, zeit] = abstand(a, b);
			const gleicherPlatz = name.includes('/') && name.split('/')[1] === titel.split('/')[1];
			assert.ok(verschieden([spektrum, zeit], gleicherPlatz), name + ' und ' + titel);
			const d = Math.hypot(spektrum, zeit);
			if (d < min) {
				min = d;
				paar = [name, titel, spektrum.toFixed(3), zeit.toFixed(3)];
			}
			anzahl++;
		}
	}
	t.diagnostic(anzahl + ' Paare, kleinster Abstand ' + min.toFixed(3) + ' bei ' + paar.join(' '));
}

test('Abstände aller neuen Pads untereinander und zum Altbestand, Stereokatalog in Mono', t => {
	vergleiche(t, [...pads].map(([name, a]) => [name, signatur(a)]), 64);
	vergleiche(t, [...stereo].map(([id, { l, r }]) => [id, signatur(l.map((x, i) => (x + r[i]) / 2))]), 0);
	const a = pads.get('trap/snare');
	const kopie = a.map(x => -0.3 * x);
	assert.ok(!verschieden(abstand(signatur(a), signatur(kopie)), false));
	// Nur die Frequenz ändern, die Hüllkurve bleibt gleich.
	const sinus = f => signatur(Float32Array.from({ length: rate }, (_, i) =>
		Math.sin(2 * Math.PI * f * i / rate) * Math.exp(-5 * i / rate)));
	const umgestimmt = abstand(sinus(2000), sinus(4000));
	assert.ok(umgestimmt[0] > 0.2 && !verschieden(umgestimmt, true));
});

// Phasendrift in zwei überlappenden Hann-Fenstern, bezogen auf die Sollfrequenz.
function cent(a, note, ab, fs = rate) {
	const f = 440 * 2 ** ((note - 69) / 12);
	const n = Math.round(fs * 0.19), schritt = Math.round(fs * 0.053);
	function phase(start) {
		let x = 0, y = 0;
		for (let i = 0; i < n; i++) {
			const w = 2 * Math.PI * f * (i + start) / fs;
			const wert = a[i + start] * (1 - Math.cos(2 * Math.PI * i / n));
			x += wert * Math.cos(w);
			y -= wert * Math.sin(w);
		}
		assert.ok(Math.hypot(x, y) / n > 0.003, 'Ton fehlt ' + note);
		return Math.atan2(y, x);
	}
	const start = Math.round(fs * ab);
	const d = phase(start + schritt) - phase(start);
	const delta = Math.atan2(Math.sin(d), Math.cos(d)) * fs / (2 * Math.PI * schritt);
	return Math.abs(1200 * Math.log2(1 + delta / f));
}

test('Stimmung aller Bässe und Grundtöne sowie der Akkordstimmen', t => {
	const akkorde = {
		'piano-cmaj7': [7, 11, 16], 'piano-dm9': [7, 10, 15, 26], 'piano-em7': [10, 15, 19],
		'piano-f6': [4, 9, 19], 'piano-g9': [4, 10, 14], 'piano-am7': [7, 15, 22],
		'orgel-c': [4, 7], 'orgel-dm': [7, 15], 'orgel-g7': [10, 16, 19], 'orgel-am': [3, 7, 12],
		'bogen-c': [12, 19, 28], 'bogen-d': [7, 15, 24], 'bogen-f': [7, 11, 16],
		'bogen-g': [12, 17, 19], 'bogen-a': [7, 15, 24],
		'blech-c': [4, 10], 'blech-d': [3, 7], 'blech-f': [7, 16], 'blech-g': [4, 7, 10]
	};
	let max = 0, anzahl = 0;
	function pruefe(id, a, note, ab) {
		const fehler = cent(a, note, ab);
		assert.ok(fehler <= 3, id + ' Note ' + note + ' um ' + fehler + ' Cent');
		max = Math.max(max, fehler);
		anzahl++;
	}
	for (const kit of neu) pruefe(kit.id, pads.get(kit.id + '/bass'), 36, 0.38);
	for (const { id, art, grundton } of TOENE) {
		if (art === 'effekt') continue;
		const { l, r } = stereo.get(id);
		for (const intervall of [0, ...(akkorde[id] ?? [])]) {
			for (const kanal of [l, r]) pruefe(id, kanal, grundton + intervall, art === 'flaeche' ? 0.72 : 0.11);
		}
	}
	const falsch = Float32Array.from({ length: rate }, (_, i) => Math.sin(2 * Math.PI * 442 * i / rate));
	assert.ok(cent(falsch, 69, 0.2) > 3);
	assert.throws(() => cent(new Float32Array(rate), 69, 0.2), /fehlt/);
	t.diagnostic(anzahl + ' Messungen, größte Abweichung ' + max.toFixed(3) + ' Cent');
});

test('Trap mit langer gleitender 808 und sechs schnellen Hat-Schlägen', () => {
	function gleitet(a) {
		let wechsel = 0;
		for (let i = 0.03 * rate; i < 0.11 * rate; i++) {
			if (a[i] <= 0 && a[i + 1] > 0) wechsel++;
		}
		return wechsel >= 7 && a.length >= 3 * rate && cent(a, 36, 2) < 3;
	}
	const bass = pads.get('trap/bass');
	assert.ok(gleitet(bass));
	const ohneGleiten = bass.slice();
	ohneGleiten.copyWithin(0, 0.35 * rate, 0.65 * rate);
	assert.ok(!gleitet(ohneGleiten));
	function wirbel(a) {
		let schlaege = 0;
		for (let i = 0; i < 6; i++) {
			const start = i * rate / 24;
			let anschlag = 0, ende = 0;
			for (let j = 0; j < 420; j++) {
				anschlag += a[start + j] ** 2;
				ende += a[start + j + 1500] ** 2;
			}
			if (anschlag > 1 && anschlag > 3 * ende) schlaege++;
		}
		return schlaege;
	}
	assert.equal(wirbel(pads.get('trap/perk1')), 6);
	assert.notEqual(wirbel(pads.get('trap/hat-offen')), 6);
});

test('Laufzeit pro Klang bei 48 kHz', t => {
	const passt = ({ ms, lang }) => ms <= (lang ? 500 : 150);
	for (const lang of [false, true]) {
		const liste = zeiten.filter(z => z.lang === lang);
		const max = liste.reduce((a, b) => a.ms > b.ms ? a : b);
		t.diagnostic(liste.length + ' Klänge, höchstens ' + max.ms.toFixed(2) + ' ms (' + max.name + ')');
		assert.ok(passt(max), JSON.stringify(max));
		assert.ok(!passt({ lang, ms: lang ? 501 : 151 }));
	}
});

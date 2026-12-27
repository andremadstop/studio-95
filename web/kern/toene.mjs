import { ausgleichen } from './trommeln.mjs';

// Grundton als MIDI-Note (60 = C4), bei Geräuschen und Fahrten null. Dauer in Sekunden.
export const TOENE = [];
const rezepte = new Map();
const kreis = 2 * Math.PI;
const hz = note => 440 * 2 ** ((note - 69) / 12);

function eintrag(id, name, art, grundton, dauer, spiele) {
	TOENE.push({ id, name, art, grundton, dauer });
	rezepte.set(id, { dauer, spiele });
}

export function rechne(id, rate) {
	const rezept = rezepte.get(id);
	if (!rezept) throw new RangeError('Unbekannter Klang');
	if (!Number.isFinite(rate) || rate < 8000 || rate > 384000) throw new RangeError('Abtastrate');
	const { dauer, spiele } = rezept;
	const l = new Float32Array(Math.round(rate * dauer)), r = new Float32Array(l.length);
	let saat = 731;
	for (const c of id) saat = Math.imul(saat, 31) + c.charCodeAt(0);
	function rauschen() {
		saat ^= saat << 13;
		saat ^= saat >>> 17;
		saat ^= saat << 5;
		return saat / 2147483648;
	}

	// Gedämpfter Drehzeiger. Nur eine Winkelberechnung je Teilton.
	function ton(f, pegel, tau, pan, an = 0.003, ab = 0, phase = 0) {
		if (f > rate * 0.46) return;
		const w = kreis * f / rate, d = Math.exp(-1 / (tau * rate));
		const cos = d * Math.cos(w), sin = d * Math.sin(w);
		const start = Math.round(ab * rate), ende = Math.min(l.length, start + Math.ceil(8 * tau * rate));
		const links = Math.sqrt(1 - pan), rechts = Math.sqrt(1 + pan);
		let x = pegel * Math.cos(phase), y = pegel * Math.sin(phase);
		const schritt = 1 / (rate * an);
		for (let i = start; i < ende; i++) {
			const wert = y * Math.min(1, (i - start) * schritt);
			l[i] += links * wert;
			r[i] += rechts * wert;
			const alt = x;
			x = cos * x - sin * y;
			y = sin * alt + cos * y;
		}
	}

	spiele({ l, r, rate, dauer, ton, rauschen });
	// Kurze, gegenläufige Raumreflexionen auch bei mittigen Signalen.
	const links = Math.round(0.0131 * rate), rechts = Math.round(0.0197 * rate);
	for (let i = l.length - 1; i >= rechts; i--) {
		l[i] += 0.14 * r[i - links];
		r[i] += 0.12 * l[i - rechts];
	}
	const faktor = 0.91 / Math.max(ausgleichen(l, rate), ausgleichen(r, rate));
	for (let i = 0; i < l.length; i++) {
		l[i] *= faktor;
		r[i] *= faktor;
	}
	return { l, r };
}

// Ausklang vor dem Ende der Aufnahme, Tremolo mit versetzten Stereoseiten.
function huelle({ l, r, rate }, aus, tempo = 0, tiefe = 0) {
	const w = kreis * tempo / rate;
	for (let i = 0; i < l.length; i++) {
		const rest = Math.min(1, (l.length - 1 - i) / (aus * rate));
		const pegel = rest * rest * (3 - 2 * rest);
		const hub = tempo ? tiefe * Math.sin(w * i) : 0;
		l[i] *= pegel * (1 + hub);
		r[i] *= pegel * (1 - hub);
	}
}

function akkorde(instrument, art, liste, stimme, aus, tempo = 0) {
	for (const [id, name, grund, dauer, intervalle] of liste) {
		eintrag(id, instrument + ' ' + name, art, grund, dauer, s => {
			intervalle.forEach((abstand, i) => {
				const pan = [0, -0.46, 0.42, -0.21, 0.64][i];
				stimme(s.ton, hz(grund + abstand), pan, i);
			});
			huelle(s, aus, tempo, 0.16);
		});
	}
}

akkorde('E-Piano', 'akkord', [
	['piano-cmaj7', 'Cmaj7', 48, 2.8, [0, 7, 11, 16]],
	['piano-dm9', 'Dm9', 50, 3.1, [0, 7, 10, 15, 26]],
	['piano-em7', 'Em7', 52, 2.4, [0, 10, 15, 19]],
	['piano-f6', 'F6', 53, 2.6, [0, 4, 9, 19]],
	['piano-g9', 'G9', 55, 2.1, [0, 4, 10, 14]],
	['piano-am7', 'Am7', 45, 3, [0, 7, 15, 22]]
], (ton, f, pan, i) => {
	const ab = i * 0.004;
	ton(f, 1, 0.99, pan, 0.005, ab);
	ton(f * 2, 0.37, 0.44, pan, 0.003, ab);
	ton(f * 3, 0.18, 0.23, -pan, 0.003, ab);
	ton(f * 7, 0.29, 0.066, pan, 0.001, ab);
}, 0.57);

akkorde('Orgel', 'akkord', [
	['orgel-c', 'C-Dur', 60, 1.65, [0, 4, 7]],
	['orgel-dm', 'd-Moll', 50, 1.9, [0, 7, 15]],
	['orgel-g7', 'G7', 55, 1.33, [0, 10, 16, 19]],
	['orgel-am', 'a-Moll', 57, 2, [0, 3, 7, 12]]
], (ton, f, pan) => {
	for (const [n, pegel] of [[1, 1], [2, 0.54], [3, 0.33], [4, 0.16], [6, 0.11]]) {
		ton(n * f, pegel, 9, pan, 0.012);
	}
	ton(f * 5, 0.42, 0.037, -pan);
}, 0.14, 5.7);

akkorde('Streicher', 'flaeche', [
	['bogen-c', 'C-Dur', 48, 3.9, [0, 12, 19, 28]],
	['bogen-d', 'd-Moll', 50, 3.6, [0, 7, 15, 24]],
	['bogen-f', 'Fmaj7', 53, 4, [0, 7, 11, 16]],
	['bogen-g', 'Gsus4', 43, 3.8, [0, 12, 17, 19]],
	['bogen-a', 'a-Moll', 45, 4, [0, 7, 15, 24]]
], (ton, f, pan, i) => {
	for (let n = 1; n <= 9; n++) {
		const seite = n % 2 ? pan - 0.24 : pan + 0.25;
		ton(f * n, 1 / n, 6, seite, 0.27 + 0.043 * n, i * 0.036, n * n);
	}
}, 1.32, 0.43);

akkorde('Bläserstoß', 'akkord', [
	['blech-c', 'C7', 60, 0.57, [0, 4, 10]],
	['blech-d', 'd-Moll', 62, 0.49, [0, 3, 7]],
	['blech-f', 'F-Dur', 53, 0.68, [0, 7, 16]],
	['blech-g', 'G7', 55, 0.52, [0, 4, 7, 10]]
], (ton, f, pan, i) => {
	for (let n = 1; n <= 11; n++) {
		ton(f * n, 1 / Math.sqrt(n), 0.55 / Math.sqrt(n), pan, 0.014 + n * 0.002, 0.003 * i);
	}
}, 0.26);

for (const [name, note] of [['C3', 48], ['D3', 50], ['E3', 52], ['G3', 55], ['A3', 57], ['C4', 60]]) {
	eintrag('saite-' + name.toLowerCase(), 'Gezupfte Saite ' + name, 'melodie', note, 1.84, s => {
		const anschlag = 0.12 + (note - 48) * 0.016;
		for (let n = 1; n <= 17; n++) {
			const pegel = Math.sin(n * Math.PI * anschlag) / n;
			s.ton(hz(note) * n, pegel, 0.52 / n ** 0.74, 0.35 * Math.sin(n), 0.001);
		}
		huelle(s, 0.36);
	});
}

for (const [name, note] of [['C5', 72], ['E5', 76], ['G5', 79], ['A5', 81]]) {
	eintrag('glocke-' + name.toLowerCase(), 'Glocke ' + name, 'melodie', note, 3.62, s => {
		for (const [f, pegel, tau, pan] of [[1, 1, 1.18, 0], [2, 0.37, 0.78, -0.4],
			[2.71, 0.53, 0.42, 0.43], [4.17, 0.21, 0.28, -0.6], [6.32, 0.16, 0.09, 0.24]]) {
			s.ton(hz(note) * f, pegel, tau, pan);
		}
		huelle(s, 0.74);
	});
}

// Die Formanten formen die Obertonstärken, die Tonhöhe bleibt frei wählbar.
for (const [silbe, note, dauer, formanten] of [
	['Ha', 57, 0.52, [810, 1220, 2710]], ['He', 60, 0.63, [460, 2090, 2770]],
	['Hi', 64, 0.44, [310, 2370, 3080]], ['Ho', 55, 0.76, [490, 870, 2510]],
	['Hu', 52, 0.83, [340, 730, 2230]], ['Hö', 62, 0.58, [416, 1510, 2430]]
]) {
	eintrag('stimme-' + silbe.toLowerCase().replace('ö', 'oe'), silbe, 'stimme', note, dauer, s => {
		const f = hz(note);
		for (let n = 1; n * f < 4200; n++) {
			let pegel = 0.39 / n;
			formanten.forEach((mitte, i) => {
				const abstand = (n * f - mitte) / (105 + 32 * i);
				pegel += [1, 0.61, 0.27][i] / (1 + abstand * abstand);
			});
			s.ton(n * f, pegel, dauer * 0.92, 0, 0.043, 0.036, n * 0.4);
		}
		let luft = 0;
		for (let i = 0; i < 0.11 * s.rate; i++) {
			luft += 0.29 * (s.rauschen() - luft);
			const x = luft * Math.sin(Math.PI * i / (0.11 * s.rate));
			s.l[i] += x;
			s.r[i] += x;
		}
		huelle(s, dauer * 0.57);
	});
}

function effekt(id, name, dauer, spiele) {
	eintrag(id, name, 'effekt', null, dauer, spiele);
}

effekt('luftalarm', 'Luftalarm', 2.64, s => {
	// Drei gegeneinander schwebende Hörner mit kurzem Druckabfall.
	for (const ab of [0, 0.39, 0.78]) {
		const lang = ab > 0.5;
		for (const f of [349, 440, 523]) {
			for (let n = 1; n <= 6; n++) {
				s.ton(f * n, 1 / Math.sqrt(n), lang ? 0.43 : 0.083, (f - 440) / 160, 0.014, ab);
			}
		}
	}
	huelle(s, 0.42);
});

effekt('sirene', 'Sirene', 3.8, s => {
	let phase = 0;
	for (let i = 0; i < s.l.length; i++) {
		const t = i / s.rate, hub = Math.sin(kreis * 0.78 * t);
		phase += kreis * (724 + 318 * hub) / s.rate;
		const x = Math.sin(phase) + 0.31 * Math.sin(3 * phase);
		s.l[i] = x * (1 - 0.42 * hub);
		s.r[i] = x * (1 + 0.42 * hub);
	}
	huelle(s, 0.6);
});

// Beweglicher Bandpass mit zwei Integratoren. Die Fahrt öffnet sich im Stereobild.
function fahrt({ l, r, rate, rauschen }, takte) {
	let tief = 0, band = 0, phase = 0;
	const grenze = Math.min(1, 42000 / rate, rate / 42000);
	for (let i = 0; i < l.length; i++) {
		const u = i / l.length;
		const weg = takte ? u : 4 * u * (1 - u);
		const f = (0.012 + 0.91 * weg ** 3) * grenze;
		tief += f * band;
		band += f * (rauschen() - tief - 0.46 * band);
		const breite = rauschen() * 0.17 * weg;
		let x = band;
		if (takte) {
			phase += kreis * (90 + (takte === 4 ? 1210 : 2330) * u ** 3) / rate;
			const puls = Math.sin(kreis * takte * (4 * u + 2 * u * u));
			x = (0.44 * Math.sin(phase) + band) * (0.76 + 0.24 * puls);
		}
		const pegel = takte ? u : weg;
		l[i] = pegel * (x - breite);
		r[i] = pegel * (x + breite);
	}
}

// 4/4 bei 120 BPM. Das Ende liegt genau auf der nächsten Eins.
for (const takte of [4, 8]) {
	effekt('aufstieg-' + takte, 'Aufstieg · ' + takte + ' Takte · 120 BPM', 2 * takte, s => fahrt(s, takte));
}
effekt('rauschfahrt', 'Rauschfahrt', 3.5, s => fahrt(s, 0));

effekt('einschlag', 'Einschlag', 3.21, s => {
	let phase = 0;
	for (let i = 0; i < s.l.length; i++) {
		const t = i / s.rate;
		phase += kreis * (41 + 229 * Math.exp(-t / 0.031)) / s.rate;
		const x = Math.sin(phase) * Math.exp(-t / 0.69);
		const staub = 0.47 * Math.exp(-t / 0.38);
		s.l[i] = x + staub * s.rauschen();
		s.r[i] = x + staub * s.rauschen();
	}
	s.ton(112, 0.32, 0.81, 0, 0.062);
	huelle(s, 0.58);
});

effekt('rueckwaertsbecken', 'Rückwärtsbecken', 2, s => {
	for (let i = 0; i < 13; i++) {
		const f = 1260 + i * 462 + 190 * s.rauschen();
		s.ton(f, 210 / f, 0.31 + 0.14 * s.rauschen(), 0.81 * s.rauschen());
	}
	let vorL = 0, vorR = 0;
	for (let i = 0; i < s.l.length; i++) {
		const x = s.rauschen(), y = s.rauschen(), h = 0.37 * Math.exp(-2.87 * i / s.rate);
		s.l[i] += (x - vorL) * h;
		s.r[i] += (y - vorR) * h;
		vorL = x;
		vorR = y;
	}
	s.l.reverse();
	s.r.reverse();
});

effekt('bandstopp', 'Bandstopp', 1.65, s => {
	let phase = 0;
	for (let i = 0; i < s.l.length; i++) {
		const u = i / s.l.length, tempo = 1 - u * u;
		phase += kreis * 146.83 * tempo / s.rate;
		const x = Math.sin(phase) + 0.46 * Math.sin(2 * phase);
		s.l[i] = tempo * (x + 0.52 * Math.sin(3 * phase));
		s.r[i] = tempo * (x + 0.57 * Math.sin(4 * phase));
	}
});

effekt('scratch', 'Scratch-Muster', 2, s => {
	// Die Nadel fährt vor und zurück. Kurze Schnitte lassen die Umkehrpunkte frei.
	const griffe = [0, 0.25, 0.375, 0.5, 0.75, 1, 1.125, 1.25, 1.5, 1.875];
	for (let j = 1; j < griffe.length; j++) {
		const ab = Math.round(griffe[j - 1] * s.rate), bis = Math.round(griffe[j] * s.rate);
		for (let i = ab; i < bis; i++) {
			const u = (i - ab) / (bis - ab);
			const winkel = Math.PI * u;
			const phase = 53 * Math.PI * (j % 2 ? 1 - Math.cos(winkel) : 1 + Math.cos(winkel));
			const x = Math.sin(winkel) * (Math.sin(phase) + 0.64 * Math.sin(3 * phase) + 0.39 * Math.sin(5 * phase));
			s.l[i] = x * (j % 2 ? 1 : 0.72);
			s.r[i] = x * (j % 2 ? 0.72 : 1);
		}
	}
});

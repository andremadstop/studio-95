const pads = [
    ['kick', 'Kick'], ['kick2', 'Kick 2'], ['snare', 'Snare'], ['snare2', 'Snare 2'],
    ['hat-zu', 'Hat zu'], ['hat-offen', 'Hat offen'], ['klatschen', 'Klatschen'], ['rim', 'Rim'],
    ['tom-tief', 'Tom tief'], ['tom-hoch', 'Tom hoch'], ['perk1', 'Perkussion 1'], ['perk2', 'Perkussion 2'],
    ['becken', 'Becken'], ['ride', 'Ride'], ['effekt', 'Effekt'], ['bass', 'Bass C2']
];

function kit(id, name, namen) {
    return { id, name, klaenge: pads.map(([id, titel], i) => ({
        id, name: namen[i] ?? titel, choke: i === 4 || i === 5 ? 'hat' : null
    })) };
}

export const KITS = [
    kit('boombap', 'Staub und Holz', { 3: 'Ghost-Snare', 10: 'Holzblock', 11: 'Tamburin', 14: 'Becken rückwärts' }),
    kit('maschine-tief', 'Maschine tief', { 0: 'Sub-Kick', 10: 'Kuhglocke', 11: 'Conga', 14: 'Laser' }),
    kit('maschine-hart', 'Maschine hart', { 10: 'Metallschlag', 11: 'Kuhglocke', 14: 'Aufstieg' }),
    kit('strasse', 'Straße', { 10: 'Bongo', 11: 'Clave', 13: 'Shaker', 14: 'Scratch und Knistern' })
];

const kreis = 2 * Math.PI;
const c2 = 440 * 2 ** (-33 / 12);

// Eine Schicht klingt nach fünf Zeitkonstanten fast vollständig aus.
function schichten(daten, rate, saat) {
    function zufall() {
        saat ^= saat << 13;
        saat ^= saat >>> 17;
        saat ^= saat << 5;
        return saat / 2147483648;
    }

    function ton(hz, pegel, tau, hub = 0, fall = 0.012, start = 0, anstieg = 0.0006) {
        if (hz >= rate * 0.48) return;
        const ab = Math.round(start * rate);
        const ende = Math.min(daten.length, ab + Math.ceil(8 * tau * rate));
        for (let i = ab; i < ende; i++) {
            const t = (i - ab) / rate;
            const phase = hz * t + hub * fall * (1 - Math.exp(-t / fall));
            daten[i] += pegel * (1 - Math.exp(-t / anstieg)) * Math.exp(-t / tau) * Math.sin(kreis * phase);
        }
    }

    // Bandpass mit regelbarer Güte. Ein zweites Band liefert den Anschlag.
    function band(hz, q, pegel, tau, start = 0, anstieg = 0.0004) {
        const w = kreis * Math.min(0.44, hz / rate);
        const alpha = Math.sin(w) / (2 * q);
        const b = alpha / (1 + alpha);
        const a1 = 2 * Math.cos(w) / (1 + alpha);
        const a2 = (alpha - 1) / (1 + alpha);
        const ab = Math.round(start * rate);
        const ende = Math.min(daten.length, ab + Math.ceil(8 * tau * rate));
        let z1 = 0, z2 = 0;
        for (let i = ab; i < ende; i++) {
            const t = (i - ab) / rate;
            const x = b * zufall();
            const y = x + z1;
            z1 = a1 * y + z2;
            z2 = a2 * y - x;
            daten[i] += pegel * y * (1 - Math.exp(-t / anstieg)) * Math.exp(-t / tau);
        }
    }

    function metall(hz, tau, pegel, start = 0) {
        for (const f of [1, 1.183, 1.407, 1.547, 1.932, 2.084, 2.393, 2.917, 3.14, 3.878]) {
            ton(hz * f, pegel / f, tau / Math.sqrt(f), 85 * f, 0.003, start + 0.001 * zufallPositiv());
        }
    }
    function zufallPositiv() {
        return (1 + zufall()) * 0.5;
    }
    return { ton, band, metall, zufall: zufallPositiv };
}

function trommel(s, k, pad) {
    const { ton, band } = s;
    const zwei = pad % 2;
    if (pad <= 1) {
        const hz = (zwei ? [78, 54, 65, 69] : [58, 45, 52, 50])[k];
        const tau = (zwei ? [0.063, 0.135, 0.084, 0.071] : [0.093, 0.34, 0.121, 0.105])[k];
        ton(hz, 1, tau, [49, 88, 158, 97][k], [0.021, 0.016, 0.012, 0.018][k]);
        ton(hz * [1.61, 2, 2, 1.8][k], [0.46, 0.13, 0.36, 0.52][k], tau * 0.45, 80);
        ton(340, 0.25, 0.009, 620, 0.002);
        band(280, 1.3, k === 0 ? 1.7 : 0.65, 0.04);
        band([1300, 2100, 4400, 2600][k], 0.85, [0.7, 0.6, 2.2, 1.3][k], zwei ? 0.012 : 0.005);
    } else if (pad <= 3) {
        const ghost = k === 0 && zwei;
        const hz = [178, 191, 212, 166][k] * (zwei ? 1.24 : 1);
        const tau = [0.059, 0.09, 0.071, 0.044][k] * (ghost ? 0.64 : zwei ? 1.25 : 1);
        ton(hz, ghost ? 0.38 : 0.86, tau * 0.75, ghost ? 12 : 65);
        ton(hz * [1.56, 1.74, 1.45, 1.61][k], 0.42, tau, 26);
        ton(hz * 3.72, 0.22, 0.016, 63);
        band(1650, 1.2, 1.5, tau * 0.8);
        band([4900, 6400, 7300, 3700][k], 0.85, zwei ? 1.7 : 2.3, tau, 0.002);
        band(3600, 0.65, ghost ? 0.35 : 2.8, 0.006);
    } else if (pad === 6) {
        const luecke = [0.013, 0.009, 0.011, 0.016][k];
        for (let i = 0; i < 4; i++) {
            band(1040 + k * 160 + i * 120, 1.6, 2.8, 0.005, i * luecke);
            band(4200, 0.8, 1.4, 0.004, i * luecke + 0.001);
        }
        band(1650, 1, 1.6, [0.068, 0.095, 0.12, 0.049][k], 3 * luecke, 0.004);
    } else if (pad === 7) {
        const hz = [482, 706, 533, 394][k];
        ton(hz, 0.65, 0.029, 80, 0.001);
        ton(2.42 * hz, 1, 0.015, 220, 0.002);
        ton(3.13 * hz, 0.5, 0.022);
        band(2900, 1, 1.8, 0.005);
    } else {
        const hz = [96, 81, 114, 132][k] * (zwei ? 1.49 : 1);
        const tau = [0.135, 0.192, 0.103, 0.084][k];
        ton(hz, 1, tau, hz * 0.48, 0.034);
        ton(hz * 1.59, 0.42, tau * 0.57, 55, 0.023);
        ton(hz * 2.37, 0.23, tau * 0.31, 100);
        band(680, 1.5, 1.1, 0.024);
        band(3100, 1, 0.9, 0.006);
    }
}

function blech({ metall, ton, band, zufall }, k, pad) {
    if (pad === 13 && k === 3) {
        for (let i = 0; i < 38; i++) {
            const t = 0.09 * zufall();
            band(4400 + 3000 * zufall(), 1.7, 0.6, 0.008, t, 0.001);
        }
        band(3800, 0.7, 0.9, 0.049, 0.014, 0.018);
        return;
    }
    const ride = pad === 13;
    const tau = pad === 4 ? [0.032, 0.025, 0.018, 0.038][k]
        : pad === 5 ? [0.134, 0.18, 0.227, 0.108][k] : [0.37, 0.29, 0.41, 0.24][k];
    const hz = [3180, 4060, 4780, 2720][k] * (pad >= 12 ? 0.54 : 1);
    metall(hz, tau, [0.12, 0.32, 0.21, 0.14][k]);
    band(hz * 1.3, 2.4, 1.25, tau, 0, pad === 12 ? 0.017 : 0.001);
    band(hz * 2.2, 1.3, ride ? 0.74 : 1.75, tau * 0.71);
    band(8300, 1.1, 1.7, 0.009);
    if (ride) {
        ton(hz * 0.52, 0.51, 0.22, 45);
        ton(hz * 0.83, 0.39, 0.31, 14);
    }
}

function perkussion({ ton, band, metall }, k, pad) {
    if ((k === 1 && pad === 10) || (k === 2 && pad === 11)) {
        const hz = k === 1 ? 540 : 670;
        for (const f of [hz, hz * 1.485]) {
            ton(f, 0.8, 0.113, 15, 0.004);
            ton(f * 3, 0.21, 0.05);
            ton(f * 5, 0.08, 0.03);
        }
        band(2300, 2, 1.2, 0.007);
    } else if (k === 0 && pad === 11) {
        for (const t of [0, 0.009, 0.024, 0.061]) {
            metall(2540 + 3100 * t, 0.052, 0.19, t);
            band(7800, 1.1, 1, 0.044, t);
        }
    } else if (k === 2) {
        metall(712, 0.141, 0.48);
        band(4100, 1.3, 1, 0.016);
    } else {
        const holz = k === 0 || pad === 11 && k === 3;
        const hz = holz ? (k === 0 ? 765 : 1320) : (k === 1 ? 225 : 361);
        const tau = holz ? 0.029 : 0.092;
        ton(hz, 1, tau, hz * 0.31, holz ? 0.002 : 0.022);
        ton(hz * 1.72, 0.52, tau * 0.56, 170);
        band(holz ? 2500 : 980, 1.6, 1.8, 0.008);
    }
}

function effekt({ ton, band, metall, zufall }, k) {
    if (k === 0) {
        metall(1850, 0.19, 0.23);
        band(2600, 1, 1.15, 0.18);
        band(7600, 1.1, 1.5, 0.125);
    } else if (k === 1) {
        ton(82, 1, 0.132, 1900, 0.052);
        ton(164, 0.37, 0.099, 3800, 0.052);
        band(4700, 1.4, 1.5, 0.016);
    } else if (k === 2) {
        for (let i = 0; i < 34; i++) {
            const hz = 190 * 2 ** (i / 7);
            band(hz, 3, 1, 0.047, i * 0.021, 0.012);
            ton(hz, 0.13, 0.027, -hz * 0.25, 0.028, i * 0.021, 0.008);
        }
    } else {
        for (const start of [0, 0.143, 0.231]) {
            const rueck = start === 0.143;
            for (let f = 1; f <= 5; f++) {
                ton((rueck ? 620 : 89) * f, 0.6 / f, rueck ? 0.028 : 0.054,
                    (rueck ? -510 : 830) * f, 0.041, start, 0.004);
            }
            band(1850, 1.8, 1.3, 0.045, start);
        }
        for (let i = 0; i < 42; i++) band(4400, 0.8, 2.5 * zufall(), 0.001, 0.56 * zufall(), 0.00006);
    }
}

function faerbe(daten, rate, k, spitze) {
    const raum = [0.26, 0.055, 0.11, 0.16][k];
    const drive = [1.32, 1.02, 1.68, 1.45][k];
    const a = 1 - Math.exp(-kreis * [5400, 11800, 17500, 8300][k] / rate);
    const d1 = Math.round(rate * 0.0073), d2 = Math.round(rate * 0.0127), d3 = Math.round(rate * 0.0231);
    let tief = 0, halt = 0, max = 0, phase = 1;
    // Rückwärts mischen, damit nur der Direktschall reflektiert wird.
    for (let i = daten.length - 1; i >= d1; i--) {
        daten[i] += raum * (daten[i - d1] - (i >= d2 ? 0.72 * daten[i - d2] : 0)
            + (i >= d3 ? 0.53 * daten[i - d3] : 0));
    }
    for (let i = 0; i < daten.length; i++) {
        let x = Math.tanh(drive * daten[i]);
        if (k === 3) {
            // Kurze Haltestufen und zwölf Bit wie bei einem alten Sampler.
            if (phase >= 1) {
                halt = Math.round(2047 * x) / 2047;
                phase -= 1;
            }
            phase += Math.min(1, 23600 / rate);
            x = halt;
        }
        tief += a * (x - tief);
        if (Math.abs(tief) < 1e-20) tief = 0;
        daten[i] = tief * Math.min(1, i / (rate * 0.0003), (daten.length - 1 - i) / (rate * 0.016));
        max = Math.max(max, Math.abs(daten[i]));
    }
    for (let i = 0; i < daten.length; i++) daten[i] *= spitze / max;
}

export function rechne(kitId, klangId, rate) {
    const k = KITS.findIndex(kit => kit.id === kitId);
    const pad = KITS[k]?.klaenge.findIndex(klang => klang.id === klangId);
    if (k < 0 || pad < 0) throw new RangeError('Unbekannter Klang');
    if (!Number.isFinite(rate) || rate < 8000 || rate > 384000) throw new RangeError('Abtastrate');
	if (k >= 4) return neuesPad(k - 4, pad, rate);
    const dauer = [k === 1 ? 2 : 0.74, 0.78, 0.55, 0.62, 0.23, 1.19, 0.69, 0.2,
        1, 1, 0.75, 0.72, 2.1, k === 3 ? 0.35 : 1.91, 0.96, 1.42][pad];
    const daten = new Float32Array(Math.round(rate * dauer));
    const s = schichten(daten, rate, 0x4f31c7 + k * 113 + pad * 1013);
    if (pad === 4 || pad === 5 || pad === 12 || pad === 13) blech(s, k, pad);
    else if (pad === 10 || pad === 11) perkussion(s, k, pad);
    else if (pad === 14) {
        effekt(s, k);
        if (k === 0) daten.reverse();
    } else if (pad === 15) {
        s.ton(c2, 1, 0.39, 0, 0.01, 0, 0.004);
        s.ton(2 * c2, [0.48, 0.08, 0.31, 0.6][k], 0.23);
        s.ton(3 * c2, [0.22, 0.06, 0.52, 0.31][k], 0.16);
        s.band([790, 390, 1900, 1400][k], 1.6, 0.43, 0.012);
    } else trommel(s, k, pad);
    const pegel = [0.94, 0.92, 0.92, k === 0 ? 0.41 : 0.88, 0.58, 0.63, 0.8, 0.74,
        0.86, 0.84, 0.78, 0.76, 0.68, 0.64, 0.74, 0.88][pad];
    faerbe(daten, rate, k, pegel);
    return daten;
}

// Neue Bänke verwenden dieselben Pad-Plätze und die vorhandenen Grundschichten.
// Die Position in der Liste legt auch die feste Saat für jedes Pad fest.
const baenke = [];

function bank(id, name, farbe, rezepte) {
	KITS.push(kit(id, name, rezepte.map(([titel]) => titel)));
	baenke.push({ farbe, rezepte });
}

// Pegel je Halbwelle ausgleichen. So bleiben Pausen und die beiden Ränder still.
export function ausgleichen(daten, rate) {
	let summe = 0, betrag = 0;
	const an = rate * 0.0007, aus = rate * 0.018;
	for (let i = 0; i < daten.length; i++) {
		const x = daten[i] *= Math.min(1, i / an, (daten.length - 1 - i) / aus);
		summe += x;
		betrag += Math.abs(x);
	}
	const anteil = betrag ? summe / betrag : 0;
	let max = 0;
	for (let i = 0; i < daten.length; i++) {
		daten[i] -= anteil * Math.abs(daten[i]);
		max = Math.max(max, Math.abs(daten[i]));
	}
	return max;
}

function neuesPad(k, pad, rate) {
	const { farbe, rezepte } = baenke[k];
	const [, dauer, spiele, spitze = 0.76] = rezepte[pad];
	const a = new Float32Array(Math.round(rate * dauer));
	const s = schichten(a, rate, 0x5bad31 + k * 731 + pad * 1921);
	const { ton, band, zufall } = s;

	// Zwei Felle mit verschieden schnellem Spannungsabfall.
	function fell(hz, tau, hub, fall, teil, staerke, ab = 0) {
		ton(hz, 1, tau, hub, fall, ab);
		ton(hz * teil, staerke, tau * 0.53, hub * teil, fall * 0.61, ab);
	}

	// Mehrere Hände, die letzte trägt den Raum.
	function haende(zeiten, hz, breite, raum) {
		for (const ab of zeiten) {
			band(hz * (0.9 + 0.3 * zufall()), 1.8, 3, breite, ab);
			band(hz * 3.2, 1, 1.3, breite * 0.65, ab + 0.001);
		}
		band(hz * 1.35, 0.9, 1.6, raum, zeiten.at(-1), 0.003);
	}

	// Einzelne Körner treffen erst nach und nach auf die Schale.
	function rieseln(hz, laenge, anzahl, tau, ab = 0) {
		for (let i = 0; i < anzahl; i++) {
			const t = zufall();
			band(hz * (0.7 + 0.8 * zufall()), 2, 0.3 + Math.sin(Math.PI * t), tau, ab + laenge * t);
		}
	}
	spiele({ ...s, fell, haende, rieseln, a, rate });

	const [drive, grenze, raum, ms] = farbe;
	const filter = 1 - Math.exp(-kreis * grenze / rate);
	const abstand = Math.round(ms * rate / 1000);
	let tief = 0;
	for (let i = 0; i < a.length; i++) {
		const x = drive * a[i];
		const weich = x / Math.sqrt(1 + x * x);
		tief += filter * (weich - tief);
		a[i] = tief + (i >= abstand ? raum * a[i - abstand] : 0);
	}
	const faktor = spitze / ausgleichen(a, rate);
	for (let i = 0; i < a.length; i++) a[i] *= faktor;
	return a;
}

// Titel, Länge in Sekunden, Schichten, optionale Spitze. Farbe = Sättigung,
// Tiefpass in Hz, Anteil und Laufzeit der ersten Reflexion in ms.
bank('boom-warm', 'Boom Bap warm', [1.9, 4700, 0.22, 16], [
	['Filz-Kick', 0.68, ({ fell, band }) => {
		fell(61, 0.107, 42, 0.028, 1.48, 0.57);
		band(185, 2, 1.7, 0.051); band(960, 1, 1.2, 0.013);
	}, 0.93],
	['Kissen-Kick', 0.46, ({ ton, band }) => {
		ton(77, 1, 0.061, 21, 0.04); ton(222, 0.36, 0.029, 54);
		band(510, 0.8, 1.5, 0.032);
	}, 0.92],
	['Keller-Snare', 0.65, ({ fell, band }) => {
		fell(169, 0.085, 54, 0.019, 1.51, 0.47);
		band(1130, 1.7, 1.9, 0.084); band(5890, 1, 4, 0.06, 0.004);
	}, 0.7],
	['Besen-Snare', 0.51, ({ ton, rieseln, band }) => {
		ton(202, 0.48, 0.051, 19); rieseln(3210, 0.078, 29, 0.012);
		band(1700, 0.8, 1.6, 0.06, 0, 0.021);
	}, 0.64],
	['Hat zu · Samt', 0.23, ({ band, ton }) => {
		band(4860, 1.3, 2, 0.039); band(8820, 2, 1.8, 0.017); ton(3150, 0.13, 0.012);
	}, 0.62],
	['Hat offen · Atem', 0.89, ({ band, rieseln }) => {
		band(3900, 3, 1.4, 0.19, 0, 0.011); band(6710, 1.3, 2, 0.111);
		rieseln(5800, 0.033, 9, 0.005);
	}, 0.57],
	['Hofklatschen', 0.74, ({ haende }) => haende([0, 0.017, 0.023, 0.041, 0.059], 810, 0.009, 0.102)],
	['Stock auf Holz', 0.29, ({ ton, band }) => {
		ton(395, 0.8, 0.032); ton(958, 1, 0.02, 75); band(1860, 1, 1.6, 0.013);
	}],
	['Standtom', 1.04, ({ fell, band }) => { fell(88, 0.148, 32, 0.059, 1.46, 0.5); band(338, 2, 1.6, 0.051); }],
	['Tom mit Tuch', 0.55, ({ fell, band }) => { fell(159, 0.072, 65, 0.021, 2.2, 0.21); band(1080, 1, 2.1, 0.02); }],
	['Doppelschlag', 0.31, ({ ton, band }) => {
		ton(643, 1, 0.026); ton(837, 0.68, 0.032, 21, 0.01, 0.073); band(2100, 2, 1.5, 0.016);
	}],
	['Bohnenrassel', 0.32, ({ rieseln }) => rieseln(2540, 0.151, 42, 0.013)],
	['Dunkles Crash', 1.87, ({ band, metall }) => { metall(1032, 0.22, 0.15); band(2890, 0.9, 1.8, 0.34, 0, 0.025); }],
	['Nieten-Ride', 1.44, ({ ton, band, rieseln }) => {
		ton(796, 0.32, 0.21); ton(1263, 0.23, 0.147); band(5730, 1, 1, 0.26); rieseln(3100, 0.35, 36, 0.011);
	}],
	['Plattenstaub', 0.83, ({ band, zufall }) => {
		band(840, 0.5, 0.32, 0.25);
		for (let i = 0; i < 38; i++) band(300 + 5800 * zufall(), 1, 2 * zufall(), 0.0017, 0.72 * zufall());
	}],
	['Holzbass C2', 1.57, ({ ton, band }) => {
		ton(c2, 1, 0.235, 0, 0.01, 0, 0.033); ton(c2 * 2, 0.69, 0.126); ton(c2 * 5, 0.34, 0.071); band(640, 2, 1.2, 0.014);
	}]
]);

bank('trap', 'Trap', [1.24, 16400, 0.04, 8], [
	['Kick mit Klick', 0.55, ({ ton, band }) => {
		ton(49, 1, 0.093, 205, 0.008); ton(103, 0.34, 0.038, 370, 0.004); band(3810, 2, 2.5, 0.003);
	}, 0.94],
	['808 kurz', 0.92, ({ ton }) => { ton(55, 1, 0.18, 83, 0.012); ton(165, 0.24, 0.08); }, 0.9],
	['Draht-Snare', 0.46, ({ ton, band }) => {
		ton(235, 0.75, 0.061); ton(414, 0.63, 0.035); band(8150, 1.6, 2.7, 0.041);
	}, 0.73],
	['Snare mit Flam', 0.43, ({ haende, ton }) => {
		haende([0, 0.028], 2190, 0.004, 0.039); ton(301, 1, 0.058, 97, 0.005, 0.028);
	}, 0.71],
	['Hat zu · kurz', 0.15, ({ band, ton }) => { band(10300, 1.8, 2.4, 0.018); ton(6570, 0.39, 0.009, 560); }, 0.88],
	['Hat offen · Zischen', 0.71, ({ band, metall }) => { band(10010, 2.2, 2, 0.143); metall(4810, 0.067, 0.28); }, 0.56],
	['Klatschsalve', 0.5, ({ haende }) => haende([0, 0.007, 0.014], 1610, 0.003, 0.067)],
	['Schnippen', 0.19, ({ ton, band }) => { ton(943, 1, 0.011, 470, 0.004); band(3600, 3, 2, 0.023, 0.004); }],
	['Subtom', 1.08, ({ ton }) => { ton(72, 1, 0.21, 110, 0.04); ton(144, 0.2, 0.14, 220, 0.04); }],
	['Feder-Tom', 0.49, ({ ton }) => { ton(210, 1, 0.067, -118, 0.017); ton(428, 0.52, 0.029, -102, 0.012); }],
	['Hat-Wirbel', 0.32, ({ band }) => {
		for (let i = 0; i < 6; i++) band(11300 - 930 * i, 2.5, i % 2 ? 1 : 2, 0.012, i / 24);
	}],
	['Glasstab', 0.95, ({ ton }) => { ton(1568, 1, 0.176); ton(4190, 0.64, 0.103); ton(7120, 0.18, 0.03); }],
	['Splitter', 1.18, ({ band, rieseln }) => { band(8920, 1, 2, 0.273, 0, 0.053); rieseln(6120, 0.29, 18, 0.006); }],
	['Glocken-Ride', 1.3, ({ ton, band }) => { ton(1301, 0.64, 0.23); ton(1932, 0.41, 0.135); band(9270, 2.2, 1.9, 0.12); }],
	['Tauchgang', 1.58, ({ ton, band }) => { ton(32, 1, 0.46, 480, 0.16); band(2200, 2, 1, 0.27, 0, 0.11); }],
	['808 lang · Gleiten C2', 3.2, ({ a, rate }) => {
		// Von G nach C, phasenstetig und ab 300 ms genau auf dem Zielton.
		let phase = 0;
		for (let i = 0; i < a.length; i++) {
			const t = i / rate, gleiten = Math.max(0, Math.min(1, (0.3 - t) / 0.19));
			phase += kreis * (c2 * 2 ** (7 * gleiten / 12) + 71 * Math.exp(-t / 0.009)) / rate;
			a[i] = Math.sin(phase) * Math.exp(-t / 1.19) + 0.22 * Math.sin(3 * phase) * Math.exp(-t / 0.38);
		}
	}, 0.92]
]);

bank('house', 'House', [1.73, 13200, 0.12, 12], [
	['Club-Kick', 0.84, ({ fell, band }) => { fell(52, 0.203, 147, 0.016, 2, 0.57); band(2480, 1, 1.7, 0.007); }, 0.93],
	['Stempel-Kick', 0.49, ({ ton, band }) => { ton(64, 1, 0.082, 273, 0.006); ton(189, 0.56, 0.042); band(7100, 2, 1, 0.004); }, 0.9],
	['Breite Snare', 0.82, ({ fell, band }) => { fell(194, 0.066, 38, 0.015, 1.79, 0.63); band(6510, 1.1, 2.8, 0.118, 0.007); }, 0.62],
	['Klatsch-Snare', 0.71, ({ ton, haende }) => { ton(219, 1, 0.093, 16); haende([0.002, 0.009, 0.019], 1390, 0.006, 0.088); }, 0.66],
	['Hat zu · Stahl', 0.24, ({ metall, band }) => { metall(3990, 0.042, 0.46); band(7510, 2, 1.6, 0.026); }, 0.56],
	['Hat offen · Offbeat', 1.16, ({ band, ton }) => { band(6960, 2, 2, 0.268, 0, 0.032); band(11200, 3, 1.6, 0.082); ton(4190, 0.41, 0.145); }, 0.51],
	['Saal-Klatschen', 0.98, ({ haende }) => haende([0, 0.012, 0.024, 0.036], 1240, 0.005, 0.161)],
	['Kantenklick', 0.22, ({ ton }) => { ton(601, 1, 0.027); ton(1840, 0.74, 0.026); ton(3210, 0.55, 0.007); }],
	['Tom rund', 0.99, ({ fell }) => fell(102, 0.178, 52, 0.028, 1.99, 0.26)],
	['Tom knackig', 0.72, ({ fell, band }) => { fell(178, 0.071, 80, 0.022, 1.5, 0.72); band(3920, 1, 1, 0.009); }],
	['Kleine Glocke', 0.55, ({ ton }) => { ton(857, 0.86, 0.096); ton(1132, 1, 0.074); ton(3396, 0.31, 0.022); }],
	['Sand-Ei', 0.29, ({ rieseln }) => { rieseln(7100, 0.046, 13, 0.006); rieseln(8600, 0.07, 15, 0.004, 0.113); }],
	['Breites Crash', 2.24, ({ band, ton }) => { band(5170, 0.8, 2, 0.412, 0, 0.017); ton(2380, 0.17, 0.23); ton(3150, 0.24, 0.32); }],
	['Puls-Ride', 1.39, ({ metall, band }) => { metall(1880, 0.161, 0.32); band(7240, 1.7, 1.6, 0.208, 0.032, 0.017); }],
	['Sog', 0.5, ({ band, ton, a }) => { band(5250, 1, 2, 0.119); ton(330, 0.34, 0.083, -256, 0.08); a.reverse(); }],
	['Orgelbass C2', 1.4, ({ ton }) => { ton(c2, 1, 0.95); ton(c2 * 2, 0.39, 0.68); ton(c2 * 4, 0.18, 0.19); ton(c2 * 8, 0.31, 0.016); }]
]);

bank('dnb', 'Drum ’n’ Bass', [2.28, 15200, -0.14, 6], [
	['Break-Kick', 0.4, ({ fell, band }) => { fell(73, 0.059, 119, 0.022, 1.62, 0.69); band(1870, 1, 2.2, 0.017); }, 0.92],
	['Splitter-Kick', 0.34, ({ ton, band }) => { ton(58, 1, 0.049, 214, 0.012); band(4210, 0.8, 2.2, 0.01); band(290, 1.4, 3, 0.023); }, 0.92],
	['Knall-Snare', 0.43, ({ fell, band }) => { fell(215, 0.05, 141, 0.006, 1.34, 0.73); band(4450, 0.7, 4, 0.053); band(9600, 1, 2, 0.013); }, 0.72],
	['Wirbel-Snare', 0.39, ({ band, ton }) => {
		for (const ab of [0, 0.043, 0.086]) { band(5170, 1.5, 2, 0.025, ab); ton(186, 0.66, 0.036, 54, 0.011, ab); }
	}, 0.64],
	['Hat zu · Schnitt', 0.17, ({ band }) => { band(6120, 3, 2, 0.021); band(13100, 2, 2, 0.017, 0.008); }, 0.77],
	['Hat offen · Break', 0.49, ({ band, ton }) => { band(5920, 0.9, 2, 0.105); ton(3080, 0.4, 0.052, 403, 0.018); band(9480, 2, 1, 0.052, 0.089); }, 0.54],
	['Kurzer Klatscher', 0.27, ({ haende }) => haende([0, 0.004, 0.012, 0.019], 2310, 0.008, 0.028)],
	['Rimshot', 0.32, ({ fell, band }) => { fell(366, 0.043, 134, 0.002, 3.46, 1.4); band(4120, 1, 2.4, 0.017); }],
	['Tom mit Teppich', 0.64, ({ fell, band }) => { fell(124, 0.089, 83, 0.019, 1.69, 0.71); band(4610, 1, 2.3, 0.046); }],
	['Tom im Fall', 0.58, ({ ton, band }) => { ton(147, 1, 0.085, 317, 0.061); band(1300, 2, 2, 0.019); }],
	['Stockpaar', 0.23, ({ ton, band }) => { ton(1430, 0.73, 0.013); band(2200, 3, 2, 0.023, 0.037); }],
	['Kettenrasseln', 0.45, ({ metall, rieseln }) => { rieseln(4800, 0.112, 13, 0.016); metall(1450, 0.05, 0.29, 0.032); }],
	['Kurzes Crash', 0.85, ({ band, metall }) => { metall(2280, 0.111, 0.24); band(7850, 0.8, 2, 0.159); }],
	['Ride-Doppel', 0.81, ({ ton, band }) => {
		for (const ab of [0, 0.173]) { ton(1760, 0.52, 0.097, 21, 0.01, ab); band(4850, 1, 1.4, 0.112, ab); }
	}],
	['Rückwärts-Snare', 0.35, ({ band, fell, a }) => { fell(192, 0.081, 72, 0.023, 1.7, 0.43); band(3690, 1, 3, 0.069); a.reverse(); }],
	['Sägebass C2', 1.32, ({ ton, a, rate }) => {
		for (let n = 1; n <= 12; n++) ton(c2 * n, 1 / n, 0.38 / n ** 0.25);
		for (let i = 0; i < a.length; i++) a[i] *= 0.7 + 0.55 * Math.cos(kreis * 5.6 * i / rate);
	}]
]);

bank('disco-funk', 'Disco / Funk', [1.32, 11300, 0.18, 23], [
	['Fell-Kick', 0.65, ({ fell, ton, band }) => { fell(68, 0.087, 31, 0.036, 1.57, 0.66); ton(251, 0.4, 0.037); band(3430, 1, 1.1, 0.011); }, 0.94],
	['Fuß-Kick', 0.58, ({ ton, band }) => { ton(82, 1, 0.081, 61, 0.011); band(173, 3, 3, 0.053); band(1280, 1, 1.8, 0.007); }, 0.92],
	['Funk-Snare', 0.61, ({ fell, band }) => { fell(226, 0.071, 29, 0.031, 1.63, 0.68); band(2450, 2, 2, 0.038); band(7510, 1.4, 2.6, 0.073); }, 0.72],
	['Snare am Rand', 0.49, ({ ton, band }) => { ton(419, 0.82, 0.058, 17); ton(1263, 0.57, 0.021); band(3810, 1.2, 2.2, 0.054); }, 0.71],
	['Hat zu · Pedal', 0.29, ({ rieseln, band }) => { rieseln(8900, 0.029, 11, 0.007); band(7300, 1.2, 2.3, 0.047, 0, 0.005); }, 0.55],
	['Hat offen · Tanz', 1.04, ({ band, metall }) => { metall(2740, 0.123, 0.18); band(8460, 1, 2.3, 0.174, 0.029, 0.041); }, 0.54],
	['Gruppenklatschen', 0.77, ({ haende }) => haende([0, 0.013, 0.019, 0.028, 0.049, 0.078], 1020, 0.011, 0.086)],
	['Rim mit Echo', 0.39, ({ ton, band }) => { ton(710, 1, 0.033); ton(710, 0.62, 0.029, 0, 0.01, 0.123); band(1680, 2, 2, 0.006); }],
	['Konzerttom', 1.2, ({ fell, ton }) => { fell(112, 0.203, 24, 0.035, 1.59, 0.56); ton(273, 0.27, 0.097); }],
	['Rototom', 0.91, ({ fell, band }) => { fell(235, 0.145, 39, 0.079, 1.71, 0.39); band(1640, 1.7, 2, 0.012); }],
	['Tamburin', 0.59, ({ metall, band }) => { metall(3610, 0.082, 0.23); metall(2770, 0.061, 0.21, 0.043); band(9040, 1, 1.2, 0.08); }],
	['Güiro', 0.42, ({ band }) => { for (let i = 0; i < 15; i++) band(2650, 6, 2, 0.006, 0.029 * i - 0.0007 * i * i); }],
	['Glanz-Crash', 2.06, ({ band, ton }) => { band(9310, 1, 2, 0.39); band(3640, 2.9, 1.6, 0.213, 0, 0.056); ton(1750, 0.26, 0.26); }],
	['Ride am Rand', 1.73, ({ ton, band }) => { ton(2381, 0.73, 0.395); ton(3640, 0.27, 0.22); band(5190, 1, 1.2, 0.19); }],
	['Disco-Pfeife', 0.82, ({ ton }) => { ton(1940, 1, 0.073, -410, 0.03); ton(2310, 0.89, 0.145, -260, 0.012, 0.233); }],
	['Slapbass C2', 1.34, ({ ton, band }) => { ton(c2, 1, 0.212); ton(3 * c2, 0.65, 0.134); ton(7 * c2, 0.38, 0.054); band(2350, 2, 2, 0.014); }]
]);

bank('afro-latin', 'Afrobeat / Latin', [1.12, 9100, 0.19, 32], [
	['Surdo-Kick', 1.1, ({ fell, band }) => { fell(76, 0.193, 16, 0.026, 1.36, 0.43); band(420, 2, 1.6, 0.027); }, 0.93],
	['Hand-Kick', 0.5, ({ fell, band }) => { fell(92, 0.071, 76, 0.015, 1.27, 0.67); band(2160, 2, 1.7, 0.015); }, 0.94],
	['Schnarrtrommel', 0.74, ({ fell, band }) => { fell(273, 0.146, 44, 0.016, 1.84, 0.52); band(5200, 1, 3.2, 0.084); }, 0.67],
	['Schlag mit der Hand', 0.39, ({ ton, band }) => { ton(355, 1, 0.039, 87); band(1300, 1, 2.4, 0.028); band(7020, 2, 2.1, 0.036); }, 0.83],
	['Hat zu · Körner', 0.28, ({ rieseln, band }) => { rieseln(5700, 0.037, 21, 0.008); band(3800, 2, 1, 0.033); }, 0.69],
	['Hat offen · Schellen', 0.77, ({ metall, band }) => { metall(2290, 0.134, 0.34); band(6400, 2, 1.6, 0.132, 0.035); }, 0.66],
	['Handflächen', 0.47, ({ haende, ton }) => { haende([0, 0.021], 760, 0.012, 0.047); ton(348, 0.43, 0.032); }],
	['Claves', 0.24, ({ ton, band }) => { ton(1810, 1, 0.032); ton(3900, 0.41, 0.009); band(1500, 4, 1.9, 0.006); }],
	['Conga tief', 0.93, ({ fell, band }) => { fell(133, 0.177, 19, 0.021, 1.39, 1.02); band(740, 3, 2.7, 0.031); }],
	['Conga hoch', 0.59, ({ fell, ton, band }) => { fell(255, 0.081, 61, 0.014, 1.63, 0.39); ton(769, 0.47, 0.032); band(2300, 2, 1.8, 0.016); }],
	['Shaker', 0.48, ({ rieseln }) => { rieseln(3530, 0.091, 37, 0.012); rieseln(5370, 0.127, 26, 0.008, 0.219); }],
	['Bongo', 0.46, ({ fell, band }) => { fell(406, 0.062, 38, 0.041, 1.46, 0.64); band(830, 4, 1.4, 0.018); }],
	['Agogô tief', 0.94, ({ ton, band }) => { ton(592, 1, 0.151); ton(776, 0.73, 0.12); ton(1930, 0.38, 0.071); band(4320, 3, 1.8, 0.004); }],
	['Agogô hoch', 0.78, ({ ton }) => { ton(912, 0.87, 0.094, 35); ton(1330, 1, 0.131); ton(2750, 0.52, 0.043); }],
	['Cuíca', 0.63, ({ ton, band }) => { ton(443, 1, 0.144, -298, 0.071); ton(886, 0.45, 0.088, -596, 0.071); band(718, 2, 0.7, 0.134); }],
	['Daumenbass C2', 1.38, ({ ton }) => { ton(c2, 1, 0.257); ton(c2 * 2, 0.51, 0.119); ton(c2 * 6, 0.78, 0.102); ton(c2 * 12, 0.32, 0.035); }]
]);

bank('lo-fi', 'Lo-Fi', [2.67, 2860, -0.25, 19], [
	['Woll-Kick', 0.79, ({ ton, band }) => { ton(54, 1, 0.139, 34, 0.054); band(247, 0.9, 2.2, 0.049); }, 0.91],
	['Papp-Kick', 0.42, ({ fell, band }) => { fell(86, 0.047, 37, 0.031, 2.74, 0.51); band(803, 1, 1.7, 0.026); }, 0.85],
	['Kassetten-Snare', 0.58, ({ ton, band }) => { ton(149, 0.65, 0.041, 33); band(3100, 0.9, 2.8, 0.065); band(7610, 1.9, 3.6, 0.044); }, 0.72],
	['Papier-Snare', 0.37, ({ band, rieseln }) => { band(785, 2, 2.6, 0.053); rieseln(2910, 0.049, 18, 0.009); }, 0.69],
	['Hat zu · Staub', 0.26, ({ band }) => { band(3330, 3, 1.7, 0.044); band(6140, 2, 2, 0.014, 0.039); }, 0.62],
	['Hat offen · Band', 1.06, ({ band, ton }) => { band(4430, 1, 2, 0.133); ton(2070, 0.22, 0.198, 71, 0.09); }, 0.54],
	['Küchenklatschen', 0.59, ({ haende }) => haende([0, 0.034, 0.064], 610, 0.015, 0.064)],
	['Bleistift', 0.15, ({ ton, band }) => { ton(1110, 1, 0.018); band(760, 3, 2, 0.011); }],
	['Karton', 0.47, ({ ton, band }) => { ton(137, 1, 0.057); band(275, 1.3, 3, 0.064); }],
	['Dose', 0.67, ({ metall, band }) => { metall(322, 0.093, 0.63); band(1520, 2, 1.4, 0.023); }],
	['Schlüssel', 0.53, ({ metall }) => { metall(1570, 0.063, 0.49); metall(1980, 0.034, 0.58, 0.147); }],
	['Kreide', 0.36, ({ band, ton }) => { band(1400, 4, 1.7, 0.089, 0, 0.043); ton(2230, 0.16, 0.061, -540, 0.081); }],
	['Verblasstes Crash', 1.42, ({ band, rieseln }) => { band(2260, 1.3, 1.6, 0.274); rieseln(7460, 0.68, 34, 0.02); }],
	['Messing-Ride', 1.22, ({ ton, band }) => { ton(1173, 0.39, 0.19); band(2680, 4.7, 2, 0.23); band(5810, 1.1, 1.1, 0.033); }],
	['Nadelsprung', 0.84, ({ band, ton }) => {
		for (const ab of [0, 0.25, 0.5]) { band(1630, 1, 2, 0.003, ab); ton(94, 0.67, 0.049, 121, 0.003, ab); }
	}],
	['Wattebass C2', 1.69, ({ ton }) => { ton(c2, 1, 0.447, 0, 0.01, 0, 0.067); ton(c2 * 3, 0.42, 0.32); }]
]);

bank('electro', 'Electro', [2.05, 18600, -0.17, 3], [
	['Impuls-Kick', 0.76, ({ ton }) => { ton(56, 1, 0.117, 419, 0.009); ton(168, 0.48, 0.061, 1257, 0.009); ton(3210, 0.31, 0.006); }, 0.93],
	['Laser-Kick', 0.64, ({ fell, band }) => { fell(48, 0.103, 596, 0.024, 2, 0.34); band(6300, 2, 1.3, 0.008); }, 0.87],
	['Bit-Snare', 0.54, ({ ton, band }) => { ton(188, 1, 0.083, 314, 0.009); ton(611, 0.43, 0.068); band(9150, 3, 2.9, 0.073); }, 0.69],
	['Zapp-Snare', 0.42, ({ ton, band }) => { ton(311, 1, 0.051, 1180, 0.017); band(4610, 2.4, 3, 0.036, 0.018); }, 0.7],
	['Hat zu · Neon', 0.2, ({ metall }) => metall(3230, 0.033, 0.48), 0.6],
	['Hat offen · Neon', 0.88, ({ metall, band }) => { metall(3640, 0.183, 0.39); band(12810, 4, 1.6, 0.147); }, 0.56],
	['Digitales Klatschen', 0.61, ({ haende, ton }) => { haende([0, 0.015, 0.03], 1900, 0.004, 0.081); ton(947, 0.4, 0.072, -560); }],
	['Impuls-Rim', 0.21, ({ ton }) => { ton(472, 1, 0.018, 920, 0.003); ton(2170, 0.81, 0.031, -806, 0.009); }],
	['Orbit tief', 0.89, ({ ton }) => { ton(85, 1, 0.131, 422, 0.069); ton(254, 0.44, 0.146, -147, 0.022); }],
	['Orbit hoch', 0.69, ({ ton }) => { ton(344, 1, 0.096, -247, 0.065); ton(688, 0.39, 0.063, -494, 0.065); }],
	['Roboter', 0.51, ({ ton }) => { for (let i = 0; i < 4; i++) ton(350 + i * 231, 1, 0.034, 263, 0.004, i * 0.081); }],
	['Funken', 0.38, ({ ton, rieseln }) => { rieseln(10200, 0.113, 12, 0.004); ton(5110, 0.62, 0.051, -4530, 0.048); }],
	['Chrom-Crash', 1.73, ({ metall, band }) => { metall(1380, 0.283, 0.41); band(11440, 2, 1.8, 0.27); }],
	['Ring-Ride', 1.57, ({ ton }) => { for (const hz of [1680, 2190, 3850, 4410, 6120]) ton(hz, 1130 / hz, 476 / hz, 74, 0.047); }],
	['Sternenblitz', 0.93, ({ ton }) => { ton(118, 1, 0.147, 3840, 0.081); ton(1710, 0.72, 0.094, -1601, 0.092, 0.214); }],
	['Pulsbass C2', 1.49, ({ ton }) => {
		for (const n of [1, 3, 5, 7, 9]) ton(c2 * n, 1 / n, 0.74);
	}]
]);

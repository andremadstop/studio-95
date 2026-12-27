import test from 'node:test';
import assert from 'node:assert/strict';
import { KITS, rechne } from '../web/kern/trommeln.mjs';
import { Saeure } from '../web/kern/saeure.mjs';

const rate = 48000;

function pruefe(name, kriterium, gut, falsch) {
    assert.ok(kriterium(gut), name);
    assert.ok(!kriterium(falsch), 'Gegenprobe: ' + name);
}

function spitze(a) {
    let max = 0;
    for (const x of a) {
        if (x !== 0 && Math.abs(x) < 2 ** -126) return NaN;
        max = Math.max(max, Math.abs(x));
    }
    return max;
}

function rms(a, von = 0, bis = a.length) {
    let summe = 0;
    for (let i = von; i < bis; i++) summe += a[i] ** 2;
    return Math.sqrt(summe / (bis - von));
}

// Energie der ersten Differenz, unabhängig vom Pegel.
function hell(a) {
    let summe = 0;
    for (let i = 1; i < a.length; i++) summe += (a[i] - a[i - 1]) ** 2;
    return Math.sqrt(summe / a.length) / rms(a);
}

function frequenz(a, von, bis) {
    let erste, letzte, n = 0;
    for (let i = von + 1; i < bis; i++) {
        if (a[i] > 0 && a[i - 1] <= 0) {
            letzte = i - a[i] / (a[i] - a[i - 1]);
            erste ??= letzte;
            n++;
        }
    }
    return rate * (n - 1) / (letzte - erste);
}

// Messfenster mit ganzen Perioden, nach dem Einschwingen.
function anteil(a, hz, von = rate / 2, bis = rate) {
    let x = 0, y = 0;
    for (let i = von; i < bis; i++) {
        const phi = 2 * Math.PI * hz * i / rate;
        x += a[i] * Math.cos(phi);
        y += a[i] * Math.sin(phi);
    }
    return 2 * Math.hypot(x, y) / (bis - von);
}

const neutral = { cutoff: 0.35, huelle: 0, akzent: 0, zerre: 0, resonanz: 0 };
function synth(werte = {}) {
    const bass = new Saeure(rate);
    for (const [name, wert] of Object.entries(werte)) bass.setze(name, wert);
    return bass;
}

function ton(werte, note = 45, velo = 96) {
    const bass = synth({ ...neutral, ...werte });
    const daten = new Float32Array(rate);
    bass.an(note, velo);
    bass.fuelle(daten);
    return daten;
}

test('Zwölf Kits mit festen Pad-Plätzen, nur die Hats würgen einander ab', () => {
    // Die ersten vier stecken in gespeicherten Projekten und dürfen nie wandern.
    assert.deepEqual(KITS.slice(0, 4).map(k => k.id), ['boombap', 'maschine-tief', 'maschine-hart', 'strasse']);
    assert.equal(KITS.length, 12);
    for (const kit of KITS) {
        assert.deepEqual(kit.klaenge.map(p => p.id), [
            'kick', 'kick2', 'snare', 'snare2', 'hat-zu', 'hat-offen', 'klatschen', 'rim',
            'tom-tief', 'tom-hoch', 'perk1', 'perk2', 'becken', 'ride', 'effekt', 'bass'
        ]);
        assert.deepEqual(kit.klaenge.filter(p => p.choke === 'hat').map(p => p.id), ['hat-zu', 'hat-offen']);
    }
    assert.throws(() => rechne('leer', 'kick', rate), RangeError);
    assert.throws(() => rechne('strasse', 'leer', rate), RangeError);
    assert.throws(() => rechne('strasse', 'kick', NaN), RangeError);
});

test('Reproduzierbare Klänge mit Ausklang, Pegelreserve und eigener Klangfarbe', t => {
    const passt = a => spitze(a) <= 0.95 && rms(a) > 0.01 && a[0] === 0 && a.at(-1) === 0;
    assert.ok(!passt(new Float32Array(128)));
    for (const x of [0.96, NaN, 1e-40]) assert.ok(!passt(Float32Array.of(0, x, 0.5, 0)));
    const klangfarben = new Set();
    let max = 0;
    for (const kit of KITS) {
        for (const pad of kit.klaenge) {
            const a = rechne(kit.id, pad.id, rate);
            assert.ok(a instanceof Float32Array && passt(a), kit.id + ' ' + pad.id);
            assert.deepEqual(a, rechne(kit.id, pad.id, rate));
            max = Math.max(max, spitze(a));
            klangfarben.add([hell(a), rms(a, 0, 4800), rms(a, 4800, 8400)].map(x => x.toFixed(3)).join('/'));
        }
    }
    assert.equal(klangfarben.size, 192);
    t.diagnostic('Höchste Pad-Spitze ' + max.toFixed(3));
});

test('Körper, Anschlag, Ghost-Snare, offene Hats und gestimmter Bass', t => {
    const pad = (kit, id) => rechne(kit, id, rate);
    const dumpf = pad('boombap', 'kick');
    const sub = pad('maschine-tief', 'kick');
    const hart = pad('maschine-hart', 'kick');
    pruefe('Langer Sub', a => rms(a, 12000, 16800) > 0.25, sub, dumpf);
    pruefe('Harter Anschlag', a => hell(a) > 0.06, hart, dumpf);
    pruefe('Ghost-Snare', a => rms(a, 0, 4800) < 0.18, pad('boombap', 'snare2'), pad('boombap', 'snare'));
    pruefe('Kuhglocke mit zwei Teiltönen', a => anteil(a, 540, 0, 7200) > 0.1 &&
        anteil(a, 802, 0, 7200) > 0.1, pad('maschine-tief', 'perk1'), pad('maschine-tief', 'perk2'));
    for (const { id } of KITS) {
        const kick = pad(id, 'kick');
        const snare = pad(id, 'snare');
        pruefe('Teppich der Snare', a => hell(a) > 0.4, snare, kick);
        pruefe('Körper nach dem Anschlag', a => rms(a, 960, 2400) > 0.22, kick, pad(id, 'hat-zu'));
        pruefe('Offene Hat', a => rms(a, 6800, 9600) > 0.05, pad(id, 'hat-offen'), pad(id, 'hat-zu'));
        const hz = a => frequenz(a, 16800, 55000);
        const bass = pad(id, 'bass');
        pruefe('C2', a => Math.abs(hz(a) - 65.4064) < 0.06, bass, pad(id, 'tom-tief'));
        t.diagnostic(id + ' C2 ' + hz(bass).toFixed(3) + ' Hz, Kick 250–350 ms RMS ' + rms(kick, 12000, 16800).toFixed(3));
    }
});

test('Bass trifft alle drei Oktaven und gleitet nur auf Wunsch', () => {
    for (const oktave of [-1, 0, 1]) {
        const hz = 110 * 2 ** oktave;
        pruefe('Oktave ' + oktave, a => Math.abs(frequenz(a, 24000, rate) - hz) < 0.05,
            ton({ oktave }), ton({ oktave }, 46));
    }
    function sprung(gleiten) {
        const bass = synth(neutral);
        const a = new Float32Array(rate);
        bass.an(45, 96);
        bass.fuelle(a, 0, 12000);
        bass.an(57, 96, gleiten);
        bass.fuelle(a, 12000);
        return a;
    }
    const a = sprung(true);
    pruefe('Zwischenton', x => {
        const hz = frequenz(x, 12000, 13700);
        return hz > 115 && hz < 165;
    }, a, sprung(false));
    pruefe('Zielton', x => Math.abs(frequenz(x, 36000, rate) - 220) < 0.1, a, ton({}));
});

test('Sägezahn, Rechteck und Unterdrückung von Spiegelfrequenzen', () => {
    pruefe('Gerader Oberton', a => anteil(a, 220) > 0.03, ton({}), ton({ welle: 1 }));
    for (const welle of [0, 1]) {
        const einfach = Float32Array.from({ length: rate }, (_, i) => {
            const t = (3520 * i % rate) / rate;
            return welle ? (t < 0.5 ? 1 : -1) : 1 - 2 * t;
        });
        // Der 27. Teilton fällt ohne Bandbegrenzung auf 960 Hz zurück.
        pruefe('Spiegel bei 960 Hz', a => anteil(a, 960) / anteil(a, 3520) < 0.009,
            ton({ cutoff: 1, welle }, 105), einfach);
    }
});

test('Filterflanke, Resonanz, Zerre, Akzent und Hüllkurve sind hörbar wirksam', t => {
    function daempfung(cutoff) {
        return 20 * Math.log10(anteil(ton({ cutoff }, 93), 1760) / anteil(ton({ cutoff }, 105), 3520));
    }
    const db = daempfung(0.35);
    pruefe('Vier Pole', x => x > 23 && x < 25, db, daempfung(1));
    t.diagnostic('Tiefpass 1760 bis 3520 Hz ' + db.toFixed(2) + ' dB/Oktave');
    const trocken = ton({});
    pruefe('Resonanz', a => anteil(a, 220) > 0.13, ton({ resonanz: 1 }), trocken);
    pruefe('Zerre', a => anteil(a, 330) / anteil(a, 110) > 0.2, ton({ zerre: 1 }), trocken);
    const ohneAkzent = ton({}, 45, 127);
    pruefe('Akzent', a => rms(a, 0, 4800) > 1.4 * rms(ohneAkzent, 0, 4800),
        ton({ akzent: 1 }, 45, 127), ohneAkzent);
    pruefe('Anschlag öffnet Filter', a => anteil(a, 880, 480, 5280) > 0.01, ton({ huelle: 1 }), trocken);
    pruefe('Langer Abfall', a => anteil(a, 880) > 0.008, ton({ huelle: 1, abfall: 1 }), ton({ huelle: 1, abfall: 0 }));
    pruefe('Gesamtlautstärke', a => rms(a) === 0, ton({ laut: 0 }), trocken);
});

test('Umschalten bleibt stetig, Loslassen blendet vollständig aus', () => {
    const bass = synth(neutral);
    const a = new Float32Array(rate);
    bass.an(45, 96);
    bass.fuelle(a, 0, 12000);
    for (const name of ['oktave', 'welle', 'cutoff', 'resonanz', 'zerre']) bass.setze(name, 1);
    bass.setze('laut', 0);
    bass.fuelle(a, 12000, 19200);
    pruefe('Kein Pegelsprung', x => Math.abs(x - a[11999]) < 0.01, a[12000], 0);
    assert.equal(rms(a, 18000, 19200), 0);
    bass.setze('laut', 1);
    bass.fuelle(a, 19200, 24000);
    bass.aus();
    bass.fuelle(a, 24000);
    pruefe('Ausklang', x => rms(x) > 0.02, a.subarray(24000, 24480), a.subarray(36000));
    assert.equal(spitze(a.subarray(36000)), 0);
});

test('Extreme Einstellungen in 128er-Blöcken bei vier Abtastraten', t => {
    const namen = ['welle', 'cutoff', 'resonanz', 'huelle', 'abfall', 'akzent', 'zerre', 'laut'];
    const a = new Float32Array(128);
    let max = 0;
    for (const hz of [8000, 44100, 48000, 96000]) {
        const bass = new Saeure(hz);
        for (let bits = 0; bits < 256; bits++) {
            for (let i = 0; i < namen.length; i++) bass.setze(namen[i], (bits >> i) & 1);
            bass.setze('cutoff', NaN);
            bass.setze('laut', Infinity);
            for (const oktave of [-1, 0, 1]) {
                bass.setze('oktave', oktave);
                bass.an([0, 45, 127][oktave + 1], 127, bits % 2 === 0);
                for (let j = 0; j < 5; j++) {
                    bass.fuelle(a);
                    max = Math.max(max, spitze(a));
                }
            }
        }
    }
    pruefe('Endlich und begrenzt', x => x > 0.5 && x <= 1, max, spitze(Float32Array.of(0, NaN)));
    t.diagnostic('Höchste Bass-Spitze ' + max.toFixed(4));
});

test('Worklet sortiert Zeiten samplegenau und verwirft bei Stopp alle offenen Noten', async t => {
    let Prozessor;
    const ursprung = 32 * rate;
    globalThis.AudioWorkletProcessor = class {
        constructor() { this.port = {}; }
    };
    globalThis.sampleRate = rate;
    globalThis.currentFrame = ursprung;
    globalThis.registerProcessor = (name, klasse) => {
        assert.equal(name, 'saeure');
        Prozessor = klasse;
    };
    t.after(() => {
        delete globalThis.AudioWorkletProcessor;
        delete globalThis.sampleRate;
        delete globalThis.currentFrame;
        delete globalThis.registerProcessor;
    });
    await import('../web/kern/saeure-worklet.js');
    const prozessor = new Prozessor();
    const sende = data => prozessor.port.onmessage({ data });
    const zeit = i => (ursprung + i) / rate;
    function spiele(bloecke) {
        const a = new Float32Array(bloecke * 128);
        const rechts = new Float32Array(128);
        for (let i = 0; i < a.length; i += 128) {
            const links = a.subarray(i, i + 128);
            assert.equal(prozessor.process([], [[links, rechts]]), true);
            assert.deepEqual(links, rechts);
            globalThis.currentFrame += 128;
        }
        return a;
    }
    sende({ setze: neutral });
    sende({ aus: { zeit: zeit(697) } });
    sende({ an: { note: 45, velo: 110, gleiten: false, zeit: zeit(127) } });
    sende({ aus: { zeit: zeit(384) } });
    sende({ an: { note: 50, velo: 83, gleiten: true, zeit: zeit(384) } });
    const ist = spiele(8);
    const soll = new Float32Array(1024);
    const bass = synth(neutral);
    bass.an(45, 110);
    bass.fuelle(soll, 127, 384);
    bass.aus();
    bass.an(50, 83, true);
    bass.fuelle(soll, 384, 697);
    bass.aus();
    bass.fuelle(soll, 697);
    assert.deepEqual(ist, soll);
    pruefe('Einsatz auf Sample 127', x => x !== 0, ist[127], ist[126]);
    const spaeter = { an: { note: 36, velo: 120, zeit: zeit(1408) } };
    sende(spaeter);
    sende({ still: true });
    const stopp = spiele(6);
    assert.equal(spitze(stopp.subarray(96)), 0);
    assert.ok(rms(stopp, 0, 60) > 0);
    sende(spaeter); // Verspätete Nachricht gilt sofort.
    const erneut = spiele(6);
    pruefe('Warteschlange geleert', a => rms(a, 384) === 0, stopp, erneut);

    const start = globalThis.currentFrame;
    const sequenz = new Float32Array(256 * 128);
    const referenz = synth(neutral);
    const folge = new Prozessor();
    folge.port.onmessage({ data: { setze: neutral } });
    for (let i = 0; i < sequenz.length; i += 128) {
        const note = 32 + (i / 128) % 12;
        folge.port.onmessage({ data: { an: { note, velo: 90, zeit: (start + i) / rate } } });
        folge.port.onmessage({ data: { aus: { zeit: (start + i + 99) / rate } } });
        referenz.an(note, 90);
        referenz.fuelle(sequenz, i, i + 99);
        referenz.aus();
        referenz.fuelle(sequenz, i + 99, i + 128);
    }
    const block = new Float32Array(128);
    for (let i = 0; i < sequenz.length; i += 128) {
        globalThis.currentFrame = start + i;
        folge.process([], [[block]]);
        assert.deepEqual(block, sequenz.subarray(i, i + 128));
    }
    t.diagnostic('Einsatz 127, Gleiten 384, Loslassen 697, Abweichung 0 Samples');
});

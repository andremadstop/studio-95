const LEITERN = {
    dur: [0, 2, 4, 5, 7, 9, 11],
    moll: [0, 2, 3, 5, 7, 8, 10],
    pentatonik: [0, 2, 4, 7, 9],
    chromatisch: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11],
};

function begrenze(x, alt) {
    return Number.isFinite(x) ? Math.min(1, Math.max(0, x)) : alt;
}

function sauber(x) {
    return Number.isFinite(x) && Math.abs(x) > 1e-30 ? x : 0;
}

// Scheitel der Parabel durch drei benachbarte Messwerte.
function spitze(l, m, r) {
    const d = 2 * m - l - r;
    return d > 1e-10 ? Math.max(-1, Math.min(1, (r - l) / (2 * d))) : 0;
}

export class Stimmkorrektur {
    constructor(rate) {
        if (!Number.isFinite(rate) || rate < 8000 || rate > 384000) throw new RangeError('Ungültige Abtastrate');
        this.rate = rate;
        this.verzug = Math.round(rate * 0.027);
        this.hop = Math.round(rate * 0.003);
        this.raster = Math.max(1, Math.floor(rate / 12000));
        this.halb = Math.round(rate * 0.008);
        this.min = Math.max(2, Math.floor(rate / (1000 * this.raster)));
        this.max = Math.ceil(rate / (70 * this.raster));
        this.kurve = new Float64Array(this.max + 2);
        this.gipfel = new Float64Array(this.max + 1);
        this.maske = 2 ** Math.ceil(Math.log2(rate * 0.08)) - 1;
        this.ton = new Float32Array(this.maske + 1);
        this.tief = new Float32Array(this.maske + 1);
        this.dc = this.a = this.b = this.c = 0;
        this.hochpass = 1 - Math.exp(-2 * Math.PI * 45 / rate);
        this.tiefpass = 1 - Math.exp(-2 * Math.PI * 1700 / rate);
        this.zeit = -this.verzug;
        this.bisMessung = 0;
        this.werte = {ist: 0, soll: 0, sicher: 0};
        this.grundton = 0;
        this.leiter = LEITERN.chromatisch;
        this.staerke = this.mix = 1;
        this.traegheit = 0;
        this.periode = this.korrektur = this.anteil = 0;
        this.rampe = 1 / (0.004 * rate);
        this.aktiv = false;
        this.marke = this.bis = this.von = this.alt = this.neu = 0;
    }

    get verzoegerung() { return this.verzug; }
    get anzeige() { return this.werte; }

    setze({grundton, leiter, staerke, tempo_ms, mix} = {}) {
        if (Number.isInteger(grundton) && grundton >= 0 && grundton < 12) this.grundton = grundton;
        if (Object.hasOwn(LEITERN, leiter)) this.leiter = LEITERN[leiter];
        this.staerke = begrenze(staerke, this.staerke);
        this.mix = begrenze(mix, this.mix);
        if (Number.isFinite(tempo_ms)) {
            this.traegheit = tempo_ms <= 0 ? 0 : Math.exp(-1000 * this.hop / (this.rate * Math.min(200, tempo_ms)));
        }
    }

    ziel(note) {
        let beste = 0, abstand = Infinity;
        const basis = this.grundton + 12 * Math.floor((note - this.grundton) / 12);
        for (let i = 0; i <= this.leiter.length; i++) {
            const n = basis + (this.leiter[i] ?? 12);
            const d = Math.abs(n - note) - (n === this.werte.soll ? 0.10 : 0);
            if (d < abstand) {
                abstand = d;
                beste = n;
            }
        }
        return beste;
    }

    // Normierte Autokorrelation (MPM). Beide Fenster liegen symmetrisch
    // um die Messzeit, damit eine gleitende Stimme keinen Zeitversatz bekommt.
    aehnlichkeit(mitte, abstand) {
        const ring = this.tief, maske = this.maske;
        const start = mitte - (abstand >> 1) - this.halb;
        const ende = start + 2 * this.halb;
        let xy = 0, energie = 0;
        for (let i = start; i < ende; i += this.raster) {
            const x = ring[i & maske], y = ring[(i + abstand) & maske];
            xy += x * y;
            energie += x * x + y * y;
        }
        return energie > 1e-10 ? 2 * xy / energie : 0;
    }

    // Vor und hinter dem Übergang auch die ungefilterten Höhen prüfen.
    // So kann die Überblendung vor einem Zischlaut auslaufen.
    stimmhaft(start, p) {
        // Bei Vibrato weicht die lokale Periode vom Fenstermittel ab.
        const rand = Math.round(0.01 * p);
        return this.passt(start, p) || this.passt(start, p - rand) || this.passt(start, p + rand);
    }

    passt(start, p) {
        const ring = this.ton, maske = this.maske;
        let xy = 0, energie = 0;
        for (let i = start; i < start + this.hop; i++) {
            const x = ring[i & maske], y = ring[(i - p) & maske];
            xy += x * y;
            energie += x * x + y * y;
        }
        return energie > 1e-10 && 2 * xy > 0.45 * energie;
    }

    messen() {
        const mitte = this.zeit + (this.hop >> 1);
        const k = this.kurve, r = this.raster;
        let maximum = 0;
        for (let i = this.min - 1; i <= this.max + 1; i++) {
            k[i] = this.aehnlichkeit(mitte, i * r);
        }
        // Auch zwischen Rasterpunkten liegende Spitzen gleich gewichten.
        for (let i = this.min; i <= this.max; i++) {
            this.gipfel[i] = 0;
            if (k[i] > k[i - 1] && k[i] >= k[i + 1]) {
                const f = spitze(k[i - 1], k[i], k[i + 1]);
                const wert = k[i] + 0.25 * f * (k[i + 1] - k[i - 1]);
                this.gipfel[i] = wert;
                if (wert > maximum) maximum = wert;
            }
        }
        // Bei klaren Tönen verrät schon ein kleiner Unterschied die Oktave.
        const schwelle = Math.max(0.65, maximum - 0.012 - 0.25 * (1 - maximum));
        let p = 0;
        for (let i = this.min; i <= this.max; i++) {
            if (this.gipfel[i] >= schwelle) {
                const ort = i + spitze(k[i - 1], k[i], k[i + 1]);
                // Bei schwachem Grundton zur höheren Oktave erst wechseln,
                // wenn die halbe Periode fast ebenso gut passt wie die bisherige.
                if (this.werte.sicher && Math.abs(2 * ort * r - this.periode) < 0.1 * this.periode) {
                    const doppelt = Math.round(2 * ort);
                    const zweite = Math.max(this.gipfel[doppelt - 1] || 0,
                        this.gipfel[doppelt] || 0, this.gipfel[doppelt + 1] || 0);
                    if (zweite > this.gipfel[i] + 0.003) continue;
                }
                p = Math.round(ort * r);
                break;
            }
        }
        const m = p ? this.aehnlichkeit(mitte, p) : 0;
        if (m < 0.74 || !this.stimmhaft(this.zeit, p) ||
            !this.stimmhaft(this.zeit + this.hop + Math.ceil(1 / this.rampe), p)) {
            this.werte.ist = this.werte.soll = this.werte.sicher = 0;
            this.korrektur = 0;
            return;
        }
        const genau = p + spitze(this.aehnlichkeit(mitte, p - 1), m,
            this.aehnlichkeit(mitte, p + 1));
        this.periode = Math.max(this.rate / 1000, Math.min(this.rate / 70, genau));
        const ist = 69 + 12 * Math.log2(this.rate / (440 * this.periode));
        const soll = this.ziel(ist);
        this.werte.ist = ist;
        this.werte.soll = soll;
        this.werte.sicher = Math.min(1, m);
        this.korrektur += (1 - this.traegheit) * ((soll - ist) * this.staerke - this.korrektur);
    }

    // Erste Marke an einem kräftigen Impuls der Stimme verankern.
    starten() {
        const halb = Math.round(this.periode / 2);
        let ort = this.zeit, spitze = 0;
        for (let t = this.zeit - halb; t <= this.zeit + halb; t++) {
            const x = Math.abs(this.ton[t & this.maske]);
            if (x > spitze) {
                ort = t;
                spitze = x;
            }
        }
        this.marke = ort > this.zeit ? ort - this.periode : ort;
        this.bis = this.marke;
        this.neu = 0;
        this.aktiv = true;
    }

    // Die nächste Eingangsmarke am Verlauf um den letzten Impuls ausrichten.
    weiter() {
        const p = this.periode;
        const start = Math.round(this.marke - 0.25 * p);
        const ende = Math.round(this.marke + 0.25 * p);
        const rand = Math.ceil(0.025 * p);
        let best = Math.round(p), fehler = Infinity, links = 0, rechts = 0;
        let vorher = Infinity;
        const ring = this.ton, maske = this.maske;
        for (let d = Math.round(p) - rand; d <= Math.round(p) + rand; d++) {
            let summe = 0;
            for (let t = start; t <= ende; t += this.raster) {
                const diff = ring[t & maske] - ring[(t + d) & maske];
                summe += diff * diff;
            }
            if (d === best + 1) rechts = summe;
            if (summe < fehler) {
                links = vorher;
                fehler = summe;
                best = d;
            }
            vorher = summe;
        }
        this.marke += Math.abs(best - Math.round(p)) < rand
            ? best + spitze(-links, -fehler, -rechts) : p;
    }

    verschieben() {
        if (!this.aktiv) this.starten();
        if (this.zeit >= this.bis) {
            this.von = this.bis;
            this.alt = this.neu;
            this.bis += this.periode * 2 ** (-this.korrektur / 12);
            while (this.marke + 0.5 * this.periode < this.bis) this.weiter();
            this.neu = this.marke - this.bis;
        }
        // Zwei unveränderte Ausschnitte über eine Zielperiode überblenden.
        const f = (this.zeit - this.von) / (this.bis - this.von);
        const gewicht = 0.5 - 0.5 * Math.cos(Math.PI * f);
        const a = this.lesen(this.zeit + this.alt);
        return a + gewicht * (this.lesen(this.zeit + this.neu) - a);
    }

    lesen(t) {
        const i = Math.floor(t);
        const a = this.ton[i & this.maske];
        return a + (t - i) * (this.ton[(i + 1) & this.maske] - a);
    }

    verarbeite(ein, aus) {
        for (let i = 0; i < aus.length; i++, this.zeit++) {
            const x = sauber(ein[i]);
            const pos = (this.zeit + this.verzug) & this.maske;
            this.ton[pos] = x;
            this.dc = sauber(this.dc + this.hochpass * (x - this.dc));
            this.a = sauber(this.a + this.tiefpass * (x - this.dc - this.a));
            this.b = sauber(this.b + this.tiefpass * (this.a - this.b));
            this.c = sauber(this.c + this.tiefpass * (this.b - this.c));
            this.tief[pos] = this.c;
            if (--this.bisMessung <= 0) {
                this.messen();
                this.bisMessung = this.hop;
            }

            const original = this.ton[this.zeit & this.maske];
            const ziel = this.werte.sicher && this.staerke ? this.mix : 0;
            this.anteil += Math.max(-this.rampe, Math.min(this.rampe, ziel - this.anteil));
            if (this.anteil > 0) {
                aus[i] = sauber(original + this.anteil * (this.verschieben() - original));
            } else {
                this.aktiv = false;
                aus[i] = original;
            }
        }
    }
}

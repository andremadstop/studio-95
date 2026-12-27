// Korrektur an beiden Seiten einer Sprungstelle, je ein Abtastwert breit.
function blep(phase, schritt) {
    if (phase < schritt) {
        const x = phase / schritt - 1;
        return -x * x;
    }
    if (phase > 1 - schritt) {
        const x = (phase - 1) / schritt + 1;
        return x * x;
    }
    return 0;
}

function glatt(ist, soll, faktor) {
    const d = soll - ist;
    return Math.abs(d) < 1e-10 ? soll : ist + d * faktor;
}

function sauber(x) {
    return Math.abs(x) < 1e-20 ? 0 : x;
}

export class Saeure {
    constructor(rate) {
        if (!Number.isFinite(rate) || rate < 8000 || rate > 384000) throw new RangeError('Abtastrate');
        this.rate = rate;
        this.ziel = { welle: 0, cutoff: 0.46, resonanz: 0.33, huelle: 0.6,
            abfall: 0.4, akzent: 0.65, zerre: 0.18, oktave: 0, laut: 0.8 };
        this.p = { ...this.ziel };
        this.regler = 1 - Math.exp(-1 / (0.004 * rate));
        this.anschlag = 1 - Math.exp(-1 / (0.0018 * rate));
        this.loslassen = 1 - Math.exp(-1 / (0.009 * rate));
        this.rutsche = 1 - Math.exp(-1 / (0.038 * rate));
        this.wechsel = 1 - Math.exp(-1 / (0.0004 * rate));
        this.dc = 1 - Math.exp(-2 * Math.PI * 12 / rate);
        this.ton = this.note = 36;
        this.portamento = this.wechsel;
        this.velo = this.druck = this.impuls = 0;
        this.stopp = 0;
        this.ruhe();
    }

    ruhe() {
        this.phase = this.huelle = this.amplitude = this.mittel = 0;
        this.s1 = this.s2 = this.s3 = this.s4 = 0;
    }

    setze(name, wert) {
        if (!Object.hasOwn(this.ziel, name) || !Number.isFinite(wert)) return;
        wert = Math.max(name === 'oktave' ? -1 : 0, Math.min(1, wert));
        if (name === 'oktave' || name === 'welle') wert = Math.round(wert);
        this.ziel[name] = sauber(wert);
        if (!this.amplitude) this.p[name] = this.ziel[name];
    }

    an(note, velo = 100, gleiten = false) {
        if (!Number.isFinite(note) || !Number.isFinite(velo)) return;
        if (velo <= 0) return this.aus();
        this.note = Math.max(0, Math.min(127, Math.round(note)));
        this.velo = Math.min(127, Math.max(1, velo)) / 127;
        this.stopp = 0;
        if (!this.amplitude) {
            this.ton = this.note;
            this.druck = this.velo;
        }
        this.portamento = gleiten ? this.rutsche : this.wechsel;
        if (!gleiten || !this.amplitude) this.impuls = 1;
    }

    aus() {
        this.velo = 0;
    }

    still() {
        this.aus();
        this.stopp = Math.ceil(0.002 * this.rate);
    }

    fuelle(aus, von = 0, bis = aus.length) {
        const p = this.p, z = this.ziel, g = this.regler, rate = this.rate;
        for (let i = von; i < bis; i++) {
            if (!this.velo && !this.amplitude) {
                aus.fill(0, i, bis);
                return;
            }
            p.welle = glatt(p.welle, z.welle, g);
            p.cutoff = glatt(p.cutoff, z.cutoff, g);
            p.resonanz = glatt(p.resonanz, z.resonanz, g);
            p.huelle = glatt(p.huelle, z.huelle, g);
            p.abfall = glatt(p.abfall, z.abfall, g);
            p.akzent = glatt(p.akzent, z.akzent, g);
            p.zerre = glatt(p.zerre, z.zerre, g);
            p.oktave = glatt(p.oktave, z.oktave, g);
            p.laut = glatt(p.laut, z.laut, g);

            if (this.stopp) {
                this.amplitude *= 1 - 1 / this.stopp--;
            } else {
                this.amplitude = glatt(this.amplitude, this.velo ? 1 : 0,
                    this.velo ? this.anschlag : this.loslassen);
            }
            if (this.amplitude < 1e-7 && !this.velo) {
                this.ruhe();
                aus.fill(0, i, bis);
                return;
            }
            if (this.velo) this.druck = glatt(this.druck, this.velo, this.regler);
            this.ton = glatt(this.ton, this.note, this.portamento);
            this.huelle = glatt(this.huelle, this.impuls, this.anschlag);
            this.impuls = sauber(this.impuls * Math.exp(-1 / (rate * (0.03 + 0.78 * p.abfall ** 2))));
            const betonung = p.akzent * Math.max(0, 4 * this.druck - 3);
            const hz = 440 * 2 ** ((this.ton - 69) / 12 + p.oktave);
            const schritt = Math.min(0.225, hz / (2 * rate));
            const grenze = 48 * 2 ** (7.5 * p.cutoff + (5 * p.huelle + 1.8 * betonung) * this.huelle);
            const k = 3.88 * p.resonanz;
            const a = Math.tan(Math.PI * Math.min(0.20, grenze / (2 * rate)));
            const b = a / (1 + a);
            const faktor = 1 / (1 + k * b ** 4);
            let summe = 0;
            // Doppelte Rate für Oszillator, Filter und Verzerrung.
            for (let j = 0; j < 2; j++) {
                const t = this.phase;
                const sprung = blep(t, schritt);
                const saege = 1 - 2 * t + sprung;
                const rechteck = (t < 0.5 ? 1 : -1) + sprung
                    - blep(t < 0.5 ? t + 0.5 : t - 0.5, schritt);
                const eingang = saege + p.welle * (0.72 * rechteck - saege);
                this.phase += schritt;
                if (this.phase >= 1) this.phase -= 1;

                // Vier trapezintegrierte Tiefpässe. Rückkopplung für denselben
                // Abtastwert auflösen, dann den Antrieb weich begrenzen.
                const rest = (1 - b) * (this.s4 + b * (this.s3 + b * (this.s2 + b * this.s1)));
                const u = Math.tanh((eingang - k * rest) * faktor);
                const y1 = this.s1 + b * (u - this.s1);
                const y2 = this.s2 + b * (y1 - this.s2);
                const y3 = this.s3 + b * (y2 - this.s3);
                const y4 = this.s4 + b * (y3 - this.s4);
                this.s1 = sauber(2 * y1 - this.s1);
                this.s2 = sauber(2 * y2 - this.s2);
                this.s3 = sauber(2 * y3 - this.s3);
                this.s4 = sauber(2 * y4 - this.s4);
                summe += Math.tanh(y4 * (1.3 + 0.6 * k) * (1 + 6 * p.zerre));
            }
            const signal = 0.5 * summe;
            this.mittel = sauber(this.mittel + this.dc * (signal - this.mittel));
            const gain = (0.2 + 0.65 * this.druck + 0.4 * betonung) * (0.78 + 0.22 * this.huelle);
            aus[i] = sauber(p.laut * this.amplitude * Math.tanh((signal - this.mittel) * gain));
        }
    }
}

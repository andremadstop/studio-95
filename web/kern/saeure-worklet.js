import { Saeure } from './saeure.mjs';

class SaeureProzessor extends AudioWorkletProcessor {
    constructor() {
        super();
        this.bass = new Saeure(sampleRate);
        this.kopf = this.ende = null;
        this.port.onmessage = ({ data }) => {
            if (data?.still === true) {
                this.kopf = this.ende = null;
                this.bass.still();
            } else if (data?.setze) {
                for (const name of Object.keys(data.setze)) this.bass.setze(name, data.setze[name]);
            } else if (data?.an || data?.aus) {
                const e = data.an || data.aus;
                if (!Number.isFinite(e.zeit)) return;
                const frame = Math.round(e.zeit * sampleRate);
                if (Number.isSafeInteger(frame)) this.plane({ frame, an: data.an, nr: e.nr, weiter: null });
            }
        };
    }

    // Sequenzen direkt anhängen. Bei gleicher Zeit gilt die Sendereihenfolge.
    plane(neu) {
        if (!this.ende || neu.frame >= this.ende.frame) {
            if (this.ende) this.ende.weiter = neu;
            else this.kopf = neu;
            this.ende = neu;
        } else if (neu.frame < this.kopf.frame) {
            neu.weiter = this.kopf;
            this.kopf = neu;
        } else {
            let davor = this.kopf;
            while (davor.weiter.frame <= neu.frame) davor = davor.weiter;
            neu.weiter = davor.weiter;
            davor.weiter = neu;
        }
    }

    process(ein, aus) {
        const kanaele = aus[0];
        if (!kanaele?.length) return true;
        const mono = kanaele[0];
        let von = 0;
        while (this.kopf && this.kopf.frame < currentFrame + mono.length) {
            const { frame, an, nr, weiter } = this.kopf;
            const bis = Math.max(0, frame - currentFrame);
            this.bass.fuelle(mono, von, bis);
            if (an) { this.bass.an(an.note, an.velo, an.gleiten); this.nr = nr; }
            else if (nr === undefined || nr === this.nr) this.bass.aus();
            this.kopf = weiter;
            if (!weiter) this.ende = null;
            von = bis;
        }
        this.bass.fuelle(mono, von, mono.length);
        for (let i = 1; i < kanaele.length; i++) kanaele[i].set(mono);
        return true;
    }
}

registerProcessor('saeure', SaeureProzessor);

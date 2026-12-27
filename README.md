# Studio 95

Ein kleines Musikstudio für den Browser, wie es in den Neunzigern im Kinderzimmer stand: zwei Plattenspieler, Beatbox, Acid-Bass, Vierspurgerät. Alles läuft auf deinem Gerät, ohne Anmeldung, ohne eigenen Server und ohne fremde Bibliotheken.

![Die Beatbox mit dem Rhythmuskreis](bilder/kreis.png)

*A small music studio in the browser: two decks, a 64-pad beat machine, an acid bass and a four-track recorder. Plain JavaScript and Web Audio, no build step, no dependencies. The interface is German only for now.*

**[Demo im Browser ausprobieren](https://andremadstop.github.io/studio-95/)** – sie liegt bei GitHub Pages, GitHub sieht dabei wie jeder Webserver deine IP-Adresse. Deine Musik bleibt auf deinem Gerät.

## Starten

```sh
git clone https://github.com/andremadstop/studio-95.git
cd studio-95/web
python3 -m http.server 8095 --bind 127.0.0.1
```

Dann <http://localhost:8095> öffnen. Jeder andere Webserver für statische Dateien geht auch. Auf einem anderen Gerät im Netz brauchst du `https://`, sonst erlauben Browser weder Mikrofon noch Klangberechnung.

Getestet ist es mit Chromium. Aktuelle Fassungen von Firefox und Safari sollten gehen, geprüft sind sie nicht.

## Was drin ist

- **Pult:** zwei Platten zum Scratchen, Tempo angleichen, Loops, Hotcues, Klangregler und Effekte. Deine Musik fügst du als Dateien hinzu, sie bleibt im Speicher des Browsers.
- **Beatbox:** 64 Pads, Raster und Rhythmuskreis. Vier gleichmäßige Schläge ergeben im Kreis eine Raute. Alle Trommeln werden berechnet, es sind keine Samples dabei.
- **Bass:** ein Acid-Synthesizer mit Gleiten und Akzent.
- **Band:** Stimme aufnehmen, Töne gerade ziehen, vier Spuren mischen.
- **Abend:** Schlange, Kisten und eine Automatik, die von allein weitermischt.
- **Schule:** Aufgaben vom ersten Scratch bis zum gebrochenen Drum-and-Bass-Takt. Drei Stufen blenden ein, was man schon braucht.
- **Zweites Fenster:** planen, während im ersten die Musik läuft, oder eine große Anzeige für den Beamer.
- **Beat-Code:** ein Beat als Text zum Verschicken.

![Das Pult mit zwei Platten](bilder/pult.png)

## Wo deine Sachen liegen

Musik, Projekte und Aufnahmen liegen nur in diesem Browser. Das Studio schickt nichts weg, die Seite verbietet dem Browser fremde Verbindungen. Löschst du die Browserdaten, sind sie weg. Sichere Projekte deshalb unter „Projekte“ als Datei.

## Für Leute, die mitbauen

`web/` ist die ganze Anwendung. `kern/` rechnet ohne Browser und ist getestet, `geraete/` macht Klang, `ui/` zeichnet. Eine andere Musikquelle bindest du an, indem du `web/quelle.mjs` ersetzt. Welche Funktionen sie braucht, steht dort oben.

```sh
node --test tests/*.test.mjs
```

Das braucht Node 22.15 oder neuer. Einige Tests messen Rechenzeit und können auf einem stark ausgelasteten Rechner scheitern.

Das Studio ist mit Hilfe von KI (Claude und Codex) entstanden. Die Bezeichner und Kommentare sind deutsch.

## Lizenz

© 2026 Andre Stiebitz. [AGPL-3.0-or-later](LICENSE). Du darfst es nutzen, ändern und weitergeben. Wer eine geänderte Fassung öffentlich anbietet, muss ihren Quelltext mitgeben. Die Schrift Archivo steht unter der [SIL Open Font License](web/fonts/LICENSE.txt).

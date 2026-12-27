// Weckt den Sequenzer alle 25 ms. Im Worker, weil Browser Zeitgeber im Hintergrund-Tab auf eine Sekunde drosseln.
setInterval(() => postMessage(0), 25)

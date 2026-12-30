// Fumetto - WhatsApp Web in una finestra propria, con icona nella barra di stato.
// Electron ha due mondi separati: questo file ("processo principale") comanda finestra, icona,
// suono e menu; la pagina di WhatsApp vive in un processo a parte, isolato e senza accesso al computer.
'use strict';
const { app, BrowserWindow, Tray, Menu, nativeImage, ipcMain, shell, clipboard } = require('electron');
const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');

const SITO = 'https://web.whatsapp.com';
const AVVIO_NASCOSTO = process.argv.includes('--avvio');           // usato dall'avvio automatico
const file = (...p) => path.join(__dirname, ...p);

// WhatsApp rifiuta i browser che non conosce: si toglie dal nome del browser ciò che non è Chromium.
app.userAgentFallback = app.userAgentFallback.replace(/ (Fumetto|fumetto|Electron)\/\S+/g, '');
// Una pagina nascosta viene rallentata fino a un risveglio al minuto: qui i messaggi devono arrivare subito.
app.commandLine.appendSwitch('disable-features', 'IntensiveWakeUpThrottling');

let finestra, icona = null, uscita = false;
let barraPresente = false;                                          // c'è una barra che accetta icone?
let conteggio = 0, attesaCalo = null, caricamento = true, ultimoSuono = 0;

// ---------------------------------------------------------------- opzioni salvate
const FILE_OPZIONI = path.join(app.getPath('userData'), 'opzioni.json');
const opzioni = { suono: true, silenzio: { attivo: true, dalle: '20:00', alle: '7:00' }, finestra: { width: 1100, height: 780 } };
try { Object.assign(opzioni, JSON.parse(fs.readFileSync(FILE_OPZIONI, 'utf8'))); } catch { /* prima volta */ }
function salva() {
  fs.mkdirSync(path.dirname(FILE_OPZIONI), { recursive: true });
  fs.writeFileSync(FILE_OPZIONI, JSON.stringify(opzioni, null, 2));
}

// ---------------------------------------------------------------- avvio automatico: un file nella cartella "autostart"
const FILE_AVVIO = path.join(app.getPath('appData'), 'autostart', 'fumetto.desktop');
const avvioAttivo = () => fs.existsSync(FILE_AVVIO);
function impostaAvvio(attivo) {
  if (!attivo) { fs.rmSync(FILE_AVVIO, { force: true }); return; }
  fs.mkdirSync(path.dirname(FILE_AVVIO), { recursive: true });
  fs.writeFileSync(FILE_AVVIO, `[Desktop Entry]
Type=Application
Name=Fumetto
Comment=WhatsApp Web nella barra di stato
Exec="${file('fumetto')}" --avvio
Icon=fumetto
Terminal=false
X-GNOME-Autostart-enabled=true
`);
}

// ---------------------------------------------------------------- suono
// Si prova il primo lettore disponibile; se manca o fallisce, il successivo.
const LETTORI = [['pw-play'], ['paplay'], ['aplay', '-q'], ['canberra-gtk-play', '-f']];
function riproduci(i = 0) {
  if (i >= LETTORI.length) { shell.beep(); return; }
  const [comando, ...argomenti] = LETTORI[i];
  let fallito = false;
  const avanti = () => { if (!fallito) { fallito = true; riproduci(i + 1); } };
  spawn(comando, [...argomenti, file('suoni', 'avviso.wav')], { stdio: 'ignore' })
    .on('error', avanti).on('exit', codice => { if (codice) avanti(); });
}
function suona() {
  const ora = Date.now();
  if (!opzioni.suono || inSilenzio() || ora - ultimoSuono < 2000) return;   // più messaggi insieme: un suono solo
  ultimoSuono = ora;
  riproduci();
}

// ---------------------------------------------------------------- silenzio notturno
// Gli orari sono in opzioni.json. L'intervallo di solito scavalca la mezzanotte (dalle 20:00 alle 7:00):
// allora vale "dopo l'inizio OPPURE prima della fine", altrimenti "dopo l'inizio E prima della fine".
const minuti = testo => { const [h, m = 0] = testo.split(':').map(Number); return h * 60 + m; };
function inSilenzio(ora = new Date()) {
  const { attivo, dalle, alle } = opzioni.silenzio;
  const t = ora.getHours() * 60 + ora.getMinutes(), da = minuti(dalle), a = minuti(alle);
  return attivo && (da < a ? t >= da && t < a : t >= da || t < a);
}
// Anche la pagina di WhatsApp può suonare per conto suo. Nel silenzio si toglie l'audio alla finestra quando
// non è in primo piano, tranne se si sta già ascoltando qualcosa, come un vocale o una chiamata: l'audio
// partito in primo piano arriva alla fine. Se dura più di 4 secondi è un ascolto, e si aspetta un minuto
// senza audio prima di considerarlo finito: così le pause di una chiamata non la interrompono.
let ascolto = false, attesaAscolto = null;
function regolaAudio() {
  if (finestra.isDestroyed()) return;
  const pagina = finestra.webContents;
  const inUso = ascolto || (!pagina.isAudioMuted() && pagina.isCurrentlyAudible());
  pagina.setAudioMuted(inSilenzio() && !finestra.isFocused() && !inUso);
}
function seguiAudio(udibile) {
  clearTimeout(attesaAscolto);
  if (udibile && !finestra.webContents.isAudioMuted()) attesaAscolto = setTimeout(() => { ascolto = true; }, 4000);
  else if (ascolto) attesaAscolto = setTimeout(() => { ascolto = false; regolaAudio(); }, 60000);
  else regolaAudio();
}
function ogniMinuto() { regolaAudio(); setTimeout(ogniMinuto, 60050 - Date.now() % 60000); }   // allo scoccare del minuto

// ---------------------------------------------------------------- contatore: WhatsApp lo scrive nel titolo, "(3) WhatsApp"
function leggiTitolo(titolo) {
  const trovato = /^\((\d+)\+?\)/.exec(titolo.trim());
  const n = trovato ? Number(trovato[1]) : 0;
  clearTimeout(attesaCalo);
  if (n > conteggio) { impostaConteggio(n); suona(); }
  // Un calo si accetta con un piccolo ritardo. Mentre la pagina si carica il numero sparisce e poi
  // ritorna: senza attesa, a ogni ricarica i messaggi vecchi suonerebbero come nuovi.
  else if (n < conteggio) attesaCalo = setTimeout(() => impostaConteggio(n), caricamento ? 25000 : 700);
}
function impostaConteggio(n) {
  conteggio = n;
  app.setBadgeCount(n);                                             // numero sul dock, dove è previsto
  aggiornaIcona();
}

// ---------------------------------------------------------------- icona nella barra
function aggiornaIcona() {
  if (!icona) return;
  icona.setImage(nativeImage.createFromPath(file('icone', 'barra', conteggio > 99 ? 'oltre.png' : `${conteggio}.png`)));
  icona.setToolTip(conteggio ? `WhatsApp: ${conteggio} da leggere` : 'WhatsApp: nessun messaggio da leggere');
}
function aggiornaMenu() {
  if (!icona) return;
  icona.setContextMenu(Menu.buildFromTemplate([
    { label: finestra.isVisible() ? 'Nascondi WhatsApp' : 'Apri WhatsApp', click: alterna },
    { type: 'separator' },
    ...vociOpzioni(),
    { type: 'separator' },
    { label: 'Ricarica la pagina', click: apriSito },
    { label: 'Esci', click: esci }
  ]));
}
const vociOpzioni = () => [
  { label: 'Suono dei messaggi', type: 'checkbox', checked: opzioni.suono, click: v => { opzioni.suono = v.checked; salva(); aggiornaMenu(); } },
  { label: `Silenzio dalle ${opzioni.silenzio.dalle} alle ${opzioni.silenzio.alle}`, type: 'checkbox', checked: opzioni.silenzio.attivo,
    click: v => { opzioni.silenzio.attivo = v.checked; salva(); regolaAudio(); aggiornaMenu(); } },
  { label: 'Prova il suono', click: () => riproduci() },
  { label: "Avvia all'accesso", type: 'checkbox', checked: avvioAttivo(), click: v => { impostaAvvio(v.checked); aggiornaMenu(); } }
];
function creaIcona() {
  if (icona) icona.destroy();
  icona = new Tray(nativeImage.createFromPath(file('icone', 'barra', '0.png')));
  icona.on('click', alterna);
  aggiornaIcona(); aggiornaMenu();
}
// La barra può comparire dopo l'app (all'accesso) o ripartire (blocco schermo): "gdbus monitor" avvisa
// quando il servizio che ospita le icone nasce o sparisce, e l'icona si ricrea al momento giusto.
let sorveglia = null;
function sorvegliaBarra() {
  sorveglia = spawn('gdbus', ['monitor', '--session', '--dest', 'org.kde.StatusNotifierWatcher'],
    { env: { ...process.env, LC_ALL: 'C' }, stdio: ['ignore', 'pipe', 'ignore'] });
  sorveglia.on('error', () => { barraPresente = true; creaIcona(); });
  sorveglia.stdout.on('data', testo => {
    if (/is owned by/.test(testo)) { barraPresente = true; creaIcona(); }
    else if (/does not have an owner/.test(testo)) barraPresente = false;
  });
  // Se dopo 25 secondi nessuna barra ha risposto, la finestra si mostra: l'app non deve restare invisibile.
  setTimeout(() => { if (!barraPresente && !icona) mostra(); }, 25000);
}

// ---------------------------------------------------------------- finestra
function mostra() {
  if (finestra.isMinimized()) finestra.restore();
  finestra.show(); finestra.focus();
}
function alterna() { finestra.isVisible() && !finestra.isMinimized() ? finestra.hide() : mostra(); }
function esci() { uscita = true; app.quit(); }

const interno = url => { try { return new URL(url).origin === SITO; } catch { return false; } };
function apriFuori(url) { if (/^(https?|mailto):/i.test(url)) shell.openExternal(url); }

const AVVISO = 'data:text/html;charset=utf-8,' + encodeURIComponent(
  '<title>WhatsApp</title><body style="font:16px sans-serif;display:grid;place-items:center;height:90vh">In attesa della rete…</body>');
let riprova = null;
function apriSito() { clearTimeout(riprova); finestra.loadURL(SITO).catch(() => { /* se ne occupa did-fail-load */ }); }

function creaFinestra() {
  finestra = new BrowserWindow({
    ...opzioni.finestra, minWidth: 480, minHeight: 400, show: false, title: 'WhatsApp',
    icon: file('icone', 'fumetto-256.png'), autoHideMenuBar: true, backgroundColor: '#ffffff',
    webPreferences: { preload: file('preload.js'), contextIsolation: true, sandbox: true, nodeIntegration: false, spellcheck: true }
  });
  if (opzioni.massimizzata) finestra.maximize();
  if (AVVIO_NASCOSTO) finestra.hide(); else finestra.once('ready-to-show', mostra);

  const pagina = finestra.webContents;
  pagina.on('page-title-updated', (e, titolo) => leggiTitolo(titolo));
  pagina.on('did-start-navigation', d => { if (d.isMainFrame && !d.isSameDocument) caricamento = true; });
  pagina.on('did-finish-load', () => setTimeout(() => { caricamento = false; }, 20000));
  pagina.on('did-fail-load', (e, codice, testo, url, principale) => {        // all'accesso la rete può mancare
    if (!principale || codice === -3) return;                                 // -3: caricamento interrotto da un altro
    finestra.loadURL(AVVISO); clearTimeout(riprova); riprova = setTimeout(apriSito, 8000);
  });
  pagina.on('render-process-gone', (e, d) => { if (!uscita && d.reason !== 'clean-exit') setTimeout(apriSito, 2000); });

  // Nella finestra resta solo WhatsApp: ogni altro indirizzo si apre nel browser.
  pagina.setWindowOpenHandler(({ url }) => { apriFuori(url); return { action: 'deny' }; });
  pagina.on('will-navigate', (e, url) => { if (!interno(url)) { e.preventDefault(); apriFuori(url); } });
  pagina.on('context-menu', (e, p) => menuDestro(p));

  // Notifiche, microfono e fotocamera: solo a WhatsApp. Tutto il resto è negato.
  const CONCESSI = new Set(['notifications', 'media', 'clipboard-read', 'clipboard-sanitized-write', 'fullscreen', 'persistent-storage']);
  pagina.session.setPermissionRequestHandler((w, permesso, risposta, d) => risposta(CONCESSI.has(permesso) && interno(d.requestingUrl)));
  pagina.session.setPermissionCheckHandler((w, permesso, origine) => CONCESSI.has(permesso) && interno(origine));
  pagina.session.on('will-download', (e, d) => d.setSaveDialogOptions({ defaultPath: path.join(app.getPath('downloads'), d.getFilename()) }));
  const lingue = ['it', 'en-US'].filter(l => pagina.session.availableSpellCheckerLanguages.includes(l));
  if (lingue.length) pagina.session.setSpellCheckerLanguages(lingue);

  // Chiudere la finestra la nasconde. Senza barra si riduce a icona, altrimenti non si ritroverebbe più.
  finestra.on('close', e => {
    ricordaMisure();
    if (uscita) return;
    e.preventDefault();
    barraPresente ? finestra.hide() : finestra.minimize();
  });
  finestra.on('show', aggiornaMenu); finestra.on('hide', aggiornaMenu);
  finestra.on('focus', () => { regolaAudio(); seguiAudio(pagina.isCurrentlyAudible()); });
  finestra.on('blur', regolaAudio);
  pagina.on('audio-state-changed', e => seguiAudio(e.audible));
  ogniMinuto();
  apriSito();
}
function ricordaMisure() {
  opzioni.massimizzata = finestra.isMaximized();
  opzioni.finestra = finestra.getNormalBounds();
  salva();
}
function menuDestro(p) {
  const voci = p.dictionarySuggestions.map(s => ({ label: s, click: () => finestra.webContents.replaceMisspelling(s) }));
  if (voci.length) voci.push({ type: 'separator' });
  if (p.isEditable) voci.push({ label: 'Taglia', role: 'cut' }, { label: 'Copia', role: 'copy' }, { label: 'Incolla', role: 'paste' });
  else if (p.selectionText) voci.push({ label: 'Copia', role: 'copy' });
  if (p.linkURL) voci.push({ label: 'Copia il collegamento', click: () => clipboard.writeText(p.linkURL) });
  if (voci.length) Menu.buildFromTemplate(voci).popup({ window: finestra });
}

// ---------------------------------------------------------------- partenza
if (!app.requestSingleInstanceLock()) app.quit();                    // già aperta: si mostra quella
else {
  app.on('second-instance', (e, argomenti) => { if (!argomenti.includes('--avvio')) mostra(); });
  app.on('before-quit', () => { uscita = true; });
  app.on('will-quit', () => sorveglia?.kill());
  app.on('window-all-closed', () => app.quit());
  // La pagina segnala ogni notifica (vedi preload.js): serve per i messaggi successivi della stessa
  // chat, che non cambiano il numero nel titolo.
  ipcMain.on('notifica', (e, tipo) => {
    if (!interno(e.senderFrame?.url ?? '')) return;
    if (tipo === 'nuova') suona(); else if (tipo === 'aperta') mostra();
  });
  app.whenReady().then(() => {
    Menu.setApplicationMenu(Menu.buildFromTemplate([                 // nascosto: compare con Alt; dà anche le scorciatoie
      { label: 'Fumetto', submenu: [...vociOpzioni(), { type: 'separator' }, { label: 'Ricarica la pagina', accelerator: 'Ctrl+R', click: apriSito },
        { label: 'Nascondi', accelerator: 'Ctrl+W', click: () => finestra.close() }, { label: 'Esci', accelerator: 'Ctrl+Q', click: esci }] },
      { label: 'Modifica', submenu: [{ label: 'Annulla', role: 'undo' }, { label: 'Ripeti', role: 'redo' }, { label: 'Taglia', role: 'cut' },
        { label: 'Copia', role: 'copy' }, { label: 'Incolla', role: 'paste' }, { label: 'Seleziona tutto', role: 'selectAll' }] },
      { label: 'Vista', submenu: [{ label: 'Ingrandisci', role: 'zoomIn', accelerator: 'Ctrl+Plus' }, { label: 'Riduci', role: 'zoomOut' },
        { label: 'Dimensione normale', role: 'resetZoom' }, { label: 'Schermo intero', role: 'togglefullscreen' }] }
    ]));
    creaFinestra();
    sorvegliaBarra();
  });
}

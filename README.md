<p align="center">
  <img src="docs/icona.png" alt="Fumetto, icona" width="140"/>
</p>

# Fumetto

![Licenza: MIT](https://img.shields.io/badge/licenza-MIT-blue)
![Electron](https://img.shields.io/badge/Electron-di%20sistema-47848F?logo=electron&logoColor=white)
![Piattaforma](https://img.shields.io/badge/piattaforma-Arch%20Linux-1793D1?logo=archlinux&logoColor=white)

**WhatsApp Web in una finestra propria, con icona nella barra di stato, contatore e suono.**

Una piccola applicazione per Linux (GNOME e XFCE), costruita con Electron, cioè con il motore di Chromium.

![Le icone nella barra di stato](docs/icone.png)

## Cosa fa

- Parte all'accesso, nascosta, e resta nella barra di stato.
- L'icona mostra il numero indicato da WhatsApp; quando è bianca non c'è nulla da leggere.
- Suona a ogni nuovo messaggio. Messaggi arrivati entro 2 secondi fanno un suono solo.
- **Tace dalle 20:00 alle 7:00.** Contatore e notifiche visive restano attivi. Vocali e chiamate avviati con la finestra in primo piano si sentono comunque.
- Chiudere la finestra la nasconde. Per uscire davvero: icona → **Esci**, oppure Ctrl+Q.
- Dal menu dell'icona si spengono il suono, il silenzio notturno e l'avvio automatico.

## Installazione

```bash
git clone https://github.com/braucci/fumetto.git
bash fumetto/installa.sh
```

Lo script è per Arch Linux. Chiede la password solo se mancano due pacchetti: `electron` e, su GNOME, `gnome-shell-extension-appindicator`, che mostra le icone delle applicazioni nella barra. Se l'estensione è appena stata installata, occorre uscire dalla sessione e rientrare una volta.

Alla prima apertura si inquadra il codice QR dal telefono: **WhatsApp → Dispositivi collegati**.

Per aggiornarla si ripete l'installazione con i file nuovi: accesso e opzioni restano.

Per rimuoverla (i file vanno nel cestino):

```bash
bash ~/.local/share/fumetto/disinstalla.sh
```

Su altre distribuzioni basta avere Electron 35 o successivo e avviare `./fumetto`.

## Come è fatta

| File | Compito |
|---|---|
| `main.js` | processo principale: finestra, icona, suono, menu, avvio automatico |
| `preload.js` | eseguito prima della pagina: avvisa quando WhatsApp crea una notifica |
| `fumetto` | avvia l'app con l'Electron del sistema |
| `genera_risorse.py` | disegna le icone e sintetizza il suono (serve solo per cambiarli) |

Scelte principali:

- **Electron del sistema, non incluso.** Si aggiorna con `pacman`, correzioni di sicurezza comprese.
- **Il contatore viene dal titolo della pagina**, «(3) WhatsApp». Non si leggono né i messaggi né i contatti.
- **Due segnali per il suono.** Il titolo può non cambiare quando arriva un altro messaggio nella stessa chat: per questo si ascolta anche la creazione delle notifiche.
- **Due fonti di suono nel silenzio notturno.** Oltre all'avviso dell'app si toglie l'audio alla pagina di WhatsApp, quando la finestra non è in primo piano e non si sta ascoltando nulla.
- **Pagina isolata.** WhatsApp non accede al computer; può usare solo notifiche, microfono, fotocamera, appunti e schermo intero. I collegamenti esterni si aprono nel browser.

Accesso e opzioni sono in `~/.config/Fumetto`. Gli orari del silenzio sono nel file `opzioni.json`, alle voci `dalle` e `alle`: si modificano ad app chiusa. Per cambiare suono si sostituisce `suoni/avviso.wav`.

## Avvertenza

Progetto indipendente, non collegato a WhatsApp né a Meta: apre il loro sito ufficiale, [web.whatsapp.com](https://web.whatsapp.com). «WhatsApp» è un marchio del rispettivo titolare.

## Licenza

[MIT](LICENSE) © 2026 Biagio Raucci

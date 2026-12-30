#!/bin/bash
# Installa Fumetto per l'utente corrente. Serve la password solo se mancano pacchetti di sistema.
# Non cancella nulla: scrive solo i propri file, sovrascrivendo quelli di una versione precedente.
set -euo pipefail
qui=$(dirname "$(readlink -f "$0")")
dati="${XDG_DATA_HOME:-$HOME/.local/share}"; config="${XDG_CONFIG_HOME:-$HOME/.config}"; dest="$dati/fumetto"
[ "$(id -u)" -ne 0 ] || { echo "Lo avvii come utente normale, senza sudo."; exit 1; }
pacchetto() { pacman -Q "$1" >/dev/null 2>&1 || sudo pacman -S --needed "$1" || {
  echo; echo "Non riesco a installare $1. Aggiorni prima il sistema con: sudo pacman -Syu   e poi riprovi."; exit 1; }; }

echo "1/4  Electron (lo stesso motore di Chromium)"
pacchetto electron

echo "2/4  Icone nella barra di stato"
rientro=no
if [[ "${XDG_CURRENT_DESKTOP:-}" == *GNOME* ]]; then           # GNOME da solo non mostra le icone delle applicazioni
  cerca() { find /usr/share/gnome-shell/extensions "$dati/gnome-shell/extensions" -maxdepth 1 -iname '*appindicator*' -printf '%f\n' 2>/dev/null | head -n 1 || true; }
  estensione=$(cerca)
  if [ -z "$estensione" ]; then pacchetto gnome-shell-extension-appindicator; estensione=$(cerca); fi
  if ! gnome-extensions enable "$estensione" 2>/dev/null; then  # appena installata: GNOME la vede dal prossimo accesso
    rientro=si
    python3 - "$estensione" <<'P'
import ast, subprocess, sys
chiave = ["org.gnome.shell", "enabled-extensions"]
v = subprocess.run(["gsettings", "get", *chiave], capture_output=True, text=True, check=True).stdout.strip().removeprefix("@as ")
attive = ast.literal_eval(v)
if sys.argv[1] not in attive: subprocess.run(["gsettings", "set", *chiave, str(attive + [sys.argv[1]])], check=True)
P
  fi
  if [ "$(gsettings get org.gnome.shell disable-user-extensions 2>/dev/null)" = true ]; then
    echo "     Attenzione: in GNOME le estensioni sono tutte disattivate. Per vedere l'icona le riattivi dall'app Estensioni."
  fi
fi

echo "3/4  Copia dei file in $dest"
if pgrep -f -- "$dest( |\$)" >/dev/null 2>&1; then               # una versione precedente è aperta: la chiude
  pkill -f -- "$dest( |\$)" || true; sleep 2
fi
mkdir -p "$dest" "$dati/applications" "$config/autostart"
cp -r "$qui"/{package.json,main.js,preload.js,fumetto,icone,suoni,disinstalla.sh,README.md} "$dest/"
chmod +x "$dest/fumetto" "$dest/disinstalla.sh"
for lato in 48 128 256; do install -Dm644 "$qui/icone/fumetto-$lato.png" "$dati/icons/hicolor/${lato}x$lato/apps/fumetto.png"; done
voce() { cat <<D
[Desktop Entry]
Type=Application
Name=Fumetto
GenericName=WhatsApp
Comment=WhatsApp Web nella barra di stato
Exec="$dest/fumetto"$1
Icon=fumetto
Terminal=false
$2
D
}
voce "" $'Categories=Network;InstantMessaging;\nKeywords=whatsapp;messaggi;chat;\nStartupWMClass=fumetto' > "$dati/applications/fumetto.desktop"
voce " --avvio" "X-GNOME-Autostart-enabled=true" > "$config/autostart/fumetto.desktop"
update-desktop-database "$dati/applications" 2>/dev/null || true

echo "4/4  Avvio"
setsid -f "$dest/fumetto" >/dev/null 2>&1
echo
echo "Fatto. Inquadri il codice QR con il telefono: WhatsApp > Dispositivi collegati > Collega un dispositivo."
if [ $rientro = si ]; then echo "Per vedere l'icona nella barra esca dalla sessione di GNOME e rientri: basta una volta."; fi

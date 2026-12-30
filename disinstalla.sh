#!/bin/bash
# Toglie Fumetto spostando i suoi file nel cestino. Electron e l'estensione di GNOME restano,
# perché possono servire ad altri programmi.
set -uo pipefail
dati="${XDG_DATA_HOME:-$HOME/.local/share}"; config="${XDG_CONFIG_HOME:-$HOME/.config}"
pkill -f -- "$dati/fumetto( |\$)" 2>/dev/null; sleep 1
cestina() { for f in "$@"; do [ -e "$f" ] && gio trash "$f"; done; }
cestina "$dati/applications/fumetto.desktop" "$config/autostart/fumetto.desktop" "$dati"/icons/hicolor/{48x48,128x128,256x256}/apps/fumetto.png
read -r -p "Nel cestino anche l'accesso a WhatsApp salvato su questo computer? [s/N] " r
[[ "$r" == [sS]* ]] && cestina "$config/Fumetto"
cestina "$dati/fumetto"
echo "Fatto. Dal telefono può scollegare il dispositivo: WhatsApp > Dispositivi collegati."

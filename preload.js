// Eseguito prima della pagina di WhatsApp. Osserva soltanto: quando la pagina crea una notifica
// lo dice al processo principale, che suona. Non legge messaggi e non cambia ciò che WhatsApp invia.
'use strict';
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.executeInMainWorld({
  func: segnala => {
    const Notifica = window.Notification;
    if (Notifica) {
      window.Notification = new Proxy(Notifica, {                    // un Proxy si comporta in tutto come l'originale
        construct(Classe, argomenti) {
          const n = Reflect.construct(Classe, argomenti);
          segnala('nuova');
          n.addEventListener('click', () => segnala('aperta'));      // clic sulla notifica: apre la finestra
          return n;
        }
      });
    }
    const registro = window.ServiceWorkerRegistration?.prototype;
    if (registro?.showNotification) {
      const originale = registro.showNotification;
      registro.showNotification = function (...argomenti) { segnala('nuova'); return originale.apply(this, argomenti); };
    }
  },
  args: [tipo => ipcRenderer.send('notifica', tipo)]
});

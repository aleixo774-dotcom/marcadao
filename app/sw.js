// Recebe o aviso no celular. Não guarda páginas: o site sempre carrega a versão mais nova.
self.addEventListener('install', () => self.skipWaiting());
// avisa a tela aberta para atualizar na hora
self.addEventListener('push', e => e.waitUntil(self.clients.matchAll({ type: 'window' }).then(abas => abas.forEach(a => a.postMessage('agenda')))));
self.addEventListener('push', e => e.waitUntil(self.registration.showNotification('Novidade na agenda', {
  body: 'Toque para ver.', icon: 'pwa-192.png', badge: 'pwa-192.png', tag: 'agenda', renotify: true
})));
self.addEventListener('notificationclick', e => {
  e.notification.close();
  e.waitUntil(self.clients.matchAll({ type: 'window' }).then(abas => {
    const painel = abas.find(a => !new URL(a.url).search);
    return painel ? painel.focus() : self.clients.openWindow('./');
  }));
});

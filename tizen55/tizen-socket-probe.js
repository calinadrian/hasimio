/* Read-only capability reflection: never create or connect a socket. */
(function(){
  var api=typeof self.tizentvwasm==='object'&&self.tizentvwasm;
  var available=api&&api.availableApis;
  var declared=Array.isArray(available)?available.indexOf('TizenSockets')>=0:!!(available&&available.TizenSockets);
  self.postMessage({engine:!!api,sockets:!!(api&&(declared||api.SocketsManager))});
}());

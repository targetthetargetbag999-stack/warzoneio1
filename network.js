import { io } from 'socket.io-client';

export class NetworkManager {
  constructor(serverUrl) {
    this.socket = io(serverUrl, { transports: ['websocket'] });
    this.playerId = null;
    this.handlers = {};
    this._setup();
  }

  _setup() {
    this.socket.on('connect', () => {
      console.log('🔌 Connected to server:', this.socket.id);
    });
    this.socket.on('disconnect', () => {
      console.warn('❌ Disconnected from server');
      this._emit('disconnect');
    });

    const events = [
      'matchJoined', 'playerJoined', 'playerLeft', 'countdown', 'matchStart',
      'tick', 'shotFired', 'playerHit', 'playerDied', 'itemPickedUp',
      'reloading', 'matchEnd',
    ];
    for (const evt of events) {
      this.socket.on(evt, (data) => this._emit(evt, data));
    }
  }

  on(event, handler) {
    if (!this.handlers[event]) this.handlers[event] = [];
    this.handlers[event].push(handler);
  }

  _emit(event, data) {
    if (this.handlers[event]) this.handlers[event].forEach(h => h(data));
  }

  joinGame(username) {
    this.socket.emit('joinGame', { username });
  }

  sendMove(state) {
    this.socket.emit('move', state);
  }

  sendShoot(data) {
    this.socket.emit('shoot', data);
  }

  sendReload() {
    this.socket.emit('reload');
  }

  sendPickup(itemId) {
    this.socket.emit('pickup', { itemId });
  }

  disconnect() {
    this.socket.disconnect();
  }
}

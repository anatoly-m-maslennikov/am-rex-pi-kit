// Imported by the native mirror only when opened through the Pi Web picker.
export default class RexRelaySocket {
  constructor() {
    const endpoint = new URL(`${location.pathname.replace(/\/$/, '')}/stream`, location.origin);
    endpoint.searchParams.set('client', crypto.randomUUID());
    this.readyState = 0;
    this.queue = Promise.resolve();
    this.events = new EventSource(endpoint);
    this.events.addEventListener('ready', () => {
      if (this.readyState !== 0) return;
      this.readyState = 1;
      this.onopen?.(new Event('open'));
    });
    this.events.onmessage = (event) => this.onmessage?.(event);
    this.events.onerror = () => this.close();
    this.send = (data) => {
      if (this.readyState !== 1) throw new Error('Native Pi mirror is not connected');
      this.queue = this.queue.then(async () => {
        if (this.readyState !== 1) return;
        const response = await fetch(endpoint, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: data });
        if (!response.ok) throw new Error(`Native relay returned ${response.status}`);
      }).catch(() => this.close());
    };
  }
  close() {
    if (this.readyState === 3) return;
    this.readyState = 3;
    this.events.close();
    this.onclose?.(new Event('close'));
  }
}

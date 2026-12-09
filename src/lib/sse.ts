type SSEClient = {
  id: string;
  controller: ReadableStreamDefaultController;
};

class SSEManager {
  private clients: Map<string, SSEClient> = new Map();

  addClient(id: string, controller: ReadableStreamDefaultController): void {
    this.clients.set(id, { id, controller });
    controller.enqueue(`data: ${JSON.stringify({ type: "connected", clientId: id })}\n\n`);
  }

  removeClient(id: string): void {
    this.clients.delete(id);
  }

  broadcast(data: Record<string, unknown>): void {
    const message = `data: ${JSON.stringify(data)}\n\n`;
    for (const [id, client] of this.clients) {
      try {
        client.controller.enqueue(message);
      } catch {
        this.clients.delete(id);
      }
    }
  }

  getClientCount(): number {
    return this.clients.size;
  }
}

// Next bundles this module separately for instrumentation (background sync) and for
// route handlers (/api/events). Keep one process-wide manager so broadcasts from a
// background sync reach the clients registered by /api/events.
const globalForSse = globalThis as unknown as { __kuralSse?: SSEManager };
export const sseManager = globalForSse.__kuralSse ??= new SSEManager();

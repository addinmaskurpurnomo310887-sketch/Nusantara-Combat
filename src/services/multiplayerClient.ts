import { AiDifficulty, ArenaId, CombatInput, CombatantSnapshot, MatchRecord, VehicleId } from '../types/game';
import { LobbyPayload, MatchStatePayload } from './api';

export interface MultiplayerHandlers {
  onLobby?: (lobby: LobbyPayload) => void;
  onMatchStart?: (data: { roomId: string; arenaId: ArenaId; combatants: CombatantSnapshot[] }) => void;
  onMatchState?: (state: MatchStatePayload) => void;
  onMatchFinish?: (data: { record: MatchRecord; combatants: CombatantSnapshot[] }) => void;
  onError?: (message: string) => void;
  onRoomClosed?: (reason: string) => void;
}

export class MultiplayerClient {
  private ws: WebSocket | null = null;
  private handlers: MultiplayerHandlers = {};
  private connected = false;
  private pendingQueue: unknown[] = [];
  private currentLobby: LobbyPayload | null = null;

  public getCurrentLobby(): LobbyPayload | null {
    return this.currentLobby;
  }

  public setHandlers(handlers: MultiplayerHandlers): void {
    this.handlers = { ...this.handlers, ...handlers };
  }

  public clearHandlers(): void {
    this.handlers = {};
  }

  public connect(): Promise<void> {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      return Promise.resolve();
    }
    return new Promise((resolve, reject) => {
      const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const url = `${proto}//${window.location.host}/ws`;
      const ws = new WebSocket(url);
      this.ws = ws;

      ws.onopen = () => {
        this.connected = true;
        while (this.pendingQueue.length > 0) {
          const item = this.pendingQueue.shift();
          ws.send(JSON.stringify(item));
        }
        resolve();
      };

      ws.onerror = () => {
        if (!this.connected) reject(new Error('Koneksi multiplayer gagal.'));
      };

      ws.onclose = () => {
        this.connected = false;
        this.currentLobby = null;
      };

      ws.onmessage = (evt) => {
        try {
          const msg = JSON.parse(String(evt.data)) as Record<string, unknown>;
          const type = String(msg.type || '');
          if (type === 'room:lobby') {
            this.currentLobby = msg as unknown as LobbyPayload;
            this.handlers.onLobby?.(this.currentLobby);
          } else if (type === 'match:started') {
            this.handlers.onMatchStart?.(
              msg as unknown as { roomId: string; arenaId: ArenaId; combatants: CombatantSnapshot[] }
            );
          } else if (type === 'match:state') {
            this.handlers.onMatchState?.(msg as unknown as MatchStatePayload);
          } else if (type === 'match:finished') {
            this.handlers.onMatchFinish?.(
              msg as unknown as { record: MatchRecord; combatants: CombatantSnapshot[] }
            );
          } else if (type === 'room:error') {
            this.handlers.onError?.(String(msg.message || 'Terjadi kesalahan ruang.'));
          } else if (type === 'room:closed') {
            this.handlers.onRoomClosed?.(String(msg.reason || 'Ruangan ditutup.'));
          }
        } catch {
          // ignore malformed messages
        }
      };
    });
  }

  public send(payload: unknown): void {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify(payload));
    } else {
      this.pendingQueue.push(payload);
    }
  }

  public joinRoom(params: {
    roomId: string;
    roomName?: string;
    playerId: string;
    namaLengkap: string;
    nomorAbsen: string;
    vehicleId: VehicleId;
    arenaId: ArenaId;
    aiDifficulty?: AiDifficulty;
  }): void {
    this.send({ type: 'room:join', ...params });
  }

  public updateSetup(vehicleId: VehicleId, arenaId: ArenaId, aiDifficulty?: AiDifficulty): void {
    this.send({ type: 'room:update_setup', vehicleId, arenaId, aiDifficulty });
  }

  public startRoom(): void {
    this.send({ type: 'room:start' });
  }

  public sendInput(input: CombatInput): void {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify({ type: 'match:input', input }));
    }
  }

  public leaveRoom(): void {
    this.currentLobby = null;
    this.send({ type: 'room:leave' });
  }

  public disconnect(): void {
    this.currentLobby = null;
    if (this.ws) {
      this.ws.close();
      this.ws = null;
    }
    this.connected = false;
  }
}

export const multiplayerClient = new MultiplayerClient();

import http from 'http';
import path from 'path';
import { fileURLToPath } from 'url';
import express from 'express';
import { WebSocket, WebSocketServer } from 'ws';
import crypto from 'crypto';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PORT = Number(process.env.PORT) || 3000;
const IS_PROD = process.env.NODE_ENV === 'production';

interface PlayerClient {
  id: string;
  ws: WebSocket;
  name: string;
  isGuest: boolean;
  cityId: string;
  cityName: string;
  citySpec: unknown;
  roomId: string | null;
  alive: boolean;
}

interface PendingInvite {
  inviteId: string;
  fromId: string;
  toId: string;
  timestamp: number;
}

interface CoopRoom {
  roomId: string;
  hostId: string;
  cityId: string;
  cityName: string;
  citySpec: unknown;
  memberIds: Set<string>;
}

const clients = new Map<string, PlayerClient>();
const invites = new Map<string, PendingInvite>();
const rooms = new Map<string, CoopRoom>();

function sanitizeName(raw: unknown): string {
  if (typeof raw !== 'string') return '게스트';
  const trimmed = raw.trim().slice(0, 32);
  return trimmed.length > 0 ? trimmed : '게스트';
}

function sendJson(ws: WebSocket, payload: unknown) {
  if (ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify(payload));
  }
}

function getPublicPlayers() {
  const list: Array<{
    id: string;
    name: string;
    isGuest: boolean;
    cityId: string;
    cityName: string;
    roomId: string | null;
  }> = [];
  for (const client of clients.values()) {
    list.push({
      id: client.id,
      name: client.name,
      isGuest: client.isGuest,
      cityId: client.cityId,
      cityName: client.cityName,
      roomId: client.roomId,
    });
  }
  return list;
}

function broadcastPlayers() {
  const payload = { type: 'players', players: getPublicPlayers() };
  for (const client of clients.values()) {
    sendJson(client.ws, payload);
  }
}

function buildRoomPayload(room: CoopRoom) {
  const members: Array<{ id: string; name: string; isGuest: boolean }> = [];
  for (const memberId of room.memberIds) {
    const c = clients.get(memberId);
    if (c) {
      members.push({ id: c.id, name: c.name, isGuest: c.isGuest });
    }
  }
  return {
    roomId: room.roomId,
    hostId: room.hostId,
    cityId: room.cityId,
    cityName: room.cityName,
    citySpec: room.citySpec,
    members,
  };
}

function broadcastRoomUpdate(room: CoopRoom) {
  const roomState = buildRoomPayload(room);
  for (const memberId of room.memberIds) {
    const member = clients.get(memberId);
    if (member) {
      sendJson(member.ws, { type: 'room_update', room: roomState });
    }
  }
}

function removeFromRoom(playerId: string) {
  const client = clients.get(playerId);
  if (!client || !client.roomId) return;
  const room = rooms.get(client.roomId);
  client.roomId = null;
  sendJson(client.ws, { type: 'room_update', room: null });

  if (!room) return;
  room.memberIds.delete(playerId);

  if (room.memberIds.size <= 1) {
    for (const remainingId of room.memberIds) {
      const rem = clients.get(remainingId);
      if (rem) {
        rem.roomId = null;
        sendJson(rem.ws, { type: 'room_update', room: null });
        sendJson(rem.ws, {
          type: 'system_notice',
          message: `${client.name}님이 협동 방을 나가 멀티플레이가 종료되었습니다.`,
        });
      }
    }
    rooms.delete(room.roomId);
  } else {
    if (room.hostId === playerId) {
      const nextHost = room.memberIds.values().next().value;
      if (nextHost) room.hostId = nextHost;
    }
    broadcastRoomUpdate(room);
  }
}

async function startServer() {
  const app = express();
  app.use(express.json());

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, playersOnline: clients.size });
  });

  const server = http.createServer(app);
  const wss = new WebSocketServer({ server, path: '/ws' });

  wss.on('connection', (ws) => {
    const id = crypto.randomUUID().slice(0, 12);
    const player: PlayerClient = {
      id,
      ws,
      name: `게스트_${id.slice(0, 4)}`,
      isGuest: true,
      cityId: 'seoul',
      cityName: '서울특별시',
      citySpec: null,
      roomId: null,
      alive: true,
    };
    clients.set(id, player);
    sendJson(ws, { type: 'welcome', selfId: id, players: getPublicPlayers() });
    broadcastPlayers();

    ws.on('pong', () => {
      player.alive = true;
    });

    ws.on('message', (raw) => {
      let msg: Record<string, unknown>;
      try {
        msg = JSON.parse(String(raw)) as Record<string, unknown>;
      } catch {
        return;
      }

      const type = msg.type;
      if (type === 'hello' || type === 'profile_update') {
        player.name = sanitizeName(msg.name);
        player.isGuest = Boolean(msg.isGuest);
        if (typeof msg.cityId === 'string' && msg.cityId.trim()) {
          player.cityId = msg.cityId.trim().slice(0, 64);
        }
        if (typeof msg.cityName === 'string' && msg.cityName.trim()) {
          player.cityName = msg.cityName.trim().slice(0, 64);
        }
        if (msg.citySpec && typeof msg.citySpec === 'object') {
          player.citySpec = msg.citySpec;
        }
        if (type === 'hello') {
          sendJson(ws, { type: 'welcome', selfId: player.id, players: getPublicPlayers() });
        }
        if (player.roomId) {
          const room = rooms.get(player.roomId);
          if (room) broadcastRoomUpdate(room);
        }
        broadcastPlayers();
        return;
      }

      if (type === 'invite_send') {
        const toId = typeof msg.toId === 'string' ? msg.toId : '';
        if (!toId || toId === player.id) return;
        const target = clients.get(toId);
        if (!target) {
          sendJson(ws, { type: 'system_notice', message: '상대 플레이어가 오프라인 상태입니다.' });
          return;
        }
        const inviteId = crypto.randomUUID().slice(0, 10);
        const pending: PendingInvite = {
          inviteId,
          fromId: player.id,
          toId: target.id,
          timestamp: Date.now(),
        };
        invites.set(inviteId, pending);

        sendJson(target.ws, {
          type: 'invite_received',
          invite: {
            inviteId,
            fromId: player.id,
            fromName: player.name,
            cityId: player.cityId,
            cityName: player.cityName,
            timestamp: pending.timestamp,
          },
        });
        sendJson(ws, {
          type: 'invite_sent',
          toId: target.id,
          toName: target.name,
        });
        return;
      }

      if (type === 'invite_respond') {
        const inviteId = typeof msg.inviteId === 'string' ? msg.inviteId : '';
        const accept = Boolean(msg.accept);
        const pending = invites.get(inviteId);
        if (!pending || pending.toId !== player.id) return;
        invites.delete(inviteId);

        const inviter = clients.get(pending.fromId);
        if (!inviter) {
          sendJson(ws, { type: 'system_notice', message: '요청을 보낸 플레이어가 접속을 종료했습니다.' });
          return;
        }

        if (!accept) {
          sendJson(inviter.ws, {
            type: 'invite_declined',
            byName: player.name,
          });
          return;
        }

        // Join shared co-op room hosted by inviter
        removeFromRoom(player.id);
        let room = inviter.roomId ? rooms.get(inviter.roomId) : undefined;
        if (!room) {
          const roomId = `coop_${crypto.randomUUID().slice(0, 8)}`;
          room = {
            roomId,
            hostId: inviter.id,
            cityId: inviter.cityId,
            cityName: inviter.cityName,
            citySpec: inviter.citySpec,
            memberIds: new Set([inviter.id]),
          };
          rooms.set(roomId, room);
          inviter.roomId = roomId;
        }
        room.memberIds.add(player.id);
        player.roomId = room.roomId;
        player.cityId = room.cityId;
        player.cityName = room.cityName;
        player.citySpec = room.citySpec;

        broadcastRoomUpdate(room);
        broadcastPlayers();
        return;
      }

      if (type === 'room_leave') {
        removeFromRoom(player.id);
        broadcastPlayers();
        return;
      }

      if (type === 'room_action' && player.roomId) {
        const room = rooms.get(player.roomId);
        if (!room) return;
        const action = msg.action as Record<string, unknown> | undefined;
        if (!action || typeof action.type !== 'string') return;

        if (action.type === 'city_select' && typeof action.cityId === 'string') {
          room.cityId = action.cityId.slice(0, 64);
          if (typeof action.cityName === 'string') {
            room.cityName = action.cityName.slice(0, 64);
          }
          if (action.citySpec && typeof action.citySpec === 'object') {
            room.citySpec = action.citySpec;
          }
          for (const memberId of room.memberIds) {
            const member = clients.get(memberId);
            if (member) {
              member.cityId = room.cityId;
              member.cityName = room.cityName;
              member.citySpec = room.citySpec;
            }
          }
          broadcastRoomUpdate(room);
        }

        const relay = {
          type: 'room_action',
          action: {
            ...action,
            fromId: player.id,
            fromName: player.name,
          },
        };
        for (const memberId of room.memberIds) {
          if (memberId === player.id) continue;
          const member = clients.get(memberId);
          if (member) {
            sendJson(member.ws, relay);
          }
        }
      }
    });

    ws.on('close', () => {
      removeFromRoom(player.id);
      clients.delete(player.id);
      for (const [invId, inv] of invites.entries()) {
        if (inv.fromId === player.id || inv.toId === player.id) {
          invites.delete(invId);
        }
      }
      broadcastPlayers();
    });
  });

  const heartbeat = setInterval(() => {
    let pruned = false;
    for (const [id, client] of clients.entries()) {
      if (!client.alive) {
        client.ws.terminate();
        removeFromRoom(id);
        clients.delete(id);
        pruned = true;
        continue;
      }
      client.alive = false;
      client.ws.ping();
    }
    if (pruned) broadcastPlayers();
  }, 25000);

  wss.on('close', () => clearInterval(heartbeat));

  if (!IS_PROD) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`Server listening on http://0.0.0.0:${PORT}`);
  });
}

void startServer();

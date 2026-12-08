import { useCallback, useEffect, useRef, useState } from 'react';
import { CoopInvite, CoopRoomState, OnlinePlayer, RemoteGameAction } from '../types/multiplayer';
import { CreatureId, EternatusForm, KoreaCitySpec, WeaponId } from '../types/city';

interface UseMultiplayerOptions {
  playerName: string;
  isGuest: boolean;
  citySpec: KoreaCitySpec;
  onRemoteAction: (action: RemoteGameAction) => void;
  onRoomJoined?: (room: CoopRoomState) => void;
}

export function useMultiplayer({
  playerName,
  isGuest,
  citySpec,
  onRemoteAction,
  onRoomJoined,
}: UseMultiplayerOptions) {
  const wsRef = useRef<WebSocket | null>(null);
  const onRemoteActionRef = useRef(onRemoteAction);
  onRemoteActionRef.current = onRemoteAction;
  const onRoomJoinedRef = useRef(onRoomJoined);
  onRoomJoinedRef.current = onRoomJoined;

  const latestIdentityRef = useRef({ playerName, isGuest, citySpec });
  latestIdentityRef.current = { playerName, isGuest, citySpec };

  const [connected, setConnected] = useState(false);
  const [selfId, setSelfId] = useState<string | null>(null);
  const [players, setPlayers] = useState<OnlinePlayer[]>([]);
  const [incomingInvites, setIncomingInvites] = useState<CoopInvite[]>([]);
  const [sentInviteToIds, setSentInviteToIds] = useState<string[]>([]);
  const [room, setRoom] = useState<CoopRoomState | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const prevRoomIdRef = useRef<string | null>(null);

  useEffect(() => {
    let disposed = false;
    let reconnectTimer: number | null = null;

    const connect = () => {
      if (disposed) return;
      const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const ws = new WebSocket(`${proto}//${window.location.host}/ws`);
      wsRef.current = ws;

      ws.onopen = () => {
        if (disposed) {
          ws.close();
          return;
        }
        setConnected(true);
        const idInfo = latestIdentityRef.current;
        ws.send(
          JSON.stringify({
            type: 'hello',
            name: idInfo.playerName,
            isGuest: idInfo.isGuest,
            cityId: idInfo.citySpec.id,
            cityName: idInfo.citySpec.districtName
              ? `${idInfo.citySpec.name} (${idInfo.citySpec.districtName})`
              : idInfo.citySpec.name,
            citySpec: idInfo.citySpec,
          })
        );
      };

      ws.onmessage = (event) => {
        let msg: Record<string, unknown>;
        try {
          msg = JSON.parse(String(event.data)) as Record<string, unknown>;
        } catch {
          return;
        }

        if (msg.type === 'welcome') {
          if (typeof msg.selfId === 'string') setSelfId(msg.selfId);
          if (Array.isArray(msg.players)) setPlayers(msg.players as OnlinePlayer[]);
        } else if (msg.type === 'players') {
          if (Array.isArray(msg.players)) setPlayers(msg.players as OnlinePlayer[]);
        } else if (msg.type === 'invite_received' && msg.invite) {
          const inv = msg.invite as CoopInvite;
          setIncomingInvites((prev) => {
            const withoutDup = prev.filter((item) => item.inviteId !== inv.inviteId);
            return [inv, ...withoutDup].slice(0, 5);
          });
        } else if (msg.type === 'invite_sent' && typeof msg.toName === 'string') {
          setNotice(`${msg.toName}님에게 같이하기 요청을 보냈습니다.`);
        } else if (msg.type === 'invite_declined' && typeof msg.byName === 'string') {
          setNotice(`${msg.byName}님이 같이하기 요청을 거절했습니다.`);
        } else if (msg.type === 'room_update') {
          const nextRoom = (msg.room as CoopRoomState | null) ?? null;
          const prevId = prevRoomIdRef.current;
          prevRoomIdRef.current = nextRoom?.roomId ?? null;
          setRoom(nextRoom);
          if (nextRoom && nextRoom.roomId !== prevId) {
            onRoomJoinedRef.current?.(nextRoom);
            setNotice(`협동 파괴 방에 입장했습니다 (${nextRoom.cityName}).`);
          }
        } else if (msg.type === 'room_action' && msg.action) {
          onRemoteActionRef.current(msg.action as RemoteGameAction);
        } else if (msg.type === 'system_notice' && typeof msg.message === 'string') {
          setNotice(msg.message);
        }
      };

      ws.onclose = () => {
        setConnected(false);
        wsRef.current = null;
        if (!disposed) {
          reconnectTimer = window.setTimeout(connect, 2500);
        }
      };

      ws.onerror = () => {
        ws.close();
      };
    };

    connect();

    return () => {
      disposed = true;
      if (reconnectTimer) window.clearTimeout(reconnectTimer);
      wsRef.current?.close();
      wsRef.current = null;
    };
  }, []);

  useEffect(() => {
    const ws = wsRef.current;
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(
        JSON.stringify({
          type: 'profile_update',
          name: playerName,
          isGuest,
          cityId: citySpec.id,
          cityName: citySpec.districtName ? `${citySpec.name} (${citySpec.districtName})` : citySpec.name,
          citySpec,
        })
      );
    }
  }, [playerName, isGuest, citySpec]);

  useEffect(() => {
    if (!notice) return;
    const t = window.setTimeout(() => setNotice(null), 3800);
    return () => window.clearTimeout(t);
  }, [notice]);

  const sendInvite = useCallback((toId: string) => {
    const ws = wsRef.current;
    if (!ws || ws.readyState !== WebSocket.OPEN) return;
    setSentInviteToIds((prev) => (prev.includes(toId) ? prev : [...prev, toId]));
    ws.send(JSON.stringify({ type: 'invite_send', toId }));
    window.setTimeout(() => {
      setSentInviteToIds((prev) => prev.filter((id) => id !== toId));
    }, 6000);
  }, []);

  const respondInvite = useCallback((inviteId: string, accept: boolean) => {
    const ws = wsRef.current;
    setIncomingInvites((prev) => prev.filter((inv) => inv.inviteId !== inviteId));
    if (!ws || ws.readyState !== WebSocket.OPEN) return;
    ws.send(JSON.stringify({ type: 'invite_respond', inviteId, accept }));
  }, []);

  const leaveRoom = useCallback(() => {
    const ws = wsRef.current;
    if (!ws || ws.readyState !== WebSocket.OPEN) return;
    ws.send(JSON.stringify({ type: 'room_leave' }));
    setRoom(null);
    prevRoomIdRef.current = null;
  }, []);

  const broadcastWeaponFire = useCallback((weapon: WeaponId, x: number, y: number, z: number) => {
    const ws = wsRef.current;
    if (!ws || ws.readyState !== WebSocket.OPEN) return;
    ws.send(
      JSON.stringify({
        type: 'room_action',
        action: { type: 'weapon_fire', weapon, x, y, z },
      })
    );
  }, []);

  const broadcastCitySelect = useCallback((nextCitySpec: KoreaCitySpec) => {
    const ws = wsRef.current;
    if (!ws || ws.readyState !== WebSocket.OPEN) return;
    ws.send(
      JSON.stringify({
        type: 'room_action',
        action: {
          type: 'city_select',
          cityId: nextCitySpec.id,
          cityName: nextCitySpec.districtName
            ? `${nextCitySpec.name} (${nextCitySpec.districtName})`
            : nextCitySpec.name,
          citySpec: nextCitySpec,
        },
      })
    );
  }, []);

  const broadcastCityReset = useCallback(() => {
    const ws = wsRef.current;
    if (!ws || ws.readyState !== WebSocket.OPEN) return;
    ws.send(
      JSON.stringify({
        type: 'room_action',
        action: { type: 'city_reset' },
      })
    );
  }, []);

  const broadcastCreatureSummon = useCallback(
    (creatureId: CreatureId, summoned: boolean, eternatusForm?: EternatusForm) => {
      const ws = wsRef.current;
      if (!ws || ws.readyState !== WebSocket.OPEN) return;
      ws.send(
        JSON.stringify({
          type: 'room_action',
          action: { type: 'creature_summon', creatureId, summoned, eternatusForm },
        })
      );
    },
    []
  );

  return {
    connected,
    selfId,
    players,
    incomingInvites,
    sentInviteToIds,
    room,
    notice,
    sendInvite,
    respondInvite,
    leaveRoom,
    broadcastWeaponFire,
    broadcastCitySelect,
    broadcastCityReset,
    broadcastCreatureSummon,
  };
}

import { CreatureId, EternatusForm, KoreaCitySpec, WeaponId } from './city';

export interface OnlinePlayer {
  id: string;
  name: string;
  isGuest: boolean;
  cityId: string;
  cityName: string;
  roomId: string | null;
}

export interface CoopInvite {
  inviteId: string;
  fromId: string;
  fromName: string;
  cityId: string;
  cityName: string;
  timestamp: number;
}

export interface CoopRoomMember {
  id: string;
  name: string;
  isGuest: boolean;
}

export interface CoopRoomState {
  roomId: string;
  hostId: string;
  cityId: string;
  cityName: string;
  citySpec?: KoreaCitySpec | null;
  members: CoopRoomMember[];
}

export type RemoteGameAction =
  | {
      type: 'weapon_fire';
      weapon: WeaponId;
      x: number;
      y: number;
      z: number;
      fromId: string;
      fromName: string;
    }
  | {
      type: 'city_select';
      cityId: string;
      citySpec?: KoreaCitySpec | null;
      fromId: string;
      fromName: string;
    }
  | {
      type: 'city_reset';
      fromId: string;
      fromName: string;
    }
  | {
      type: 'creature_summon';
      creatureId: CreatureId;
      summoned: boolean;
      eternatusForm?: EternatusForm;
      fromId: string;
      fromName: string;
    };

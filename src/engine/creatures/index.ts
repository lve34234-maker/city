import * as THREE from 'three';
import { CreatureId, EternatusForm } from '../../types/city';
import { BuiltCityResult } from '../cityBuilder';
import { createDialgaRig, DialgaRig } from './dialga';
import { createEternatusRig, EternatusRig } from './eternatus';
import { CreatureVfxContext, createGodzillaRig, GodzillaRig } from './godzilla';
import { createPikachuRig, PikachuRig } from './pikachu';

export class CityCreatureManager {
  public readonly group = new THREE.Group();
  public readonly godzilla: GodzillaRig;
  public readonly dialga: DialgaRig;
  public readonly pikachu: PikachuRig;
  public readonly eternatus: EternatusRig;
  private elapsed = 0;
  private activeMap: Record<CreatureId, boolean> = {
    godzilla: false,
    dialga: false,
    pikachu: false,
    eternatus: false,
  };

  constructor(builtCity: BuiltCityResult, isSoftwareGl: boolean) {
    this.godzilla = createGodzillaRig(isSoftwareGl);
    this.dialga = createDialgaRig(isSoftwareGl);
    this.pikachu = createPikachuRig(isSoftwareGl);
    this.eternatus = createEternatusRig(isSoftwareGl);

    // Find clear starting plazas avoiding tall landmark/building overlap when possible
    const findClearSpot = (prefX: number, prefZ: number, minClear: number): [number, number] => {
      const candidates: Array<[number, number]> = [
        [prefX, prefZ],
        [prefX + 8, prefZ - 6],
        [prefX - 8, prefZ + 8],
        [0, 24],
        [-24, 0],
        [24, 0],
        [0, -24],
      ];
      for (const [cx, cz] of candidates) {
        let blocked = false;
        for (const b of builtCity.buildings) {
          if (Math.hypot(b.center.x - cx, b.center.z - cz) < minClear) {
            blocked = true;
            break;
          }
        }
        if (!blocked) return [cx, cz];
      }
      return [prefX, prefZ];
    };

    const [gx, gz] = findClearSpot(24, 24, 5.5);
    this.godzilla.root.position.set(gx, 0, gz);
    this.godzilla.root.rotation.y = Math.atan2(-gx, -gz);
    this.godzilla.root.visible = false;

    const [dx, dz] = findClearSpot(-24, 22, 4.5);
    this.dialga.root.position.set(dx, 0, dz);
    this.dialga.root.rotation.y = Math.atan2(-dx, -dz);
    this.dialga.root.visible = false;

    const [px, pz] = findClearSpot(0, 22, 3.0);
    this.pikachu.root.position.set(px, 0, pz);
    this.pikachu.root.rotation.y = Math.atan2(-px, -pz);
    this.pikachu.root.visible = false;

    const [ex, ez] = findClearSpot(-20, -20, 5.0);
    this.eternatus.root.position.set(ex, 0, ez);
    this.eternatus.root.rotation.y = Math.atan2(-ex, -ez);
    this.eternatus.root.visible = false;

    this.group.add(
      this.godzilla.root,
      this.dialga.root,
      this.pikachu.root,
      this.eternatus.root
    );
  }

  public setEternatusForm(form: EternatusForm) {
    this.eternatus.setForm(form);
  }

  public setSummoned(id: CreatureId, summoned: boolean) {
    this.activeMap[id] = summoned;
    if (id === 'godzilla') {
      this.godzilla.root.visible = summoned;
      if (summoned) this.godzilla.triggerAction('atomic');
    } else if (id === 'dialga') {
      this.dialga.root.visible = summoned;
      if (summoned) this.dialga.triggerAction('roar_of_time');
    } else if (id === 'pikachu') {
      this.pikachu.root.visible = summoned;
      if (summoned) this.pikachu.triggerAction('thunderbolt');
    } else {
      this.eternatus.root.visible = summoned;
      if (summoned) this.eternatus.triggerAction();
    }
  }

  public syncSummonedState(state: Record<CreatureId, boolean>, eternatusForm: EternatusForm) {
    this.eternatus.setForm(eternatusForm);
    (['godzilla', 'dialga', 'pikachu', 'eternatus'] as const).forEach((id) => {
      this.setSummoned(id, Boolean(state[id]));
    });
  }

  public getCreaturePose(id: CreatureId): { pos: THREE.Vector3; height: number; viewDist: number } {
    if (id === 'godzilla') {
      return { pos: this.godzilla.root.position, height: 15, viewDist: 40 };
    }
    if (id === 'dialga') {
      return { pos: this.dialga.root.position, height: 7.5, viewDist: 23 };
    }
    if (id === 'eternatus') {
      const isEmax = this.eternatus.form === 'eternamax';
      return {
        pos: this.eternatus.root.position,
        height: isEmax ? 16.0 : 8.5,
        viewDist: isEmax ? 54 : 26,
      };
    }
    return { pos: this.pikachu.root.position, height: 3.2, viewDist: 12 };
  }

  public triggerCreature(id: CreatureId) {
    if (!this.activeMap[id]) return;
    if (id === 'godzilla') {
      this.godzilla.triggerAction('atomic');
    } else if (id === 'dialga') {
      this.dialga.triggerAction('roar_of_time');
    } else if (id === 'pikachu') {
      this.pikachu.triggerAction('thunderbolt');
    } else {
      this.eternatus.triggerAction();
    }
  }

  public update(dt: number, ctx: CreatureVfxContext) {
    this.elapsed += dt;
    if (this.activeMap.godzilla) {
      this.godzilla.update(dt, this.elapsed, ctx);
    }
    if (this.activeMap.dialga) {
      this.dialga.update(dt, this.elapsed, ctx);
    }
    if (this.activeMap.pikachu) {
      this.pikachu.update(dt, this.elapsed, ctx);
    }
    if (this.activeMap.eternatus) {
      this.eternatus.update(dt, this.elapsed, ctx);
    }
  }

  public dispose() {
    this.godzilla.dispose();
    this.dialga.dispose();
    this.pikachu.dispose();
    this.eternatus.dispose();
  }
}

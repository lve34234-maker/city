import * as THREE from 'three';
import {
  CreatureBattleHudState,
  CreatureFighterHud,
  CreatureId,
  EternatusForm,
} from '../../types/city';
import { BuiltCityResult } from '../cityBuilder';
import { createDialgaRig, DialgaRig } from './dialga';
import { createEternatusRig, EternatusRig } from './eternatus';
import { CreatureVfxContext, createGodzillaRig, GodzillaRig } from './godzilla';
import { createPikachuRig, PikachuRig } from './pikachu';

const CREATURE_ORDER: readonly CreatureId[] = ['godzilla', 'dialga', 'pikachu', 'eternatus'];

interface FighterState {
  id: CreatureId;
  maxHp: number;
  hp: number;
  alive: boolean;
  koTimer: number;
  knockbackVel: THREE.Vector3;
  meleeCooldown: number;
  hitFlash: number;
  hitCooldown: number;
}

const CREATURE_COMBAT_META: Record<
  CreatureId,
  { name: string; maxHp: number; accentHex: string; hitRadius: number; torsoHeight: number }
> = {
  godzilla: {
    name: '고질라',
    maxHp: 2200,
    accentHex: '#38bdf8',
    hitRadius: 4.4,
    torsoHeight: 7.5,
  },
  dialga: {
    name: '디아루가',
    maxHp: 1850,
    accentHex: '#60a5fa',
    hitRadius: 3.3,
    torsoHeight: 4.5,
  },
  pikachu: {
    name: '피카츄',
    maxHp: 1350,
    accentHex: '#facc15',
    hitRadius: 2.3,
    torsoHeight: 2.0,
  },
  eternatus: {
    name: '무한다이노',
    maxHp: 2100,
    accentHex: '#f43f7e',
    hitRadius: 4.2,
    torsoHeight: 6.5,
  },
};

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

  public battleActive = false;
  public winnerId: CreatureId | null = null;
  private fighters: Record<CreatureId, FighterState>;

  constructor(builtCity: BuiltCityResult, isSoftwareGl: boolean) {
    this.godzilla = createGodzillaRig(isSoftwareGl);
    this.dialga = createDialgaRig(isSoftwareGl);
    this.pikachu = createPikachuRig(isSoftwareGl);
    this.eternatus = createEternatusRig(isSoftwareGl);

    this.fighters = {
      godzilla: this.makeFighterState('godzilla'),
      dialga: this.makeFighterState('dialga'),
      pikachu: this.makeFighterState('pikachu'),
      eternatus: this.makeFighterState('eternatus'),
    };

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

  private makeFighterState(id: CreatureId): FighterState {
    const maxHp = this.getMaxHpFor(id);
    return {
      id,
      maxHp,
      hp: maxHp,
      alive: true,
      koTimer: 0,
      knockbackVel: new THREE.Vector3(),
      meleeCooldown: 0.4 + Math.random() * 0.5,
      hitFlash: 0,
      hitCooldown: 0,
    };
  }

  private getMaxHpFor(id: CreatureId): number {
    if (id === 'eternatus' && this.eternatus?.form === 'eternamax') {
      return 2750;
    }
    return CREATURE_COMBAT_META[id].maxHp;
  }

  private getDisplayNameFor(id: CreatureId): string {
    if (id === 'eternatus' && this.eternatus.form === 'eternamax') {
      return '무한다이맥스 무한다이노';
    }
    return CREATURE_COMBAT_META[id].name;
  }

  private getHitRadiusFor(id: CreatureId): number {
    if (id === 'eternatus' && this.eternatus.form === 'eternamax') {
      return 5.6;
    }
    return CREATURE_COMBAT_META[id].hitRadius;
  }

  private getRoot(id: CreatureId): THREE.Group {
    if (id === 'godzilla') return this.godzilla.root;
    if (id === 'dialga') return this.dialga.root;
    if (id === 'pikachu') return this.pikachu.root;
    return this.eternatus.root;
  }

  private updateRig(id: CreatureId, dt: number, ctx: CreatureVfxContext) {
    if (id === 'godzilla') this.godzilla.update(dt, this.elapsed, ctx);
    else if (id === 'dialga') this.dialga.update(dt, this.elapsed, ctx);
    else if (id === 'pikachu') this.pikachu.update(dt, this.elapsed, ctx);
    else this.eternatus.update(dt, this.elapsed, ctx);
  }

  public setEternatusForm(form: EternatusForm) {
    this.eternatus.setForm(form);
    const f = this.fighters.eternatus;
    const nextMax = this.getMaxHpFor('eternatus');
    const ratio = f.maxHp > 0 ? f.hp / f.maxHp : 1;
    f.maxHp = nextMax;
    f.hp = f.alive ? Math.round(nextMax * ratio) : 0;
  }

  public setSummoned(id: CreatureId, summoned: boolean) {
    this.activeMap[id] = summoned;
    const root = this.getRoot(id);
    root.visible = summoned;
    root.position.y = 0;
    root.rotation.x = 0;
    root.rotation.z = 0;
    root.scale.setScalar(1);

    const maxHp = this.getMaxHpFor(id);
    const f = this.fighters[id];
    f.maxHp = maxHp;
    f.hp = maxHp;
    f.alive = true;
    f.koTimer = 0;
    f.knockbackVel.set(0, 0, 0);
    f.hitFlash = 0;
    f.hitCooldown = 0;

    if (summoned) {
      this.triggerCreature(id);
    }

    if (this.battleActive && this.getActiveSummonedCount() < 2) {
      this.resetBattle();
    }
  }

  public syncSummonedState(state: Record<CreatureId, boolean>, eternatusForm: EternatusForm) {
    this.eternatus.setForm(eternatusForm);
    CREATURE_ORDER.forEach((id) => {
      this.setSummoned(id, Boolean(state[id]));
    });
  }

  public getActiveSummonedCount(): number {
    let count = 0;
    for (const id of CREATURE_ORDER) {
      if (this.activeMap[id]) count += 1;
    }
    return count;
  }

  public setBattleMode(enabled: boolean) {
    if (!enabled) {
      this.resetBattle();
      return;
    }
    if (this.getActiveSummonedCount() < 2) return;
    if (this.battleActive) return;

    this.battleActive = true;
    this.winnerId = null;

    for (const id of CREATURE_ORDER) {
      const f = this.fighters[id];
      const maxHp = this.getMaxHpFor(id);
      f.maxHp = maxHp;
      f.hp = maxHp;
      f.alive = true;
      f.koTimer = 0;
      f.knockbackVel.set(0, 0, 0);
      f.meleeCooldown = 0.25 + Math.random() * 0.45;
      f.hitFlash = 0;
      f.hitCooldown = 0;

      const root = this.getRoot(id);
      root.position.y = 0;
      root.rotation.x = 0;
      root.rotation.z = 0;
      root.scale.setScalar(1);
      root.visible = this.activeMap[id];

      if (this.activeMap[id]) {
        this.triggerCreature(id);
      }
    }
  }

  public resetBattle() {
    this.battleActive = false;
    this.winnerId = null;
    for (const id of CREATURE_ORDER) {
      const f = this.fighters[id];
      const maxHp = this.getMaxHpFor(id);
      f.maxHp = maxHp;
      f.hp = maxHp;
      f.alive = true;
      f.koTimer = 0;
      f.knockbackVel.set(0, 0, 0);
      f.hitFlash = 0;
      f.hitCooldown = 0;

      const root = this.getRoot(id);
      root.position.y = 0;
      root.rotation.x = 0;
      root.rotation.z = 0;
      root.scale.setScalar(1);
      root.visible = this.activeMap[id];
    }
  }

  public getBattleHudState(): CreatureBattleHudState {
    const fighters: CreatureFighterHud[] = [];
    for (const id of CREATURE_ORDER) {
      if (!this.activeMap[id]) continue;
      const f = this.fighters[id];
      fighters.push({
        id,
        name: this.getDisplayNameFor(id),
        hp: Math.max(0, Math.round(f.hp)),
        maxHp: f.maxHp,
        alive: f.alive,
        accentHex: CREATURE_COMBAT_META[id].accentHex,
      });
    }
    return {
      active: this.battleActive && fighters.length >= 2,
      fighters,
      winnerId: this.winnerId,
      winnerName: this.winnerId ? this.getDisplayNameFor(this.winnerId) : null,
    };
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

  private dealCreatureDamage(
    attackerId: CreatureId,
    defenderId: CreatureId,
    damage: number,
    epicenter: THREE.Vector3,
    impulse: number,
    ctx: CreatureVfxContext
  ) {
    const def = this.fighters[defenderId];
    if (!this.activeMap[defenderId] || !def.alive) return;

    const atkName = attackerId;
    void atkName;
    def.hp = Math.max(0, def.hp - damage);
    def.hitFlash = 0.28;

    const defRoot = this.getRoot(defenderId);
    const kbX = defRoot.position.x - epicenter.x;
    const kbZ = defRoot.position.z - epicenter.z;
    const kbLen = Math.hypot(kbX, kbZ);
    const push = Math.min(18, Math.max(4, impulse * 0.42));
    if (kbLen > 0.05) {
      def.knockbackVel.x += (kbX / kbLen) * push;
      def.knockbackVel.z += (kbZ / kbLen) * push;
    }

    if (def.hp <= 0) {
      def.alive = false;
      def.koTimer = 0;
      const koPos = defRoot.position.clone();
      koPos.y += 3.5;
      ctx.onAreaDamage?.(koPos, 11, 0, 30, CREATURE_COMBAT_META[defenderId].accentHex);
      ctx.onStepShake?.(1.7);
    }
  }

  public intersectCreatureRay(
    origin: THREE.Vector3,
    dir: THREE.Vector3,
    maxDist: number
  ): { id: CreatureId; dist: number; point: THREE.Vector3 } | null {
    let bestId: CreatureId | null = null;
    let bestDist = maxDist;

    for (const id of CREATURE_ORDER) {
      const f = this.fighters[id];
      if (!this.activeMap[id] || !f.alive) continue;
      const root = this.getRoot(id);
      const radius = this.getHitRadiusFor(id) * 1.1;
      const topY =
        id === 'eternatus' && this.eternatus.form === 'eternamax'
          ? 19.5
          : CREATURE_COMBAT_META[id].torsoHeight * 2.05;

      // Test ray against stacked vertical torso spheres so tall & short creatures both register reliably
      const sampleHeights = [
        Math.min(1.6, topY * 0.25),
        topY * 0.5,
        topY * 0.8,
      ];
      for (const cy of sampleHeights) {
        const ocX = origin.x - root.position.x;
        const ocY = origin.y - cy;
        const ocZ = origin.z - root.position.z;
        const b = ocX * dir.x + ocY * dir.y + ocZ * dir.z;
        const c = ocX * ocX + ocY * ocY + ocZ * ocZ - radius * radius;
        const disc = b * b - c;
        if (disc < 0) continue;
        const t = -b - Math.sqrt(disc);
        const hitT = t >= 0 ? t : -b + Math.sqrt(disc);
        if (hitT >= 0.1 && hitT < bestDist) {
          bestDist = hitT;
          bestId = id;
        }
      }
    }

    if (!bestId) return null;
    return {
      id: bestId,
      dist: bestDist,
      point: origin.clone().addScaledVector(dir, bestDist),
    };
  }

  public damageCreatureById(
    id: CreatureId,
    rawDamage: number,
    epicenter: THREE.Vector3,
    impulse: number,
    ctx?: CreatureVfxContext,
    respectCooldown = false
  ): boolean {
    const f = this.fighters[id];
    if (!this.activeMap[id] || !f.alive || rawDamage <= 0) return false;
    if (respectCooldown && f.hitCooldown > 0) return false;

    if (respectCooldown) {
      f.hitCooldown = 0.15;
    }
    const dealt = Math.max(8, Math.min(210, rawDamage));
    f.hp = Math.max(0, f.hp - dealt);
    f.hitFlash = 0.26;

    const root = this.getRoot(id);
    const kbX = root.position.x - epicenter.x;
    const kbZ = root.position.z - epicenter.z;
    const kbLen = Math.hypot(kbX, kbZ);
    const push = Math.min(14, Math.max(1.8, impulse * 0.28));
    if (kbLen > 0.05) {
      f.knockbackVel.x += (kbX / kbLen) * push;
      f.knockbackVel.z += (kbZ / kbLen) * push;
    }

    if (f.hp <= 0) {
      f.alive = false;
      f.koTimer = 0;
      const koPos = root.position.clone();
      koPos.y += 3.5;
      ctx?.onAreaDamage?.(koPos, 11, 0, 28, CREATURE_COMBAT_META[id].accentHex);
      ctx?.onStepShake?.(1.6);
    }
    return true;
  }

  public damageCreaturesInArea(
    center: THREE.Vector3,
    radius: number,
    rawDamage: number,
    impulse: number,
    ctx?: CreatureVfxContext
  ): boolean {
    if (rawDamage <= 0) return false;
    let hitAny = false;
    for (const id of CREATURE_ORDER) {
      const f = this.fighters[id];
      if (!this.activeMap[id] || !f.alive) continue;
      const root = this.getRoot(id);
      const hitRadius = this.getHitRadiusFor(id);
      const maxH =
        id === 'eternatus' && this.eternatus.form === 'eternamax'
          ? 18
          : CREATURE_COMBAT_META[id].torsoHeight * 1.9;
      const clampedY = THREE.MathUtils.clamp(center.y, 0.4, maxH);
      const dist = Math.hypot(
        center.x - root.position.x,
        center.y - clampedY,
        center.z - root.position.z
      );
      const reach = radius + hitRadius;
      if (dist <= reach) {
        const falloff = Math.max(0.28, 1 - dist / Math.max(0.5, reach));
        // Scale so city-destroying weapons chip boss monsters down over multiple hits
        const scaled = Math.max(10, Math.min(195, rawDamage * 0.24 * falloff));
        if (this.damageCreatureById(id, scaled, center, impulse * falloff, ctx, true)) {
          hitAny = true;
        }
      }
    }
    return hitAny;
  }

  public update(dt: number, ctx: CreatureVfxContext) {
    this.elapsed += dt;

    // Always step cooldowns, knockback, hit stagger, and KO animations even outside battle mode
    for (const id of CREATURE_ORDER) {
      if (!this.activeMap[id]) continue;
      const f = this.fighters[id];
      const root = this.getRoot(id);
      f.hitCooldown = Math.max(0, f.hitCooldown - dt);

      if (!f.alive) {
        f.koTimer += dt;
        const collapseT = Math.min(1, f.koTimer / 1.15);
        root.rotation.z = THREE.MathUtils.lerp(0, Math.PI * 0.47, collapseT);
        root.position.y = THREE.MathUtils.lerp(0, -1.1, collapseT);
        const shrink = f.koTimer > 1.8 ? Math.max(0.02, 1 - (f.koTimer - 1.8) / 0.7) : 1;
        root.scale.setScalar(shrink);
        root.visible = f.koTimer < 2.5;
        continue;
      }

      if (f.knockbackVel.lengthSq() > 0.01) {
        root.position.x = THREE.MathUtils.clamp(root.position.x + f.knockbackVel.x * dt, -46, 46);
        root.position.z = THREE.MathUtils.clamp(root.position.z + f.knockbackVel.z * dt, -46, 46);
        f.knockbackVel.multiplyScalar(Math.exp(-5.8 * dt));
      }
      if (f.hitFlash > 0) {
        f.hitFlash = Math.max(0, f.hitFlash - dt);
        const tilt = Math.sin(f.hitFlash * 42) * 0.14 * (f.hitFlash / 0.28);
        root.rotation.x = tilt;
      } else {
        root.rotation.x = THREE.MathUtils.damp(root.rotation.x, 0, 10, dt);
      }
    }

    if (!this.battleActive) {
      for (const id of CREATURE_ORDER) {
        if (!this.activeMap[id] || !this.fighters[id].alive) continue;
        this.updateRig(id, dt, ctx);
      }
      return;
    }

    // Active Battle Royale! Find surviving contenders
    const aliveIds = CREATURE_ORDER.filter((id) => this.activeMap[id] && this.fighters[id].alive);
    if (aliveIds.length <= 1) {
      this.winnerId = aliveIds.length === 1 ? aliveIds[0] : null;
    }

    for (const id of CREATURE_ORDER) {
      if (!this.activeMap[id]) continue;
      const f = this.fighters[id];
      const root = this.getRoot(id);
      if (!f.alive) continue;

      // Find nearest living rival
      let targetId: CreatureId | null = null;
      let targetDistSq = Infinity;
      for (const otherId of aliveIds) {
        if (otherId === id) continue;
        const otherRoot = this.getRoot(otherId);
        const dx = otherRoot.position.x - root.position.x;
        const dz = otherRoot.position.z - root.position.z;
        const dSq = dx * dx + dz * dz;
        if (dSq < targetDistSq) {
          targetDistSq = dSq;
          targetId = otherId;
        }
      }

      const targetRoot = targetId ? this.getRoot(targetId) : null;
      const battleTarget = targetRoot
        ? new THREE.Vector3(
            targetRoot.position.x,
            CREATURE_COMBAT_META[targetId!].torsoHeight,
            targetRoot.position.z
          )
        : null;

      // Wrap area damage so hits aimed by attacker injure any enemy monster caught in blast radius
      const combatCtx: CreatureVfxContext = {
        isSoftwareGl: ctx.isSoftwareGl,
        battleTarget,
        onStepShake: ctx.onStepShake,
        onAreaDamage: (center, radius, damage, impulse, colorHex) => {
          ctx.onAreaDamage?.(center, radius, damage, impulse, colorHex);
          if (damage <= 0) return;
          for (const otherId of aliveIds) {
            if (otherId === id || !this.fighters[otherId].alive) continue;
            const otherRoot = this.getRoot(otherId);
            const torsoY = CREATURE_COMBAT_META[otherId].torsoHeight;
            const horizDist = Math.hypot(center.x - otherRoot.position.x, center.z - otherRoot.position.z);
            const vertDist = Math.abs(center.y - torsoY) * 0.45;
            const hitReach = radius + this.getHitRadiusFor(otherId);
            if (Math.hypot(horizDist, vertDist) <= hitReach) {
              const dealt = Math.max(70, Math.min(260, damage * 0.72));
              this.dealCreatureDamage(id, otherId, dealt, center, impulse, ctx);
            }
          }
        },
      };

      this.updateRig(id, dt, combatCtx);

      // Direct melee clash when two beasts close into grappling range
      if (targetId && targetRoot) {
        f.meleeCooldown -= dt;
        const dist = Math.sqrt(targetDistSq);
        const meleeReach = this.getHitRadiusFor(id) + this.getHitRadiusFor(targetId) + 2.4;
        if (dist <= meleeReach && f.meleeCooldown <= 0) {
          f.meleeCooldown = 1.25;
          const midPt = new THREE.Vector3(
            (root.position.x + targetRoot.position.x) * 0.5,
            Math.min(CREATURE_COMBAT_META[id].torsoHeight, CREATURE_COMBAT_META[targetId].torsoHeight) * 0.65,
            (root.position.z + targetRoot.position.z) * 0.5
          );
          const meleeDmg = id === 'godzilla' ? 145 : id === 'eternatus' ? 135 : id === 'dialga' ? 125 : 105;
          this.dealCreatureDamage(
            id,
            targetId,
            meleeDmg,
            root.position,
            24,
            ctx
          );
          ctx.onAreaDamage?.(midPt, 4.5, 0, 14, CREATURE_COMBAT_META[id].accentHex);
          ctx.onStepShake?.(0.65);
        }
      }
    }
  }

  public dispose() {
    this.godzilla.dispose();
    this.dialga.dispose();
    this.pikachu.dispose();
    this.eternatus.dispose();
  }
}

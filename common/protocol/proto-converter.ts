/**
 * Conversion functions from Protobuf to JSON types.
 */
import { Event as EventProto } from '../generated/event_pb';

import {
  BloatDownEvent,
  BloatHandsDropEvent,
  BloatHandsSplatEvent,
  BaseEvent,
  ColosseumTotemHealEvent,
  ColosseumReentryPoolsEvent,
  ColosseumSolDustEvent,
  ColosseumSolGrappleEvent,
  ColosseumSolPoolsEvent,
  ColosseumSolLasersEvent,
  Event,
  EventType,
  MaidenBloodSplatsEvent,
  MokhaiotlAttackStyleEvent,
  MokhaiotlLarvaLeakEvent,
  MokhaiotlObjectsEvent,
  MokhaiotlOrbEvent,
  MokhaiotlShockwaveEvent,
  NpcAttackEvent,
  NpcEvent,
  NyloWaveSpawnEvent,
  NyloWaveStallEvent,
  PlayerAttackEvent,
  PlayerDeathEvent,
  PlayerSpellEvent,
  PlayerUpdateEvent,
  SoteMazeEvent,
  SoteMazePathEvent,
  Spell,
  SpellTarget,
  TfaBorkBombEvent,
  TfaBorkCannonAutoEvent,
  TfaBorkDustEvent,
  TfaBorkNapalmEvent,
  TfaBorkSpeedupEvent,
  TfaBorkStunEvent,
  TfaEzekielBlastEvent,
  TfaEzekielDustEvent,
  TfaEzekielLightningEvent,
  TfaEzekielSwordsEvent,
  TfaGuardianBrazierEvent,
  TfaGuardianDownEvent,
  TfaGuardianRocksEvent,
  TfaGuardianShroomsEvent,
  TfaOcellusCenserEvent,
  TfaOcellusObjectsEvent,
  TfaOcellusPhaseEvent,
  TfaOcellusPortalsEvent,
  TfaOcellusSlashEvent,
  TfaOcellusUnleashEvent,
  TfaOcellusVineEvent,
  TfaOcellusVoidsEvent,
  TfaXarthBlastEvent,
  TfaXarthBombsEvent,
  TfaXarthCorpseLeakEvent,
  TfaXarthFiresEvent,
  VerzikAttackStyleEvent,
  VerzikBounceEvent,
  VerzikDawnDropEvent,
  VerzikDawnEvent,
  VerzikHealEvent,
  VerzikPhaseEvent,
  VerzikYellowsEvent,
  XarpusExhumedEvent,
  XarpusExhumesEvent,
  XarpusHealEvent,
  XarpusPhaseEvent,
  XarpusSplatEvent,
} from '../event';

/**
 * Converts an Event protobuf to a JSON Event object.
 *
 * Player names must already be set on the proto (i.e. any partyIndex-based
 * name resolution should be done before calling this function).
 *
 * @param evt Event protobuf object.
 * @returns Internal Event object.
 */
export function protoToJsonEvent(evt: EventProto): Event {
  const event: Partial<BaseEvent> = {
    type: evt.getType(),
    stage: evt.getStage(),
    tick: evt.getTick(),
    xCoord: evt.getXCoord(),
    yCoord: evt.getYCoord(),
  };

  switch (evt.getType()) {
    case EventType.PLAYER_UPDATE: {
      const player = evt.getPlayer()!;
      const e = event as PlayerUpdateEvent;
      e.player = {
        source: player.getDataSource(),
        offCooldownTick: player.getOffCooldownTick(),
        prayerSet: player.getActivePrayers(),
        name: player.getName(),
      };
      if (player.hasHitpoints()) {
        e.player.hitpoints = player.getHitpoints();
      }
      if (player.hasPrayer()) {
        e.player.prayer = player.getPrayer();
      }
      if (player.hasAttack()) {
        e.player.attack = player.getAttack();
      }
      if (player.hasStrength()) {
        e.player.strength = player.getStrength();
      }
      if (player.hasDefence()) {
        e.player.defence = player.getDefence();
      }
      if (player.hasRanged()) {
        e.player.ranged = player.getRanged();
      }
      if (player.hasMagic()) {
        e.player.magic = player.getMagic();
      }
      const equipmentDeltas = player.getEquipmentDeltasList();
      if (equipmentDeltas.length > 0) {
        e.player.equipmentDeltas = equipmentDeltas;
      }
      if (player.getSnapshot()) {
        e.player.snapshot = true;
      }
      break;
    }

    case EventType.PLAYER_ATTACK: {
      const attack = evt.getPlayerAttack()!;
      const e = event as PlayerAttackEvent;
      e.player = { name: evt.getPlayer()!.getName() };
      e.attack = {
        type: attack.getType(),
        distanceToTarget: attack.getDistanceToTarget(),
      };

      if (attack.hasWeapon()) {
        const weapon = attack.getWeapon()!;
        e.attack.weapon = {
          id: weapon.getId(),
          quantity: weapon.getQuantity(),
          name: '', // Populated on the frontend.
        };
      }

      if (attack.hasTarget()) {
        const target = attack.getTarget()!;
        e.attack.target = {
          id: target.getId(),
          roomId: target.getRoomId(),
        };
      }
      break;
    }

    case EventType.PLAYER_SPELL: {
      const spell = evt.getPlayerSpell()!;
      const e = event as PlayerSpellEvent;
      e.player = { name: evt.getPlayer()!.getName() };

      let target: Spell['target'];
      switch (spell.getTargetCase()) {
        case EventProto.Spell.TargetCase.TARGET_PLAYER:
          target = {
            type: SpellTarget.PLAYER,
            player: spell.getTargetPlayer(),
          };
          break;
        case EventProto.Spell.TargetCase.TARGET_NPC: {
          const npc = spell.getTargetNpc()!;
          target = {
            type: SpellTarget.NPC,
            npc: { id: npc.getId(), roomId: npc.getRoomId() },
          };
          break;
        }
        default:
          target = { type: SpellTarget.NONE };
          break;
      }

      e.spell = {
        type: spell.getType(),
        target,
      };
      break;
    }

    case EventType.PLAYER_DEATH: {
      const e = event as PlayerDeathEvent;
      e.player = { name: evt.getPlayer()!.getName() };
      break;
    }

    case EventType.NPC_SPAWN:
    case EventType.NPC_DEATH:
    case EventType.NPC_UPDATE:
    case EventType.TOB_MAIDEN_CRAB_LEAK: {
      const npc = evt.getNpc()!;
      const e = event as NpcEvent;
      e.npc = {
        id: npc.getId(),
        roomId: npc.getRoomId(),
        hitpoints: npc.getHitpoints(),
        prayers: npc.getActivePrayers(),
      };
      if (npc.hasMaidenCrab()) {
        e.npc.maidenCrab = npc.getMaidenCrab()!.toObject();
      } else if (npc.hasNylo()) {
        e.npc.nylo = npc.getNylo()!.toObject();
      } else if (npc.hasVerzikCrab()) {
        e.npc.verzikCrab = npc.getVerzikCrab()!.toObject();
      } else if (npc.hasMokhaiotl()) {
        e.npc.mokhaiotl = npc.getMokhaiotl()!.toObject();
      } else if (npc.hasGuardian()) {
        e.npc.guardian = npc.getGuardian()!.toObject();
      } else if (npc.hasGuardianBrazier()) {
        e.npc.guardianBrazier = npc.getGuardianBrazier()!.toObject();
      } else if (npc.hasBork()) {
        e.npc.bork = npc.getBork()!.toObject();
      } else if (npc.hasSmorks()) {
        e.npc.smorks = npc.getSmorks()!.toObject();
      } else if (npc.hasMoia()) {
        e.npc.moia = npc.getMoia()!.toObject();
      } else if (npc.hasOcellus()) {
        const ocellus = npc.getOcellus()!;
        const phase = ocellus.getPhaseCase();
        switch (phase) {
          case EventProto.Npc.Ocellus.PhaseCase.P1: {
            const p1 = ocellus.getP1()!;
            e.npc.ocellus = {
              phase: 'p1',
              charge: p1.hasCharge() ? p1.getCharge() : undefined,
            };
            break;
          }
          case EventProto.Npc.Ocellus.PhaseCase.P2:
            e.npc.ocellus = { phase: 'p2' };
            break;
          case EventProto.Npc.Ocellus.PhaseCase.P3:
            e.npc.ocellus = {
              phase: 'p3',
              quadrantNumber: ocellus.getP3()!.getQuadrantNumber(),
            };
            break;
          case EventProto.Npc.Ocellus.PhaseCase.P4: {
            const p4 = ocellus.getP4()!;
            const cycle = p4.getCycleCase();
            switch (cycle) {
              case EventProto.Npc.Ocellus.P4.CycleCase.RANGED_START_TICK:
                e.npc.ocellus = {
                  phase: 'p4',
                  cycle: 'ranged',
                  startTick: p4.getRangedStartTick(),
                };
                break;
              case EventProto.Npc.Ocellus.P4.CycleCase.MELEE_START_TICK:
                e.npc.ocellus = {
                  phase: 'p4',
                  cycle: 'melee',
                  startTick: p4.getMeleeStartTick(),
                };
                break;
              case EventProto.Npc.Ocellus.P4.CycleCase.CYCLE_NOT_SET:
                break;
              default: {
                const _exhaustive: never = cycle;
              }
            }
            break;
          }
          case EventProto.Npc.Ocellus.PhaseCase.PHASE_NOT_SET:
            break;
          default: {
            const _exhaustive: never = phase;
          }
        }
      }
      break;
    }

    case EventType.NPC_ATTACK: {
      const npc = evt.getNpc()!;
      const npcAttack = evt.getNpcAttack()!;
      const e = event as NpcAttackEvent;
      e.npc = {
        id: npc.getId(),
        roomId: npc.getRoomId(),
      };
      e.npcAttack = {
        attack: npcAttack.getAttack(),
      };

      if (npcAttack.hasTarget()) {
        e.npcAttack.target = npcAttack.getTarget();
      }
      break;
    }

    case EventType.TOB_MAIDEN_BLOOD_SPLATS: {
      const e = event as MaidenBloodSplatsEvent;
      e.maidenBloodSplats = evt.getMaidenBloodSplatsList().map((splat) => ({
        x: splat.getX(),
        y: splat.getY(),
      }));
      break;
    }

    case EventType.TOB_BLOAT_DOWN: {
      const bloatDown = evt.getBloatDown()!;
      const e = event as BloatDownEvent;
      const upTicks = bloatDown.getUpTicks();
      e.bloatDown = {
        downNumber: bloatDown.getDownNumber(),
        upTicks,
        walkTime: upTicks - 1,
      };
      break;
    }

    case EventType.TOB_BLOAT_HANDS_DROP:
    case EventType.TOB_BLOAT_HANDS_SPLAT: {
      const e = event as BloatHandsDropEvent | BloatHandsSplatEvent;
      e.bloatHands = evt.getBloatHandsList().map((hand) => ({
        x: hand.getX(),
        y: hand.getY(),
      }));
      break;
    }

    case EventType.TOB_NYLO_WAVE_SPAWN:
    case EventType.TOB_NYLO_WAVE_STALL: {
      const nyloWave = evt.getNyloWave()!;
      const e = event as NyloWaveStallEvent | NyloWaveSpawnEvent;
      e.nyloWave = {
        wave: nyloWave.getWave(),
        nylosAlive: nyloWave.getNylosAlive(),
        roomCap: nyloWave.getRoomCap(),
      };
      break;
    }

    case EventType.TOB_NYLO_CLEANUP_END:
    case EventType.TOB_NYLO_BOSS_SPAWN:
      // No extra data.
      break;

    case EventType.TOB_SOTE_MAZE_PROC:
    case EventType.TOB_SOTE_MAZE_END: {
      const maze = evt.getSoteMaze()!;
      const e = event as SoteMazeEvent;
      e.soteMaze = { maze: maze.getMaze() };
      break;
    }

    case EventType.TOB_SOTE_MAZE_PATH: {
      const maze = evt.getSoteMaze()!;
      const e = event as SoteMazePathEvent;
      e.soteMaze = {
        maze: maze.getMaze(),
        activeTiles: maze.getOverworldTilesList().map((tile) => ({
          x: tile.getX(),
          y: tile.getY(),
        })),
      };
      break;
    }

    case EventType.TOB_XARPUS_PHASE: {
      const e = event as XarpusPhaseEvent;
      e.xarpusPhase = evt.getXarpusPhase();
      break;
    }

    case EventType.TOB_XARPUS_EXHUMED: {
      const xarpusExhumed = evt.getXarpusExhumed()!;
      const e = event as XarpusExhumedEvent;
      e.xarpusExhumed = {
        spawnTick: xarpusExhumed.getSpawnTick(),
        healAmount: xarpusExhumed.getHealAmount(),
        healTicks: xarpusExhumed.getHealTicksList(),
      };
      break;
    }

    case EventType.TOB_XARPUS_SPLAT: {
      const xarpusSplat = evt.getXarpusSplat()!;
      const e = event as XarpusSplatEvent;
      e.xarpusSplat = {
        source: xarpusSplat.getSource(),
        bounceFrom: xarpusSplat.hasBounceFrom()
          ? {
              x: xarpusSplat.getBounceFrom()!.getX(),
              y: xarpusSplat.getBounceFrom()!.getY(),
            }
          : null,
        startTick: xarpusSplat.hasStartTick()
          ? xarpusSplat.getStartTick()
          : null,
      };
      break;
    }

    case EventType.TOB_XARPUS_EXHUMES: {
      const e = event as XarpusExhumesEvent;
      const exhumes = evt.getXarpusExhumes()!;
      e.xarpusExhumes = {
        spawned: exhumes.getSpawnedList().map((exhumed) => ({
          id: exhumed.getId(),
          position: exhumed.getPosition()!.toObject(),
        })),
        despawned: exhumes.getDespawnedList(),
      };
      break;
    }

    case EventType.TOB_XARPUS_HEAL: {
      const e = event as XarpusHealEvent;
      e.xarpusHeal = {
        exhumed: evt.getXarpusHeal()!.getExhumed(),
      };
      break;
    }

    case EventType.TOB_VERZIK_PHASE: {
      const e = event as VerzikPhaseEvent;
      e.verzikPhase = evt.getVerzikPhase();
      break;
    }

    case EventType.TOB_VERZIK_DAWN: {
      const verzikDawn = evt.getVerzikDawn()!;
      const e = event as VerzikDawnEvent;
      e.verzikDawn = {
        attackTick: verzikDawn.getAttackTick(),
        damage: verzikDawn.getDamage(),
        player: verzikDawn.getPlayer(),
      };
      break;
    }

    case EventType.TOB_VERZIK_YELLOWS: {
      const e = event as VerzikYellowsEvent;
      e.verzikYellows = evt.getVerzikYellowsList().map((yellow) => ({
        x: yellow.getX(),
        y: yellow.getY(),
      }));
      break;
    }

    case EventType.TOB_VERZIK_HEAL: {
      const verzikHeal = evt.getVerzikHeal()!;
      const e = event as VerzikHealEvent;
      e.verzikHeal = {
        player: verzikHeal.getPlayer(),
        healAmount: verzikHeal.getHealAmount(),
      };
      break;
    }

    case EventType.TOB_VERZIK_DAWN_DROP: {
      const verzikDawnDrop = evt.getVerzikDawnDrop()!;
      const e = event as VerzikDawnDropEvent;
      e.verzikDawnDrop = {
        dropped: verzikDawnDrop.getDropped(),
      };
      break;
    }

    case EventType.TOB_VERZIK_ATTACK_STYLE: {
      const verzikAttackStyle = evt.getVerzikAttackStyle()!;
      const e = event as VerzikAttackStyleEvent;
      e.verzikAttack = {
        style: verzikAttackStyle.getStyle(),
        npcAttackTick: verzikAttackStyle.getNpcAttackTick(),
      };
      break;
    }

    case EventType.COLOSSEUM_HANDICAP_CHOICE:
      break;

    case EventType.TOB_VERZIK_BOUNCE: {
      const verzikBounce = evt.getVerzikBounce()!;
      const e = event as VerzikBounceEvent;
      e.verzikBounce = {
        npcAttackTick: verzikBounce.getNpcAttackTick(),
        playersInRange: verzikBounce.getPlayersInRange(),
        playersNotInRange: verzikBounce.getPlayersNotInRange(),
      };
      if (verzikBounce.hasBouncedPlayer()) {
        e.verzikBounce.bouncedPlayer = verzikBounce.getBouncedPlayer();
      }
      break;
    }

    case EventType.TFA_GUARDIAN_DOWN: {
      const e = event as TfaGuardianDownEvent;
      e.tfaGuardianDown = {
        downNumber: evt.getTfaGuardianDown()!.getDownNumber(),
      };
      break;
    }

    case EventType.TFA_GUARDIAN_UP:
    case EventType.TFA_EZEKIEL_ENRAGE:
    case EventType.TFA_MOIA_ENRAGE:
    case EventType.TFA_MOIA_CHANT:
      // No fields.
      break;

    case EventType.TFA_GUARDIAN_ROCKS: {
      const e = event as TfaGuardianRocksEvent;
      e.tfaGuardianRocks = {
        targets: evt.getTfaGuardianRocks()!.getTargetsList(),
      };
      break;
    }

    case EventType.TFA_GUARDIAN_SHROOMS: {
      const e = event as TfaGuardianShroomsEvent;
      const shrooms = evt.getTfaGuardianShrooms()!;
      e.tfaGuardianShrooms = {
        updated: shrooms.getUpdatedList().map((shroom) => ({
          id: shroom.getId(),
          position: shroom.getPosition()!.toObject(),
          state: shroom.getState(),
        })),
        removed: shrooms.getRemovedList(),
      };
      break;
    }

    case EventType.TFA_GUARDIAN_BRAZIER: {
      const e = event as TfaGuardianBrazierEvent;
      const brazier = evt.getTfaGuardianBrazier()!;
      e.tfaGuardianBrazier = {
        roomId: brazier.getRoomId(),
        position: brazier.getPosition(),
      };
      break;
    }

    case EventType.TFA_EZEKIEL_BLAST: {
      const e = event as TfaEzekielBlastEvent;
      e.tfaEzekielBlast = {
        tiles: evt
          .getTfaEzekielBlast()!
          .getTilesList()
          .map((tile) => tile.toObject()),
      };
      break;
    }

    case EventType.TFA_EZEKIEL_SWORDS: {
      const e = event as TfaEzekielSwordsEvent;
      e.tfaEzekielSwords = {
        hit: evt.getTfaEzekielSwords()!.getHit(),
      };
      break;
    }

    case EventType.TFA_EZEKIEL_LIGHTNING: {
      const e = event as TfaEzekielLightningEvent;
      e.tfaEzekielLightning = {
        pattern: evt.getTfaEzekielLightning()!.getPattern(),
      };
      break;
    }

    case EventType.TFA_EZEKIEL_DUST: {
      const e = event as TfaEzekielDustEvent;
      e.tfaEzekielDust = {
        tiles: evt
          .getTfaEzekielDust()!
          .getTilesList()
          .map((tile) => tile.toObject()),
      };
      break;
    }

    case EventType.TFA_BORK_DUST: {
      const e = event as TfaBorkDustEvent;
      e.tfaBorkDust = {
        tiles: evt
          .getTfaBorkDust()!
          .getTilesList()
          .map((tile) => tile.toObject()),
      };
      break;
    }

    case EventType.TFA_BORK_NAPALM: {
      const e = event as TfaBorkNapalmEvent;
      const napalm = evt.getTfaBorkNapalm()!;
      e.tfaBorkNapalm = {
        added: napalm.getAddedList().map((tile) => tile.toObject()),
        removed: napalm.getRemovedList().map((tile) => tile.toObject()),
      };
      break;
    }

    case EventType.TFA_BORK_CANNON_AUTO: {
      const e = event as TfaBorkCannonAutoEvent;
      const auto = evt.getTfaBorkCannonAuto()!;
      e.tfaBorkCannonAuto = {
        targets: auto.getTargetsList(),
        landingTick: auto.getLandingTick(),
      };
      break;
    }

    case EventType.TFA_BORK_BOMB: {
      const e = event as TfaBorkBombEvent;
      const bomb = evt.getTfaBorkBomb()!;
      e.tfaBorkBomb = {
        target: bomb.getTarget()!.toObject(),
        landingTick: bomb.getLandingTick(),
      };
      break;
    }

    case EventType.TFA_BORK_STUN: {
      const e = event as TfaBorkStunEvent;
      e.tfaBorkStun = {
        bombTick: evt.getTfaBorkStun()!.getBombTick(),
      };
      break;
    }

    case EventType.TFA_BORK_SPEEDUP: {
      const e = event as TfaBorkSpeedupEvent;
      e.tfaBorkSpeedup = {
        speed: evt.getTfaBorkSpeedup()!.getSpeed(),
      };
      break;
    }

    case EventType.TFA_XARTH_BOMBS: {
      const e = event as TfaXarthBombsEvent;
      const bombs = evt.getTfaXarthBombs()!;
      e.tfaXarthBombs = {
        tiles: bombs.getTilesList().map((tile) => tile.toObject()),
        landingTick: bombs.getLandingTick(),
      };
      break;
    }

    case EventType.TFA_XARTH_BLAST: {
      const e = event as TfaXarthBlastEvent;
      const blast = evt.getTfaXarthBlast()!;
      e.tfaXarthBlast = {
        full: blast.getFullList().map((tile) => tile.toObject()),
        partial: blast.getPartialList().map((tile) => tile.toObject()),
      };
      break;
    }

    case EventType.TFA_XARTH_FIRES: {
      const e = event as TfaXarthFiresEvent;
      const fires = evt.getTfaXarthFires()!;
      e.tfaXarthFires = {
        added: fires.getAddedList().map((tile) => tile.toObject()),
        removed: fires.getRemovedList().map((tile) => tile.toObject()),
      };
      break;
    }

    case EventType.TFA_XARTH_CORPSE_LEAK: {
      const e = event as TfaXarthCorpseLeakEvent;
      e.tfaXarthCorpseLeak = {
        roomId: evt.getTfaXarthCorpseLeak()!.getRoomId(),
      };
      break;
    }

    case EventType.TFA_OCELLUS_PHASE: {
      const e = event as TfaOcellusPhaseEvent;
      const phase = evt.getTfaOcellusPhase()!;
      e.tfaOcellusPhase = {
        phase: phase.getPhase(),
        quadrantNumber: phase.getQuadrantNumber(),
      };
      break;
    }

    case EventType.TFA_OCELLUS_VINE: {
      const e = event as TfaOcellusVineEvent;
      e.tfaOcellusVine = {
        direction: evt.getTfaOcellusVine()!.getDirection(),
      };
      break;
    }

    case EventType.TFA_OCELLUS_UNLEASH: {
      const e = event as TfaOcellusUnleashEvent;
      e.tfaOcellusUnleash = {
        stacks: evt.getTfaOcellusUnleash()!.getStacks(),
      };
      break;
    }

    case EventType.TFA_OCELLUS_OBJECTS: {
      const e = event as TfaOcellusObjectsEvent;
      const objects = evt.getTfaOcellusObjects()!;
      e.tfaOcellusObjects = {
        censers: objects.getCensersList().map((censer) => ({
          censer: censer.getCenser(),
          position: censer.getPosition()!.toObject(),
          active: censer.getActive(),
        })),
        voids: objects.getVoidsList().map((tile) => tile.toObject()),
        teleports: objects.getTeleportsList().map((tile) => tile.toObject()),
        pools: objects.getPoolsList().map((tile) => tile.toObject()),
        debris: objects.getDebrisList().map((tile) => tile.toObject()),
        cracks: objects.getCracksList().map((tile) => tile.toObject()),
      };
      break;
    }

    case EventType.TFA_OCELLUS_CENSER: {
      const e = event as TfaOcellusCenserEvent;
      e.tfaOcellusCenser = {
        censer: evt.getTfaOcellusCenser()!.getCenser(),
      };
      break;
    }

    case EventType.TFA_OCELLUS_PORTALS: {
      const e = event as TfaOcellusPortalsEvent;
      const portals = evt.getTfaOcellusPortals()!;
      e.tfaOcellusPortals = {
        safeArea: portals.hasSafeArea()
          ? portals.getSafeArea()!.toObject()
          : null,
      };
      break;
    }

    case EventType.TFA_OCELLUS_SLASH: {
      const e = event as TfaOcellusSlashEvent;
      const slash = evt.getTfaOcellusSlash()!;
      e.tfaOcellusSlash = {
        tiles: slash.getTilesList().map((tile) => tile.toObject()),
        insolence: slash.getInsolence(),
      };
      break;
    }

    case EventType.TFA_OCELLUS_VOIDS: {
      const e = event as TfaOcellusVoidsEvent;
      e.tfaOcellusVoids = {
        targets: evt.getTfaOcellusVoids()!.getTargetsList(),
      };
      break;
    }

    case EventType.COLOSSEUM_TOTEM_HEAL: {
      const e = event as ColosseumTotemHealEvent;
      const totemHeal = evt.getColosseumTotemHeal()!;
      const source = totemHeal.getSource()!;
      const target = totemHeal.getTarget()!;
      e.colosseumTotemHeal = {
        source: { id: source.getId(), roomId: source.getRoomId() },
        target: { id: target.getId(), roomId: target.getRoomId() },
        startTick: totemHeal.getStartTick(),
        healAmount: totemHeal.getHealAmount(),
      };
      break;
    }

    case EventType.COLOSSEUM_REENTRY_POOLS: {
      const e = event as ColosseumReentryPoolsEvent;
      const reentryPools = evt.getColosseumReentryPools()!;
      e.colosseumReentryPools = {
        primarySpawned: reentryPools
          .getPrimarySpawnedList()
          .map((coord) => coord.toObject()),
        secondarySpawned: reentryPools
          .getSecondarySpawnedList()
          .map((coord) => coord.toObject()),
        primaryDespawned: reentryPools
          .getPrimaryDespawnedList()
          .map((coord) => coord.toObject()),
        secondaryDespawned: reentryPools
          .getSecondaryDespawnedList()
          .map((coord) => coord.toObject()),
      };
      break;
    }

    case EventType.COLOSSEUM_SOL_DUST: {
      const e = event as ColosseumSolDustEvent;
      const solDust = evt.getColosseumSolDust()!;
      e.colosseumSolDust = {
        pattern: solDust.getPattern(),
        direction: solDust.getDirection(),
      };
      break;
    }

    case EventType.COLOSSEUM_SOL_GRAPPLE: {
      const e = event as ColosseumSolGrappleEvent;
      const solGrapple = evt.getColosseumSolGrapple()!;
      e.colosseumSolGrapple = {
        attackTick: solGrapple.getAttackTick(),
        target: solGrapple.getTarget(),
        outcome: solGrapple.getOutcome(),
      };
      break;
    }

    case EventType.COLOSSEUM_SOL_POOLS: {
      const e = event as ColosseumSolPoolsEvent;
      const solPools = evt.getColosseumSolPools()!;
      e.colosseumSolPools = {
        pools: solPools.getPoolsList().map((coord) => coord.toObject()),
      };
      break;
    }

    case EventType.COLOSSEUM_SOL_LASERS: {
      const e = event as ColosseumSolLasersEvent;
      const solLasers = evt.getColosseumSolLasers()!;
      e.colosseumSolLasers = {
        phase: solLasers.getPhase(),
      };
      break;
    }

    case EventType.MOKHAIOTL_ORB: {
      const e = event as MokhaiotlOrbEvent;
      const orb = evt.getMokhaiotlOrb()!;
      e.mokhaiotlOrb = {
        source: orb.getSource(),
        sourcePoint: orb.getSourcePoint()!.toObject(),
        style: orb.getStyle(),
        startTick: orb.getStartTick(),
        endTick: orb.getEndTick(),
      };
      break;
    }

    case EventType.MOKHAIOTL_OBJECTS: {
      const e = event as MokhaiotlObjectsEvent;
      const objects = evt.getMokhaiotlObjects()!;
      e.mokhaiotlObjects = {
        rocksSpawned: objects
          .getRocksSpawnedList()
          .map((rock) => rock.toObject()),
        rocksDespawned: objects
          .getRocksDespawnedList()
          .map((rock) => rock.toObject()),
        splatsSpawned: objects
          .getSplatsSpawnedList()
          .map((splat) => splat.toObject()),
        splatsDespawned: objects
          .getSplatsDespawnedList()
          .map((splat) => splat.toObject()),
      };
      break;
    }

    case EventType.MOKHAIOTL_LARVA_LEAK: {
      const e = event as MokhaiotlLarvaLeakEvent;
      const larvaLeak = evt.getMokhaiotlLarvaLeak()!;
      e.mokhaiotlLarvaLeak = {
        roomId: larvaLeak.getRoomId(),
        healAmount: larvaLeak.getHealAmount(),
      };
      break;
    }

    case EventType.MOKHAIOTL_ATTACK_STYLE: {
      const mokhaiotlAttackStyle = evt.getMokhaiotlAttackStyle()!;
      const e = event as MokhaiotlAttackStyleEvent;
      e.mokhaiotlAttackStyle = {
        style: mokhaiotlAttackStyle.getStyle(),
        npcAttackTick: mokhaiotlAttackStyle.getNpcAttackTick(),
      };
      break;
    }

    case EventType.MOKHAIOTL_SHOCKWAVE: {
      const e = event as MokhaiotlShockwaveEvent;
      const shockwave = evt.getMokhaiotlShockwave()!;
      e.mokhaiotlShockwave = {
        tiles: shockwave.getTilesList().map((tile) => tile.toObject()),
      };
      break;
    }
  }

  return event as Event;
}

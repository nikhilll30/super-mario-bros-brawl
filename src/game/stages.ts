// ============================================================================
// SUPER MARIO BROS. BRAWL — STAGE DEFINITIONS ALIGNED TO NANO BANANA 3 ART
// ============================================================================

import type { StageDefinition, StageId } from './types';

// All stages use a 1600x900 reference world matching the 16:9 Nano Banana 3 artwork.
// Platform X/Y coordinates align directly with the painted stone/obsidian/starlight decks!

export const STAGES: Record<StageId, StageDefinition> = {
  battlefield: {
    id: 'battlefield',
    name: "PEACH'S CITADEL",
    subtitle: 'Battlefield in the Clouds',
    description: 'Classic tri-platform stone citadel hovering above golden Mushroom Kingdom clouds.',
    bgUrl: './assets/stage-battlefield.jpg',
    theme: 'sunlit',
    ambientTint: 'rgba(255, 214, 150, 0.08)',
    rimLightColor: '#ffd166',
    gravityScale: 1.0,
    worldWidth: 1600,
    worldHeight: 900,
    blastZones: {
      left: -260,
      right: 1860,
      top: -260,
      bottom: 1080,
    },
    spawns: [
      { x: 560, y: 510, facing: 1 },
      { x: 1040, y: 510, facing: -1 },
      { x: 720, y: 510, facing: 1 },
      { x: 880, y: 510, facing: -1 },
    ],
    platforms: [
      // Main painted stone deck (aligns with central citadel floor in stage-battlefield.jpg)
      {
        id: 'main',
        x: 245,
        y: 590,
        width: 1110,
        thickness: 90,
        passThrough: false,
        grabbableLedges: true,
        renderStyle: 'baked',
      },
      // Left floating stone ledge in artwork
      {
        id: 'left_plat',
        x: 382,
        y: 432,
        width: 238,
        thickness: 24,
        passThrough: true,
        renderStyle: 'baked',
      },
      // Right floating stone ledge in artwork
      {
        id: 'right_plat',
        x: 978,
        y: 432,
        width: 238,
        thickness: 24,
        passThrough: true,
        renderStyle: 'baked',
      },
      // Top-center Brawl ethereal golden-stone platform (completes classic Battlefield tri-plat)
      {
        id: 'top_plat',
        x: 680,
        y: 300,
        width: 240,
        thickness: 20,
        passThrough: true,
        renderStyle: 'ethereal',
      },
    ],
  },

  bowser_keep: {
    id: 'bowser_keep',
    name: "BOWSER'S MOLTEN KEEP",
    subtitle: 'Volcanic Obsidian Arena',
    description: 'High-stakes obsidian bridge suspended by iron chains over roaring magma falls.',
    bgUrl: './assets/stage-bowser.jpg',
    theme: 'volcanic',
    ambientTint: 'rgba(255, 86, 28, 0.11)',
    rimLightColor: '#ff6b2b',
    gravityScale: 1.04,
    worldWidth: 1600,
    worldHeight: 900,
    blastZones: {
      left: -240,
      right: 1840,
      top: -240,
      bottom: 1070,
    },
    spawns: [
      { x: 520, y: 560, facing: 1 },
      { x: 1080, y: 560, facing: -1 },
      { x: 690, y: 560, facing: 1 },
      { x: 910, y: 560, facing: -1 },
    ],
    platforms: [
      // Main painted obsidian rune deck in stage-bowser.jpg
      {
        id: 'main',
        x: 165,
        y: 656,
        width: 1270,
        thickness: 96,
        passThrough: false,
        grabbableLedges: true,
        renderStyle: 'baked',
      },
      // Left chained lava platform in artwork
      {
        id: 'left_plat',
        x: 295,
        y: 500,
        width: 245,
        thickness: 24,
        passThrough: true,
        renderStyle: 'baked',
      },
      // Right chained lava platform in artwork
      {
        id: 'right_plat',
        x: 1055,
        y: 500,
        width: 245,
        thickness: 24,
        passThrough: true,
        renderStyle: 'baked',
      },
    ],
  },

  starlight: {
    id: 'starlight',
    name: 'STARLIGHT OBSERVATORY',
    subtitle: 'Comet Arena Beyond the Sky',
    description: 'Low-gravity celestial star-compass platform bathed in shimmering cosmic auroras.',
    bgUrl: './assets/stage-starlight.jpg',
    theme: 'cosmic',
    ambientTint: 'rgba(90, 210, 255, 0.08)',
    rimLightColor: '#7dd3fc',
    gravityScale: 0.88, // subtle space low-gravity feel!
    worldWidth: 1600,
    worldHeight: 900,
    blastZones: {
      left: -270,
      right: 1870,
      top: -280,
      bottom: 1090,
    },
    spawns: [
      { x: 550, y: 560, facing: 1 },
      { x: 1050, y: 560, facing: -1 },
      { x: 710, y: 560, facing: 1 },
      { x: 890, y: 560, facing: -1 },
    ],
    platforms: [
      // Main celestial star-compass deck in stage-starlight.jpg
      {
        id: 'main',
        x: 185,
        y: 650,
        width: 1230,
        thickness: 96,
        passThrough: false,
        grabbableLedges: true,
        renderStyle: 'baked',
      },
      // Left crystal floating platform in artwork
      {
        id: 'left_plat',
        x: 375,
        y: 448,
        width: 235,
        thickness: 22,
        passThrough: true,
        renderStyle: 'baked',
      },
      // Right crystal floating platform in artwork
      {
        id: 'right_plat',
        x: 990,
        y: 448,
        width: 235,
        thickness: 22,
        passThrough: true,
        renderStyle: 'baked',
      },
      // High cosmic star-bridge platform
      {
        id: 'top_plat',
        x: 685,
        y: 315,
        width: 230,
        thickness: 18,
        passThrough: true,
        renderStyle: 'ethereal',
      },
    ],
  },
};

export const STAGE_LIST: StageDefinition[] = [
  STAGES.battlefield,
  STAGES.bowser_keep,
  STAGES.starlight,
];

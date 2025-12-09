export interface AudioData {
  frequency: Uint8Array;
  timeDomain: Uint8Array;
  bass: number;
  mid: number;
  high: number;
  volume: number;
}

export interface VisualizerConfig {
  sensitivity: number;
  colorShiftSpeed: number;
  bloomStrength: number;
  wireframe: boolean;
}

export interface ColorSettings {
  hue: number;
  saturation: number;
  brightness: number;
  colorSpeed: number;
  effectScale: number;
  glowIntensity: number;
}

export enum AppState {
  IDLE = 'IDLE',
  LISTENING = 'LISTENING',
  ERROR = 'ERROR'
}

export enum VisualizerType {
  WAVE = 'WAVE',
  SPECTRUM = 'SPECTRUM',
  SPHERE = 'SPHERE',
  TUNNEL = 'TUNNEL',
  HEXGRID = 'HEXGRID',
  CRYSTALS = 'CRYSTALS',
  HEARTBEAT = 'HEARTBEAT',
  COSMIC_TIDE = 'COSMIC_TIDE',
  HYPER_GRID = 'HYPER_GRID',
  CYBERSTORM = 'CYBERSTORM',
  FRACTAL_FOREST = 'FRACTAL_FOREST',
  PLASMA_SUN = 'PLASMA_SUN',
  NEON_OCEAN = 'NEON_OCEAN',
  CYBER_CATHEDRAL = 'CYBER_CATHEDRAL',
  PLASMA_SERPENT = 'PLASMA_SERPENT',
  CRYSTAL_MEGA = 'CRYSTAL_MEGA',
  SHOCKWAVE_CITY = 'SHOCKWAVE_CITY',
  QUANTUM_BLOOM = 'QUANTUM_BLOOM',
  DUAL_SUNS = 'DUAL_SUNS',
  NEON_PHOENIX = 'NEON_PHOENIX',
  WORMHOLE = 'WORMHOLE',
  SAKURA_STORM = 'SAKURA_STORM',
  COSMIC_WHALE = 'COSMIC_WHALE'
}
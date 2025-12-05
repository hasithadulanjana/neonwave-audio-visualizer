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
  HEARTBEAT = 'HEARTBEAT'
}
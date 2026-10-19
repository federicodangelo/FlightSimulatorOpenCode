export type Vec3 = [number, number, number];
export type Vec2 = [number, number];
export type RGBA = [number, number, number, number];

export interface InputState {
  throttleUp?: boolean;
  throttleDown?: boolean;
  throttleHold?: number;
  pitch?: number;
  roll?: number;
  rudder?: number;
  turbPitch?: number;
  turbRoll?: number;
  trimUp?: boolean;
  trimDown?: boolean;
  trimReset?: boolean;
  gearSet?: number;
  flapSet?: number;
  brake?: boolean;
}

export interface Ring {
  x: number;
  y: number;
  z: number;
  nx: number;
  nz: number;
  r: number;
  flash: number;
  kind: number;
  baseY: number;
  amp: number;
  spd: number;
  ph: number;
}

export interface CloudPuff {
  dx: number;
  dy: number;
  dz: number;
  r: number;
}

export interface Cloud {
  x: number;
  y: number;
  z: number;
  puffs: CloudPuff[];
  fade: number;
}

export interface Particle {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  max: number;
  r: number;
  kind: number;
}

export interface RainDrop {
  x: number;
  y: number;
  z: number;
  spd: number;
}

export interface RainZone {
  x: number;
  z: number;
  r: number;
  drops: RainDrop[];
  deck: Cloud;
  fade: number;
}

export interface FogBank {
  x: number;
  y: number;
  z: number;
  r: number;
  fade: number;
}

export interface Storm {
  x: number;
  z: number;
  r: number;
  core: number;
  drops: RainDrop[];
  deck: Cloud;
  fade: number;
}

export interface WeatherCell {
  key: number;
  cx: number;
  cz: number;
  cloud: number;
  rain: number;
  storm: number;
  fog: number;
  turb: number;
  phase: number;
  feature: RainZone | Storm | FogBank | null;
  cloudObj: Cloud | null;
  fade: number;
  dying: boolean;
}

export interface Flock {
  x: number;
  z: number;
  y: number;
  a: number;
  spd: number;
  n: number;
  ph: number[];
}

export type GameState = 'menu' | 'demo' | 'playing' | 'paused';

export type Mode = 'free' | 'rings' | 'landing' | 'xc';

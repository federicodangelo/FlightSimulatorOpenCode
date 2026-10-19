export type KeyAction =
  | 'throttleUp'
  | 'throttleDown'
  | 'pitchUp'
  | 'pitchDown'
  | 'rollLeft'
  | 'rollRight'
  | 'rudderLeft'
  | 'rudderRight'
  | 'trimUp'
  | 'trimDown'
  | 'brake'
  | 'restart'
  | 'directTo'
  | 'gear'
  | 'flaps'
  | 'trimReset'
  | 'view';

export const KEY_ACTIONS: KeyAction[] = [
  'throttleUp',
  'throttleDown',
  'pitchUp',
  'pitchDown',
  'rollLeft',
  'rollRight',
  'rudderLeft',
  'rudderRight',
  'trimUp',
  'trimDown',
  'brake',
  'restart',
  'directTo',
  'gear',
  'flaps',
  'trimReset',
  'view',
];

export const KEY_LABELS: Record<KeyAction, string> = {
  throttleUp: 'Throttle up',
  throttleDown: 'Throttle down',
  pitchUp: 'Pitch up',
  pitchDown: 'Pitch down',
  rollLeft: 'Roll left',
  rollRight: 'Roll right',
  rudderLeft: 'Rudder left',
  rudderRight: 'Rudder right',
  trimUp: 'Trim up',
  trimDown: 'Trim down',
  brake: 'Wheel brakes',
  restart: 'Restart flight',
  directTo: 'Cycle direct-to',
  gear: 'Toggle gear',
  flaps: 'Cycle flaps',
  trimReset: 'Reset trim',
  view: 'Toggle view',
};

export type KeyMap = Record<KeyAction, string[]>;

export const DEFAULT_KEYMAP: KeyMap = {
  throttleUp: ['w'],
  throttleDown: ['s'],
  pitchUp: ['arrowup'],
  pitchDown: ['arrowdown'],
  rollLeft: ['arrowleft'],
  rollRight: ['arrowright'],
  rudderLeft: ['a'],
  rudderRight: ['d'],
  trimUp: [','],
  trimDown: ['.'],
  brake: ['b', ' '],
  restart: ['r'],
  directTo: ['tab'],
  gear: ['g'],
  flaps: ['f'],
  trimReset: ['t'],
  view: ['c'],
};

export function defaultKeymap(): KeyMap {
  const map = {} as KeyMap;
  for (const a of KEY_ACTIONS) map[a] = [...DEFAULT_KEYMAP[a]];
  return map;
}

export function parseKeymap(json: string | null): KeyMap {
  const map = defaultKeymap();
  if (!json) return map;
  let s: Partial<Record<KeyAction, unknown>>;
  try {
    s = JSON.parse(json) as Partial<Record<KeyAction, unknown>>;
  } catch {
    return defaultKeymap();
  }
  for (const a of KEY_ACTIONS) {
    const v = s[a];
    if (Array.isArray(v) && v.length > 0 && v.every((k) => typeof k === 'string' && k.length > 0)) {
      map[a] = (v as string[]).map((k) => k.toLowerCase());
    }
  }
  return map;
}

export function serializeKeymap(map: KeyMap): string {
  return JSON.stringify(map);
}

export function rebind(map: KeyMap, action: KeyAction, key: string): void {
  const k = key.toLowerCase();
  for (const a of KEY_ACTIONS) map[a] = map[a].filter((x) => x !== k);
  map[action] = [...map[action], k];
}

export function actionForKey(map: KeyMap, key: string): KeyAction | null {
  for (const a of KEY_ACTIONS) {
    if (map[a].includes(key)) return a;
  }
  return null;
}

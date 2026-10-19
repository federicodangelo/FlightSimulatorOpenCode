export const STALL = 43;
export const AOACRIT = 0.24;

export const K = 0.004;
export const CD0 = 0.03;
export const KI = 0.06;
export const TMAX = 6.5;
export const VMO = 140;
export const GE_RANGE = 6;

export function liftCoef(alpha: number, flap: number): number {
  const cl0 = 0.3 + 0.55 * flap;
  const clMax = 1.35 + 0.5 * flap;
  const slope = (clMax - cl0) / AOACRIT;
  const aa = Math.abs(alpha);
  if (aa <= AOACRIT) return cl0 + slope * alpha;
  const s = alpha < 0 ? -1 : 1;
  return s * clMax * Math.max(0.3, 1 - (aa - AOACRIT) * 1.6);
}

export function groundEffect(agl: number): number {
  return agl > 0 && agl < GE_RANGE ? 1 - agl / GE_RANGE : 0;
}

export function dragCoef(cl: number, ge: number, gear: number, flap: number): number {
  return CD0 + KI * (1 - 0.35 * ge) * cl * cl + 0.008 * gear + 0.015 * flap;
}

export function liftForce(v: number, cl: number, ge: number): number {
  return K * v * v * cl * (1 + 0.22 * ge);
}

export function dragForce(v: number, cd: number): number {
  return K * v * v * cd;
}

export function thrustForce(throttle: number, v: number): number {
  return throttle * TMAX * Math.max(0, 1 - v / VMO);
}

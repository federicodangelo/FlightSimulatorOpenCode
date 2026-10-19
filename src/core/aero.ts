export const STALL = 43;
export const AOACRIT = 0.24;

export const K = 0.004;
export const CD0 = 0.03;
export const KI = 0.06;
export const TMAX = 6.5;
export const VMO = 140;
export const GE_RANGE = 6;
const CL0_BASE = 0.3;
const CL0_FLAP_GAIN = 0.55;
const CLMAX_BASE = 1.35;
const CLMAX_FLAP_GAIN = 0.5;
const POSTSTALL_FLOOR = 0.3;
const POSTSTALL_SLOPE = 1.6;
const GE_INDUCED_CUT = 0.35;
const CD_GEAR = 0.008;
const CD_FLAP = 0.015;
const GE_LIFT_GAIN = 0.22;

export function liftCoef(alpha: number, flap: number): number {
  const cl0 = CL0_BASE + CL0_FLAP_GAIN * flap;
  const clMax = CLMAX_BASE + CLMAX_FLAP_GAIN * flap;
  const slope = (clMax - cl0) / AOACRIT;
  const aa = Math.abs(alpha);
  if (aa <= AOACRIT) return cl0 + slope * alpha;
  const s = alpha < 0 ? -1 : 1;
  return s * clMax * Math.max(POSTSTALL_FLOOR, 1 - (aa - AOACRIT) * POSTSTALL_SLOPE);
}

export function groundEffect(agl: number): number {
  return agl > 0 && agl < GE_RANGE ? 1 - agl / GE_RANGE : 0;
}

export function dragCoef(cl: number, ge: number, gear: number, flap: number): number {
  return CD0 + KI * (1 - GE_INDUCED_CUT * ge) * cl * cl + CD_GEAR * gear + CD_FLAP * flap;
}

export function liftForce(v: number, cl: number, ge: number): number {
  return K * v * v * cl * (1 + GE_LIFT_GAIN * ge);
}

export function dragForce(v: number, cd: number): number {
  return K * v * v * cd;
}

export function thrustForce(throttle: number, v: number): number {
  return throttle * TMAX * Math.max(0, 1 - v / VMO);
}

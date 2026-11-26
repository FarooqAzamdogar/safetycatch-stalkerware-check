import type { Cond } from './types.ts';

export type Tri = boolean | undefined;

/** Three-valued (Kleene) evaluation of a rule condition. */
export function evalCond<F extends string>(cond: Cond<F>, fact: (f: F) => Tri): Tri {
  if (typeof cond === 'string') return fact(cond);
  if ('all' in cond) {
    let unknown = false;
    for (const c of cond.all) {
      const v = evalCond(c, fact);
      if (v === false) return false;
      if (v === undefined) unknown = true;
    }
    return unknown ? undefined : true;
  }
  if ('any' in cond) {
    let unknown = false;
    for (const c of cond.any) {
      const v = evalCond(c, fact);
      if (v === true) return true;
      if (v === undefined) unknown = true;
    }
    return unknown ? undefined : false;
  }
  if ('not' in cond) {
    const v = evalCond(cond.not, fact);
    return v === undefined ? undefined : !v;
  }
  let yes = 0;
  let unknown = 0;
  for (const f of cond.of) {
    const v = fact(f);
    if (v === true) yes++;
    else if (v === undefined) unknown++;
  }
  if (yes >= cond.atLeast) return true;
  if (yes + unknown < cond.atLeast) return false;
  return undefined;
}

/** All fact names a condition refers to (used by tests and docs). */
export function factsOf<F extends string>(cond: Cond<F>): F[] {
  if (typeof cond === 'string') return [cond];
  if ('all' in cond) return cond.all.flatMap((c) => factsOf(c));
  if ('any' in cond) return cond.any.flatMap((c) => factsOf(c));
  if ('not' in cond) return factsOf(cond.not);
  return [...cond.of];
}

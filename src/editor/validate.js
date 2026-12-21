function validateEd(o) {
  if (
    o?.path &&
    (!Array.isArray(o.path) ||
      o.path.length > 64 ||
      o.path.some(
        (a) =>
          !Array.isArray(a) ||
          a.length !== 2 ||
          !a.every((v, i) => Number.isFinite(v) && v >= 0 && v <= (i ? 400 : 640))
      ))
  )
    throw Error('Invalid road');
  if (
    !o ||
    typeof o.name !== 'string' ||
    ![500, 1000, 2000, 3000, 4000, 5000].includes(o.distance) ||
    ![0, 0.5, 1, 1.4].includes(o.curves) ||
    ![0, 0.5, 1].includes(o.hills) ||
    !Array.isArray(o.items) ||
    o.items.length > 64
  )
    throw Error('Invalid course');
  for (let k of ['crowd', 'cars', 'rails'])
    if (typeof o[k] !== 'boolean') throw Error('Missing course setting');
  for (let a of o.items) {
    let valid = (v, l, h) => Number.isFinite(v) && v >= l && v <= h;
    if (
      !valid(a.d, 10, o.distance - 5) ||
      (a.kind === 'jump'
        ? !valid(a.height, 0.5, 7) || !valid(a.width, 5, 24)
        : ['crate', 'barrier', 'boulder'].includes(a.kind)
          ? !valid(a.x, -20, 20) || !valid(a.angle, -180, 180)
          : a.kind !== 'car' ||
            !valid(a.x, -5, 5) ||
            ![0, 1, 2, 3].includes(a.style) ||
            !valid(a.speed, -25, 35))
    )
      throw Error('Invalid marker');
  }
  delete o.city;
  o.name = o.name.slice(0, 32);
  return o;
}

export { validateEd };

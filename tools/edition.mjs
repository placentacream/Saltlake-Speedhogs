// Accept either the editor's exported JSON or a one-course edition with
// optional appearance settings. Only data from these fields enters the build.
import { validateEd } from '../src/editor/validate.js';
import { makePath } from '../src/world/path.js';

function fields(entry, allowed, path) {
  if (!entry || Array.isArray(entry) || typeof entry !== 'object') throw Error(path + ' must be an object');
  for (const key of Object.keys(entry))
    if (!allowed.includes(key)) throw Error('Unknown field ' + path + '.' + key);
}
function label(value, path, max) {
  if (typeof value !== 'string' || !value.trim() || value.length > max || /[<>\x00-\x1f]/.test(value))
    throw Error(path + ' must contain 1–' + max + ' characters of plain text');
  return value.trim();
}
function paint(color, path) {
  if (typeof color !== 'string' || !/^#?[0-9a-f]{6}$/i.test(color))
    throw Error(path + ' needs a six-digit RGB colour');
  return color.replace('#', '').toLowerCase();
}
function style(input, allowed, path) {
  if (input === undefined) return {};
  fields(input, ['name', ...allowed], path);
  return Object.fromEntries(
    Object.entries(input).map(([key, value]) => {
      const id = path + '.' + key;
      return [key, key === 'name' ? label(value, id, 18) : paint(value, id)];
    })
  );
}
const markerFields = {
  jump: ['height', 'width'],
  car: ['x', 'style', 'speed'],
  crate: ['x', 'angle'],
  barrier: ['x', 'angle'],
  boulder: ['x', 'angle'],
};

export function editionFor(data) {
  const source = data?.course !== undefined ? data : { version: 1, course: data };
  fields(source, ['version', 'course', 'rider', 'bike', 'traffic'], 'edition');
  if (source.version !== 1) throw Error('Expected edition version 1');
  const course = structuredClone(source.course);
  fields(
    course,
    ['name', 'distance', 'curves', 'hills', 'crowd', 'cars', 'rails', 'items', 'path'],
    'course'
  );
  course.name = label(course.name, 'course.name', 32);
  if (Array.isArray(course.items))
    for (const [index, marker] of course.items.entries()) {
      if (!Object.hasOwn(markerFields, marker?.kind)) throw Error('Invalid course.items[' + index + '].kind');
      fields(marker, ['kind', 'd', ...markerFields[marker.kind]], 'course.items[' + index + ']');
    }
  validateEd(course);
  if (course.path != null && !makePath(course.path, course.distance))
    throw Error('course.path must describe a road of nonzero length');
  const rider = style(source.rider, ['bandana', 'jacket', 'jeans', 'hair'], 'rider');
  const bike = style(source.bike, ['paint', 'trim'], 'bike');
  let traffic;
  if (source.traffic !== undefined) {
    if (!Array.isArray(source.traffic) || source.traffic.length !== 6)
      throw Error('traffic needs six vehicle colours');
    traffic = source.traffic.map((v, i) => paint(v, 'traffic[' + i + ']'));
  }
  return { course, rider, bike, traffic };
}

const choices76 = {
  jacket: ['Leather jacket', 'Black', 'Oxblood', 'Tan', 'Navy', 'Off'],
  top: ['Racing top', 'Red', 'Mustard', 'Blue', 'Green', 'Black'],
  denim: ['Jeans', 'Indigo', 'Washed', 'Charcoal', 'Sand'],
  scarf: ['Bandana', 'Teal', 'Red', 'Gold', 'Black', 'White'],
  hair: ['Hair colour', 'Blond', 'Brown', 'Black', 'Ginger', 'Silver'],
  length: ['Haircut', 'Mullet', 'Short', 'Shaved'],
  tash: ['Moustache', 'Horseshoe', 'Classic', 'None'],
  skin: ['Skin tone', 'Bronze', 'Light', 'Olive', 'Brown', 'Deep'],
};
const default76 = Object.fromEntries(Object.keys(choices76).map((k) => [k, 0]));
default76.number = '56';
const kit = {
    jacket: 0,
    top: 0,
    denim: 0,
    scarf: 0,
    hair: 0,
    length: 0,
    tash: 0,
    skin: 0,
    number: '56',
    head: 93,
    width: 100,
    jaw: 100,
    shades: 100,
    shoulder: 100,
    waist: 100,
    depth: 100,
    legs: 100,
    hairSize: 100,
  },
  slot76 = 'speedhogs.rider.v1';
const stockKit = {
  ...kit,
  height: 100,
  chest: 100,
  bust: 12,
  bustHeight: 100,
  bustSpacing: 100,
  hips: 100,
  seat: 100,
  belly: 100,
  arms: 100,
  calves: 100,
  neck: 100,
  shirt: 0,
  bottom: 0,
  shoes: 0,
  hat: 0,
  hatColour: 4,
  lens: 0,
};
const topCuts = [
  'Racing jacket',
  'Jersey',
  'T-shirt',
  'Tank top',
  'Crop top',
  'Sports bra',
  'Bikini top',
  'None',
];
const bottomCuts = [
  'Jeans',
  'Shorts',
  'Gym shorts',
  'Leggings',
  'Briefs',
  'Boxers',
  'Bikini bottoms',
  'None',
];
const fabricNames = [
  'Red',
  'Gold',
  'Blue',
  'Green',
  'Charcoal',
  'Pink',
  'Turquoise',
  'White',
  'Purple',
  'Orange',
];
const fabrics = [
  'bc3925',
  'e89c26',
  '275ebc',
  '238159',
  '292833',
  'ff3989',
  '19beba',
  'f7f4ed',
  '874ccc',
  'ff712b',
];
const trouserColours = ['395776', '7194b0', '44464b', 'ae875e', ...fabrics];
const leatherColours = ['25222a', '72202a', '9e6138', '223961', ...fabrics];
Object.assign(kit, stockKit);

export { bottomCuts, fabricNames, fabrics, kit, leatherColours, slot76, stockKit, topCuts, trouserColours };

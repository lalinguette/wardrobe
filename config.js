// Default lists. Edit here, or in the app under Settings → Lists
// (the app's own edits are saved on the phone and override these).
const DEFAULTS = {
  currency: 'EUR',
  backupReminderDays: 14,
  notWornMonths: 6,

  categories: {
    top: ['t-shirt', 'longsleeve', 'bodysuit', 'shirt', 'blouse', 'tank top', 'sweater', 'cardigan', 'hoodie', 'sweatshirt', 'other'],
    dress: ['mini', 'midi', 'maxi', 'shirt dress', 'slip dress', 'other'],
    bottom: ['denim', 'leggings', 'pants', 'shorts', 'skirt', 'sweatpants', 'tights', 'other'],
    outerwear: ['coat', 'jacket', 'blazer', 'vest', 'raincoat', 'other'],
    shoes: ['sneakers', 'boots', 'sandals', 'flats', 'heels', 'slippers', 'other'],
    bag: ['handbag', 'backpack', 'tote', 'crossbody', 'clutch', 'other'],
    accessory: ['scarf', 'hat', 'belt', 'jewelry', 'gloves', 'socks', 'sunglasses', 'other'],
    swim: ['bikini', 'swimsuit', 'cover-up', 'other'],
    other: ['jumpsuit', 'underwear', 'sleepwear', 'other'],
  },

  // Fibre → class. "synthetic" is what counts as plastic.
  fibres: {
    natural: ['cotton', 'organic cotton', 'linen', 'hemp', 'ramie', 'wool', 'merino', 'alpaca', 'mohair', 'cashmere', 'angora', 'silk', 'leather', 'down'],
    artificial: ['viscose', 'modal', 'lyocell', 'cupro', 'acetate', 'triacetate'],
    synthetic: ['polyester', 'recycled polyester', 'polyamide', 'nylon', 'elastane', 'acrylic', 'polypropylene', 'polyurethane', 'PVC'],
  },

  structures: ['jersey', 'knit', 'rib knit', 'cable knit', 'interlock', 'french terry', 'fleece', 'plain weave', 'poplin', 'twill', 'denim', 'satin', 'chiffon', 'crepe', 'gauze', 'velvet', 'corduroy', 'canvas', 'lace', 'mesh', 'non-woven', 'leather'],

  colors: ['black', 'white', 'cream', 'grey', 'beige', 'brown', 'navy', 'blue', 'light blue', 'green', 'olive', 'red', 'burgundy', 'pink', 'purple', 'yellow', 'orange', 'gold', 'silver'],

  sources: ['purchase', 'gift', 'self-made'],
  archiveReasons: ['donated', 'sold', 'thrown out', 'gifted', 'lost'],
};

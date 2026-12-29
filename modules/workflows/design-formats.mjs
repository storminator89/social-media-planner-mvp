// Pixel canvases for artwork. A preset describes the intended placement, never a publishing permission.
// The first entry in each group is the default when arriving from the post editor.
const sizes = {
  instagram: [
    ['feed', 'Beitrag & Karussell', 1080, 1350],
    ['square', 'Quadrat', 1080, 1080],
    ['photo', 'Foto · 3:4', 1080, 1440, 'manual'],
    ['wide', 'Querformat', 1080, 566],
    ['story', 'Story', 1080, 1920, 'story'],
    ['reel', 'Reel-Cover', 1080, 1920, 'cover'],
    ['profile', 'Profilbild', 320, 320, 'avatar']
  ],
  facebook: [
    ['feed', 'Beitrag hoch', 1080, 1350],
    ['square', 'Quadrat', 1080, 1080],
    ['link', 'Linkvorschau', 1200, 630],
    ['landscape', 'Foto quer', 1200, 675],
    ['story', 'Story', 1080, 1920, 'story'],
    ['reel', 'Reel-Cover', 1080, 1920, 'cover'],
    ['page', 'Titelbild', 851, 315, 'banner'],
    ['group', 'Gruppenbild', 1640, 856, 'banner'],
    ['event', 'Veranstaltung', 1920, 1005, 'banner'],
    ['profile', 'Profilbild', 320, 320, 'avatar']
  ],
  linkedin: [
    ['square', 'Beitrag quadratisch', 1200, 1200],
    ['portrait', 'Beitrag hoch', 1080, 1350],
    ['landscape', 'Beitrag quer', 1200, 627],
    ['slides', 'Dokumentseite · 4:5', 1200, 1500, 'manual'],
    ['ad', 'Anzeige quer', 1200, 628, 'manual'],
    ['profile', 'Profilbanner', 1584, 396, 'banner'],
    ['company', 'Unternehmensbanner', 1512, 256, 'banner'],
    ['logo', 'Seitenlogo', 400, 400, 'avatar'],
    ['newsletter', 'Newsletter-Cover', 1280, 720, 'cover']
  ],
  tiktok: [
    ['photo', 'Foto & Slideshow', 1080, 1920, 'manual'],
    ['cover', 'Video-Cover', 1080, 1920, 'cover'],
    ['square', 'Foto quadratisch', 1080, 1080, 'manual'],
    ['wide', 'Anzeige quer', 1920, 1080, 'manual'],
    ['profile', 'Profilbild', 400, 400, 'avatar']
  ],
  youtube: [
    ['thumbnail', 'Thumbnail · 4K', 3840, 2160, 'cover'],
    ['standard', 'Thumbnail · HD', 1280, 720, 'cover'],
    ['fullhd', 'Thumbnail · Full HD', 1920, 1080, 'cover'],
    ['shorts', 'Shorts-Cover · 4K', 2160, 3840, 'cover'],
    ['short', 'Shorts-Cover · HD', 1080, 1920, 'cover'],
    ['community', 'Community', 1080, 1080, 'manual'],
    ['podcast', 'Podcast-Cover', 1280, 1280, 'cover'],
    ['channel', 'Kanalbanner', 2560, 1440, 'banner'],
    ['profile', 'Kanalbild', 800, 800, 'avatar']
  ],
  pinterest: [
    ['pin', 'Standard-Pin', 1000, 1500],
    ['square', 'Quadratischer Pin', 1000, 1000],
    ['story', 'Vollbild-Pin', 1080, 1920, 'manual'],
    ['banner', 'Profilbanner', 800, 450, 'banner'],
    ['profile', 'Profilbild', 400, 400, 'avatar']
  ],
  threads: [
    ['feed', 'Foto · 3:4', 1440, 1920],
    ['portrait', 'Beitrag hoch', 1080, 1350],
    ['square', 'Quadrat', 1080, 1080],
    ['landscape', 'Querformat', 1200, 630],
    ['full', 'Vollbild', 1080, 1920],
    ['profile', 'Profilbild', 640, 640, 'avatar']
  ],
  x: [
    ['landscape', 'Beitrag quer', 1600, 900],
    ['compact', 'Beitrag · HD', 1280, 720],
    ['portrait', 'Beitrag hoch', 1080, 1350],
    ['square', 'Quadrat', 1080, 1080],
    ['link', 'Linkkarte', 1200, 628],
    ['banner', 'Profilbanner', 1500, 500, 'banner'],
    ['profile', 'Profilbild', 400, 400, 'avatar']
  ],
  bluesky: [
    ['wide', 'Beitrag quer', 1600, 900],
    ['feed', 'Beitrag hoch', 1080, 1350],
    ['square', 'Quadrat', 1080, 1080],
    ['portrait', 'Foto · 3:4', 1080, 1440],
    ['link', 'Linkkarte', 1200, 630],
    ['header', 'Profilbanner', 3000, 1000, 'banner'],
    ['profile', 'Profilbild', 1000, 1000, 'avatar']
  ],
  mastodon: [
    ['wide', 'Beitrag quer', 1600, 900],
    ['portrait', 'Beitrag hoch', 1080, 1350],
    ['square', 'Quadrat', 1080, 1080],
    ['link', 'Linkkarte', 1200, 630],
    ['header', 'Profilbanner', 1500, 500, 'banner'],
    ['profile', 'Profilbild', 400, 400, 'avatar']
  ],
  reddit: [
    ['wide', 'Beitrag quer', 1920, 1080],
    ['landscape', 'Linkbeitrag', 1200, 628],
    ['portrait', 'Beitrag hoch', 1080, 1350],
    ['square', 'Quadrat', 1080, 1080],
    ['full', 'Vollbild', 1080, 1920],
    ['profile', 'Profilbild', 400, 400, 'avatar']
  ]
};

export const designFormats = Object.freeze(
  Object.entries(sizes).flatMap(([platform, list]) =>
    list.map(([key, name, width, height, usage = 'post']) =>
      Object.freeze({id: platform + '-' + key, platform, name, width, height, usage})
    )
  )
);
export const designBounds = Object.freeze({min: 160, max: 4096, pixels: 12_000_000, ratio: 6});

export function canvasAllowed(width, height) {
  const {min, max, pixels, ratio} = designBounds;
  return (
    [width, height].every(n => Number.isInteger(n) && n >= min && n <= max) &&
    width * height <= pixels &&
    Math.max(width, height) <= ratio * Math.min(width, height)
  );
}

export function formatFor(placement) {
  if (placement?.id === 'custom' && canvasAllowed(placement.width, placement.height)) {
    return {
      id: 'custom',
      name: 'Eigene Größe',
      platform: '',
      width: placement.width,
      height: placement.height,
      usage: 'post'
    };
  }
  return designFormats.find(
    f => f.id === placement?.id && f.width === placement.width && f.height === placement.height
  );
}
export function designSize({id, width, height}) {
  return {id, width, height};
}
export function defaultSize(platform) {
  return designSize(designFormats.find(f => f.platform === platform) ?? designFormats[0]);
}

// Margins are visual aids, not platform guarantees. They never enter the rendered bitmap.
export function safeArea(size) {
  const {usage, id, platform} = formatFor(size) ?? {};
  if (usage === 'avatar') return {circle: true, x: 0, y: 0, w: 1, h: 1};
  if (id === 'youtube-channel') return {x: 0.1985, y: 0.3535, w: 0.603, h: 0.293};
  if (usage === 'banner') return {x: 0.15, y: 0.13, w: 0.76, h: 0.74};
  if (usage === 'story') return {x: 0.06, y: 0.14, w: 0.88, h: 0.66};
  if ((usage === 'cover' || platform === 'tiktok') && size.width < size.height)
    return {x: 0.075, y: 0.15, w: 0.76, h: 0.61};
  return {x: 0.055, y: 0.055, w: 0.89, h: 0.89};
}

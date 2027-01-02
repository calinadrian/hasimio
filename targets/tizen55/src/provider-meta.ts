import type {Meta, Video} from './media';

// Catalogs, related titles and details share the same provider format. An
// invalid optional field should not break a whole row or erase a saved value.
const text = (value:unknown):value is string => typeof value === 'string' && !!value.trim();
const titleText = [
  'originalName','animeFormat','seriesName','seasonLabel','poster','background','description','released',
] as const;
const titleLists = ['aliases','genres','seriesKeys','seasonIds','imdbIds'] as const;
const videoText = ['title','name','seasonName','released','thumbnail','overview','description'] as const;

function providerVideos(videos:Video[]) {
  const found = new Map<string,Video>();
  for (const raw of videos) {
    if (!text(raw?.id)) continue;
    const video = {...raw};
    for (const key of videoText) if (!text(video[key])) delete video[key];
    for (const key of ['season','episode'] as const) {
      const value = video[key];
      if (typeof value === 'number' && Number.isSafeInteger(value)) continue;
      if (text(value) && /^\d+$/.test(value) && Number.isSafeInteger(Number(value))) video[key] = Number(value);
      else delete video[key];
    }
    if (!text(video.runtime) && !Number.isFinite(video.runtime)) delete video.runtime;
    if (typeof video.aired !== 'boolean') delete video.aired;
    found.set(video.id,video);
  }
  return [...found.values()];
}

export function providerMeta(raw:Meta, defaultType:string):Meta|undefined {
  if (!text(raw?.id) || !text(raw.name)) return;
  const meta = {...raw,type:text(raw.type)?raw.type:defaultType};
  for (const key of titleText) if (!text(meta[key])) delete meta[key];
  for (const key of ['releaseInfo','runtime','imdbRating'] as const) {
    if (Number.isFinite(meta[key])) meta[key] = String(meta[key]);
    else if (!text(meta[key])) delete meta[key];
  }
  for (const key of titleLists) {
    const value = meta[key];
    if (Array.isArray(value)) meta[key] = value.filter(text);
    else delete meta[key];
  }
  if (!Number.isFinite(meta.votes)) delete meta.votes;
  if (meta.metadataPartial !== true) delete meta.metadataPartial;
  if (!Number.isSafeInteger(meta.episodeDatesVersion)) delete meta.episodeDatesVersion;
  if (Array.isArray(meta.videos)) {
    const videos = providerVideos(meta.videos);
    if (videos.length || !meta.videos.length) meta.videos = videos;
    else delete meta.videos;
  } else delete meta.videos;
  delete meta.metadataFetchedAt;
  delete meta.metadataError;
  return meta;
}

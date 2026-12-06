import dns from 'node:dns/promises';
import net from 'node:net';

export const WEB_APP_URL = 'https://calculadorasonline.com/emisoras-de-radio-online/';
const USER_AGENT = 'emisoras-radio-mcp/1.0 (+https://calculadorasonline.com/emisoras-de-radio-online/)';

const FALLBACK_MIRRORS = [
  'https://de1.api.radio-browser.info',
  'https://all.api.radio-browser.info',
];

async function getActiveMirrors(): Promise<string[]> {
  const cached = readMemCache<string[]>('srv_mirrors');
  if (cached && cached.length > 0) {
    return cached;
  }
  const hosts = new Set<string>();
  try {
    const records = await dns.resolveSrv('_api._tcp.radio-browser.info');
    for (const rec of records) {
      if (rec.name) {
        hosts.add(`https://${rec.name.replace(/\.$/, '')}`);
      }
    }
  } catch {
    // Fall back to known endpoints if DNS SRV fails
  }
  for (const fb of FALLBACK_MIRRORS) {
    hosts.add(fb);
  }
  const list = [...hosts];
  writeMemCache('srv_mirrors', list, 900_000);
  return list;
}

export interface RadioStation {
  stationuuid: string;
  name: string;
  country: string;
  countrycode: string;
  language: string;
  tags: string[];
  codec: string;
  bitrate: number;
  hls: boolean;
  stream_url: string;
  homepage: string;
  favicon: string;
  votes: number;
  clickcount: number;
  web_player_url: string;
}

export interface RadioCountry {
  code: string;
  name: string;
  stationcount: number;
  web_url: string;
}

export interface RadioGenre {
  name: string;
  stationcount: number;
  web_url: string;
}

export interface NowPlayingResult {
  ok: boolean;
  station_name?: string;
  stream_title?: string | null;
  artist?: string | null;
  song?: string | null;
  artwork_url?: string | null;
  content_type?: string | null;
  bitrate_kbps?: number | null;
  genre?: string | null;
  source: 'icy' | 'none';
  error?: string;
}

interface CacheEntry<T> {
  expiresAt: number;
  value: T;
}

const memoryCache = new Map<string, CacheEntry<unknown>>();

function readMemCache<T>(key: string): T | null {
  const entry = memoryCache.get(key);
  if (!entry) return null;
  if (Date.now() > entry.expiresAt) {
    memoryCache.delete(key);
    return null;
  }
  return entry.value as T;
}

function writeMemCache<T>(key: string, value: T, ttlMs: number): void {
  if (memoryCache.size > 200) {
    const oldestKey = memoryCache.keys().next().value;
    if (oldestKey) memoryCache.delete(oldestKey);
  }
  memoryCache.set(key, { expiresAt: Date.now() + ttlMs, value });
}

export function buildWebUrl(params: Record<string, string | number | undefined>): string {
  const url = new URL(WEB_APP_URL);
  for (const [key, val] of Object.entries(params)) {
    if (val === undefined) continue;
    const clean = String(val).trim();
    if (clean !== '') {
      url.searchParams.set(key, clean);
    }
  }
  return url.toString();
}

function shuffledMirrors(mirrors: string[]): string[] {
  const list = [...mirrors];
  for (let i = list.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [list[i], list[j]] = [list[j], list[i]];
  }
  return list;
}

async function fetchRadioBrowser<T>(
  endpoint: string,
  query: Record<string, string | number | boolean> = {},
  cacheTtlMs = 0
): Promise<T> {
  const qs = new URLSearchParams();
  for (const [k, v] of Object.entries(query)) {
    if (v !== '' && v !== undefined && v !== null) {
      qs.set(k, String(v));
    }
  }
  const suffix = qs.toString() ? `?${qs.toString()}` : '';
  const cacheKey = `${endpoint}${suffix}`;

  if (cacheTtlMs > 0) {
    const hit = readMemCache<T>(cacheKey);
    if (hit !== null) return hit;
  }

  const mirrors = shuffledMirrors(await getActiveMirrors());
  const attempts = [...mirrors, mirrors[0]];
  let lastErr = 'Unable to reach Radio Browser API mirrors.';
  for (let i = 0; i < attempts.length; i++) {
    const base = attempts[i];
    if (i > 0) {
      await new Promise((r) => setTimeout(r, 200));
    }
    try {
      const resp = await fetch(`${base}${endpoint}${suffix}`, {
        headers: {
          Accept: 'application/json',
          'User-Agent': USER_AGENT,
        },
        signal: AbortSignal.timeout(8000),
      });
      if (!resp.ok) {
        lastErr = `HTTP ${resp.status} from ${base}`;
        continue;
      }
      const data = (await resp.json()) as T;
      if (cacheTtlMs > 0) {
        writeMemCache(cacheKey, data, cacheTtlMs);
      }
      return data;
    } catch (err) {
      lastErr = err instanceof Error ? err.message : String(err);
    }
  }
  throw new Error(lastErr);
}

interface RawStation {
  stationuuid?: string;
  name?: string;
  url?: string;
  url_resolved?: string;
  homepage?: string;
  favicon?: string;
  country?: string;
  countrycode?: string;
  language?: string;
  tags?: string;
  codec?: string;
  bitrate?: number;
  hls?: number;
  votes?: number;
  clickcount?: number;
}

function normalizeStation(raw: RawStation): RadioStation | null {
  const streamUrl = String(raw.url_resolved || raw.url || '').trim();
  if (!/^https?:\/\//i.test(streamUrl)) {
    return null;
  }
  const name = String(raw.name || 'Unnamed Station').replace(/\s+/g, ' ').trim();
  const countrycode = String(raw.countrycode || '').trim().toUpperCase();
  const tags = String(raw.tags || '')
    .split(',')
    .map((t) => t.trim())
    .filter(Boolean)
    .slice(0, 6);

  return {
    stationuuid: String(raw.stationuuid || ''),
    name,
    country: String(raw.country || '').trim(),
    countrycode,
    language: String(raw.language || '').trim(),
    tags,
    codec: String(raw.codec || '').trim().toUpperCase(),
    bitrate: Number(raw.bitrate) || 0,
    hls: Number(raw.hls) === 1 || /\.m3u8(\?|$)/i.test(streamUrl),
    stream_url: streamUrl,
    homepage: /^https?:\/\//i.test(String(raw.homepage || '')) ? String(raw.homepage) : '',
    favicon: /^https?:\/\//i.test(String(raw.favicon || '')) ? String(raw.favicon) : '',
    votes: Number(raw.votes) || 0,
    clickcount: Number(raw.clickcount) || 0,
    web_player_url: buildWebUrl({
      name,
      countrycode: countrycode || undefined,
    }),
  };
}

export interface SearchStationsParams {
  name?: string;
  country_code?: string;
  tag?: string;
  language?: string;
  codec?: string;
  order?: 'clickcount' | 'votes' | 'bitrate' | 'clicktrend' | 'random' | 'name';
  limit?: number;
  offset?: number;
}

export async function searchStations(params: SearchStationsParams): Promise<{
  stations: RadioStation[];
  web_directory_url: string;
}> {
  const limit = Math.min(30, Math.max(1, params.limit ?? 10));
  const offset = Math.max(0, params.offset ?? 0);
  const order = params.order || 'clickcount';
  const countryCode = (params.country_code || '').trim().toUpperCase();
  const tag = (params.tag || '').trim();
  const name = (params.name || '').trim();
  const language = (params.language || '').trim().toLowerCase();
  const codec = (params.codec || '').trim().toUpperCase();

  const query: Record<string, string | number | boolean> = {
    hidebroken: true,
    lastcheckok: 1,
    limit: limit + 4,
    offset,
    order,
    reverse: order !== 'name',
  };

  if (name) query.name = name;
  if (/^[A-Z]{2}$/.test(countryCode)) query.countrycode = countryCode;
  if (tag) query.tag = tag;
  if (language) query.language = language;
  if (codec) query.codec = codec;

  const rawList = await fetchRadioBrowser<RawStation[]>(
    '/json/stations/search',
    query,
    order === 'random' ? 0 : 120_000
  );

  const stations: RadioStation[] = [];
  for (const raw of rawList) {
    const norm = normalizeStation(raw);
    if (norm) stations.push(norm);
    if (stations.length >= limit) break;
  }

  const webDirUrl = buildWebUrl({
    name: name || undefined,
    countrycode: /^[A-Z]{2}$/.test(countryCode) ? countryCode : (tag || name || language ? 'all' : undefined),
    tag: tag || undefined,
    language: language || undefined,
    order: order !== 'clickcount' ? order : undefined,
  });

  return { stations, web_directory_url: webDirUrl };
}

export async function getStationByUuid(uuid: string): Promise<RadioStation | null> {
  const clean = uuid.trim();
  if (!/^[a-f0-9-]{8,64}$/i.test(clean)) {
    throw new Error('Invalid station UUID format.');
  }
  const rawList = await fetchRadioBrowser<RawStation[]>(
    `/json/stations/byuuid/${encodeURIComponent(clean)}`,
    {},
    300_000
  );
  if (!Array.isArray(rawList) || rawList.length === 0) {
    return null;
  }
  return normalizeStation(rawList[0]);
}

export async function listCountries(query = '', limit = 25): Promise<RadioCountry[]> {
  interface RawCountry {
    name?: string;
    iso_3166_1?: string;
    stationcount?: number;
  }
  const rawList = await fetchRadioBrowser<RawCountry[]>(
    '/json/countries',
    { order: 'stationcount', reverse: true, hidebroken: true },
    3_600_000
  );
  const needle = query.trim().toLowerCase();
  const results: RadioCountry[] = [];
  for (const row of rawList) {
    const code = String(row.iso_3166_1 || '').trim().toUpperCase();
    const name = String(row.name || '').trim();
    const count = Number(row.stationcount) || 0;
    if (!/^[A-Z]{2}$/.test(code) || count <= 0) continue;
    if (needle && !name.toLowerCase().includes(needle) && !code.toLowerCase().includes(needle)) {
      continue;
    }
    results.push({
      code,
      name,
      stationcount: count,
      web_url: buildWebUrl({ countrycode: code }),
    });
    if (results.length >= limit) break;
  }
  return results;
}

export async function listGenres(query = '', limit = 25): Promise<RadioGenre[]> {
  interface RawTag {
    name?: string;
    stationcount?: number;
  }
  const rawList = await fetchRadioBrowser<RawTag[]>(
    '/json/tags',
    { order: 'stationcount', reverse: true, hidebroken: true, limit: 250 },
    3_600_000
  );
  const needle = query.trim().toLowerCase();
  const results: RadioGenre[] = [];
  for (const row of rawList) {
    const name = String(row.name || '').trim();
    const count = Number(row.stationcount) || 0;
    if (!name || name.length > 40 || count <= 5) continue;
    if (needle && !name.toLowerCase().includes(needle)) continue;
    results.push({
      name,
      stationcount: count,
      web_url: buildWebUrl({ tag: name, countrycode: 'all' }),
    });
    if (results.length >= limit) break;
  }
  return results;
}

function isPrivateIp(ip: string): boolean {
  if (net.isIPv4(ip)) {
    const parts = ip.split('.').map(Number);
    const [a, b] = parts;
    if (a === 10 || a === 127 || a === 0) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 169 && b === 254) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
    if (a >= 224) return true;
    return false;
  }
  if (net.isIPv6(ip)) {
    const low = ip.toLowerCase();
    if (low === '::1' || low === '::') return true;
    if (low.startsWith('fe80:') || low.startsWith('fc') || low.startsWith('fd')) return true;
    if (low.startsWith('::ffff:')) {
      return isPrivateIp(low.slice(7));
    }
    return false;
  }
  return true;
}

async function validatePublicStreamUrl(rawUrl: string): Promise<URL> {
  const parsed = new URL(rawUrl);
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error('Only HTTP/HTTPS audio stream URLs are allowed.');
  }
  if (parsed.username || parsed.password) {
    throw new Error('Credentials in stream URLs are not allowed.');
  }
  const host = parsed.hostname.replace(/^\[|\]$/g, '');
  if (!host || host.toLowerCase() === 'localhost') {
    throw new Error('Local hosts are not allowed.');
  }
  if (net.isIP(host)) {
    if (isPrivateIp(host)) throw new Error('Private IP addresses are not allowed.');
    return parsed;
  }
  const records = await dns.lookup(host, { all: true });
  if (records.length === 0) {
    throw new Error('Stream hostname did not resolve.');
  }
  for (const rec of records) {
    if (isPrivateIp(rec.address)) {
      throw new Error('Stream hostname resolved to a private IP address.');
    }
  }
  return parsed;
}

function isCleanTrackTitle(text: string): boolean {
  const clean = text.replace(/\s+/g, ' ').trim();
  if (clean.length < 2) return false;
  if (/^(?:-|unknown|null|n\/a|undefined|none|\{\}|\[\]|\[object\s+object\])$/i.test(clean)) {
    return false;
  }
  if (clean.startsWith("';") || clean.includes("';")) return false;
  if (/(?:^|[;\s])[A-Za-z_][A-Za-z0-9_-]*=\s*['"{\[]/.test(clean)) return false;
  if ((clean.startsWith('{') && clean.endsWith('}')) || (clean.startsWith('[') && clean.endsWith(']'))) {
    return false;
  }
  if (/<\/?[a-z][^>]*>/i.test(clean)) return false;
  return true;
}

function splitArtistSong(rawTitle: string): { artist: string | null; song: string | null } {
  const clean = rawTitle.replace(/\s+/g, ' ').trim();
  const idx = clean.indexOf(' - ');
  if (idx > 0 && idx < clean.length - 3) {
    return {
      artist: clean.slice(0, idx).trim(),
      song: clean.slice(idx + 3).trim(),
    };
  }
  return { artist: null, song: clean };
}

function extractStreamTitle(metaText: string): string | null {
  const singleQuoted = metaText.match(/StreamTitle='([^']*)'(?:\s*;|$)/i);
  if (singleQuoted?.[1] && isCleanTrackTitle(singleQuoted[1])) {
    return singleQuoted[1].replace(/\s+/g, ' ').trim();
  }
  const doubleQuoted = metaText.match(/StreamTitle="([^"]*)"(?:\s*;|$)/i);
  if (doubleQuoted?.[1] && isCleanTrackTitle(doubleQuoted[1])) {
    return doubleQuoted[1].replace(/\s+/g, ' ').trim();
  }
  return null;
}

async function lookupArtwork(query: string): Promise<string | null> {
  const clean = query.replace(/\s+/g, ' ').trim();
  if (clean.length < 4 || clean.length > 120) return null;
  const cacheKey = `art_${clean.toLowerCase()}`;
  const hit = readMemCache<string | null>(cacheKey);
  if (hit !== null) return hit;

  try {
    const resp = await fetch(
      `https://itunes.apple.com/search?term=${encodeURIComponent(clean)}&entity=song&limit=1`,
      {
        headers: { Accept: 'application/json', 'User-Agent': USER_AGENT },
        signal: AbortSignal.timeout(3500),
      }
    );
    if (resp.ok) {
      const data = (await resp.json()) as { results?: Array<{ artworkUrl100?: string }> };
      const art100 = data.results?.[0]?.artworkUrl100;
      if (art100) {
        const art300 = art100.replace(/100x100(bb)?/, '300x300$1');
        writeMemCache(cacheKey, art300, 3_600_000);
        return art300;
      }
    }
  } catch {
    // Ignore transient artwork lookup failure
  }
  return null;
}

export async function fetchNowPlayingDirect(rawStreamUrl: string): Promise<NowPlayingResult> {
  let currentUrl = rawStreamUrl.trim();
  let resp: Response | null = null;

  for (let hop = 0; hop <= 4; hop++) {
    const validated = await validatePublicStreamUrl(currentUrl);
    resp = await fetch(validated.toString(), {
      headers: {
        'Icy-MetaData': '1',
        Accept: '*/*',
        'User-Agent': USER_AGENT,
      },
      redirect: 'manual',
      signal: AbortSignal.timeout(5500),
    });

    if (resp.status >= 300 && resp.status < 400) {
      const loc = resp.headers.get('location');
      await resp.body?.cancel().catch(() => {});
      if (!loc) break;
      currentUrl = new URL(loc, validated).toString();
      continue;
    }
    break;
  }

  if (!resp || !resp.ok) {
    return {
      ok: false,
      source: 'none',
      error: `Stream returned HTTP ${resp ? resp.status : 'unknown'}`,
    };
  }

  const metaIntRaw = resp.headers.get('icy-metaint');
  const icyName = resp.headers.get('icy-name') || undefined;
  const icyBr = Number(resp.headers.get('icy-br')) || null;
  const icyGenre = resp.headers.get('icy-genre') || null;
  const contentType = resp.headers.get('content-type') || null;

  const metaInt = metaIntRaw ? Number(metaIntRaw) : 0;
  if (!Number.isFinite(metaInt) || metaInt <= 0 || metaInt > 262144 || !resp.body) {
    await resp.body?.cancel().catch(() => {});
    return {
      ok: true,
      station_name: icyName,
      stream_title: null,
      artist: null,
      song: null,
      artwork_url: null,
      content_type: contentType,
      bitrate_kbps: icyBr,
      genre: icyGenre,
      source: 'none',
    };
  }

  const reader = resp.body.getReader();
  const chunks: Uint8Array[] = [];
  let totalRead = 0;
  const targetMax = metaInt + 4096 + 16;

  try {
    while (totalRead < targetMax) {
      const { value, done } = await reader.read();
      if (done || !value) break;
      chunks.push(value);
      totalRead += value.byteLength;
      if (totalRead >= metaInt + 1) {
        const combined = Buffer.concat(chunks);
        const lenByte = combined[metaInt];
        const metaLen = lenByte * 16;
        if (combined.byteLength >= metaInt + 1 + metaLen) {
          const metaSlice = combined.subarray(metaInt + 1, metaInt + 1 + metaLen);
          const metaText = metaSlice.toString('utf8').replace(/\0+$/, '');
          const streamTitle = extractStreamTitle(metaText);
          await reader.cancel().catch(() => {});

          if (!streamTitle) {
            return {
              ok: true,
              station_name: icyName,
              stream_title: null,
              artist: null,
              song: null,
              artwork_url: null,
              content_type: contentType,
              bitrate_kbps: icyBr,
              genre: icyGenre,
              source: 'none',
            };
          }

          const { artist, song } = splitArtistSong(streamTitle);
          const artworkUrl = await lookupArtwork(streamTitle);
          return {
            ok: true,
            station_name: icyName,
            stream_title: streamTitle,
            artist,
            song,
            artwork_url: artworkUrl,
            content_type: contentType,
            bitrate_kbps: icyBr,
            genre: icyGenre,
            source: 'icy',
          };
        }
      }
    }
  } finally {
    await reader.cancel().catch(() => {});
  }

  return {
    ok: true,
    station_name: icyName,
    stream_title: null,
    artist: null,
    song: null,
    artwork_url: null,
    content_type: contentType,
    bitrate_kbps: icyBr,
    genre: icyGenre,
    source: 'none',
  };
}

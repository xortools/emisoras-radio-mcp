#!/usr/bin/env node
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { z } from 'zod';
import { WEB_APP_URL, buildWebUrl, fetchNowPlayingDirect, getStationByUuid, listCountries, listGenres, searchStations, } from './radioBrowser.js';
const server = new McpServer({
    name: 'emisoras-radio-mcp',
    version: '1.0.0',
});
const READ_ONLY_WORLD_ANNOTATIONS = {
    readOnlyHint: true,
    destructiveHint: false,
    idempotentHint: true,
    openWorldHint: true,
};
function jsonContent(payload) {
    return {
        content: [
            {
                type: 'text',
                text: JSON.stringify(payload, null, 2),
            },
        ],
    };
}
function errorContent(message) {
    return {
        isError: true,
        content: [
            {
                type: 'text',
                text: message,
            },
        ],
    };
}
server.registerTool('search_radio_stations', {
    title: 'Search Live Radio Stations',
    description: 'Search worldwide live online radio stations by name, country (ISO-2 code like ES, MX, CO, AR, US), genre/tag, language, audio codec, and sort order. Returns stream URLs and direct web player links.',
    inputSchema: {
        name: z.string().max(100).optional().describe('Station name query (e.g., "Cadena 100", "BBC", "Caracol").'),
        country_code: z
            .string()
            .max(4)
            .optional()
            .describe('2-letter ISO country code (e.g., "ES" for Spain, "MX" for Mexico, "CO" for Colombia, "US").'),
        tag: z.string().max(60).optional().describe('Genre or topic tag (e.g., "rock", "pop", "latin", "news", "jazz", "80s").'),
        language: z.string().max(40).optional().describe('Broadcast language (e.g., "spanish", "english").'),
        codec: z.string().max(16).optional().describe('Audio codec filter (e.g., "MP3", "AAC").'),
        order: z
            .enum(['clickcount', 'votes', 'bitrate', 'clicktrend', 'random', 'name'])
            .optional()
            .describe('Sort order (defaults to "clickcount" for most listened stations).'),
        limit: z.number().int().min(1).max(30).optional().describe('Maximum number of stations to return (1-30, default 10).'),
        offset: z.number().int().min(0).optional().describe('Pagination offset (default 0).'),
    },
    annotations: READ_ONLY_WORLD_ANNOTATIONS,
}, async (args) => {
    try {
        const result = await searchStations(args);
        return jsonContent({
            count: result.stations.length,
            web_directory_url: result.web_directory_url,
            web_player_home: WEB_APP_URL,
            stations: result.stations,
        });
    }
    catch (err) {
        return errorContent(err instanceof Error ? err.message : 'Failed to search stations.');
    }
});
server.registerTool('get_random_radio_station', {
    title: 'Get Random Radio Station',
    description: 'Pick a random working live radio station worldwide, optionally filtered by country code, genre/tag, or language.',
    inputSchema: {
        country_code: z.string().max(4).optional().describe('Optional 2-letter ISO country code (e.g., "ES", "MX", "CO").'),
        tag: z.string().max(60).optional().describe('Optional genre tag (e.g., "rock", "jazz", "80s", "latin").'),
        language: z.string().max(40).optional().describe('Optional language (e.g., "spanish", "english").'),
    },
    annotations: {
        ...READ_ONLY_WORLD_ANNOTATIONS,
        idempotentHint: false,
    },
}, async (args) => {
    try {
        const result = await searchStations({
            country_code: args.country_code,
            tag: args.tag,
            language: args.language,
            order: 'random',
            limit: 10,
        });
        if (result.stations.length === 0) {
            return errorContent('No matching live radio stations found.');
        }
        const picked = result.stations[Math.floor(Math.random() * result.stations.length)];
        return jsonContent({
            station: picked,
            web_player_home: WEB_APP_URL,
        });
    }
    catch (err) {
        return errorContent(err instanceof Error ? err.message : 'Failed to pick a random station.');
    }
});
server.registerTool('list_radio_countries', {
    title: 'List Radio Countries',
    description: 'List countries with available live radio stations, station counts, ISO codes, and web directory links.',
    inputSchema: {
        query: z.string().max(60).optional().describe('Optional substring filter (country name or ISO code).'),
        limit: z.number().int().min(1).max(100).optional().describe('Max countries to return (default 25, max 100).'),
    },
    annotations: READ_ONLY_WORLD_ANNOTATIONS,
}, async (args) => {
    try {
        const countries = await listCountries(args.query || '', args.limit ?? 25);
        return jsonContent({
            count: countries.length,
            web_player_home: WEB_APP_URL,
            countries,
        });
    }
    catch (err) {
        return errorContent(err instanceof Error ? err.message : 'Failed to list countries.');
    }
});
server.registerTool('list_radio_genres', {
    title: 'List Radio Genres and Tags',
    description: 'List popular radio genres and tags with station counts and direct web filter URLs.',
    inputSchema: {
        query: z.string().max(60).optional().describe('Optional keyword filter (e.g., "latin", "rock", "news").'),
        limit: z.number().int().min(1).max(100).optional().describe('Max genres to return (default 25, max 100).'),
    },
    annotations: READ_ONLY_WORLD_ANNOTATIONS,
}, async (args) => {
    try {
        const genres = await listGenres(args.query || '', args.limit ?? 25);
        return jsonContent({
            count: genres.length,
            web_player_home: WEB_APP_URL,
            genres,
        });
    }
    catch (err) {
        return errorContent(err instanceof Error ? err.message : 'Failed to list genres.');
    }
});
server.registerTool('get_now_playing', {
    title: 'Get Live Now-Playing Track Metadata',
    description: 'Inspect a live radio stream for currently playing ICY track metadata (artist, song title, bitrate, and optional cover artwork). Accepts either a Radio Browser station_uuid or a public HTTP/HTTPS stream_url.',
    inputSchema: {
        station_uuid: z.string().max(64).optional().describe('Radio Browser station UUID returned by search_radio_stations.'),
        stream_url: z.string().url().max(600).optional().describe('Direct public HTTP/HTTPS audio stream URL.'),
    },
    annotations: {
        ...READ_ONLY_WORLD_ANNOTATIONS,
        idempotentHint: false,
    },
}, async (args) => {
    try {
        let targetUrl = (args.stream_url || '').trim();
        let stationMeta = null;
        if (!targetUrl && args.station_uuid) {
            stationMeta = await getStationByUuid(args.station_uuid);
            if (!stationMeta) {
                return errorContent('Station UUID not found.');
            }
            targetUrl = stationMeta.stream_url;
        }
        if (!targetUrl) {
            return errorContent('Provide either station_uuid or stream_url.');
        }
        const nowPlaying = await fetchNowPlayingDirect(targetUrl);
        return jsonContent({
            station: stationMeta
                ? {
                    stationuuid: stationMeta.stationuuid,
                    name: stationMeta.name,
                    countrycode: stationMeta.countrycode,
                    web_player_url: stationMeta.web_player_url,
                }
                : null,
            stream_url: targetUrl,
            ...nowPlaying,
        });
    }
    catch (err) {
        return errorContent(err instanceof Error ? err.message : 'Failed to inspect stream metadata.');
    }
});
server.registerResource('web-player-guide', 'radio://web-player', {
    title: 'Emisoras de Radio Online Web Player',
    description: 'Reference guide and filter URL patterns for the free web player at calculadorasonline.com/emisoras-de-radio-online/.',
    mimeType: 'application/json',
}, async (uri) => ({
    contents: [
        {
            uri: uri.href,
            mimeType: 'application/json',
            text: JSON.stringify({
                name: 'Emisoras de Radio Online',
                url: WEB_APP_URL,
                supported_query_params: {
                    countrycode: '2-letter ISO code (ES, MX, CO, AR, US, etc.) or "all" for global directory',
                    tag: 'Genre or tag slug (pop, rock, jazz, electronic, news, classical, ambient, 80s, latin)',
                    language: 'Language name (spanish, english, french, etc.)',
                    name: 'Station name query',
                    order: 'clickcount | votes | bitrate | clicktrend | random | name',
                    format: 'all | direct | hls',
                },
                examples: {
                    spain: buildWebUrl({ countrycode: 'ES' }),
                    mexico: buildWebUrl({ countrycode: 'MX' }),
                    colombia: buildWebUrl({ countrycode: 'CO' }),
                    latin_music: buildWebUrl({ tag: 'latin', countrycode: 'all' }),
                    rock_spain: buildWebUrl({ countrycode: 'ES', tag: 'rock' }),
                },
            }, null, 2),
        },
    ],
}));
server.registerResource('spain-top-stations', 'radio://spain-top', {
    title: 'Top 20 Live Radio Stations in Spain',
    description: 'Live snapshot of the top 20 most listened radio stations in Spain (ES).',
    mimeType: 'application/json',
}, async (uri) => {
    const res = await searchStations({ country_code: 'ES', order: 'clickcount', limit: 20 });
    return {
        contents: [
            {
                uri: uri.href,
                mimeType: 'application/json',
                text: JSON.stringify(res, null, 2),
            },
        ],
    };
});
async function main() {
    const transport = new StdioServerTransport();
    await server.connect(transport);
}
main().catch((err) => {
    console.error('Fatal MCP server error:', err);
    process.exit(1);
});

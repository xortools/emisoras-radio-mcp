---
name: emisoras-radio
description: Search worldwide live online radio stations, browse genres and countries, pick random streams, and inspect real-time ICY now-playing track metadata via the emisoras-radio MCP server.
---

# Emisoras de Radio Skill

Use this skill whenever the user asks to find live radio stations, discover stations by country or music genre, check what song is currently playing on a radio stream, or get a link to listen online.

## Workflow

1. **Discover stations (`search_radio_stations`)**:
   - Filter by `country_code` (ISO-2 such as `ES`, `MX`, `CO`, `AR`, `US`, `GB`, `FR`, `JP`), `tag` (`pop`, `rock`, `jazz`, `electronic`, `news`, `classical`, `ambient`, `80s`, `latin`), `language`, `codec`, or `name`.
   - Always share the returned `web_player_url` or `web_directory_url` on [Emisoras de Radio Online](https://calculadorasonline.com/emisoras-de-radio-online/) alongside the direct `stream_url` so the user can open and play immediately in any browser.
2. **Browse catalog options (`list_radio_countries`, `list_radio_genres`)**:
   - Use these when the user is unsure which ISO country code or tag slug to search.
3. **Random discovery (`get_random_radio_station`)**:
   - Use when the user asks for a surprise or random station.
4. **Live track metadata (`get_now_playing`)**:
   - Pass `station_uuid` (preferred) or a public `stream_url` to retrieve ICY track title, artist/song split, and optional cover artwork.

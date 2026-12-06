# Emisoras de Radio MCP Server

[![License: MIT](https://img.shields.io/badge/License-MIT-red.svg)](LICENSE)
[![MCP](https://img.shields.io/badge/Protocol-MCP-blue.svg)](https://modelcontextprotocol.io)

An open-source [Model Context Protocol (MCP)](https://modelcontextprotocol.io) server to search, browse, and inspect thousands of live worldwide radio stations, countries, music genres, and real-time **ICY now-playing track metadata** directly from AI assistants such as Claude Desktop, Cursor, VS Code, Windsurf, or Antigravity.

Powered by the open [Radio Browser API](https://www.radio-browser.info/) and paired with the free web radio player at **[Emisoras de Radio Online](https://calculadorasonline.com/emisoras-de-radio-online/)** (`calculadorasonline.com`).

---

## Live Web Player

Want to listen right away in your browser with favorites, listening history, dark mode, and a sleep timer?
👉 **[Listen live on Emisoras de Radio Online](https://calculadorasonline.com/emisoras-de-radio-online/)**

- [Radios de España](https://calculadorasonline.com/emisoras-de-radio-online/?countrycode=ES)
- [Radios de México](https://calculadorasonline.com/emisoras-de-radio-online/?countrycode=MX)
- [Emisoras de Colombia](https://calculadorasonline.com/emisoras-de-radio-online/?countrycode=CO)
- [Emisoras de música latina](https://calculadorasonline.com/emisoras-de-radio-online/?tag=latin&countrycode=all)

---

## Features

- **Global station search:** filter by station name, ISO-2 country code (`ES`, `MX`, `CO`, `AR`, `US`, `GB`, `FR`, `JP`, etc.), genre tag, language, or codec (`MP3`, `AAC`, `HLS`).
- **Country & genre discovery:** list available countries and popular tags ordered by station count.
- **Random station picker:** get an instant verified live stream when you want to discover something new.
- **Real-time ICY metadata & artwork:** read the currently playing song directly from Icecast/Shoutcast stream headers (`Icy-MetaData: 1`) and look up cover artwork via iTunes Search.
- **Zero API keys required:** queries public Radio Browser mirrors directly with automatic mirror rotation and failover.

---

## Installation

### Run with `npx` (recommended)

```json
{
  "mcpServers": {
    "emisoras-radio": {
      "command": "npx",
      "args": ["-y", "emisoras-radio-mcp"]
    }
  }
}
```

### Build from source

```bash
git clone https://github.com/xortools/emisoras-radio-mcp.git
cd emisoras-radio-mcp
npm install
npm run build
```

Then configure your MCP client to point to `dist/index.js`:

```json
{
  "mcpServers": {
    "emisoras-radio": {
      "command": "node",
      "args": ["/absolute/path/to/emisoras-radio-mcp/dist/index.js"]
    }
  }
}
```

---

## Available Tools

| Tool | Description | Key Parameters |
| --- | --- | --- |
| `search_radio_stations` | Search live radio stations worldwide and get stream + web player URLs | `name`, `country_code`, `tag`, `language`, `codec`, `order`, `limit`, `offset` |
| `get_random_radio_station` | Return a random working radio station | `country_code`, `tag`, `language` |
| `list_radio_countries` | List countries with live station counts | `query`, `limit` |
| `list_radio_genres` | List popular radio genres/tags | `query`, `limit` |
| `get_now_playing` | Fetch live ICY song title, bitrate, and artwork | `station_uuid` or `stream_url` |

### Resources

- `radio://web-player` — Query parameter schema and direct links for [calculadorasonline.com/emisoras-de-radio-online/](https://calculadorasonline.com/emisoras-de-radio-online/).
- `radio://spain-top` — Live JSON list of the top 20 stations in Spain (`ES`).

---

## Example Prompts

- *"Find top Spanish rock radio stations and give me their live stream URLs and web player links."*
- *"Busca emisoras de radio colombianas de salsa o música latina."*
- *"Pick a random jazz radio station from Japan."*
- *"Check what song is currently playing on this station."*

---

## Credits & Data Sources

- Station directory data is fetched directly from the community-driven [Radio Browser API](https://www.radio-browser.info/).
- Optional track cover artwork lookup uses the public iTunes Search API.
- Companion web radio directory: [Emisoras de Radio Online](https://calculadorasonline.com/emisoras-de-radio-online/).

## License

MIT — see [LICENSE](LICENSE).

# Sapno Ka Sheher

A 3D multiplayer Mumbai life sim where Claude runs the city: send a link, pick who you are, live one day together.

Built from scratch on 20 Dec 2026 at Claude Game House Mumbai with Claude Code.

## Tech stack
- Three.js 0.160, TypeScript and Vite (HTML/CSS UI over a 3D canvas)
- Cloudflare Pages for hosting
- A Cloudflare Worker that proxies the Claude API (the API key never ships in the client)
- A Cloudflare Worker with a Durable Object per room for multiplayer

## Play
https://sapno-ka-sheher.pages.dev

## History note
The commits before 20 Dec 2026 are tooling only: CLAUDE.md, agent definitions, skills and hooks. They contain no game code.

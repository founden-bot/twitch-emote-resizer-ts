# twitch-emote-resizer-ts

Pure TypeScript, zero-server browser engine for resizing character portraits and illustrations into crisp, chat-ready emotes and subscriber badges across every major streaming platform:

- **Twitch Emotes**: `1000x1000` (auto-resize upload), `112x112`, `56x56`, `28x28` transparent PNGs
- **Twitch Sub Badges**: `72x72`, `36x36`, `18x18` transparent PNGs
- **Discord**: `128x128` custom emoji and `320x320` server stickers
- **YouTube**: `48x48` channel membership emotes
- **CHZZK (치지직) / Kick / 7TV / BTTV**: `112x112` transparent PNGs

## Why Progressive Downsampling + Radial Alpha Outlines?

Standard single-pass `ctx.drawImage` downscaling from `1024px` straight to `28px` or `18px` causes severe aliasing and muddy eyes. This engine uses **progressive halving** (stepping down by `0.5x` per pass with high-quality smoothing) paired with **radial alpha-dilated sticker outlines** (`white`, `dark`, or `gold`) so dark-haired characters stay legible against Twitch dark chat (`#18181b`) and Discord dark mode.

## Live Free Browser Tool (No Account, Zero Uploads)

- **English**: [Free Twitch & Discord Emote Resizer](https://almighty.you/image-to-twitch-emote)
- **Japanese (Twitch / Discord スタンプ)**: [無料Twitch・Discordスタンプリサイズ](https://almighty.you/ja/image-to-twitch-emote)
- **Korean (치지직 / 트위치 / 디스코드 이모티콘)**: [무료 치지직·트위치 이모티콘 리사이저](https://almighty.you/ko/image-to-twitch-emote)
- **Traditional Chinese (Twitch / Discord 表情貼圖)**: [免費 Twitch・Discord 表情貼圖縮放工具](https://almighty.you/zh-tw/image-to-twitch-emote)
- **Need 12 matching expressions drawn from 1 portrait?** [Almighty Twitch & Discord Emote Maker](https://almighty.you/twitch-emote-maker)
- **Comparison guide**: [Twitch & Discord Emote Makers Compared](https://almighty.you/blog/twitch-and-discord-emote-makers-compared)

## License

MIT

# Privacy

Popped runs on your own PC. It has no servers, no accounts and no analytics, and **nothing is ever sent to Popped's developer**.

## What Popped stores

Everything is kept on your PC, in the country where you use it, in `%APPDATA%\Popped` (or in `data\` next to `popped.py` when you run it from source):
- **Your Steam profile:** SteamID, the games you own, playtime, achievements and unlock times.
- **Other Steam data:** store details, global unlock rates, and the public details of your Steam friends you compare with.
- **What you add yourself:** notes, hunt plans, pins, goals, deadlines, shelves, your own times to 100%, map links and settings.
- **RetroAchievements (only if you connect it):** your name there, your games, achievements and unlock times.
- **Your keys:** your Steam Web API key and, if you add them, your RetroAchievements key, SteamGridDB key, YouTube API key and Discord application ID. Backups never include the API keys.
- **Caches:** game art and similar files. They fill up again by themselves.
- **Logs:** a play-session log built from which game Steam is running, and `error.log` when something goes wrong.

On the connect page, Popped reads which Steam accounts are on this PC (name, SteamID and picture) so you can pick yours. Only the one you pick is saved.

Uninstalling asks whether to delete this folder too. Restore points (Settings › Updates) are copies of the same data, kept in the same folder. Backups (Settings › Backup & export) hold the same data without your API keys. They are only saved where you choose, so if you pick a folder that syncs, like OneDrive, that service gets a copy too. The same goes for exports (CSV and JSON), which also never include your API keys.

## What Popped sends, and where

Popped only fetches what it needs to show you, directly from your PC:

| Service | What for | What it sends |
|---|---|---|
| Steam Web API (api.steampowered.com) | Your games, achievements, friends, wishlist, badges | Your API key and the SteamIDs being looked up |
| Steam store and Steam Community | Store pages, prices, reviews, guides, discussions, public profiles, events, Steam's sale dates, trading card sets, your public Steam inventory (cards you own) and card prices on the Steam Market | The pages being looked up, and your SteamID for your card sets and inventory |
| Steam's image servers | Game art and icons | Image addresses |
| Steam Hunters (steamhunters.com, on by default, Settings › Refresh & art) | Times to 100%, achievements that can't be unlocked any more, hunter numbers in the store and on profiles | The IDs of your games and wishlist, the store games you open, and the SteamIDs of profiles you view |
| RetroAchievements (optional, retroachievements.org) | Your retro games, achievements, their pictures and, if you turn it on, popups while an emulator is running | Your RetroAchievements key and name, and game IDs |
| SteamGridDB (optional) | Art Steam doesn't have, art you pick yourself, Discord icons | Your SteamGridDB key and game IDs |
| YouTube Data API (optional, googleapis.com) | Finding guide videos | Your YouTube API key and the search words (game and achievement names) |
| YouTube's player (youtube-nocookie.com) | Playing a guide video you click | The video being played |
| Map Genie (mapgenie.io, optional) | Showing a Map Genie map you saved, through their embed | The map page being shown |
| PCGamesN's news feed (Settings › Home) | News on Home | Nothing beyond fetching its public feed |
| GitHub | Checking for and downloading updates | Nothing beyond fetching the latest release |
| Discord (optional, on your PC only) | Your Discord status while you play | The game and progress, sent to the Discord app on your PC, which shows it to others as your status |

Videos, trailers and Map Genie maps inside Popped come from YouTube, Steam and Map Genie, and these sites may set their own cookies. Links to other sites, like HowLongToBeat and IGN, open in your browser.

## Your Steam data

Popped only looks up Steam data you ask it to show: your own profile, and the friends and profiles you open. Your key is stored only on your PC and is only sent to Steam.

With Friends turned on (Settings › Friends, on by default), Popped also reads your friends' public game and achievement details to compare you, find co-op achievements you both still need, run challenges and send friend alerts. Turn Friends off to stop this.

## YouTube

Video guides use YouTube API Services, but only once you add your own YouTube API key. By using them you agree to the [YouTube Terms of Service](https://www.youtube.com/t/terms), and the [Google Privacy Policy](https://policies.google.com/privacy) applies.

- **Sent to YouTube:** the search words (a game's name, sometimes with an achievement name) and your key.
- **Kept on your PC for up to 6 hours:** the results (video IDs, titles, channel names, lengths, view counts and dates).
- **Videos:** they play in YouTube's own embedded player, which may set YouTube's cookies.
- **Nothing else:** Popped never signs in to YouTube or reads your YouTube account.

To stop all of this, remove your key in Settings.

## Questions

Open an issue at [github.com/Dorithors/Popped](https://github.com/Dorithors/Popped/issues).

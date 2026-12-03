# Popped

A Windows app for Steam achievement hunters. It ranks the games you own by how easy they are to 100%, and shows console-style popups when an achievement pops while you play.

- **Looks:** pick how the app looks the first time you open it, and switch any time in Settings. Each look is its own complete layout. **Shelf** (inspired by the Steam library) is ready. Couch, Spotlight, Dashboard, Crossbar, Tiles, Channels and Blades are coming.
- **Library:** every game you own that has achievements, with % done, difficulty to 100%, the time left to 100%, and HowLongToBeat Story, +Extras and 100% times. Filter by status, difficulty, time left, genre, playtime, controller support and Steam Deck status.
- **Game pages:** big hero art and logo, achievements sorted easiest first, notes, friends who own the game, and warnings for missable, online and grindy achievements.
- **Store:** browse the Steam store inside Popped: featured games, special offers, top sellers, new and trending, search, and full game pages with screenshots, reviews and requirements. Every page also shows achievement-hunting info: how hard the 100% is, HowLongToBeat times, Steam Deck status, and what's popular with achievement hunters right now (data from Steam Hunters). **Popped never handles payments or passwords:** Buy, Add to wishlist and anything else involving your account opens the game in the Steam app (or your browser if Steam isn't installed).
- **Wishlist:** which wishlisted games are quick to 100% and on sale.
- **Stats:** unlocks per month, an unlock calendar, goals and streaks, completion by genre, your rarest achievements and your perfect games.
- **Friends:** a leaderboard on the games you share, plus a per-game comparison.
- **Achievement popups:** Steam, PS3, PS4, PS5, Xbox 360, Xbox One and Xbox Series styles, each with its own sounds for every tier.

Everything runs on your PC. Your Steam API key and data stay in the `data` folder.

## Start

Popped needs Windows 10 or 11 and Python 3.10 or newer.

1. Install Python from https://www.python.org/downloads/ and tick **"Add python.exe to PATH"**.
2. Double-click **`start.bat`**. The first run sets itself up, which takes about a minute.
3. Pick a look, then enter your Steam profile link and your Steam Web API key (https://steamcommunity.com/dev/apikey).
4. On Steam, set **Profile › Edit Profile › Privacy Settings › Game details** to **Public**.

To try it with fake data first, double-click **`start-demo.bat`**. Demo data goes to `data-demo`, and your real data is untouched.

On the first refresh your games and achievements appear after about a minute, and genres, Steam Deck status and art a few seconds later. HowLongToBeat times fill in over the next few minutes (about 10 for a thousand games), starting with the games you're playing. You can use Popped while it runs. After that, Popped refreshes on its own when it opens and after you close a game, and a refresh takes seconds.

Game art and achievement icons are saved in `data\art` the first time they're needed, and the art for your whole library downloads in the background after a refresh. Covers then show instantly, even offline. Expect a few hundred MB for a big library. You can delete the folder at any time, and it fills up again.

**Coming from easy100?** Popped is the same app with a new name. Your `data` folder, settings and "start popups with Windows" entry carry over by themselves.

## Achievement popups

- In **Steam › Settings › Notifications**, turn off Steam's own achievement notification so you don't get two popups.
- Each look picks a matching popup style. You can choose another one in **Settings › Achievement popups**, and test every tier there.
- **PlayStation styles:** Bronze, Silver or Gold depending on how rare the achievement is. Platinum plays when you finish a game.
- **Xbox and Steam styles:** a normal sound, a rare one (under 10% of players), and a "Game completed" one.
- Popups only appear over games running in **borderless or windowed** mode, not exclusive fullscreen. They never take focus from your game.
- To get popups without opening the app, turn on **Start with Windows** (Settings › Look & window). Popped then starts hidden in the notification area (the tray, next to the clock); click its icon to open it.
- When you close the window, Popped asks once whether to keep running in the tray or quit, and remembers. You can change it in Settings › Look & window.

**How unlocks are detected:** Popped sees which game Steam is running and watches the file Steam updates when you unlock something. It then checks the Steam Web API, so a popup usually appears a second or two after the unlock.

**Changing the sounds:** in **Settings › Achievement popups › Sounds**, every tier of the selected style has **Test**, **Choose file…** and **Reset** buttons.

- **Steam style:** press **Use Steam's own achievement sound** to use the real sound that came with Steam on your PC (`steamui\sounds\deck_ui_achievement_toast.wav`). Nothing is downloaded.
- **PlayStation and Xbox styles:** Sony and Microsoft don't offer their sounds for download, and the Xbox app on Windows keeps its sounds packed inside the app, so there's no official source to fetch them from. Use your own file instead, for example a recording of your own console, for personal use.

The built-in sounds are original chimes, and no console sounds or logos are included. Chosen files are saved here, and you can also put files there by hand:

```
data\sounds\ps5\gold.mp3        ← one style + tier
data\sounds\platinum.wav        ← one tier, every style
```

The tier names are `bronze`, `silver`, `gold` and `platinum` for PlayStation styles, and `normal`, `rare` and `complete` for Xbox and Steam styles.

## Alerts

Popped can send Windows notifications for wishlist sales, a friend perfecting or overtaking you on a game you both own, an evening reminder when your unlock streak is about to end, and updates to games you track. Turn each one on or off in **Settings › Alerts**, and press **Send a test notification** to see how they look. Alerts work while Popped runs, in the window or in the tray.

## Notes

- **Difficulty** is based on the rarest achievement you still need: Easy ≥ 20% of players have it, Moderate 5–20%, Hard 1–5%, Brutal under 1%. You can change these thresholds in Settings.
- **Achievement warnings** (online, skill, missable, grind) are guessed from the achievement descriptions, so they're sometimes wrong.
- **Cover art** comes from Steam. When a game has no tall cover, Popped builds one from its wide header image.
- **Wrong HowLongToBeat match:** create `data\overrides.json` with `{"<steam appid>": {"hltb_id": 12345}}` or `{"<appid>": {"hours": 8}}`.
- **If something breaks:** check `data\error.log`. Running `start.bat --browser` opens the app in your web browser instead of its own window.

## License

Popped is free software under the [GNU General Public License v3.0](LICENSE). You may use, change and share it; versions you share must stay under the same license.

Popped isn't affiliated with or endorsed by Valve, Steam, Sony, Microsoft, HowLongToBeat, Steam Hunters, Map Genie, IGN or SteamGridDB. Their names are used only to say where data comes from or which style a look is inspired by. Popped contains none of their logos, sounds or fonts.

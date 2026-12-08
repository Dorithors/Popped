# Popped

**A Windows app for Steam achievement hunters.** Popped ranks the games you own by how easy they are to 100%, tells you what to hunt next, and shows console-style popups the moment an achievement pops while you play.

![Popped's Home page: a Continue hunting banner with the next easiest achievements, recent games and news](docs/images/home.jpg)

<sub>Screenshots use Popped's built-in demo data. Game art comes from Steam.</sub>

**[Try the web demo](https://dorithors.github.io/Popped/)** in your browser: made-up games, read-only, with every popup style to try. The live Steam store, news and guides are only in the Windows app.

- **Knows what's quick to finish:** Steam's global unlock rates for every game you own, plus your own time to 100% for any game.
- **Looks like a Steam client:** library, game pages, store, profiles and friends, built for achievement hunting.
- **Popups in seven console styles:** Steam, PS3, PS4, PS5, Xbox 360, Xbox One and Xbox Series.
- **Runs on your PC:** your API key and data never leave it, and nothing involving payments or passwords happens inside Popped.

## Contents

- [What it does](#what-it-does)
- [Getting started](#getting-started)
- [Achievement popups](#achievement-popups)
- [Alerts](#alerts)
- [Privacy and safety](#privacy-and-safety)
- [Notes and troubleshooting](#notes-and-troubleshooting)
- [What's next](#whats-next)
- [License](#license)

## What it does

### Home: your hunting hub
**Continue hunting** picks your best next game and shows its three easiest achievements left. Below that are your recent games, your own shelves, a to-do list of pinned achievements, deadlines coming up, news and patch notes for your games, and new PC releases with achievements.

### Library
Every game you own that has achievements (or all of them, if you like), as a grid of tall covers. Hover a cover for its progress, time left and difficulty. Like Steam's library, the list on the left has a dropdown (games with achievements, all games, or one status), an installed-only toggle and a recent-activity toggle, and the grid follows them. Group the grid by status, recent activity, difficulty or your Steam collections, and pick the cover size with the slider. Filter by status, difficulty, time left, playtime, genre, controller support, Steam Deck status, installed games or your Steam collections. **What next?** asks a few quick questions and ranks your unfinished games.

![The Library: a grid of game covers with a status-grouped game list on the left](docs/images/library.jpg)

### Game pages
A Steam-style page for each game:
- **Play bar:** your progress, time to 100% and difficulty.
- **Achievements:** listed easiest first, with progress bars for counters like 44/50, and warnings for missable, online and grindy ones. Hidden achievements stay blurred until you reveal them.
- **Hunt plan:** order your achievements yourself, or let Popped do it (missables first, grind last), then pick a few as a goal for this session.
- **Alongside:** the time to 100% (your own estimate, with a HowLongToBeat link to look it up), a 100% forecast, notes, friends who own the game, your screenshots and play sessions.
- **Help:** Steam guides and forum threads in a built-in reader, plus video guides (add your own free YouTube API key to watch them inside Popped; without one, YouTube's search opens in your browser). Video guides use YouTube API Services: by using them you agree to the [YouTube Terms of Service](https://www.youtube.com/t/terms), and the [Google Privacy Policy](https://policies.google.com/privacy) applies.
- **Achievement sets:** DLC and mode groups from Steam, each of which you can count or skip.

![A game page with hero art, the play bar, achievements easiest first, notes and the time to 100%](docs/images/game.jpg)

### Store
Browse the Steam store inside Popped: featured games, specials, top sellers, search and full game pages with trailers, reviews and requirements. Every page adds what matters for hunting:
- how hard the 100% is;
- the full achievement list, easiest first;
- a HowLongToBeat link for the time to 100%.

Buying and wishlisting open the Steam app.

![The Store: a featured carousel, special offers and top sellers](docs/images/store.jpg)

### Stats, profile and friends
- **Stats:** unlocks per month, an unlock calendar, completion by genre, goals and streaks, and a 100% forecast for your backlog.
- **Profile:** a Steam-style profile with badges, showcases, recent activity, your full achievement history, a Year in review and your play sessions.
- **Friends:** head-to-head comparisons, friend profiles, weekly challenges (most unlocks, rarest unlock) and races to 100%.

![The Stats page: unlocks per month, an unlock calendar, completion by genre and a 100% forecast](docs/images/stats.jpg)

### Achievement popups
When an achievement unlocks, Popped shows a popup in the style you pick, with its own sound for each tier. The popups sit on top of your game without taking focus.

![Popups in all seven styles: Steam, PS3, PS4, PS5, Xbox 360, Xbox One and Xbox Series](docs/images/popups.jpg)

### And also
- **In-game companion:** a second-monitor window or an overlay with your own pin map (any map image, with pins linked to achievements) and a saved link to your favourite online map (a Map Genie map shows right inside the companion through Map Genie's own embed; other map sites open in your browser), your checklist, guides and notes. It opens by itself on your other monitor when you start a game. The hotkey is Ctrl+Shift+Tab.
- **Calendar:** deadlines with reminders, Steam in-game events, and when you'll finish each game at your current pace.
- **Alerts:** Windows notifications for wishlist sales, friends overtaking you, your streak and patch notes for games you track.
- **Share cards:** PNG images of a perfect game, your profile or your year.
- **Discord status:** for example "41/63 (65%) · goal 2/3". You need your own Discord application ID for this.
- **More:** several Steam accounts, a look-up for any public profile, your own app icon, and a custom title bar like Steam's.
- **Looks:** **Shelf** (inspired by the Steam library) is ready. More looks inspired by Big Picture, the PS5, the PS3 and the Xbox consoles are planned, each a complete layout of its own.

## Getting started

Popped needs **Windows 10 or 11** (64-bit). Everything else is included, except Microsoft Edge WebView2, which draws Popped's window: Windows 11 and up-to-date Windows 10 already have it, and if yours doesn't, Setup installs it from Microsoft (that step needs an internet connection).

1. Download **`Popped-Setup-<version>.exe`** from the [latest release](https://github.com/Dorithors/Popped/releases/latest) and run it. No admin rights are needed, and no internet connection unless WebView2 has to be installed.
   Setup isn't code-signed yet, so Windows may say **"Windows protected your PC"**. Click **More info › Run anyway**. Every release is built from this repository, and its SHA-256 checksum is shown on the release page.
2. Pick a look, choose how updates should work, then enter your Steam profile link and your [Steam Web API key](https://steamcommunity.com/dev/apikey).
3. On Steam, set **Profile › Edit Profile › Privacy Settings › Game details** to **Public**.

Popped installs in `%LOCALAPPDATA%\Programs\Popped` and keeps your data in `%APPDATA%\Popped`, so updating or uninstalling never touches it (the uninstaller asks before deleting it).

**Updates:** Popped checks GitHub when it starts and once a day. Choose **Automatic** (downloads in the background and installs when you quit) or **Ask me first** (shows what's new and installs when you press Update now). You can change this in **Settings › Updates**, or check by hand from **Help › Check for updates…**. Each update is checked against GitHub's checksum before it runs. Want new features early? Set **Release channel** to **Beta** to also get preview versions; they can have bugs, and Popped saves a restore point before every update.

**Try it first:** run `Popped.exe --demo` (or `python popped.py --demo` from source) to explore with fake data. No account or key is needed.

### Run from source

For developers, with Python 3.10 or newer:

```powershell
python -m venv .venv
.venv\Scripts\pip install -r requirements.txt
.venv\Scripts\python popped.py          # add --demo for fake data, --browser for a browser tab
```

A copy run from source keeps its data in `data\` next to `popped.py` and doesn't update itself.

**First refresh:**
- Your games and achievements appear after about a minute.
- Genres, Steam Deck status and art follow a few seconds later.
- You can use Popped while this runs.

After that, Popped refreshes by itself when it opens and after you close a game, and a refresh takes seconds.

Game art is saved in `data\art` as it's needed, and the rest of your library's art downloads in the background, so covers show instantly, even offline. Expect a few hundred MB for a big library. You can delete the folder at any time; it fills up again.

## Achievement popups

- In **Steam › Settings › Notifications**, turn off Steam's own achievement notification so you don't get two popups.
- Each look picks a matching popup style. You can choose another one in **Settings › Achievement popups**, and test every tier there.
- **PlayStation styles:** Bronze, Silver or Gold depending on how rare the achievement is, and Platinum when you finish a game.
- **Xbox and Steam styles:** a normal popup, a rare one (under 10% of players), and "Game completed".
- Popups appear over games running in **borderless or windowed** mode, not exclusive fullscreen.
- To get popups without opening the app, turn on **Start with Windows** (Settings › Look & window). Popped then starts hidden in the tray, next to the clock.

**How unlocks are detected:** Popped sees which game Steam is running and watches the file Steam updates when you unlock something. It then checks the Steam Web API, so a popup usually appears a second or two after the unlock.

**Changing the sounds:** in **Settings › Achievement popups › Sounds**, every tier has **Test**, **Choose file…** and **Reset**.

- **Steam style:** press **Use Steam's own achievement sound** to use the sound that came with Steam on your PC. Nothing is downloaded.
- **PlayStation and Xbox styles:** Sony and Microsoft don't offer their sounds for download, so use your own file, for example a recording of your own console.

The built-in sounds are original chimes. You can also put files in place by hand:

```
data\sounds\ps5\gold.mp3        ← one style + tier
data\sounds\platinum.wav        ← one tier, every style
```

The tier names are `bronze`, `silver`, `gold` and `platinum` for PlayStation styles, and `normal`, `rare` and `complete` for Xbox and Steam styles.

## Alerts

Popped can send Windows notifications for:
- wishlist sales;
- a friend perfecting or overtaking you on a game you both own;
- an evening reminder when your unlock streak is about to end;
- updates to games you track;
- deadlines and in-game events;
- weekly challenge results.

Turn each one on or off in **Settings › Alerts**, and press **Send a test notification** to see how they look. Alerts work while Popped runs, in the window or in the tray.

## Privacy and safety

- **Your data stays on your PC** ([privacy details](PRIVACY.md)). Everything Popped stores lives in `%APPDATA%\Popped` (or `data\` next to `popped.py` when run from source). Your Steam Web API key is only sent to Steam, and backups never include it.
- **No payments, passwords or account changes inside Popped.** Buy, wishlist, install and uninstall hand off to the Steam app (or your browser).
- **Steam's local files are only read**, never changed: installed games, collections, screenshots and achievement progress.
- **Other sites' terms are respected.** Popped only uses services whose terms allow it. HowLongToBeat, Map Genie and IGN are links that open in your browser, and video search uses your own YouTube API key.

## Notes and troubleshooting

- **Difficulty** is based on the rarest achievement you still need:
  - Easy: 20% of players or more have it
  - Moderate: 5–20%
  - Hard: 1–5%
  - Brutal: under 1%

  You can change these thresholds in Settings.
- **Achievement warnings** (online, missable, grind and so on) are guessed from the descriptions, so they're sometimes wrong.
- **No time to 100%:** enter your own on the game page (**Time to 100%** › **Use my time**). HowLongToBeat is linked there if you want to look it up.
- **If something breaks:** use **Help › Report a problem**. It saves one text file with your Popped and Windows versions, screens, settings and recent errors (no API keys, Steam ID or names), shows you everything in it first, and can open GitHub's bug form for you to attach it to. Nothing is sent by itself. Running `Popped.exe --browser` opens Popped in your web browser instead of its own window.

## What's next

![Popped's roadmap: 0.1 and 0.2 are out, 0.3 to 0.9 add languages, customisation, stream tools, backlog tools, rewards, RetroAchievements and winget, 1.0 completes Shelf, then seven more looks](docs/images/roadmap.png)

The full plan is in the [roadmap](ROADMAP.md).

## License

Popped is free software under the [GNU General Public License v3.0](LICENSE). You may use, change and share it, and versions you share must stay under the same license.

Popped isn't affiliated with or endorsed by Valve, Steam, Sony, Microsoft, Google, YouTube, HowLongToBeat, Map Genie, IGN or SteamGridDB. Their names are used only to say where data comes from or which style something is inspired by. Popped contains none of their logos, sounds or fonts. Game art in the screenshots belongs to its owners.

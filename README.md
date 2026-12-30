# Popped

**An alternative Steam client for achievement hunting.** Popped ranks your games by how easy they are to 100%, helps you pick what to hunt next and shows console style popups the moment an achievement pops.

![Popped's Home page: a Continue hunting banner with the next easiest achievements, recent games and news](docs/images/home.jpg)

<sub>Screenshots use Popped's built-in demo data. Game art comes from Steam.</sub>

**[Try the web demo](https://dorithors.github.io/Popped/)** in your browser! It has some preset games and every popup style to try. The live Steam store, news and guides are only in the Windows app.

- **Knows what's quick to finish:** Steam's global unlock rates for every game you own, plus the time to 100% from Steam Hunters (or your own).
- **Looks like a Steam client:** library, game pages, store, profiles, friends and downloads, built for achievement hunting.
- **Two looks:** Shelf for your desk, and Couch for your TV and a controller.
- **Popups in seven styles:** Steam, PS3, PS4, PS5, Xbox 360, Xbox One and Xbox Series.
- **Runs on your PC:** your API key and data never leave it. Popped never handles payments or passwords.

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
Every game you own with achievements, or all of them, as a grid of covers. Hover a cover for its progress, time left and difficulty. Like in Steam, the list on the left can show one status, installed games only or your recent activity. Group the grid by status, recent activity, difficulty or your Steam collections, and filter by status, difficulty, time left, playtime, genre, controller support, Steam Deck status, collection or whether the 100% is still possible. Right-click a game to play it, open its folder or see its properties. **What next?** asks a few questions and picks a game for you.

### Your backlog
- **Statuses:** mark games Playing, Next, On hold or Dropped, and put each list in your order. The **Backlog** page shows all four, and you drag games between them.
- **Your own tags and scores:** tag games with your own words and colours, and give them a score out of 10. Filter, sort and group by them, or make a Home shelf of a tag.
- **Backlog roulette:** can't choose? Spin for a game, with rolling covers or a wheel, from the lists and difficulty you pick.
- **Recommended for you:** games you own to play next and games to buy next, based on what you played lately and what you liked, with an "easy 100% first" switch.
- **Goals:** unlocks, perfect games, rare unlocks, hours played or clearing your backlog, per week, month or year. Home shows how you're doing, and Stats keeps how earlier periods went.

![The Library: a grid of game covers with a status-grouped game list on the left and one cover showing its progress, time left and difficulty](docs/images/library.jpg)

### Game pages
A Steam-style page for each game:
- **Play bar:** your progress, time to 100% and difficulty.
- **Achievements:** easiest first, with progress bars like 44/50 and warnings for missable, online and grindy ones. Achievements that can't be unlocked any more are marked and don't count for the difficulty. Hidden achievements stay blurred until you reveal them.
- **Your last session:** how long you played, what you unlocked and how far it got you.
- **Hunt plan:** put your achievements in your own order, or let Popped do it, then pick a few as your goal for this session. Share a plan as a file, with your notes and goal if you like. Opening someone's plan shows it next to yours first, and you can always go back to your own.
- **Your guide:** write your own guide for a game, with steps to tick off, your screenshots, pictures and achievement links. A section about an achievement also shows in that achievement's panel. Read it in the companion while you play, or share it as a file.
- **Video moments:** while a guide video plays, mark the moment that shows your achievement. It plays from that second next time.
- **Trading cards:** the game's card set, the cards you have and their market prices.
- **On the side:** the time to 100% (Steam Hunters' median, or your own, with a HowLongToBeat link), a 100% forecast, notes, friends who own the game, your screenshots and play sessions.
- **Guides:** Steam guides and threads in a built-in reader, plus video guides. Add your own free YouTube API key to watch them inside Popped. Video guides use YouTube API Services: by using them you agree to the [YouTube Terms of Service](https://www.youtube.com/t/terms), and the [Google Privacy Policy](https://policies.google.com/privacy) applies.
- **Achievement sets:** Steam's DLC and mode groups. You can count or skip each one.

![A game page with hero art, the play bar, achievements easiest first, notes and the time to 100%](docs/images/game.jpg)

### Store
Browse the Steam store inside Popped: featured games, special offers, top sellers, new and upcoming games, categories and the 100 most played games. Every list has filters and sorting, and you can show only games with achievements, or filter on difficulty, time to 100%, number of achievements and no online achievements.
- **Recommended for you:** popular games in the genres you play most, plus a discovery queue.
- **Popular with achievement hunters:** the most hunted games, and the easiest and fastest to 100%.
- **Game pages:** trailers, reviews and requirements, plus how hard the 100% is, how long it takes, the full achievement list and a ⚠ if some achievements can't be unlocked any more.

Buying and wishlisting open the Steam app.

![The Store: a featured carousel and games recommended for you](docs/images/store.jpg)

### Your Popped profile
Every achievement you ever unlocked gives XP, and rarer ones give more. Your profile shows it all on a hunter's card with your level, title and favourite game's art, and you choose what's on it.
- **Badges:** more than 60 in bronze, silver and gold, for hunting feats, genres and habits. A few are secret.
- **Challenges:** take daily and weekly challenges you like. They give XP and unlock new looks for your card.
- **Timeline:** your hunting history in chapters, with your 100%s, rare unlocks, streaks and your own notes.
- **Records:** your fastest and longest 100%s, best days and rarest unlocks, each with a top 10.
- **Stats:** unlocks per month, an unlock calendar, completion by genre, goals and streaks, and a 100% forecast for your backlog.

![The Popped profile: a hunter's card with level, title and game art, with shelves and milestones below](docs/images/profile.jpg)

### Steam profile and friends
- **Steam profile:** a Steam-style profile with badges (and how close you are to the next one), showcases, recent activity, your full achievement history, a Year in review and your play sessions.
- **Friends:** head-to-head comparisons, friend profiles, weekly challenges (most unlocks, rarest unlock) and races to 100%.
- **Co-op finder:** co-op and multiplayer achievements your friends still need too, per game or per friend, and who's online.

![The Stats tab: unlocks per month, an unlock calendar, completion by genre and a 100% forecast](docs/images/stats.jpg)

### In-game companion
Your map, checklist, guides, notes and counters while you play. With one monitor it's an overlay over your game, with windows you can move and resize. With two it's a window on your other monitor. Open it with Ctrl+Shift+Tab, or with the home button on your controller.

![The companion as an overlay: the game goes dark, with the overview, checklist and notes in windows and a bar at the bottom](docs/images/companion.jpg)

### Retro games
Connect your RetroAchievements account and your old games get their own tab, with your progress in hardcore (gold) and softcore (blue).

![A retro game's page with its box art, a bar in gold and blue, and its achievements](docs/images/retro.jpg)

### Couch: made for your TV
A second look for Popped, inspired by Steam's Big Picture. The game you're on fills the whole screen, and everything is big enough to read from the couch.
- **Every page is in it:** Home, Library, Store, friends, your profiles, Backlog, Calendar, Settings and the rest.
- **The same buttons as Steam:** A chooses, B goes back, X plays and ☰ opens the options of a game. The home button opens the menu, or the companion while you play. Mouse and keyboard work too.
- **Quick panel:** notifications, friends who are online, your session and quick settings, from any page.
- **Launch screen:** start a game and its art fills the screen, with your controller and its layout.
- **Your colours:** your accent colour, mix, background and font work here too.

Use it all the time, or only in full screen: **Settings › Look & window › Look in full screen**. Then F11 and Steam's Big Picture open Couch, and your normal window stays Shelf.

![Couch's Home page: the selected game's art fills the screen, with your recent games below](docs/images/couch.jpg)

![Four more pages in Couch: the Library, a game page, the Store and Friends](docs/images/couch-pages.jpg)

### Achievement popups
When you unlock an achievement, Popped shows a popup in the style you picked, with a sound for each tier. Popups show on top of your game without taking focus. Want your own? Make one in the **popup designer**: click a part to change it, and share it as a file.

![Popups in all seven styles: Steam, PS3, PS4, PS5, Xbox 360, Xbox One and Xbox Series](docs/images/popups.jpg)

### Make it yours
- **Themes:** nine of them, like Glass, Old web, Desktop 95, Handheld, RPG menu, Terminal and Arcade. Or use the normal look in dark, light or the same as Windows.
- **Style:** pick an accent colour or mix up to five colours, set your own background, font and spacing, or add your own CSS. Save it as a theme file to share it. It's all in **Settings › Style**.
- **Home and tabs:** right-click a tab to rename, hide or move tabs, or to add new ones like Calendar. **Customize** at the bottom of Home lets you drag its parts into your own order.
- **Game list and achievements:** choose the groups, sorting and what each row shows with the pencil button.
- **Saved views:** save a Library filter with its sorting under a name, and put it on Home or in the game list.

![Six of Popped's themes: Glass, Old web, Desktop 95, RPG menu, Terminal and Arcade](docs/images/themes.jpg)

![A game page in the light theme](docs/images/light.jpg)

### And also
- **Your own companion:** pick a window, the overlay or a panel at the side of your game. Make your own pin map or save a link to your favourite map (Map Genie maps show inside the companion). It can open by itself when you start a game, if you turn that on, and it closes with the game. Put the window where you like, it opens there next time. Choose which tabs it has and in what order, and the side, size and opacity of the side panel. You can change its hotkey and controller buttons too. Its **Counters** tab has tap counters, stopwatches, countdowns and speedrun timers with splits, comparisons and your best segments, with keys that work in your game. Import your splits from LiveSplit (.lss), and add the timer to OBS like the popups.
- **Text size:** make everything bigger or smaller, from 90% to 150%, in **Settings › Style** or with Ctrl + and Ctrl −.
- **Downloads:** a bar at the bottom shows what Steam is downloading. Click it for the queue and recently updated games.
- **Recent games:** start them from Popped's tray icon or by right-clicking it on the taskbar.
- **Low-resource mode:** while a game runs, Popped waits with its downloads and uses less memory when its window is hidden. It catches up when you stop playing.
- **Export:** save your library, achievement history, notes and play sessions as CSV (for Excel or Google Sheets) or JSON, in **Settings › Backup & export**. Library and your achievement history have their own export button, which follows your filters.
- **Full screen:** press F11, or use the Popped menu. The text gets bigger there, so you can read it from the couch, with its own size in **Settings › Style**. It can use another look there, like Couch. Start Popped from Steam's Big Picture and it opens full screen by itself (you can turn that off).
- **Keyboard shortcuts:** press ? to see them all, and set your own in **Settings › Keyboard shortcuts**. Two of them also work while you're in a game: the companion, and show or hide Popped.
- **Retro games:** add your RetroAchievements name and web API key (**Settings › RetroAchievements**) and your old games get their own Retro tab, with your progress in hardcore and softcore. Give them a status in your backlog, see them on Home and, if you want, in your timeline. Popped can also show its popups when you unlock something in an emulator. They don't count for your XP, goals and statistics.
- **Controllers:** use every page, menu and dialog with an Xbox, PlayStation or Switch Pro controller, with a keyboard on screen for typing. Any other type works through Steam Input: add Popped to Steam and start it there (**Settings › Controller**). The home button (Xbox or PS) opens the companion during a game, or pick your own buttons for it.
- **Calendar:** deadlines with reminders, Steam in-game events, Steam's sales and fests (with a bell for the ones you want a reminder for), and when you'll finish each game at your current pace.
- **Your own art:** pick your own cover, background, logo, icon or wide picture for any game, from a file or from SteamGridDB. Right-click a game › Properties › Artwork.
- **Notification rules:** choose per alert if you get a Windows notification or only see it in Popped, and which games and friends count. Set quiet hours, or let alerts wait while you play.
- **Menu sounds:** sounds for clicks, pages, panels, switches and notifications. Use Popped's, Steam's from your Steam install, or your own files. They're off until you switch them on.
- **Your own rarity tiers:** choose the names, limits and colours, like "Legendary" for under 1%. They can show in popups too.
- **Your own rules per game:** give a game another name, its own difficulty, or its own popup style and sounds. It's all in Properties.
- **Quiet mode:** one switch, and only achievement popups show up by themselves. It's in **Settings › Alerts** and in the tray menu.
- **Alerts:** Windows notifications for wishlist sales, friends, your streak, patch notes and new achievements in games you finished.
- **Almost there:** Home shows the games where you only need a few more achievements.
- **100% celebration:** finish a game and Popped celebrates it once you stop playing, with your numbers and your rarest achievement. The game's page turns gold, and you can play the celebration again there.
- **Presets:** save your whole setup (style, popups and layout), switch between setups, or share one as a file. It's in **Settings › Presets**.
- **Share cards:** PNG images of a game, your profile or your year. Pick a design (a PC game case, a trading card or one of the themes), the shape, the colour and what's on it.

  ![Three share cards: a PC game case, a trading card and the RPG menu theme](docs/images/cards.jpg)
- **Discord status:** like "41/63 (65%) · goal 2/3". Or write your own lines with `{game}`, `{left}` and more. You need your own Discord application ID for this.
- **More:** multiple Steam accounts, look up any public profile and use your own app icon.
- **Looks:** **Shelf**, inspired by the Steam library, and **Couch**, inspired by Big Picture, are ready. More looks inspired by the PS5, the PS3 and the Xbox consoles are planned.

## Getting started

Popped needs **Windows 10 or 11** (64-bit). Everything else is included, except Microsoft Edge WebView2. Windows 11 and up to date Windows 10 already have it. If yours doesn't, Setup installs it from Microsoft.

1. Download **`Popped-Setup-<version>.exe`** from the [latest release](https://github.com/Dorithors/Popped/releases/latest) and run it. No admin rights needed.
   Setup isn't code signed, so Windows may say **"Windows protected your PC"**. Click **More info › Run anyway**. Every release is built from this repository, and its SHA-256 checksum is on the release page.
2. Pick a look, choose how you want to update, check that Popped found the right Steam account (or fill in your profile link), then paste your [Steam Web API key](https://steamcommunity.com/dev/apikey).
3. On Steam, set **Profile › Edit Profile › Privacy Settings › Game details** to **Public**.
4. When your games are in, a short tour shows you around. You can take it again in **Settings › Look & window** or **Help › Take the tour**.

Popped installs in `%LOCALAPPDATA%\Programs\Popped` and keeps your data in `%APPDATA%\Popped`, so updating never touches it. The uninstaller asks before deleting it.

**Updates:** Popped checks for updates when it starts and once a day. When there is one, a green **Update** button shows up at the top right. Choose **Automatic** (installs when you quit) or **Ask me first** (shows what's new first). Skipped a few versions? You see the changes of all of them, also later in **Help › What's new**. You can change this in **Settings › Updates**. Want new features early? Set **Release channel** to **Beta**. Beta versions can have bugs, but Popped saves a restore point before every update.

**New PC?** Save a backup in **Settings › Backup & export** and double-click the `.popped` file on your other PC, or choose **Restore a backup** on the connect page. Your settings, notes, plans, sounds, library and accounts all come along. Only your API keys don't, so you add those again. You can also let Popped back up every week to a folder you pick.

**Try it first:** run `Popped.exe --demo` to try it with preset games. No account or key needed.

### Run from source

For developers, with Python 3.10 or newer:

```powershell
python -m venv .venv
.venv\Scripts\pip install -r requirements.txt
.venv\Scripts\python popped.py          # add --demo for preset games, --browser for a browser tab
```

A copy run from source keeps its data in `data\` next to `popped.py` and doesn't update itself.

**First refresh:** your games and achievements show up after about a minute, and you can already use Popped while it loads. After that, Popped refreshes by itself when it opens, after you close a game and every few hours while it stays open. No internet? It tries again once you're back online.

Game art is saved in the `art` folder, so covers show instantly, even offline. This can be a few hundred MB for a big library. You can delete the folder anytime, it fills up again.

## Achievement popups

- Turn off Steam's own achievement notification in **Steam › Settings › Notifications**, so you don't get two popups.
- Each look has its own popup style. You can pick another one in **Settings › Achievement popups** and test them there.
- **PlayStation styles:** Bronze, Silver or Gold depending on how rare the achievement is, and Platinum when you 100% a game.
- **Xbox and Steam styles:** a normal popup, a rare one (under 10% of players), and "Game completed".
- Popups appear over games running in **borderless or windowed** mode, not exclusive fullscreen.
- To get popups without opening Popped, turn on **Start with Windows** in Settings › Look & window. Popped then starts hidden in the tray.
- Unlocked something while Popped was closed? A small message shows what you got the next time it opens.

**On your stream:** turn on **Popups in OBS** in **Settings › Achievement popups**, then add a **Browser** source in OBS with the address you see there. It's see-through and only shows your achievement popups. They can have their own position, size and sound on stream. The page only works on your own PC.

**How unlocks are found:** Popped sees which game Steam is running and watches the file Steam writes the moment you unlock something, so the popup shows right away. The Steam Web API is the backup.

**Changing the sounds:** in **Settings › Achievement popups › Sounds**, every tier has **Test**, **Choose file…** and **Reset**.

- **Steam style:** press **Use Steam's own achievement sound** to use the sound from your Steam install.
- **PlayStation and Xbox styles:** Sony and Microsoft don't offer their sounds, so use your own file.

You can also put the files in `%APPDATA%\Popped\sounds` yourself:

```
sounds\ps5\gold.mp3        ← one style + tier
sounds\platinum.wav        ← one tier, every style
```

The tier names are `bronze`, `silver`, `gold` and `platinum` for PlayStation styles, and `normal`, `rare` and `complete` for Xbox and Steam styles.

## Alerts

Popped can send Windows notifications for:
- wishlist sales;
- a friend perfecting or overtaking you on a game you both own;
- an achievement you still need that can't be unlocked any more;
- an evening reminder when your unlock streak is about to end;
- new achievements in a game you finished;
- updates to games you track;
- deadlines and in-game events;
- weekly challenge results.

Only deadline reminders and updates to tracked games are on when you start with Popped. Turn each one on or off in **Settings › Alerts**. Alerts work while Popped runs, also in the tray.

## Privacy and safety

- **Your data stays on your PC** ([privacy details](PRIVACY.md)). Everything is stored in `%APPDATA%\Popped`. Your Steam Web API key is only sent to Steam, and backups never include it.
- **No payments, passwords or account changes inside Popped.** Buying, wishlisting, installing and uninstalling open in Steam.
- **Steam's local files are only read**, never changed: installed games, collections, screenshots, controller layouts and achievement progress.
- **Other sites are credited and linked.** Times to 100% and other hunter numbers come from [Steam Hunters](https://steamhunters.com). You can turn that off in **Settings › Refresh & art**.

## Notes and troubleshooting

- **Difficulty** looks at how many players unlocked the achievements you still need. It only counts players who started the game and leaves out the rarest 5%, so one crazy achievement doesn't make the whole game Brutal. You'll see "+1 ultra rare" next to it instead.
  - Easy: 10% of those players or more
  - Moderate: 3–10%
  - Hard: 1–3%
  - Brutal: under 1%

  You can change these thresholds in **Settings › Difficulty & time**.
- **Maxed out** means you have everything that can still be unlocked, but the 100% isn't possible any more.
- **Achievement warnings** like online, missable and grind are guessed based on the description, so they can be wrong.
- **No time to 100%:** Steam Hunters may not have a median for that game yet. Enter your own on the game page (**Time to 100%** › **Use my time**). HowLongToBeat is linked there if you want to look it up.
- **Found a bug?** Use **Help › Report a problem**. It saves a text file with your versions, settings and recent errors (no API keys, Steam ID or names) that you can add to a GitHub issue. Nothing is sent by itself.
- **Window stays blank?** Run `Popped.exe --browser` to open Popped in your web browser instead.

## What's next

![Popped's roadmap: 2.0 is out with Couch, the second look. Six more looks come next](docs/images/roadmap.png)

The full plan is in the [roadmap](ROADMAP.md).

## License

Popped is free software under the [GNU General Public License v3.0](LICENSE). You can use, change and share it, as long as what you share stays under the same license.

Popped isn't affiliated with or endorsed by Valve, Steam, Sony, Microsoft, Google, YouTube, HowLongToBeat, Steam Hunters, Map Genie, IGN, SteamGridDB or RetroAchievements. Their names are used only to say where data comes from or which style something is inspired by. Popped contains none of their logos, sounds or fonts. Game art in the screenshots belongs to its owners.

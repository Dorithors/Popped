# Popped roadmap

What i have planned, in order. There are no dates, each version comes out when it's ready.

![Popped's roadmap at a glance](docs/images/roadmap.png)

**2.0 is out: Couch, the second look, is here!** Each new look gets its own release. Next up is Spotlight.

## 0.1: first release ✓

- Shelf, the first look (inspired by the Steam library): Home, Store, Library, Wishlist, Stats, Friends, profiles, game pages, Settings.
- Achievement popups in Steam, PlayStation and Xbox styles, with rarity tiers and your own sounds.
- Hunt tools: hunt plans, session goals, "What should I hunt next?", missable warnings, online achievements and achievement sets you can count or skip.
- In-game companion, calendar with deadlines and 100% forecasts, alerts, share cards, Discord status, friend challenges, several accounts.
- Windows installer with everything included, and automatic or manual updates from GitHub Releases.
- Safe updates: a restore point of your data before every update, and a way to go back to the previous version.

## Toward 1.0: finishing Shelf ✓

### 0.2: Polish and reporting problems ✓
- [x] **Report a problem:** collects `error.log` and system details into one file to attach to a GitHub issue. Nothing is sent by itself.
- [x] **Beta channel:** a Settings option to get preview releases early.
- [x] **Tour:** a short walk through Popped that points at each part of the window. You can take it again in Settings.
- [x] Fixes and polish across Shelf.

### 0.3: Comfort and your data ✓
- [x] **Text size:** make the whole interface bigger or smaller.
- [x] **Light theme for Shelf:** next to the dark one. Other looks keep their own style.
- [x] **Keyboard shortcut editor:** change every shortcut yourself.
- [x] **Low resource mode:** use less memory and CPU while a game runs.
- [x] **Easier backup and restore:** move everything to another PC in a few clicks. API keys are never included.
- [x] **Export:** your library, progress and achievement history as CSV or JSON.

### 0.4: Make it yours ✓
How Shelf looks:
- [x] **Accent colour:** pick the highlight colour for buttons, progress and links.
- [x] **Backgrounds:** your own image or a game's hero art behind Home or the whole app, with blur and dim sliders.
- [x] **Fonts:** choose the interface font from the fonts on your PC.
- [x] **Density:** compact or roomy spacing, and the size of covers and rows.
- [x] **Custom CSS:** an advanced box to restyle anything.
- [x] **Themes:** export colours, fonts, backgrounds and CSS as a theme file others can import.

Layout:
- [x] **Home panels:** turn panels on or off and drag them into your own order.
- [x] **Tabs:** hide, rename or reorder the top tabs.
- [x] **Sidebar:** choose the game list's groups, their order and what each row shows.
- [x] **Any start page:** start on any page you like, not just Home or the last page.
- [x] **Saved library views:** save a filter and sort as a named view, and pin it to the sidebar or Home.
- [x] **Achievement list:** choose what each row shows, and the default sort and grouping.

Per game:
- [x] **Custom art:** your own cover, hero, logo or icon for any game, from a file or picked from SteamGridDB.
- [x] **Rename games:** your own display name, for example without "™" or edition text.
- [x] **Popup style per game:** a different popup style or sound for one game.
- [x] **Difficulty per game:** override the difficulty and time estimate Popped shows.

Everything else:
- [x] **Rarity tiers:** your own thresholds and names (for example "Legendary" for under 1%).
- [x] **Menu and UI sounds:** your own sounds for clicks, navigation and alerts.
- [x] **Notification rules:** per alert type: quiet hours, which games or friends, and Windows notification or only in the app.
- [x] **Companion layout:** which tabs and in what order, its size, opacity and side of the screen.
- [x] **Discord status text:** your own lines with placeholders such as `{game}` and `{unlocked}/{total}`.
- [x] **Share card designs:** layouts, colours and which stats appear.
- [x] **Presets:** save a whole setup (look, popups, layout) as a preset, switch between presets, or share one.
- [x] **Stream overlay:** a page to add to OBS as a browser source, with only your achievement popups (0.4.1).

### 0.5: While you play ✓
- [x] **Popup designer:** make your own popup style, with its colours, layout, font and sound.
- [x] **Share popup styles:** export a design with its sounds, so others can import it.
- [x] **Session summary:** on a game's page, your last session with time played, what you unlocked and how far it got you.
- [x] **Companion timers and counters:** tap counters, stopwatches, countdowns and run timers with splits, for runs, collectibles and grinds.

### 0.6: Your backlog and hunts ✓
- [x] **Statuses and priority:** mark games Playing, Next, On hold or Dropped, and put them in order.
- [x] **Your own tags and ratings:** tag games yourself (for example "co-op with a friend" or "comfort game") and rate them.
- [x] **Backlog roulette:** spin for a random game from your backlog, with filters.
- [x] **Recommendations:** games to play or buy next, based on what you've played recently and in the past, and how easy they are to 100%.
- [x] **Playtime goals:** goals like "finish 3 games this month", with progress on Home.
- [x] **Trading cards and badges:** which games have cards, the cards you own and their prices, and how far each badge is from crafting.
- [x] **Your own guides:** step-by-step guides with screenshots per achievement, kept with your notes.
- [x] **Video timestamps:** jump to the moment in a YouTube guide that covers your achievement.
- [x] **Share hunt plans:** export a game's hunt plan or route, so others can import it.
- [x] **Speedrun timers:** splits with comparisons and best segments in the companion, LiveSplit import, and the timer in OBS.

### 0.7: Rewards, stats and friends ✓
- [x] **Popped XP and levels:** earn XP for unlocks (rarer is worth more) and level up, shown on your profile.
- [x] **Popped badges:** milestones like "first ultra rare", "10 perfect games" or "30-day streak".
- [x] **Daily and weekly challenges:** small personal challenges, such as "unlock 3 achievements in a game you haven't touched in a year".
- [x] **Hunting timeline:** your first unlock, perfect games and rarest moments in one timeline.
- [x] **Time-to-100% records:** your fastest and longest 100%s, your best days and your rarest unlocks, each with a top 10.
- [x] **Hunter card:** your Popped profile as a card, with your level, title and favourite art.
- [x] **Co-op finder:** friends who still need the same multiplayer or co-op achievements as you.

## 1.0: Shelf feature-complete ✓

The last part before the other looks, in one release.
- [x] **Controller support:** every page, menu and dialog works with an Xbox, PlayStation or Switch Pro controller, and with any other type through Steam Input. The home button opens the companion during a game, or pick your own buttons.
- [x] **Companion overlay:** like Steam's, with your overview, map, checklist, guides, notes and counters in windows over your game, also easy to use with a controller.
- [x] **Full screen:** with F11 or from Big Picture, with bigger text for the couch.
- [x] **Achievement filters in the store:** browse by difficulty, time to 100%, number of achievements, "no online achievements" and more.
- [x] **Steam sale calendar:** Steam's sales, Next Fest and themed fests in the calendar, with a reminder for the ones you pick.

RetroAchievements:
- [x] A Retro tab with your games from RetroAchievements: box art, consoles, and your progress in hardcore and softcore.
- [x] They work in your backlog and on Home and, if you want, in your timeline and history.
- [x] Popped's popups when you unlock something in an emulator (off until you turn it on).

Right after 1.0: a winget package (`winget install Popped`).

## After 1.0: the other looks

Every look has its own layout with every feature, not just new colours. Each look also has its own popup style.
- **Controllers:** they work in every look, like in Shelf.

| Version | Look | Inspired by | Popup style |
|---|---|---|---|
| 2.0 ✓ | **Couch** | Steam Big Picture / Steam Deck | Steam |
| 3.0 | **Spotlight** | PS5 home screen | PS5 |
| 4.0 | **Dashboard** | Xbox Series home screen | Xbox Series |
| 5.0 | **Crossbar** | PS3 XMB (wave colour changes with the month and time of day) | PS3 |
| 6.0 | **Tiles** | Xbox One (2015): Guide column and recent tiles | Xbox One |
| 7.0 | **Channels** | Xbox 360 NXE (2008): vertical channels, tilted tiles | Xbox 360 |
| 8.0 | **Blades** | Xbox 360 Blades (2005): coloured horizontal blades | Xbox 360 |

### 2.0: Couch ✓
- [x] **Every page in Big Picture's style:** big art, big tiles, a side menu and a quick panel, made for a TV and a controller.
- [x] **A look for full screen:** keep Shelf in your window and use Couch in full screen.
- [x] **Launch screen:** the game's art, your controller and its layout while a game starts.
- [x] **Your colours:** accent colour, mix, background and font.
- [x] **Menu sounds from Steam:** from your own Steam install, off until you turn them on.

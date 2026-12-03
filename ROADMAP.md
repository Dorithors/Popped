# Popped roadmap

What's planned, in order. There are no dates: each version ships when it's ready.

**1.0 is when Shelf is feature-complete**: the first look is finished, reviewed and proven on real games and real PCs. After 1.0, each new look is its own release.

## 0.1: first release ✓

- Shelf, the first look (inspired by the Steam library): Home, Store, Library, Wishlist, Stats, Friends, profiles, game pages, Settings.
- Achievement popups in Steam, PlayStation and Xbox styles, with rarity tiers and your own sounds.
- Hunt tools: hunt plans, session goals, "What should I hunt next?", unobtainable and missable warnings, online achievements and achievement sets you can count or skip.
- In-game companion, calendar with deadlines and 100% forecasts, alerts, share cards, Discord status, friend challenges, several accounts.
- Windows installer with everything included, and automatic or manual updates from GitHub Releases.

## Toward 1.0: finishing Shelf

First prove what's there on real games and PCs, then build the new features on top, then share it publicly.

### 0.2: Proven and reviewed
Parts that work in demo mode but haven't been tested for real yet:
- [ ] Popups from a real game: Popped notices the unlock through Steam's files and shows the popup.
- [ ] Custom popup sounds playing in the overlay.
- [ ] Popups and the companion placed correctly on several monitors and at high DPI scaling.
- [ ] Start with Windows (Popped starting hidden in the tray).
- [ ] File pickers: custom sounds, app icon, map images.
- [ ] Changing the app icon while Popped is open (window, tray, shortcuts).
- [ ] Pinning Popped to the taskbar.
- [ ] Resizing the window from its top edge.
- [ ] Discord status with a real Discord application.
- [ ] Installing on a PC without WebView2, and the uninstaller's "delete your data?" question.
- [ ] A real update from one release to the next through the updater.

Safe updates:
- [x] A restore point of your data before every update, kept in Settings › Updates.
- [x] A data format version, so old data is converted and data from a newer version is noticed.
- [x] Go back to the previous version (with its data, if the format changed).

Tools that help with testing:
- [ ] **Report a problem:** collects `error.log` and system details into one file to attach to a GitHub issue. Nothing is sent by itself.
- [ ] **Beta channel:** a Settings option to get preview releases early.

Then your review:
- [ ] Your full review of Shelf, page by page, and everything it turns up.
- [ ] A last bug sweep: every page at the smallest window size, the console, and the Python checks.

### 0.3: Comfort, languages and your data
- [ ] **Text size:** make the whole interface bigger or smaller.
- [ ] **Light theme for Shelf:** next to the dark one. Other looks keep their own style.
- [ ] **Translations:** Dutch, German, French, Spanish and Portuguese (Brazil).
- [ ] **Community translations:** anyone can add a language through one file and a pull request.
- [ ] **Setup tour:** a short guided tour after the first launch.
- [ ] **Keyboard shortcut editor:** change every shortcut yourself.
- [ ] **Low-resource mode:** use less memory and CPU while a game runs (art downloads and refreshes wait).
- [ ] **Easier backup and restore:** move everything to another PC in a few clicks. Notes, plans, pins, settings and shelves come along; API keys still never do.
- [ ] **Export:** your library, progress and achievement history as CSV or JSON.

### 0.4: Make it yours
How Shelf looks:
- [ ] **Accent colour:** pick the highlight colour for buttons, progress and links.
- [ ] **Backgrounds:** your own image or a game's hero art behind Home or the whole app, with blur and dim sliders.
- [ ] **Fonts:** choose the interface font from the fonts on your PC.
- [ ] **Density:** compact or roomy spacing, and the size of covers and rows.
- [ ] **Custom CSS:** an advanced box to restyle anything.
- [ ] **Themes:** export colours, fonts, backgrounds and CSS as a theme file others can import.

Layout:
- [ ] **Home panels:** turn panels on or off and drag them into your own order.
- [ ] **Tabs:** hide, rename or reorder the top tabs.
- [ ] **Sidebar:** choose the game list's groups, their order and what each row shows.
- [ ] **Any start page:** start on any page you like (Stats, Calendar, a game...), not just Home or the last page.
- [ ] **Saved library views:** save a filter and sort as a named view, and pin it to the sidebar or Home.
- [ ] **Achievement list:** choose what each row shows, and the default sort and grouping.

Per game:
- [ ] **Custom art:** your own cover, hero, logo or icon for any game, from a file or picked from SteamGridDB.
- [ ] **Rename games:** your own display name, for example without "™" or edition text.
- [ ] **Popup style per game:** a different popup style or sound for one game.
- [ ] **Difficulty per game:** override the difficulty and time estimate Popped shows.

Everything else:
- [ ] **Rarity tiers:** your own thresholds and names (for example "Legendary" for under 1%).
- [ ] **Menu and UI sounds:** your own sounds for clicks, navigation and alerts.
- [ ] **Notification rules:** per alert type: quiet hours, which games or friends, and Windows notification or only in the app.
- [ ] **Companion layout:** which tabs and in what order, its size, opacity and side of the screen.
- [ ] **Discord status text:** your own lines with placeholders such as `{game}` and `{unlocked}/{total}`.
- [ ] **Share card designs:** layouts, colours and which stats appear.
- [ ] **Presets:** save a whole setup (look, popups, layout) as a preset, switch between presets, or share one.

### 0.5: While you play
- [ ] **Stream overlay:** a page to add to OBS as a browser source, showing popups and progress on stream.
- [ ] **Screenshot on unlock:** a screenshot is taken when an achievement pops.
- [ ] **Popup designer:** make your own popup style, with its colours, layout, font and sound.
- [ ] **Share popup styles:** export a design with its sounds, so others can import it.
- [ ] **Session summary:** when you close a game, a card with time played, what you unlocked and what's next.
- [ ] **Companion timers and counters:** stopwatches and tap counters for runs, collectibles and grinds.
- [ ] **Collectible tracker:** tick off collectibles from a list you make or paste in, with progress.

### 0.6: Your backlog and hunts
- [ ] **Statuses and priority:** mark games Playing, Next, On hold or Dropped, and put them in order.
- [ ] **Your own tags and ratings:** tag games yourself (for example "co-op with a friend" or "comfort game") and rate them.
- [ ] **Backlog roulette:** spin for a random game from your backlog, with filters.
- [ ] **Recommendations:** games to play or buy next, based on what you've played recently and in the past, and how easy they are to 100%.
- [ ] **Playtime goals:** goals like "finish 3 games this month", with progress on Home.
- [ ] **Trading cards and badges:** which games still drop cards, and how far each badge is from crafting.
- [ ] **Your own guides:** step-by-step guides with screenshots per achievement, kept with your notes.
- [ ] **Video timestamps:** jump to the moment in a YouTube guide that covers your achievement.
- [ ] **Share hunt plans:** export a game's hunt plan or route, so others can import it.

### 0.7: Rewards, stats and friends
- [ ] **Popped XP and levels:** earn XP for unlocks (rarer is worth more) and level up, shown on your profile.
- [ ] **Popped badges:** milestones like "first ultra rare", "10 perfect games" or "30-day streak".
- [ ] **Daily and weekly challenges:** small personal challenges, such as "unlock 3 achievements in a game you haven't touched in a year".
- [ ] **Hunting timeline:** your whole hunting life in one scrollable timeline: first unlock, perfect games, rarest moments.
- [ ] **Compare with everyone:** where you rank against all Steam Hunters users in completion, rarity and speed.
- [ ] **Time-to-100% records:** your fastest and slowest perfect games, and hours per achievement.
- [ ] **Hunter card:** a shareable card that keeps itself up to date, for Discord, forums or a stream.
- [ ] **Trophy cabinet:** a shelf on your profile showing your perfect games and rarest achievements.
- [ ] **Weekly recap:** a Monday summary of what you unlocked, your streak and what's next.

Friends and co-op:
- [ ] **Co-op finder:** friends who still need the same multiplayer or co-op achievements as you.
- [ ] **Group hunts:** plan a hunt with friends, with a shared checklist and who has what.
- [ ] **Activity feed:** what your friends unlocked, perfected and started, on Home.

### 0.8: Store, Steam and RetroAchievements
- [ ] **Achievement filters in the store:** browse by "easy 100%", "under 10 hours to 100%" or "no online achievements".
- [ ] **Upcoming hunter picks:** coming-soon games with achievements, and how hunters rated similar games.
- [ ] **Store history:** recently viewed store pages and searches.
- [ ] **Steam sale calendar:** upcoming Steam sales and Next Fest in the calendar, with wishlist reminders.
- [ ] **Family Sharing:** games shared with you through Steam Family, with their achievements.

RetroAchievements:
- [ ] Your RetroAchievements profile next to Steam: retro games, their achievements and progress.
- [ ] Shown in **their own section** by default, with an option to mix them into Library and Stats.
- [ ] Popups when you unlock something in an emulator.

### 0.9: Sharing it
- [x] A privacy page, "not affiliated with Valve" notices, and the licences of everything bundled.
- [x] Follow every site's terms: times to 100% come from Steam Hunters or your own entry, HowLongToBeat and map sites are links that open in your browser, and video search uses your own YouTube API key.
- [ ] Ask Steam Hunters for permission to use their data in a public app.
- [ ] Make the repository public, so others can download releases and the updater can see them.
- [ ] A winget package (`winget install Popped`).
- [ ] Optional: sign the installer, so Windows SmartScreen stops warning about it.

## 1.0: Shelf feature-complete

Everything above is done. Popped is ready for anyone to use, with one finished look.

## After 1.0: the other looks

Each look is a complete layout of its own with every feature, not just new colours. Choosing a look also picks its matching popup style.
- **Interview first:** before each look is built, you'll be asked how it should work.
- **Gamepad navigation:** every look after Shelf gets it. It's built once into the shared core, together with Couch.

| Version | Look | Inspired by | Popup style |
|---|---|---|---|
| 1.1 | **Couch** | Steam Big Picture / Steam Deck | Steam |
| 1.2 | **Spotlight** | PS5 home screen | PS5 |
| 1.3 | **Dashboard** | Xbox Series home screen | Xbox Series |
| 1.4 | **Crossbar** | PS3 XMB (wave colour changes with the month and time of day) | PS3 |
| 1.5 | **Tiles** | Xbox One (2015): Guide column and recent tiles | Xbox One |
| 1.6 | **Channels** | Xbox 360 NXE (2008): vertical channels, tilted tiles | Xbox 360 |
| 1.7 | **Blades** | Xbox 360 Blades (2005): coloured horizontal blades | Xbox 360 |

Couch's menu sounds can come from your own Steam install, the same way the Steam popup sound already does.

## Not planned

- **Other platforms:** Popped stays Windows-only. Steam is the focus, with RetroAchievements as the one addition (Xbox, GOG and Epic aren't planned).
- **Sync through a server or account:** moving between PCs stays a manual backup and restore.
- **Deal tracking (IsThereAnyDeal):** dropped.
- **Buying, signing in or changing your account inside Popped:** these always hand off to Steam.
- **Bundled console logos, sounds or fonts:** Popped uses its own glyphs and chimes, and you can add your own sounds.

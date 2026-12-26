/* Shelf's tour (run by ui/core/tour.js): the basics, a game page, while you play, and the store. */
const P = window.Popped, S = P.state;

/* The game the game-page steps show: your latest game in progress, else any game. */
async function tourGame(ctx) {
  if (!ctx.game) {
    const L = await P.data.lib();
    const gs = (L?.games || []).filter(g => g.total_ach);
    const going = gs.filter(g => g.unlocked && !P.finished(g)).sort((a, b) => (b.last_played || 0) - (a.last_played || 0));
    ctx.game = (going[0] || gs[0])?.appid;
  }
  return ctx.game ? `game/${ctx.game}` : "library";
}

export const TOUR = [
  { part: "Welcome", route: "home", title: "Welcome to Popped!",
    text: `<p>A quick tour of the app, about two minutes. You can stop whenever you want and take it again in Settings › Look &amp; window.</p>
      <p class="pc-tour-keys">Use <kbd>→</kbd> and <kbd>←</kbd> to go through it, <kbd>Esc</kbd> to stop.</p>` },

  /* ---------- Basics ---------- */
  { part: "Basics", route: "home", el: ".sh-tabs", title: "Tabs",
    text: `<p>Home, Store, Library, Wishlist and Friends. Your name at the end opens your Steam profile. Rest your mouse on it to open your Popped profile, with your level and stats.</p><p>Keys <kbd>1</kbd> to <kbd>6</kbd> open them too. Right-click a tab to rename, hide or move it.</p>` },
  { part: "Basics", route: "home", el: "#shCont", title: "Continue hunting",
    text: `<p>The game Popped thinks you should play next, with the easiest achievements you still need. Switch between a few picks with the covers on the right.</p>` },
  { part: "Basics", route: "library", el: ".sh-side", side: "right", title: "Your games",
    text: `<p>Grouped by your statuses, like Playing and Next, then In progress, Not started and Perfect. The ring shows how far you are.</p><p>The menu at the top picks which games show, like all games or only the ones you track.</p>` },
  { part: "Basics", route: "library", el: ["#shFOpen", ".sh-lib-head"], title: "Filters and sorting",
    text: `<p>Filter by difficulty, time left, Steam Deck, genre and more, and sort by what's closest to 100%. Group by status, recent activity or your Steam collections.</p>` },

  /* ---------- Game page ---------- */
  { part: "Game page", route: tourGame, el: ".sh-bar", title: "A game's page",
    text: `<p><b>Difficulty</b> looks at how many players who started the game unlocked what you still need: Easy, Moderate, Hard or Brutal.</p>
      <p><b>Time to 100%</b> is your own time if you set one, else the median from Steam Hunters, tuned to your pace.</p>` },
  { part: "Game page", route: tourGame, el: "#shTrack", side: "left", title: "Your backlog",
    text: `<p>Mark a game Playing, Next, On hold or Dropped. Playing games come first on Home, in the list and in suggestions.</p><p>Put them in order on the Backlog page, or by dragging them in the list.</p>` },
  { part: "Game page", route: tourGame, el: [".sh-achs .sh-ach", ".sh-achs"], title: "Achievements",
    text: `<p>Easiest first. Click one for its global %, guides and videos, a note, or to pin it to Home.</p>
      <p>Hidden ones stay blurred until you hover over them.</p>` },
  { part: "Game page", route: tourGame, el: ".sh-achview", title: "Hunt plan",
    text: `<p>Your own order: missables first, grind last, or drag them where you want. <b>Next 3 as session goal</b> picks what you want to get this time you play.</p>` },
  { part: "Game page", route: tourGame, el: ["#shNote", ".sh-colside"], side: "left", title: "Notes",
    text: `<p>A note per game, saved as you type. The companion shows it while you play.</p>` },

  /* ---------- While you play ---------- */
  { part: "While you play", route: "settings/popups", el: [".c-popupStyle", ".sh-set"], title: "Achievement popups",
    text: `<p>When you unlock something, Popped shows a popup in the style you pick: Steam, PlayStation or Xbox, with its own sound per rarity.</p>
      <p>They show over borderless and windowed games.</p>`,
    extra: { label: "Show a test popup", on: () => P.settingsApi.testPopup() } },
  { part: "While you play", route: "settings/companion", el: [".sh-srow:has(> .sh-sc[data-row=\"1\"])", ".sh-set"], title: "In-game companion",
    get text() { return `<p>Map, checklist, guides and notes for the game you're playing. It opens on your second monitor, or over the game with one monitor.</p>
      ${P.keyOf("companion") ? `<p>Press ${P.keyCaps(P.keyOf("companion"))} to open and close it, also in a game. On a controller it's the home button.</p>` : ""}`; } },
  { part: "While you play", route: "home", el: ".sh-top-r", side: "bottom", title: "While a game runs",
    text: `<p>A timer shows up here with what you unlocked this session and your session goal. Your streak of days with an unlock sits next to it.</p>` },

  /* ---------- Store and more ---------- */
  { part: "Store and more", route: "store", el: ["#shAchOnly", ".sh-tabs a[data-tab=store]"], title: "The store",
    text: `<p>Steam's store with achievement hunters in mind. This switch shows only games with achievements. Buying and wishlisting happen in Steam itself.</p>` },
  { part: "Store and more", route: "store", el: ["#shHuntSec > header", "#shForYou", "#shFeat", ".sh-tabs a[data-tab=store]"], title: "For hunters",
    text: `<p>Most hunted, easiest and fastest 100%, and picks based on what you play.</p>
      <p>A <b>⚠</b> means some achievements can't be unlocked any more.</p>` },
  { part: "Store and more", route: "friends", el: ".sh-tabs a[data-tab=friends]", title: "Friends",
    text: `<p>See who's playing, compare games side by side, and start weekly challenges or a race to 100% from here.</p>` },
  { part: "Store and more", route: "home", el: "#shFind", side: "bottom", title: "Search everything",
    get text() { return `<p>${P.keyCaps(P.keyOf("search")) || "The search button"} searches your games, friends, the store and settings.${P.keyOf("shortcuts") ? ` ${P.keyCaps(P.keyOf("shortcuts"))} shows every shortcut.` : ""} You can change them in Settings › Keyboard shortcuts.</p>`; } },
  { part: "Store and more", route: "home", el: ".sh-tmenu", side: "bottom", title: "Settings and more",
    text: `<p>Settings, refresh and accounts are in the Popped menu. Help has the keyboard shortcuts, updates and Report a problem.</p>` },
  { part: "Done", route: "home", title: "That's it!",
    text: `<p>Happy hunting! You can take this tour again in Settings › Look &amp; window, or in Help.</p>` },
];

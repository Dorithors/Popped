/* The popups page for OBS (stream.py): shows every new popup, one by one. */
document.getElementById("stage").style.inset = "12px";
const waiting = [];
let busy = false, version = "";
function next(){
  busy = waiting.length > 0;
  if (busy) window.showNotification(waiting.shift());
}
window.popupDone = next;
const popups = new EventSource("popups");   // Connects again by itself.
popups.addEventListener("hello", e => {
  if (version && version !== e.data) location.reload();   // Popped was updated.
  version = e.data;
});
popups.addEventListener("popup", e => { waiting.push(JSON.parse(e.data)); if (!busy) next(); });

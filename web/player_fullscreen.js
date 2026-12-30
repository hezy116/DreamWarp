/* Cinema fullscreen toggle for the player page.
   Hides the toolbar, story sidebar and hint strip so the story stage fills the window.
   Toggle with the toolbar button "⛶ 影院全屏" or press Esc to exit. */
(function () {
  const btn = document.getElementById("fullscreenBtn");

  function set(on) {
    const active = Boolean(on);
    document.body.classList.toggle("cinema-fullscreen", active);
    if (btn) {
      btn.textContent = active ? "⛶ 退出全屏" : "⛶ 影院全屏";
      btn.setAttribute("aria-pressed", active ? "true" : "false");
    }
    window.dispatchEvent(new CustomEvent("dreamwarp:fullscreenchange", { detail: { active } }));
  }

  window.__dreamWarpSetCinemaFullscreen = set;
  window.__dreamWarpIsCinemaFullscreen = () => document.body.classList.contains("cinema-fullscreen");

  if (btn) {
    btn.addEventListener("click", () => set(!document.body.classList.contains("cinema-fullscreen")));
  }
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && document.body.classList.contains("cinema-fullscreen")) set(false);
  });
})();

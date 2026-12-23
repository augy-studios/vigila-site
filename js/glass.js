// What is liquid glass here: the nav bar, the phone's side menu and the Theme
// window. The terminal, feature, step and docs cards are content, so they stay
// plain.

import { startGlass } from "./glass-page.js";

startGlass({
  lens: [".navbar", ".nav-sidebar", ".modal"],
});

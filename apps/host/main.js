import "./style.css";
import "./styles/main-menu.css";
import "./styles/altc4-lobby.css";
import "./styles/codeblock-lobby.css";
import "./styles/typebyte-lobby.css";
import "./styles/placeholder-lobby.css";
import "./scripts/main-menu.js";
import "./scripts/placeholder-lobby.js";
import "./scripts/codeblock-lobby.js";
import "./scripts/typebyte-lobby.js";
import "./scripts/altc4-lobby.js";

const appCanvas = document.querySelector("#app");

function resizeAppCanvas() {
  const scale = Math.min(
    window.innerWidth / appCanvas.offsetWidth,
    window.innerHeight / appCanvas.offsetHeight,
  );
  appCanvas.style.setProperty("--canvas-scale", scale);
}

window.addEventListener("resize", resizeAppCanvas);
resizeAppCanvas();

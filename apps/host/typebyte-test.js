import "./style.css"; // Tailwind + the three fonts
import { mountLobby, playStartingSequence } from "../../games/typebyte/host/lobby.js";
import { setExitModalOpen } from "../../games/typebyte/host/host-screen.js";

const app = document.querySelector("#app");
mountLobby(
    app,
    "A12SAC",
    () => {
        playStartingSequence(app);
    },
    () => {
        setExitModalOpen(true, {
            onResume: () => console.log("[test] Resumed lobby"),
            onExit: () => console.log("[test] Confirmed exit to main menu"),
        });
    }
);

window.typebyteLobbyTest = {
    playStartingSequence: (opts) => playStartingSequence(app, opts),
};

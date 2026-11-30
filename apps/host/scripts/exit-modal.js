import "../styles/exit-modal.css";

/**
 * Shows or hides the shared Host Escape / Return-to-Menu confirmation modal.
 *
 * @param {boolean} isOpen
 * @param {{ onResume?: () => void, onExit?: () => void }} [callbacks]
 * @param {string} [gameName="CodeBox"]
 */
let returnFocus = null;

export function setExitModalOpen(isOpen, callbacks = {}, gameName = "CodeBox") {
    const existing = document.querySelector("#tb-exit-modal");

    if (!isOpen) {
        if (existing) {
            existing.remove();
            if (returnFocus?.isConnected) returnFocus.focus();
            returnFocus = null;
        }
        return;
    }

    if (existing) {
        return;
    }

    returnFocus = document.activeElement;
    const modal = document.createElement("div");
    modal.id = "tb-exit-modal";
    modal.className = "tb-exit-modal";
    modal.setAttribute("role", "dialog");
    modal.setAttribute("aria-modal", "true");
    modal.setAttribute("aria-labelledby", "tb-exit-modal-title");

    modal.innerHTML = `
      <div class="tb-exit-modal-card">
        <h2 id="tb-exit-modal-title" class="tb-exit-modal-title"></h2>
        <p class="tb-exit-modal-body">
          Returning to the Main Menu will close this room and disconnect all players.
        </p>
        <div class="tb-exit-modal-actions">
          <button id="tb-exit-resume-btn" type="button" class="tb-exit-btn tb-exit-btn--secondary">
            Resume
          </button>
          <button id="tb-exit-confirm-btn" type="button" class="tb-exit-btn tb-exit-btn--danger">
            Back to Main Menu
          </button>
        </div>
      </div>`;

    const titleEl = modal.querySelector("#tb-exit-modal-title");
    if (titleEl) {
        titleEl.textContent = `Leave ${gameName}?`;
    }

    document.body.appendChild(modal);

    const resumeBtn = modal.querySelector("#tb-exit-resume-btn");
    const confirmBtn = modal.querySelector("#tb-exit-confirm-btn");

    if (resumeBtn) {
        resumeBtn.addEventListener("click", () => {
            setExitModalOpen(false);
            if (typeof callbacks.onResume === "function") {
                callbacks.onResume();
            }
        });
        resumeBtn.focus();
    }

    if (confirmBtn) {
        confirmBtn.addEventListener("click", () => {
            setExitModalOpen(false);
            if (typeof callbacks.onExit === "function") {
                callbacks.onExit();
            }
        });
    }
}

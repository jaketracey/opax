/* --- the Ask check --------------------------------------------------------------
   When the Worker asks for one (a 403 carrying x-opax-ask-check: <site key>), a
   question goes through Cloudflare Turnstile once, and the Worker hands back a
   signed pass (x-opax-ask-pass, about 30 minutes and 20 questions) that later
   questions and follow-ups send instead. The pass lives in this tab's memory
   only. Turnstile's script loads the first time a question needs it, never on
   page load. */
let askPass = "";
let askCheckScript = null;
function askHeaders(headers = {}) {
  return askPass ? { ...headers, "x-opax-ask-pass": askPass } : headers;
}
function keepAskPass(res) {
  const pass = res.headers.get("x-opax-ask-pass");
  if (pass) askPass = pass;
}
function loadTurnstile() {
  if (window.turnstile) return Promise.resolve(window.turnstile);
  askCheckScript ||= new Promise((resolve, reject) => {
    // A load that failed is forgotten, so the next question loads the script again.
    const failed = (message) => { askCheckScript = null; script.remove?.(); reject(new Error(message)); };
    const script = document.createElement("script");
    script.src = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
    script.async = true;
    script.onload = () => (window.turnstile ? resolve(window.turnstile) : failed("The check could not load. Please try again."));
    script.onerror = () => failed("The check could not load. Please try again.");
    document.head.appendChild(script);
  });
  return askCheckScript;
}
/** How long the check may run unseen (its script loading, the widget working
 *  or retrying in the background) before the question gives up. The clock
 *  stops while a challenge is on screen for the reader to solve: Turnstile
 *  times that itself. */
const ASK_CHECK_WAIT_MS = 30000;
/** How long a widget whose challenge timed out is kept, hidden, so Turnstile's own reset still finds it. */
const ASK_CHECK_DROP_MS = 1000;
/** A token the Worker refuses gets one fresh check: its verification can fail on its own. */
const ASK_CHECK_ATTEMPTS = 2;
/** The fixed corner the check's widgets are drawn in; each check has its own slot there. */
function askCheckBox() {
  let box = document.getElementById("ask-check");
  if (!box) {
    box = document.createElement("div");
    box.id = "ask-check";
    box.setAttribute("role", "region");
    box.setAttribute("aria-label", "Check before your question is asked");
    Object.assign(box.style, { position: "fixed", left: "50%", bottom: "1rem", transform: "translateX(-50%)", zIndex: "1000" });
    document.body.appendChild(box);
  }
  return box;
}
/**
 * Resolves with {token, challenged}: the Turnstile token, and whether the
 * reader was shown a challenge to solve. Turnstile retries its own errors, so
 * one error is not the end: the check fails, with `reason: "check"`, when the
 * wait runs out or a challenge on screen times out twice.
 */
function askCheckToken(sitekey, signal) {
  return new Promise((resolve, reject) => {
    let settled = false;
    let challenged = false;
    let timeouts = 0;
    let timer = null;
    // This check's own widget and slot: the Ask page and the conversation can each be in a check.
    let widget = null;
    let slot = null;
    const drop = () => {
      if (widget !== null) { try { window.turnstile?.remove(widget); } catch { /* already gone */ } }
      widget = null;
      slot?.remove?.();
      slot = null;
    };
    // Turnstile resets a widget itself straight after telling the page its
    // challenge timed out, and throws if the widget has gone by then. From
    // that callback the widget is hidden at once and removed a moment later.
    const dropSoon = () => {
      const heldWidget = widget, heldSlot = slot;
      if (heldSlot) heldSlot.hidden = true;
      widget = null;
      slot = null;
      setTimeout(() => {
        if (heldWidget !== null) { try { window.turnstile?.remove(heldWidget); } catch { /* already gone */ } }
        heldSlot?.remove?.();
      }, ASK_CHECK_DROP_MS);
    };
    const stop = () => { clearTimeout(timer); timer = null; };
    const settle = (finish, remove = drop) => (value) => {
      if (settled) return;
      settled = true;
      stop();
      remove(); // a finished or abandoned widget must not hand over a token later
      finish(value);
    };
    const pass = settle((token) => resolve({ token, challenged }));
    const failing = (message) => () => reject(Object.assign(new Error(message), { reason: "check", challenged }));
    const fail = (message) => settle(failing(message));
    const wait = () => {
      stop();
      if (!settled) timer = setTimeout(fail("The check did not finish. Please try again."), ASK_CHECK_WAIT_MS);
    };
    signal?.addEventListener("abort", settle(() => reject(new DOMException("Aborted", "AbortError"))), { once: true });
    wait();
    loadTurnstile().then((turnstile) => {
      if (settled) return;
      slot = document.createElement("div");
      askCheckBox().appendChild(slot);
      widget = turnstile.render(slot, {
        sitekey,
        action: "ask",
        appearance: "interaction-only",
        callback: pass,
        // A challenge on screen is the reader's to solve at their own pace.
        "before-interactive-callback": () => { challenged = true; stop(); },
        "after-interactive-callback": wait,
        // Turnstile tries again by itself (about every 8 s) and may report each
        // failure. The wait already running decides when to give up; one is
        // started if a challenge had stopped it.
        "error-callback": () => { if (timer === null && !settled) wait(); return true; },
        "expired-callback": fail("The check expired. Please try again."),
        // A challenge left unsolved is drawn again once; the second time ends the check.
        "timeout-callback": () => { if (++timeouts >= 2) settle(failing("The check timed out. Please try again."), dropSoon)(); else wait(); },
      });
    }, (err) => fail(err?.message || "The check could not load. Please try again.")());
  });
}
/**
 * fetch() for a question: sends the pass, and runs the check if the Worker
 * asks. `on.checkShown` fires when the Worker asks for a check and
 * `on.checkPassed` when the widget hands over a token. The Worker verifies
 * that token on the request that follows; if it refuses it, one fresh check
 * is run before the refusal is the answer.
 */
async function askFetch(path, init = {}, on = {}) {
  let res = await fetch(path, { ...init, headers: askHeaders(init.headers) });
  keepAskPass(res);
  for (let attempt = 1; attempt <= ASK_CHECK_ATTEMPTS; attempt++) {
    const sitekey = res.status === 403 ? res.headers.get("x-opax-ask-check") : null;
    if (!sitekey) return res;
    askPass = "";
    on.checkShown?.({ attempt });
    const began = performance.now();
    const { token, challenged } = await askCheckToken(sitekey, init.signal);
    on.checkPassed?.({ attempt, duration_ms: Math.round(performance.now() - began), challenged });
    res = await fetch(path, { ...init, headers: { ...(init.headers || {}), "x-opax-turnstile": token } });
    keepAskPass(res);
  }
  return res;
}

export { askHeaders, askFetch };

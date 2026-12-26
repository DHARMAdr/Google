/* AgentFusion tab for ClipCutter.
   Separate AI-agent section: chat + microphone input + spoken replies.
   Controls every existing app option through the DOM (clicks buttons, sets
   inputs/selects, seeks/plays the player) without modifying app logic.
   Works offline with a local command parser; if an Anthropic key is saved
   in the AI Referee box, free-form chat also goes to that model, which can
   reply with {"say": "...", "actions": [...]} to drive the app. */
(function () {
  "use strict";

  /* ---------- pure command parser (also unit-tested in Node) ---------- */
  function parseCommand(raw) {
    const t = " " + String(raw || "").toLowerCase().trim() + " ";
    const num = (re) => { const m = t.match(re); return m ? parseFloat(m[1]) : null; };
    if (/^\s*(hi|hello|hey)\b/.test(t)) return { type: "chat", say: "Hi! I can run ClipCutter for you. Try: find my highlights, export all clips, set clip length to 30, or search skills for captions." };
    if (/\b(help|what can you do|commands)\b/.test(t)) return { type: "help" };
    if (/\b(list|show).*(option|button|control|setting)/.test(t)) return { type: "list-controls" };
    if (/\b(status|how many|stats|summary)\b/.test(t)) return { type: "status" };
    const skill = t.match(/\b(?:search|find|look for)\s+skills?\s+(?:for\s+)?(.+?)\s*$/) || t.match(/\bskills?\s+(?:for|about)\s+(.+?)\s*$/);
    if (skill) return { type: "skill-search", query: skill[1].trim() };
    if (/\b(auto[- ]?make|make.*shorts.*everything|do everything)\b/.test(t)) return { type: "click", id: "autoBtn", label: "Auto-make Shorts" };
    if (/\b(find|analyse|analyze|detect).*(highlight|kill|moment)|\brun analysis\b/.test(t)) return { type: "click", id: "analyseBtn", label: "Find my highlights" };
    if (/\bexport all\b/.test(t)) return { type: "click", id: "exportAllBtn", label: "Export all clips" };
    if (/\b(join|one short with all|montage.*kill)/.test(t)) return { type: "click", id: "joinBtn", label: "One Short with ALL my kills" };
    if (/\b(download|zip)\b/.test(t)) return { type: "click", id: "zipBtn", label: "Download all (ZIP)" };
    if (/\b(upload pack|captions? pack|copy.*pack)\b/.test(t)) return { type: "click", id: "packBtn", label: "Copy upload pack" };
    if (/\b(clip report|report)\b/.test(t) && !/error/.test(t)) return { type: "click", id: "clipReportBtn", label: "Clip report" };
    if (/\badd (a )?video|open file|upload video\b/.test(t)) return { type: "click", id: "drop", label: "Add videos" };
    if (/\bteach.*name\b/.test(t)) return { type: "click", id: "teachBtn", label: "Teach it my name" };
    if (/\bcalibrat/.test(t)) return { type: "click", id: "calBtn", label: "Calibrate kill feed" };
    if (/\b(theme|dark mode|light mode)\b/.test(t)) return { type: "click", id: "themeBtn", label: "Theme" };
    if (/\b(cloud|server settings)\b/.test(t)) return { type: "click", id: "cloudBtn", label: "Cloud" };
    if (/\bprofile|log ?in\b/.test(t)) return { type: "click", id: "profBtn", label: "Profile" };
    if (/\btroubleshoot|doctor\b/.test(t)) return { type: "click", id: "docBtn", label: "Troubleshoot" };
    if (/\bsort.*(best|rank)/.test(t)) return { type: "click", id: "sortRank", label: "Best first" };
    if (/\bsort.*(time|order)/.test(t)) return { type: "click", id: "sortTime", label: "In video order" };
    if (/\bdelete all (videos|clips)\b/.test(t)) return { type: "confirm-click", id: /videos/.test(t) ? "deleteAllBtn" : "clearClipsBtn", label: /videos/.test(t) ? "Delete all videos" : "Delete all clips" };
    if (/\bcancel (analysis|export)\b/.test(t)) return { type: "click", id: /export/.test(t) ? "cancelBtn" : "cancelAnalyseBtn", label: "Cancel" };
    if (/\bplay selection\b/.test(t)) return { type: "click", id: "playSel", label: "Play selection" };
    if (/\badd as clip|add clip\b/.test(t)) return { type: "click", id: "addClipBtn", label: "Add as clip" };
    if (/\bsplit\b/.test(t)) return { type: "click", id: "splitBtn", label: "Split clip at playhead" };
    if (/^\s*(play|resume)\b/.test(t)) return { type: "player", action: "play" };
    if (/^\s*(pause|stop video)\b/.test(t)) return { type: "player", action: "pause" };
    const seek = t.match(/\b(?:seek|go|jump)(?:\s+to)?\s+(?:(\d+):)?(\d+(?:\.\d+)?)\s*(?:s|sec|seconds)?\b/);
    if (seek) return { type: "player", action: "seek", seconds: (parseInt(seek[1] || "0", 10) * 60) + parseFloat(seek[2]) };
    const go = t.match(/\b(?:go to|open|show)\s+(videos?|studio|auto highlights|clips|export|agent|montage)\b/);
    if (go) return { type: "goto", target: go[1] };
    // set <thing> to <value>
    const setters = [
      [/clip length|length/, "lenSel", "Clip length"], [/how many clips|clip count|number of clips/, "countSel", "How many clips"],
      [/lead[- ]?in/, "preSel", "Lead-in"], [/after.*action|post/, "postSel", "After the action"],
      [/group|sensitivity/, null, null], [/method/, "methodSel", "Method"],
      [/detail|frames per second|fps analysis/, "depthSel", "Analysis detail"],
      [/platform|post it on/, "platformSel", "Platform"], [/shape|aspect/, "shapeSel", "Shape"],
      [/fit|crop mode/, "fitSel", "How to fit"], [/resolution/, "resSel", "Resolution"],
      [/frame rate/, "fpsSel", "Frame rate"], [/speed/, "speedSel", "Speed"],
      [/fade/, "fadeSel", "Fade"], [/engine|quality engine/, "engineSel", "Quality engine"],
      [/preset|quality vs/, "presetSel", "Quality vs speed"], [/game|topic/, "gameName", "Game / topic"],
      [/handle|channel/, "handleName", "Channel handle"], [/in[- ]?game name|my name/, "aiName", "In-game name"],
    ];
    const setM = t.match(/\bset\s+(.+?)\s+(?:to|=)\s+(.+?)\s*$/);
    if (setM) {
      for (const [re, id, label] of setters) {
        if (re.test(setM[1])) {
          if (!id) return { type: "set", id: /sensitiv/.test(setM[1]) ? "sensSel" : "gapSel", label: /sensitiv/.test(setM[1]) ? "Sensitivity" : "Group kills", value: setM[2].trim() };
          return { type: "set", id, label, value: setM[2].trim() };
        }
      }
      return { type: "set-by-label", labelQuery: setM[1].trim(), value: setM[2].trim() };
    }
    const clickM = t.match(/\b(?:click|press|tap|open)\s+(?:the\s+)?(.+?)(?:\s+button)?\s*$/);
    if (clickM) return { type: "click-by-label", labelQuery: clickM[1].trim() };
    const n = num(/\b(\d+(?:\.\d+)?)\s*(?:second|sec|s)\s+clips?\b/);
    if (n) return { type: "set", id: "lenSel", label: "Clip length", value: String(n) };
    return { type: "unknown", text: String(raw || "") };
  }

  if (typeof module !== "undefined" && module.exports) { module.exports = { parseCommand }; return; }
  if (typeof document === "undefined") return;

  /* ---------- browser UI ---------- */
  const $a = (id) => document.getElementById(id);
  const logEl = $a("agentLog"), inputEl = $a("agentInput");
  if (!logEl || !inputEl) return;
  let skills = [], pendingConfirm = null, speaking = false;

  fetch("js/fusion-skills.json").then((r) => r.json()).then((d) => { skills = d.skills || d; })
    .catch(() => { skills = []; });

  function addMsg(who, text) {
    const div = document.createElement("div");
    div.className = "agent-msg " + who;
    div.textContent = text;
    logEl.appendChild(div);
    logEl.scrollTop = logEl.scrollHeight;
    return div;
  }
  function speak(text) {
    if (!$a("agentSpeak").checked || !("speechSynthesis" in window)) return;
    speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(text.slice(0, 600));
    u.rate = 1.02;
    speaking = true;
    u.onend = u.onerror = () => { speaking = false; if ($a("agentConverse").checked) startListening(); };
    speechSynthesis.speak(u);
  }
  function reply(text) { addMsg("bot", text); speak(text); }

  /* every app control, labelled, excluding this tab */
  function controls() {
    const out = [];
    document.querySelectorAll("button, select, input, a[href]").forEach((el) => {
      if (el.closest("#sec-agent") || el.type === "hidden" || el.type === "file") return;
      const lab = el.id && document.querySelector('label[for="' + el.id + '"]');
      const label = (el.textContent || "").trim() || (lab && lab.textContent.trim()) || el.placeholder || el.id || "";
      if (label) out.push({ el, id: el.id, tag: el.tagName.toLowerCase(), label: label.replace(/\s+/g, " ").slice(0, 80) });
    });
    return out;
  }
  function findControl(q) {
    q = q.toLowerCase();
    const cs = controls();
    return cs.find((c) => c.label.toLowerCase() === q) ||
           cs.find((c) => c.label.toLowerCase().includes(q)) ||
           cs.find((c) => q.split(/\s+/).every((w) => c.label.toLowerCase().includes(w)));
  }
  function setValue(el, value) {
    if (el.tagName === "SELECT") {
      const opt = [...el.options].find((o) => o.value.toLowerCase() === String(value).toLowerCase() ||
        o.textContent.toLowerCase().includes(String(value).toLowerCase()));
      if (!opt) return "I could not find that choice. Options: " + [...el.options].map((o) => o.textContent.trim()).join("; ");
      el.value = opt.value;
    } else if (el.type === "checkbox") {
      el.checked = /^(on|yes|true|check)/i.test(value);
    } else {
      el.value = value;
    }
    el.dispatchEvent(new Event("input", { bubbles: true }));
    el.dispatchEvent(new Event("change", { bubbles: true }));
    return null;
  }
  function statusText() {
    const g = (id) => ($a(id) || {}).textContent || "0";
    return `You have ${g("statVideos")} video(s), ${g("statDuration")} of footage, ${g("statClips")} clip(s), ${g("statKills")} kill(s) found and ${g("statExports")} exported. ` +
      (($a("status") || {}).textContent || "");
  }
  function searchSkills(q) {
    const words = q.toLowerCase().split(/\s+/);
    return skills.map((s) => {
      const hay = (s.repo + " " + s.kind + " " + s.name + " " + (s.description || "")).toLowerCase();
      return [words.reduce((a, w) => a + (s.name.toLowerCase().includes(w) ? 3 : hay.includes(w) ? 1 : 0), 0), s];
    }).filter(([sc]) => sc > 0).sort((a, b) => b[0] - a[0]).slice(0, 8).map(([, s]) => s);
  }

  function run(cmd) {
    switch (cmd.type) {
      case "chat": return reply(cmd.say);
      case "help": return reply("I can operate every ClipCutter option. Examples: “add a video”, “find my highlights”, “auto-make shorts”, “set clip length to 30”, “set shape to 9:16”, “export all clips”, “download zip”, “play”, “seek to 1:30”, “go to export”, “list options”, “search skills for captions”, “status”. Use the mic button to talk, and turn on Conversation mode for hands-free back-and-forth.");
      case "status": return reply(statusText());
      case "list-controls": {
        const cs = controls();
        return reply(cs.length + " controls I can operate:\n" + cs.map((c) => "• " + c.label).join("\n"));
      }
      case "skill-search": {
        if (!skills.length) return reply("Skill library is still loading, try again in a second.");
        const hits = searchSkills(cmd.query);
        return reply(hits.length ? "Matching AgentFusion skills:\n" + hits.map((s) =>
          `• ${s.name} (${s.repo}, ${s.kind})${s.description ? " — " + s.description : ""}`).join("\n")
          : "No skills matched “" + cmd.query + "”.");
      }
      case "goto": {
        const map = { video: "sec-library", videos: "sec-library", studio: "sec-studio", "auto highlights": "sec-analyse",
                      clips: "sec-clips", export: "sec-export", agent: "sec-agent" };
        if (cmd.target === "montage") { location.href = "montage.html"; return; }
        const el = $a(map[cmd.target]);
        if (el) { el.hidden = false; el.scrollIntoView({ behavior: "smooth" }); return reply("Here is the " + cmd.target + " section."); }
        return reply("I could not find that section.");
      }
      case "player": {
        const p = $a("player");
        if (!p || !p.src) return reply("No video is loaded in the Studio player yet. Add a video first.");
        if (cmd.action === "play") { p.play(); return reply("Playing."); }
        if (cmd.action === "pause") { p.pause(); return reply("Paused."); }
        p.currentTime = cmd.seconds; return reply("Jumped to " + cmd.seconds + " seconds.");
      }
      case "click": case "confirm-click": {
        const el = $a(cmd.id);
        if (!el) return reply("That option is not available right now.");
        if (cmd.type === "confirm-click") {
          pendingConfirm = cmd;
          return reply("That deletes things. Say “yes” to confirm: " + cmd.label + ".");
        }
        el.scrollIntoView({ behavior: "smooth", block: "center" });
        el.click();
        return reply("Done: " + cmd.label + ".");
      }
      case "click-by-label": {
        const c = findControl(cmd.labelQuery);
        if (!c) return reply("I could not find a control called “" + cmd.labelQuery + "”. Say “list options”.");
        c.el.scrollIntoView({ behavior: "smooth", block: "center" });
        c.el.click();
        return reply("Done: " + c.label + ".");
      }
      case "set": {
        const el = $a(cmd.id);
        if (!el) return reply(cmd.label + " is not available right now (add a video first).");
        const err = setValue(el, cmd.value);
        return reply(err || `Set ${cmd.label} to ${el.value}.`);
      }
      case "set-by-label": {
        const c = findControl(cmd.labelQuery);
        if (!c) return reply("I could not find a setting called “" + cmd.labelQuery + "”. Say “list options”.");
        const err = setValue(c.el, cmd.value);
        return reply(err || `Set ${c.label} to ${c.el.value}.`);
      }
      default: return null; // unknown -> optional LLM chat
    }
  }

  async function llmChat(text) {
    let key = "", model = "claude-haiku-5-5";
    try {
      key = JSON.parse(localStorage.getItem("clipcutter.ai.key") || '""');
      model = JSON.parse(localStorage.getItem("clipcutter.ai.model") || '"claude-haiku-5-5"');
    } catch (e) { /* ignore */ }
    if (!key) {
      return reply("I did not understand that as a command. Say “help” for examples, or add your Anthropic API key in the AI Referee box (Auto highlights section) and I can chat freely and still drive the app.");
    }
    addMsg("bot", "Thinking…");
    const catalog = controls().map((c) => c.label).join("; ");
    const system = "You are the AgentFusion assistant inside ClipCutter, a browser app that makes Shorts from game videos. " +
      "Reply ONLY with JSON: {\"say\":\"short spoken reply\",\"actions\":[{\"type\":\"click-by-label\",\"labelQuery\":\"...\"}|{\"type\":\"set-by-label\",\"labelQuery\":\"...\",\"value\":\"...\"}|{\"type\":\"skill-search\",\"query\":\"...\"}]}. " +
      "Actions may be empty. App controls you can operate: " + catalog + ". Current status: " + statusText();
    try {
      const res = await fetch("https://api.anthropic.com/v1/messages", {
        method: "POST",
        headers: { "content-type": "application/json", "x-api-key": key, "anthropic-version": "2023-06-01", "anthropic-dangerous-direct-browser-access": "true" },
        body: JSON.stringify({ model, max_tokens: 700, system, messages: [{ role: "user", content: text }] }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) throw new Error((data && data.error && data.error.message) || res.status);
      const raw = ((data.content || []).filter((b) => b.type === "text").map((b) => b.text).join(""));
      const parsed = JSON.parse(raw.slice(raw.indexOf("{"), raw.lastIndexOf("}") + 1));
      reply(parsed.say || "Done.");
      (parsed.actions || []).forEach((a) => run(a));
    } catch (e) {
      reply("AI chat failed: " + e.message + ". Local commands still work — say “help”.");
    }
  }

  function handle(text) {
    text = String(text || "").trim();
    if (!text) return;
    addMsg("user", text);
    if (pendingConfirm && /^(yes|yeah|confirm|do it)\b/i.test(text)) {
      const cmd = pendingConfirm; pendingConfirm = null;
      const el = $a(cmd.id); if (el) el.click();
      return reply("Confirmed: " + cmd.label + ".");
    }
    pendingConfirm = null;
    const cmd = parseCommand(text);
    if (run(cmd) === null) llmChat(text);
  }

  /* ---------- microphone input (speech recognition) ---------- */
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  let recog = null, listening = false;
  function startListening() {
    if (!SR) { reply("This browser has no speech recognition. Chrome or Edge supports the mic; typing still works."); return; }
    if (listening || speaking) return;
    recog = new SR();
    recog.lang = navigator.language || "en-US";
    recog.interimResults = true;
    recog.onresult = (e) => {
      let final = "", interim = "";
      for (const r of e.results) (r.isFinal ? final += r[0].transcript : interim += r[0].transcript);
      inputEl.value = final || interim;
      if (final) handle(final);
    };
    recog.onend = () => { listening = false; $a("agentMic").textContent = "🎤 Talk"; $a("agentMic").classList.remove("live"); };
    recog.onerror = (e) => { listening = false; if (e.error !== "no-speech") reply("Mic error: " + e.error + ". Check microphone permission."); };
    listening = true;
    $a("agentMic").textContent = "● Listening… tap to stop";
    $a("agentMic").classList.add("live");
    try { recog.start(); } catch (e) { listening = false; }
  }
  $a("agentMic").addEventListener("click", () => {
    if (listening && recog) { $a("agentConverse").checked = false; recog.stop(); }
    else startListening();
  });
  $a("agentSend").addEventListener("click", () => { handle(inputEl.value); inputEl.value = ""; });
  inputEl.addEventListener("keydown", (e) => { if (e.key === "Enter") { handle(inputEl.value); inputEl.value = ""; } });
  document.querySelectorAll("[data-agent-cmd]").forEach((b) =>
    b.addEventListener("click", () => handle(b.getAttribute("data-agent-cmd"))));
  if (!SR) $a("agentMicNote").textContent = "Mic input needs Chrome/Edge speech recognition; typed commands and spoken replies still work here.";

  addMsg("bot", "Hi, I'm your AgentFusion agent. I can operate every ClipCutter option by chat or voice, and search 338 merged skills from Amuse, Open-Generative-AI, Ultron and openjarvis. Say “help” to start.");
})();

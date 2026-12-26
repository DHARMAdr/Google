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
    const TABS = { home:"top", top:"top", video:"sec-library", videos:"sec-library", library:"sec-library",
      studio:"sec-studio", editor:"sec-studio", edit:"sec-studio", trim:"sec-studio", trimmer:"sec-studio",
      highlight:"sec-analyse", highlights:"sec-analyse", analyse:"sec-analyse", analyze:"sec-analyse", analysis:"sec-analyse",
      clip:"sec-clips", clips:"sec-clips", export:"sec-export", upload:"sec-export", agent:"sec-agent", ai:"sec-agent", montage:"montage" };
    if (/\b(turn|switch) (the )?(mic|microphone|listening) off\b|\bstop listening\b/.test(t)) return { type: "mic", on: false };
    if (/\b(turn|switch) (the )?(mic|microphone|listening) on\b|\bstart listening\b/.test(t)) return { type: "mic", on: true };
    if (/\b(stop speaking|be quiet|shut up|stop talking)\b/.test(t)) return { type: "stop-speech" };
    if (/\bscroll\b.*\b(top|up to (the )?top|beginning)\b|\b(go|back|take me) (to )?(the )?top\b|\bgo home\b/.test(t)) return { type: "scroll", where: "top" };
    if (/\bscroll\b.*\b(bottom|end)\b/.test(t)) return { type: "scroll", where: "bottom" };
    if (/\bscroll (up|down)\b/.test(t)) return { type: "scroll", where: /down/.test(t) ? "down" : "up" };
    if (/\b(next|another|other) tab\b/.test(t)) return { type: "next-tab" };
    const tabM = t.match(/\b(?:go to|open|switch to|change to|take me to|navigate to|show me|show)\s+(?:the\s+)?([a-z ]+?)(?:\s+(?:tab|section|page))?\s*$/);
    if (tabM) {
      const words = tabM[1].trim().split(/\s+/);
      for (const w of words) if (TABS[w]) return { type: "goto", target: TABS[w] };
      if (/highlight/.test(tabM[1])) return { type: "goto", target: "sec-analyse" };
    }
    if (/\bedit(ing)? (the |my )?video\b|\btrim (the |my )?video\b/.test(t))
      return { type: "goto", target: "sec-studio", say: "Studio open. Say things like: play, pause, seek to 30, set in point here, set out point to 45, add as clip, split clip." };
    const inOut = t.match(/\bset (in|out)(?: point)?(?: to)?\s*(here|playhead|(?:(\d+):)?(\d+(?:\.\d+)?)\s*(?:s|sec|seconds)?)?\b/);
    if (inOut) return { type: "in-out", which: inOut[1], here: !inOut[4], seconds: inOut[4] ? (parseInt(inOut[3]||"0",10)*60+parseFloat(inOut[4])) : null };
    if (/\bmake it vertical\b|\bvertical (video|format|shape)\b/.test(t)) return { type: "set", id: "shapeSel", label: "Shape", value: "9:16" };
    if (/\bmake it horizontal\b|\blandscape\b/.test(t)) return { type: "set", id: "shapeSel", label: "Shape", value: "16:9" };
    if (/\bsquare\b/.test(t)) return { type: "set", id: "shapeSel", label: "Shape", value: "1:1" };
    if (/\b(caption|title)s?\b/.test(t) && /\b(add|show|turn on|enable|on)\b/.test(t)) return { type: "set", id: "titleChk", label: "Show clip name as title", value: "on" };
    if (/\b(caption|title)s?\b/.test(t) && /\b(remove|hide|turn off|disable|off)\b/.test(t)) return { type: "set", id: "titleChk", label: "Show clip name as title", value: "off" };
    if (/\bunmute\b/.test(t)) return { type: "set", id: "muteChk", label: "Mute audio", value: "off" };
    if (/\bmute\b/.test(t)) return { type: "set", id: "muteChk", label: "Mute audio", value: "on" };
    if (/\bloudness|normalize audio\b/.test(t)) return { type: "set", id: "loudChk", label: "Even out loudness", value: "on" };
    const adj = t.match(/\b(increase|decrease|raise|lower|more|less|higher|lower)\b.*\b(sensitivity|clips?|length|lead[- ]?in)\b/) ||
                t.match(/\b(sensitivity|clips?|length)\b.*\b(up|down|higher|lower|more|less)\b/);
    if (adj) {
      const what = /sensitiv/.test(t) ? ["sensSel","Sensitivity",0.1] : /length/.test(t) ? ["lenSel","Clip length",15] : /lead/.test(t) ? ["preSel","Lead-in",1] : ["countSel","How many clips",1];
      const dir = /decrease|lower|less|down/.test(t) ? -1 : 1;
      return { type: "adjust", id: what[0], label: what[1], delta: dir * what[2] };
    }
    if (/\b(faster|speed up)\b/.test(t)) return { type: "set", id: "speedSel", label: "Speed", value: "1.5" };
    if (/\b(slower|slow down)\b/.test(t)) return { type: "set", id: "speedSel", label: "Speed", value: "0.75" };
    const res = t.match(/\b(540|720|1080)p?\b/);
    if (res && /resolution|quality|hd|p\b/.test(t)) return { type: "set", id: "resSel", label: "Resolution", value: res[1] };
    if (/\bmethod\b|\buse (the )?(hunter|smart|classic|ai referee)/.test(t)) {
      const v = /hunter|main-player/.test(t) ? "hunter" : /referee/.test(t) ? "ai" : /classic/.test(t) ? "classic" : "smart";
      return { type: "set", id: "methodSel", label: "Method", value: v };
    }
    if (/\b(turbo|hardware encoder)\b/.test(t)) return { type: "set", id: "engineSel", label: "Quality engine", value: "turbo" };
    if (/\blossless|original quality\b/.test(t)) return { type: "set", id: "engineSel", label: "Quality engine", value: "copy" };
    if (/\b(youtube|instagram|tiktok|reels|shorts)\b/.test(t) && /\b(for|platform|post|export)\b/.test(t))
      return { type: "set", id: "platformSel", label: "Platform", value: /instagram|reels/.test(t) ? "instagram" : /tiktok/.test(t) ? "tiktok" : "youtube" };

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
  let skills = [], pendingConfirm = null, speaking = false, lastTab = 'sec-agent';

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
    if (recog && listening) { try { recog.stop(); } catch (e) { /* ignore */ } }
    u.onend = u.onerror = () => { speaking = false; if (micOn) setTimeout(startListening, 200); };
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
      case "help": return reply("I can operate every ClipCutter option. Examples: “add a video”, “find my highlights”, “auto-make shorts”, “set clip length to 30”, “set shape to 9:16”, “export all clips”, “download zip”, “play”, “seek to 1:30”, “go to export”, “list options”, “search skills for captions”, “status”. Tap Talk once and the mic stays on until you tap it off. You can also say: scroll to top, go to export tab, next tab, edit the video, set in point here, make it vertical, mute audio.");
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
        if (cmd.target === "montage") { location.href = "montage.html"; return; }
        if (cmd.target === "top") { window.scrollTo({ top: 0, behavior: "smooth" }); return reply("Back to the top."); }
        const el = $a(cmd.target);
        if (el) {
          lastTab = cmd.target;
          const wasHidden = el.hidden;
          el.hidden = false;
          el.scrollIntoView({ behavior: "smooth" });
          return reply(cmd.say || ("Here is the " + cmd.target.replace("sec-", "") + " section." + (wasHidden ? " It normally appears after you add a video, so some options may be empty until then." : "")));
        }
        return reply("I could not find that section.");
      }
      case "scroll": {
        if (cmd.where === "top") window.scrollTo({ top: 0, behavior: "smooth" });
        else if (cmd.where === "bottom") window.scrollTo({ top: document.body.scrollHeight, behavior: "smooth" });
        else window.scrollBy({ top: (cmd.where === "down" ? 1 : -1) * window.innerHeight * 0.8, behavior: "smooth" });
        return reply("Scrolled " + cmd.where + ".");
      }
      case "next-tab": {
        const order = ["sec-library", "sec-studio", "sec-analyse", "sec-clips", "sec-export", "sec-agent"];
        const next = order[(order.indexOf(lastTab) + 1) % order.length];
        return run({ type: "goto", target: next });
      }
      case "in-out": {
        const input = $a(cmd.which === "in" ? "inT" : "outT");
        const player = $a("player");
        if (!input) return reply("The trimmer is not available yet. Add a video first.");
        const val = cmd.here ? (player ? player.currentTime : 0) : cmd.seconds;
        input.value = Math.round(val * 10) / 10;
        // Only notify the app when a video is loaded: its trimmer handler
        // expects a current video and errors otherwise.
        if (player && player.src) {
          input.dispatchEvent(new Event("input", { bubbles: true }));
          input.dispatchEvent(new Event("change", { bubbles: true }));
        }
        const sec = $a("sec-studio"); if (sec) { sec.hidden = false; sec.scrollIntoView({ behavior: "smooth" }); }
        return reply("Set " + cmd.which.toUpperCase() + " point to " + input.value + " seconds.");
      }
      case "adjust": {
        const el = $a(cmd.id);
        if (!el) return reply(cmd.label + " is not available right now.");
        if (el.tagName === "SELECT") {
          const opts = [...el.options].map((o) => parseFloat(o.value)).filter((v) => !isNaN(v)).sort((a, b) => a - b);
          const cur = parseFloat(el.value) || 0;
          const target = cmd.delta > 0 ? opts.find((v) => v > cur) : [...opts].reverse().find((v) => v < cur);
          if (target === undefined) return reply(cmd.label + " is already at the limit (" + el.value + ").");
          el.value = String(target);
        } else {
          el.value = Math.round(((parseFloat(el.value) || 0) + cmd.delta) * 10) / 10;
        }
        el.dispatchEvent(new Event("input", { bubbles: true }));
        el.dispatchEvent(new Event("change", { bubbles: true }));
        return reply(cmd.label + " is now " + el.value + ".");
      }
      case "mic": {
        if (cmd.on) { micOn = true; startListening(); return reply("Microphone on. I will keep listening until you turn it off."); }
        micOn = false; if (recog) recog.stop(); updateMicBtn();
        return reply("Microphone off.");
      }
      case "stop-speech": {
        if ("speechSynthesis" in window) speechSynthesis.cancel();
        speaking = false;
        return addMsg("bot", "OK, quiet now.");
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
    // Qwen brain: OpenAI-compatible endpoint (HF Inference or user's server)
    const brain = ($a("agentBrain") && $a("agentBrain").value) || "gemini";
    if (brain === "qwen") {
      addMsg("bot", "Thinking (Qwen)…");
      const url = ($a("agentQwenUrl") && $a("agentQwenUrl").value.trim()) || "https://router.huggingface.co/v1/chat/completions";
      const model = ($a("agentQwenModel") && $a("agentQwenModel").value.trim()) || "Qwen/Qwen4-35B-A3B";
      const hfKey = ($a("agentHfKey") && $a("agentHfKey").value.trim()) ||
        (() => { try { return JSON.parse(localStorage.getItem("clipcutter.agent.hfKey") || '""'); } catch (e) { return ""; } })();
      const catalog = controls().map((c) => c.label).join("; ");
      const system = "You are the AgentFusion assistant inside ClipCutter, a browser app that makes Shorts from game videos. " +
        "Understand the user's request (voice or text, any phrasing) and reply ONLY with JSON: " +
        "{\"say\":\"short spoken reply\",\"actions\":[{\"type\":\"click-by-label\",\"labelQuery\":\"...\"}|" +
        "{\"type\":\"set-by-label\",\"labelQuery\":\"...\",\"value\":\"...\"}|" +
        "{\"type\":\"goto\",\"target\":\"sec-library|sec-studio|sec-analyse|sec-clips|sec-export|sec-agent|top\"}|" +
        "{\"type\":\"scroll\",\"where\":\"top|bottom|up|down\"}|" +
        "{\"type\":\"skill-search\",\"query\":\"...\"}]}. Actions may be empty for pure chat. " +
        "App controls you can operate: " + catalog + ". Current status: " + statusText();
      try {
        const headers = { "content-type": "application/json" };
        if (hfKey) headers["authorization"] = "Bearer " + hfKey;
        const res = await fetch(url, { method: "POST", headers,
          body: JSON.stringify({ model, max_tokens: 800, temperature: 0.2,
            messages: [{ role: "system", content: system }, { role: "user", content: text }] }) });
        const data = await res.json().catch(() => null);
        if (!res.ok) throw new Error((data && data.error && (data.error.message || data.error)) || res.status);
        const raw = (((data.choices || [])[0] || {}).message || {}).content || "";
        const parsed = JSON.parse(raw.slice(raw.indexOf("{"), raw.lastIndexOf("}") + 1));
        reply(parsed.say || "Done.");
        (parsed.actions || []).forEach((a) => run(a));
      } catch (e) {
        reply("Qwen failed: " + e.message + ". Check the endpoint/token/model in the AI Agent tab, or switch the AI brain back to Gemini. Built-in commands still work.");
      }
      return;
    }
    if (brain === "local") {
      return reply("I did not understand that as a built-in command. Say “help”, or switch the AI brain to Gemini/Qwen in the AI Agent tab for free-form understanding.");
    }
    // Gemini brain (key stored only in this browser via the agent tab)
    const gKey = ($a("agentGeminiKey") && $a("agentGeminiKey").value.trim()) ||
      (() => { try { return JSON.parse(localStorage.getItem("clipcutter.agent.geminiKey") || '""'); } catch (e) { return ""; } })();
    if (gKey) {
      addMsg("bot", "Thinking…");
      const gModel = ($a("agentGeminiModel") && $a("agentGeminiModel").value) || "gemini-2.5-flash";
      const catalog = controls().map((c) => c.label).join("; ");
      const system = "You are the AgentFusion assistant inside ClipCutter, a browser app that makes Shorts from game videos. " +
        "Understand the user's request (voice or text, any phrasing) and reply ONLY with JSON: " +
        "{\"say\":\"short spoken reply\",\"actions\":[{\"type\":\"click-by-label\",\"labelQuery\":\"...\"}|" +
        "{\"type\":\"set-by-label\",\"labelQuery\":\"...\",\"value\":\"...\"}|" +
        "{\"type\":\"goto\",\"target\":\"sec-library|sec-studio|sec-analyse|sec-clips|sec-export|sec-agent|top\"}|" +
        "{\"type\":\"scroll\",\"where\":\"top|bottom|up|down\"}|" +
        "{\"type\":\"skill-search\",\"query\":\"...\"}]}. Actions may be empty for pure chat. " +
        "App controls you can operate: " + catalog + ". Current status: " + statusText();
      try {
        const res = await fetch("https://generativelanguage.googleapis.com/v1beta/models/" + gModel + ":generateContent", {
          method: "POST",
          headers: { "content-type": "application/json", "x-goog-api-key": gKey },
          body: JSON.stringify({ systemInstruction: { parts: [{ text: system }] },
            contents: [{ role: "user", parts: [{ text }] }],
            generationConfig: { responseMimeType: "application/json", maxOutputTokens: 800 } }),
        });
        const data = await res.json().catch(() => null);
        if (!res.ok) throw new Error((data && data.error && data.error.message) || res.status);
        const raw = (((data.candidates || [])[0] || {}).content || {}).parts?.map((x) => x.text || "").join("") || "";
        const parsed = JSON.parse(raw.slice(raw.indexOf("{"), raw.lastIndexOf("}") + 1));
        reply(parsed.say || "Done.");
        (parsed.actions || []).forEach((a) => run(a));
        return;
      } catch (e) {
        reply("Gemini failed: " + e.message + ". Check the key/model in the AI Agent tab. Built-in commands still work — say “help”.");
        return;
      }
    }
    let key = "", model = "claude-haiku-5-5";
    try {
      key = JSON.parse(localStorage.getItem("clipcutter.ai.key") || '""');
      model = JSON.parse(localStorage.getItem("clipcutter.ai.model") || '"claude-haiku-5-5"');
    } catch (e) { /* ignore */ }
    if (!key) {
      return reply("I did not understand that as a command. Say “help” for examples, or paste a Gemini API key in the AI Agent tab and I can understand free-form voice/text and drive the app.");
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
    // Multi-step commands: "scroll to top and go to export tab"
    const parts = text.split(/\s+(?:and then|then|and)\s+/i).filter(Boolean);
    if (parts.length > 1 && parts.every((part) => parseCommand(part).type !== "unknown")) {
      parts.forEach((part) => run(parseCommand(part)));
      return;
    }
    const cmd = parseCommand(text);
    if (cmd.type === "unknown") {
      // Fuzzy fallback: best-matching app control by word overlap, so
      // paraphrases still land on a real option instead of failing.
      const words = text.toLowerCase().replace(/[^a-z0-9 ]/g, " ").split(/\s+/)
        .filter((w) => w.length > 2 && !["the","please","can","you","make","turn","open","click","press","button","tab","section"].includes(w));
      let best = null, bestScore = 0;
      for (const c of controls()) {
        const label = c.label.toLowerCase();
        const score = words.reduce((a, w) => a + (label.includes(w) ? 1 : 0), 0);
        if (score > bestScore) { bestScore = score; best = c; }
      }
      if (best && bestScore >= Math.min(2, words.length)) {
        if (best.tag === "button" || best.tag === "a") {
          best.el.scrollIntoView({ behavior: "smooth", block: "center" });
          best.el.click();
          return reply("Done: " + best.label + ".");
        }
        best.el.scrollIntoView({ behavior: "smooth", block: "center" });
        best.el.focus();
        return reply("Here is that option: " + best.label + " (currently " + (best.el.value ?? "") + "). Say “set " + best.label.toLowerCase() + " to …” to change it.");
      }
    }
    if (run(cmd) === null) llmChat(text);
  }

  /* ---------- microphone input: stays ON until the user turns it off ---------- */
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  let recog = null, listening = false, micOn = false;
  function updateMicBtn() {
    const b = $a("agentMic");
    b.textContent = micOn ? "● Mic ON — tap to turn off" : "🎤 Talk";
    b.classList.toggle("live", micOn);
  }
  function startListening() {
    if (!SR) { reply("This browser has no speech recognition. Chrome or Edge supports the mic; typing still works."); micOn = false; updateMicBtn(); return; }
    if (listening || speaking || !micOn) return;
    recog = new SR();
    recog.lang = navigator.language || "en-US";
    recog.continuous = true;          // keep listening across commands
    recog.interimResults = true;
    recog.onresult = (e) => {
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const r = e.results[i];
        inputEl.value = r[0].transcript;
        if (r.isFinal && r[0].transcript.trim()) { handle(r[0].transcript); inputEl.value = ""; }
      }
    };
    recog.onend = () => {
      listening = false;
      // Browsers stop recognition periodically; if the user left the mic
      // on, restart it. It only stays off when the user turns it off.
      if (micOn && !speaking) setTimeout(startListening, 250);
    };
    recog.onerror = (e) => {
      listening = false;
      if (e.error === "not-allowed" || e.error === "service-not-allowed") {
        micOn = false; updateMicBtn();
        reply("Microphone permission was blocked. Allow the mic for this site, then tap Talk again.");
      }
      // no-speech / aborted / network: onend will restart while micOn
    };
    listening = true;
    updateMicBtn();
    try { recog.start(); } catch (e) { listening = false; }
  }
  $a("agentMic").addEventListener("click", () => {
    micOn = !micOn;
    if (micOn) { addMsg("bot", "Microphone on — I'll keep listening until you tap it off. Speak a command."); startListening(); }
    else { if (recog) recog.stop(); addMsg("bot", "Microphone off."); }
    updateMicBtn();
  });
  $a("agentSend").addEventListener("click", () => { handle(inputEl.value); inputEl.value = ""; });
  inputEl.addEventListener("keydown", (e) => { if (e.key === "Enter") { handle(inputEl.value); inputEl.value = ""; } });
  document.querySelectorAll("[data-agent-cmd]").forEach((b) =>
    b.addEventListener("click", () => handle(b.getAttribute("data-agent-cmd"))));
  if (!SR) $a("agentMicNote").textContent = "Mic input needs Chrome/Edge speech recognition; typed commands and spoken replies still work here.";

  try {
    const savedKey = JSON.parse(localStorage.getItem("clipcutter.agent.geminiKey") || '""');
    if (savedKey && $a("agentGeminiKey")) $a("agentGeminiKey").value = savedKey;
    const savedModel = JSON.parse(localStorage.getItem("clipcutter.agent.geminiModel") || '""');
    if (savedModel && $a("agentGeminiModel")) $a("agentGeminiModel").value = savedModel;
  } catch (e) { /* ignore */ }
  if ($a("agentGeminiKey")) $a("agentGeminiKey").addEventListener("change", () => {
    try { localStorage.setItem("clipcutter.agent.geminiKey", JSON.stringify($a("agentGeminiKey").value.trim())); } catch (e) { /* ignore */ }
    addMsg("bot", $a("agentGeminiKey").value.trim() ? "Gemini key saved in this browser only. Now talk to me freely." : "Gemini key removed.");
  });
  ["agentBrain","agentQwenModel","agentQwenUrl","agentHfKey"].forEach((id) => {
    const el = $a(id); if (!el) return;
    try {
      const saved = JSON.parse(localStorage.getItem("clipcutter.agent." + id) || '""');
      if (saved) el.value = saved;
    } catch (e) { /* ignore */ }
    el.addEventListener("change", () => {
      try { localStorage.setItem("clipcutter.agent." + id, JSON.stringify(el.value.trim())); } catch (e) { /* ignore */ }
      if (id === "agentBrain") addMsg("bot", "AI brain: " + el.value + ".");
    });
  });
  if ($a("agentGeminiModel")) $a("agentGeminiModel").addEventListener("change", () => {
    try { localStorage.setItem("clipcutter.agent.geminiModel", JSON.stringify($a("agentGeminiModel").value)); } catch (e) { /* ignore */ }
  });

  addMsg("bot", "Hi, I'm your AgentFusion agent. I can operate every ClipCutter option by chat or voice, and search 338 merged skills from Amuse, Open-Generative-AI, Ultron and openjarvis. Say “help” to start.");
})();

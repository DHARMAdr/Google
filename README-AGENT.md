# AI Agent tab (AgentFusion) for ClipCutter

Adds a separate **AI Agent** tab/section (step 6, linked in the top nav)
without changing existing app logic.

## Files
- `js/agent.js` — new: chat, mic input (SpeechRecognition), spoken replies
  (speechSynthesis), conversation mode, command parser, DOM control layer
  that operates every existing button/input/select, AgentFusion skill search,
  optional Anthropic free-form chat using the key saved in the AI Referee box.
- `js/fusion-skills.json` — new: trimmed 338-skill AgentFusion registry.
- `css/agent.css` — new: agent tab styles using existing theme variables.
- `index.html` — 3 small insertions: agent.css link, "AI Agent" nav link,
  step-6 section, agent.js script tag.
- `sw.js` — cache bumped to clipcutter-v23, agent files added to CORE.

## Install
Copy these files over the repo (same paths), commit, push — GitHub Pages
redeploys. No build step.

## Talk to it
- Mic: "Talk" button (Chrome/Edge). Audio out: "Speak replies" toggle.
  Conversation mode reopens the mic after each spoken reply.
- Commands: "add a video", "find my highlights", "auto-make shorts",
  "set clip length to 30", "set shape to 9:16", "export all clips",
  "download zip", "play", "seek to 1:30", "go to export",
  "search skills for captions", "list options", "status", "help".
- Destructive commands (delete all videos/clips) ask for a spoken "yes".
- Free-form chat: add an Anthropic API key in the AI Referee box
  (Auto highlights); the model can then also emit app actions.

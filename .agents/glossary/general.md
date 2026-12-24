# General words

## People

- end-user: ✅ end-user ❌ visitor; customer
- developer: ✅ developer ❌ dev; programmer; coder
  - consumer: ✅ consumer; developer consuming the Qwik API or a Qwik library ❌ user; library user;
    customer
  - contributor: ✅ contributor; outside contributor ❌ community member; external developer
  - maintainer: ✅ maintainer; Qwik maintainer; core team member ❌ owner
- agent: ✅ agent; coding agent ❌ bot; AI; LLM

## Experience

UX, DX and AX each list the areas that a plan or a test tree covers when a change touches them. The
lists are open. What happens inside an area has its precise words in the package files: an SPA
navigation, not a navigation. Agents read the same types, logs and errors as developers, so the DX
areas count for AX too.

- UX: ✅ UX; user experience ❌ usability; UI
  - UX flow: ✅ UX flow ❌ user flow; user journey
  - first load: ✅ first load ❌ initial load; cold start
  - latency: ✅ latency ❌ lag; sluggish
  - navigation: ✅ navigation ❌ routing; page change
  - history: ✅ history ❌ back stack
  - form: ✅ form ❌ input screen
  - lost input: ✅ lost input; loses ❌ form reset; wiped
  - stale data: ✅ stale data ❌ old data; outdated data
  - loading states: ✅ loading states ❌ held UI
  - pending indicator: ✅ pending indicator; spinner ❌ pending UI; loading UI
  - error state: ✅ error state ❌ failure screen; crash
  - slow network: ✅ slow network ❌ bad connection; poor connection; laggy
  - offline: ✅ offline ❌ no network; network down; disconnected
  - low-end device: ✅ low-end device ❌ slow device; weak device; old phone
  - flicker: ✅ flicker; flickers ❌ flash; blink
  - layout shift: ✅ layout shift; shifts ❌ content jump; jumps
  - accessibility: ✅ accessibility ❌ a11y
  - keyboard: ✅ keyboard ❌ hotkeys; tabbing
  - user actions
    - click again: ✅ click again; clicks again ❌ re-click; second press
    - double-click: ✅ double-click; double-clicks ❌ dblclick; clicks twice
    - rage click: ✅ rage click; rage-clicks ❌ spam click; mashes
    - click elsewhere: ✅ click elsewhere; clicks elsewhere; clicks outside the panel ❌ click away;
      outside click
    - switch tabs: ✅ switch tabs; switches to another tab ❌ tab change; blurs the window
    - leave the page: ✅ leave the page; closes the tab ❌ exit; bounce
  - outside changes
    - expired session: ✅ expired session; the session expires ❌ session timeout; logged out
    - second tab: ✅ second tab ❌ duplicate tab; other window
- DX: ✅ DX; developer experience ❌ ergonomics
  - DX flow: ✅ DX flow ❌ developer flow; developer journey
  - mental model: ✅ mental model ❌ paradigm; way of thinking
  - types: ✅ types; type inference ❌ typings; TS support
  - boilerplate: ✅ boilerplate ❌ ceremony; glue code
  - gotcha: ✅ gotcha ❌ pitfall; footgun; trap
  - dev server: ✅ dev server ❌ serve mode
  - build output: ✅ build output ❌ artifacts; dist files
  - build time: ✅ build time ❌ compile time; build speed
  - log: ✅ log; logs ❌ console output; prints
  - debugging: ✅ debugging; debugger ❌ troubleshooting; investigates
  - version upgrade: ✅ version upgrade; upgrades ❌ version bump
- AX: ✅ AX; agent experience ❌ AI experience
  - AX flow: ✅ AX flow ❌ agent flow; agent workflow
  - guidance: ✅ guidance; `AGENTS.md`; skills ❌ AI rules; prompts
  - docs for agents: ✅ docs for agents; `llms.txt` ❌ AI docs; LLM docs
  - MCP server: ✅ MCP server; MCP tool ❌ AI integration; agent plugin
  - hallucination: ✅ hallucination ❌ made-up API; guesses
  - feedback loop: ✅ feedback loop ❌ trial and error; iteration loop
  - context: ✅ context; context window ❌ memory; prompt
  - token cost: ✅ token cost ❌ verbosity
  - non-interactive command: ✅ non-interactive command ❌ headless command; silent mode
- critical path: ✅ critical path ❌ happy path; main path; golden path
- edge case: ✅ edge case ❌ corner case

## Performance

What a change can make slower or heavier, for the end-user or the server. This list is open too. It
also covers speculative preloads, whose words are in the Preloading section of `core.md`.

- network
  - waterfall: ✅ waterfall; request waterfall ❌ request chain; cascade
  - JS streaming
    - code size: ✅ code size; bundle size ❌ payload; weight; footprint
    - buffering: ✅ buffering; queuing; waits in a queue ❌ congestion; contention
  - HTML streaming
    - HTML size: ✅ HTML size ❌ page weight; document size
    - FCP: ✅ FCP; First Contentful Paint ❌ first paint; first render
    - LCP: ✅ LCP; Largest Contentful Paint ❌ main paint; hero paint
  - data fetching
    - serialization payload: ✅ serialization payload; state size ❌ JSON size; blob
  - other assets
    - images: ✅ images ❌ pictures; media files
    - CSS: ✅ CSS; CSS files ❌ styling; style assets
- rendering
  - server speed
    - SSR time: ✅ SSR time ❌ server time; render speed
    - parallel threads: ✅ parallel threads ❌ multithreading; concurrency
  - device CPU
    - long task: ✅ long task ❌ jank; blocks the main thread
    - INP: ✅ INP; Interaction to Next Paint ❌ FID; input delay; responsiveness
  - device memory
    - memory leak: ✅ memory leak; leaks ❌ memory issue

## Releases

- breaking change: ✅ breaking change; major; breaks; removes ❌ behavior change; behavioral change;
  changes
- feature: ✅ feature; minor; feat; adds ❌ enhancement; improvement; introduces; enhances
- bug fix: ✅ bug fix; patch; fix; fixes ❌ correction; corrects; resolves

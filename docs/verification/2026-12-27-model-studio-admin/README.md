# Model Studio admin redesign

This records what was confusing in Model Studio's admin screens before 27 December 2026, what changed for each problem, and how the result was checked. The [design](../../superpowers/specs/2026-12-27-model-studio-admin-ux-design.md) explains the decisions and lists where every old control went.

Nothing was deployed. AI was simulated throughout, so nothing was sent to a provider or charged.

## What changed

Seven tabs became six, and both installs now share them: **Overview, Tools, Workflows, Playground, Runs** and **Settings**. The full install adds its writing, theme and site-check tools to **Tools**, and its editorial settings to **Settings**.

### For developers

| Problem | What changed |
| --- | --- |
| A new full install had no Playground, workflows or shared AI until a developer added the SDK in code, and nothing said so. | Every tab is there from the start and says what a developer would add. **Show me how** on the Overview opens the code for it. |
| The setup guide showed the platform install's code on a full install. Following it would have replaced the editing tools. | **Build your own** shows code for the install that's open. The tests compile and run every file it shows, for both installs. |
| 300 abilities made one list about 13,800 pixels tall. | Tools, workflows and abilities are grouped by extension, with search and filters. Long groups show five until you ask for the rest. |
| EmDash's Plugins screen described Model Studio as a tool to draft posts and preview themes, with a paintbrush icon. | The description starts "Connect AI once and share it across your plugins", and the icon is a pair of plugs. |
| Nothing showed how to use an ability from another plugin. The only example was a raw HTTP request. | **Use it in your plugin** gives TypeScript and HTTP for each ability and workflow. The code matches how that ability can really be called, and says when a call sends text to AI without a review. |
| Abilities and Playground listed the same things in two places, with different detail. | There's one catalog, in the Playground. Each ability shows its contract, permission and code together. |

### For administrators

| Problem | What changed |
| --- | --- |
| Model Studio opened on a color editor. Nothing said what it was for or where to begin. | It opens on an Overview that says what it is, shows the one next step if there is one, and separates using it from building with it. |
| Seven equal tabs, then three more inside one, then a panel with three more. | Six tabs, with no second row under them. Each tool, workflow, run and group of settings has a page of its own. |
| The header said Workers AI was on while the page said Live AI was off. Nothing explained that there were two switches. | The badge is gone. **Settings → Connection and models** shows both on one page: AI for Model Studio's own tools, and shared AI for plugins. |
| A tool asked for a run mode before it asked for text, and live mode sent you to another screen for setup. | A tool starts with your text. If shared AI isn't set up, that happens on the same page and your text stays put. |
| **Run now** on a workflow never used real AI. The real run was hidden and needed hosting setup. | A workflow lists each way to run it, and whether it uses AI, stops for you, can be billed or is kept. A choice that isn't ready says why and links to the fix. |
| A finished workflow didn't show its answer. At best it said "2 FAQs", and at worst the Result box was empty. | The answer is laid out as text you can read and copy, whatever extension it came from. It always says whether AI wrote it or it's a saved example. |
| Every workflow failure said "The workflow could not continue", followed by a code. | Each error the server can raise has its own explanation and next step. The code is under Diagnostics. |
| **My runs** opened on a red error if background runs weren't set up. When the runner was down, an open run blamed permissions. | Each of the five states has its own message. When the runner is down you can still see, stop and delete your runs. |
| Approval screens showed JSON and schemas before the button. | Approvals start with the text that will be sent, the model, the provider's own notice and the cost. The exact request is under **Technical details**. |
| On the live site the Assistant was a dead end, although its site questions would have worked there. | **Ask about your site** answers site questions on its own. Questions about post fields appear only where they're connected. |
| The three site checks also existed inside the Assistant, under different names. Each one began by asking for a source, even when only one worked. | They're three tools with one name each. The connected source is already chosen, and nothing is read until you press the button. |
| Settings showed the same raw model ID four times and didn't say which screen each row affected. | One default model, then a row for each kind of task that says which screens use it. |
| Nothing mentioned that Model Studio also works inside the post and page editors. | **Tools** has a section called **While you're editing**. |
| **Apply theme** sat below about 1,300 pixels of controls, away from the preview it applies. | It's above the preview, beside **Discard**. |
| Generating a post or theme didn't mention quota or billing. | The line under the button says what's sent, which model gets it and that it may be billed. |
| Refreshing dropped you back on Theme, and Back left Model Studio. | Every screen has an address. Refresh, Back and links work, and addresses never hold your text or results. |

## Found and fixed along the way

Two independent code reviews, a developer trial and a cold read of the screens looked at the finished work. A third review then checked the fixes themselves. These are the problems that would have hurt someone most. Each one is fixed and has a test.

| Problem | What happens now |
| --- | --- |
| Setting up shared AI acted on the newest state, not the one on screen. With two tabs or two administrators, it could turn on a model you hadn't seen, or throw away a test that had already been paid for. | A decision covers only what's on screen. A colleague's passed test is kept and named, and running your own is a separate button. |
| On the platform install, turning shared AI off had lost its confirmation. Undoing it needs another paid test. | It asks first, on both installs, and says what keeps using AI. |
| A test that had already gone to the AI could be reported as "nothing was sent" if a colleague changed the model meanwhile. | The message says the test may be billed. |
| An approval that was hidden and shown again got a new five minutes. | The five minutes belong to the approval, and unsaved settings close it. |
| An ability that turned down one input cleared everything you'd typed, because it looked like lost access. | The account is checked again. Nothing is dropped unless the account has changed. |
| A box that's on by default looked off, so a run did something the form didn't show. | Forms show what will be sent, and an optional group can be left out again. |
| A workflow couldn't be run at all if you'd ticked **Keep it for 24 hours** and background runs were then turned off. | It goes back to an ordinary test run. |
| A failure in an extension's own code was blamed on AI, with a warning about being charged. | The words depend on which step failed and whether AI ran. |
| **Back** could open a different run from the one that was there, where **Stop** acts at once. | **Back** opens the run you were looking at. |
| Choosing **Model Studio** in EmDash's own menu changed the address but not the screen. | It opens the Overview. |
| A link or wording check still looked current after its pages had changed. | It's checked again when you come back to it. |
| A dropped connection erased a phrase check or a site question. | The work is hidden, then comes back with the connection. |
| A mistake in a registration stopped the whole site with a vague message. | It still stops the site, but the terminal names what to change. |

One problem was older than the redesign: in the theme preview, following a link to a section of another page renamed that page in the preview list.

## Before and after

| Screen | Before | After |
| --- | --- | --- |
| Opening Model Studio | [Color editor](before/opening.png) | [Overview](after/opening.png) |
| Finding a tool | [Playground, Tools](before/tools.png) | [Tools](after/tools.png) |
| Running a workflow | [Playground, Workflows](before/workflow.png) | [Draft FAQs from a page](after/workflow.png) |
| A finished run | [No answer shown](before/finished-run.png) | [The answer, ready to copy](after/finished-run.png) |
| Runs, before background runs are set up | [Red error](before/runs-not-set-up.png) | [What they're for and what's missing](after/runs-not-set-up.png) |
| Models and settings | [Settings](before/settings.png) | [Connection and models](after/settings.png) |
| 300 abilities from 20 extensions | [One long list](before/300-abilities.png) | [Searching the catalog](after/300-abilities.png) |
| On a phone | [Playground](before/phone.png) | [Tools](after/phone.png) |

The runs and the 300 abilities use made-up extensions and simulated AI. The other pictures are from a local copy of this site.

## How it was checked

AI and Cloudflare Workflows were simulated in every check.

| Check | Result |
| --- | --- |
| Unit tests | 807 pass: 329 for the plugin, 419 for the site and 59 for the qualification scripts |
| Every screen on simulated services, for both installs | 115 of 115 in Chromium, and 115 of 115 in WebKit |
| Model Studio inside the real EmDash admin, on a local copy of this site, in Chromium | 62 of 62 |
| Installing the packaged files in four empty sites: Node and Worker, with and without the example extensions | 4 of 4 |
| Packaged qualification checks, on each install | 9 of 9 on each |
| Accessibility rules (axe) on 23 screens, light and dark, at desktop and phone width | No findings |
| Type check and production build | Pass |

| Acceptance criteria | How they were proven |
| --- | --- |
| A3 to A9 | Browser journeys on both installs, including failures, outages and interrupted setup |
| A1, A2, A10, D1, and the wording in A4, A6 and A7 | An AI reader who saw only 24 screens. They placed all five plain requests correctly and could say when text leaves the site. The wording they stumbled on has changed since |
| D2 | The empty-site installs |
| D3, D4, D8, D9 | An AI developer with only the screens and the packaged guides, in a disposable site. All six tasks worked, and every copied TypeScript example ran or type-checked as it was. The unit tests also compile the guide's code |
| D5, D6, D7, D10, D11 | Browser journeys on both installs. D11 uses two unrelated extensions, one workflow, a separate plugin and one AI approval |

Every control in section 16 of the design was also matched to its new place in the code.

## What this doesn't show

- **Real people.** The reader and the developer were AI stand-ins. The reader had also seen this project's notes, so it wasn't a true beginner's view. Before release, watch one real administrator and one real developer try it. The target of under 30 minutes for a first integration still needs a person.
- **Real AI.** No model was called, so real answers, delays and charges weren't checked.
- **Real background runs.** The simulated runner uses the shipped adapter and its rules, but nothing ran on Cloudflare Workflows. `scripts/model-studio-r2/qa/live-browser.mjs` checks that on a deployed test site.
- **The live site's connections.** I didn't check whether published-page checks are connected in production.
- **Firefox.**

# Model Studio admin redesign

27 December 2026 · Approved, with the approval review's requirements added · Built on `feat/model-studio-admin-ux`

## 1. What this has to do

> **Mission.** Model Studio exists to make AI a shared, extensible capability of EmDash, empowering developers to build, test, and deploy intelligent features while giving site owners control over their data, models, and usage.
>
> **Tagline.** Connect AI once. Build capabilities anywhere in EmDash.

So the interface has two audiences, and it has to work for both without sending either through the other's screens.

- **Developers** can open it, see what's registered, experiment without paying for AI, and copy the code that uses an ability in their own plugin.
- **Site owners and administrators,** who may never have heard of an SDK or a JSON schema, can connect AI, use the tools and workflows on their site, and see what costs money, what's sent and what's kept.

Each objective needs a visible place:

| Objective | Where it shows |
| --- | --- |
| **Connect once** | The first line of the Overview, one page in Settings for the connection and shared model, and "Uses shared AI" on every ability that needs it |
| **Build anything** | A guide called *Build your own*, a catalog of every ability, *Use it in your plugin* code, and the extension's name on everything it provides |
| **Experiment freely** | A Playground tab that works with no AI connected |
| **Execute responsibly** | What's sent, what it costs and what changes beside every action. Separate approvals, a Runs tab, and a page for data, limits and access |
| **Scale naturally** | Search, filters and grouping that hold up with hundreds of abilities, and background runs |

## 2. What changed since Draft 2

| Review point | What the spec says now | Section |
| --- | --- | --- |
| The goal only served administrators | Two audiences, with acceptance criteria for each | 1, 15 |
| Editorial jobs filled the main tabs | Overview, Tools, Workflows, Playground, Runs, Settings. Write, Design and Check become built-in tools | 5, 7 |
| The Overview read like a writing assistant | It leads with shared AI, then using, building and status | 6 |
| Playground had disappeared | It has its own tab for developers, with every existing control | 9 |
| Extensibility was hard to see | Everything names the extension it comes from, what it needs and who can use it | 7, 9 |
| No design for other installations | Fresh, empty, several extensions, and very large | 14 |

Draft 2's workflow descriptions, run choices, readable results, two-step AI approval, editable examples, recovery and cost labels all carry over. So do the optional workflow text fields you approved.

### Both installs get this interface

Model Studio comes in two forms. The *full* install, which this site uses, includes the writing, design and checking tools. The *platform* install has only the SDK, Playground, workflows and shared AI, and it's what another developer would most likely start with.

They share one interface, designed for both from the start. Each part appears only where the install supports it, and neither relies on something only the other has.

| Section | Platform install | Full install |
| --- | --- | --- |
| Overview | Shared | Shared, with shortcuts to the built-in tools |
| Tools | Registered tools | Registered and built-in tools |
| Workflows, Playground, Runs | Shared | Shared |
| Settings | Shared AI | Shared AI, and the models for the built-in tools |

### What the approval review added

| Requirement | Section |
| --- | --- |
| Work with any AI provider, including one with no default model | 12, 14 |
| Copied code has to work for the kind of ability it describes | 9 |
| Privacy rules for the list of runs in this visit | 10 |
| Explain what an editor can't see, and never loosen a permission to fill a screen | 6, 8, 14 |
| More exact words about what test runs, checks and expired runs do | 8, 11, 13 |
| Prove that independent extensions work together, in under 30 minutes for a new developer | 15 |

### Where I didn't follow the review exactly

The software sets some limits, and the review asks for no new infrastructure or SDK features.

- **There's one shared model, not a choice per plugin.** Every registered AI ability uses the model an administrator approves. The wording says that.
- **Installing a plugin doesn't add its abilities.** A developer also registers its extension in the site's code, and in a full install adds the SDK first. The interface says "registered", not "installed".
- **Draft FAQs and Count words sit under their extension,** not under "Content". Extensions have a name but no category.
- **Runs can only keep background workflow runs,** for 24 hours, and only your own. Nothing else is stored. I'd add a list of what you've run in this visit, held in the browser tab and gone when you leave. Without it, Runs would be empty on any site with no background runner, including this one.
- **Permissions are shown, not edited.** EmDash roles control them.

## 3. What the audit found

I walked a disposable copy of the site, and tested the embedded screens with simulated AI, a simulated runner, no extensions, and 300 abilities from 20 made-up extensions. Nothing was sent or charged. I haven't checked whether the live site has published-page checks connected.

**For developers**

| # | Problem |
| --- | --- |
| 1 | A new full install has no Playground, workflows or shared AI until a developer adds the SDK in code. Nothing on screen says so. |
| 2 | With an empty extension list, the setup guide shows code for the platform install. Following it in a full install would replace the editing tools. |
| 3 | 300 abilities become one list of 300 buttons, about 13,800 pixels tall. |
| 4 | EmDash's Plugins screen describes Model Studio as a tool to "Draft posts, review page search text and preview theme changes". Its sidebar icon is a paintbrush. |
| 5 | Nothing shows how to use an ability from another plugin. The only example is a raw HTTP request. |
| 6 | Abilities and Playground list the same things in different places, with different detail. |

**For administrators**

| # | Problem |
| --- | --- |
| 7 | It opens on a color editor. Nothing says what Model Studio is or where to begin. |
| 8 | Seven equal tabs, then three more inside one, then a panel with three more. |
| 9 | The header says Workers AI is on while the page says "Live AI is off". Nothing explains that there are two switches. |
| 10 | A tool asks for a mode before it asks for text, and live mode sends you to another screen for setup. |
| 11 | "Run now" on a workflow never uses real AI. The real run is hidden and needs hosting setup. |
| 12 | A finished workflow doesn't show its answer. At best it says "2 FAQs". If the fields have no titles, the Result box is empty. |
| 13 | Every workflow failure says "The workflow could not continue", followed by a code. |
| 14 | My runs opens on a red error when background runs aren't set up. When the runner is down, an open run blames permissions. |
| 15 | Approval screens show JSON and schemas before the button. |
| 16 | On the live site the Assistant is a dead end, although its site questions would work there. |
| 17 | The three site checks also exist inside the Assistant, under different names. Each one starts by asking for a source, even when only one works. |
| 18 | Settings shows the same raw model ID four times and doesn't say which screen each row affects. |
| 19 | Nothing mentions that Model Studio also works inside the post and page editors. |
| 20 | Apply theme sits below about 1,300 pixels of controls, away from the preview it applies. |
| 21 | Generating a post or theme doesn't mention quota or billing. |
| 22 | A refresh drops you back on Theme, and Back leaves Model Studio. |

## 4. The ideas, and how they fit

| Idea | What it is | Who it's for |
| --- | --- | --- |
| **Shared AI** | One connection and one approved model that every registered ability can use | Administrators turn it on. Everyone's plugins use it |
| **Ability** | One job with a fixed input and output, registered by a developer in an extension | Developers |
| **Tool** | An ability, or a built-in Model Studio screen, presented as something to use | Anyone with access |
| **Workflow** | Several abilities run in order, each passing its answer on | Anyone with access |
| **Playground** | The place to try abilities and workflows, and see exactly how they behave | Developers |
| **Run** | One use of a tool or workflow, with its result and what happened | Whoever started it |

The same ability can appear in Tools and in the Playground. **Tools is for getting something done. The Playground is for finding out how it works.** They share the same runs, approvals and safeguards.

## 5. Structure

| Tab | First line on the page |
| --- | --- |
| **Overview** | Connect AI once. Build capabilities anywhere in EmDash. |
| **Tools** | Get something done. Each tool does one job. |
| **Workflows** | Several tools, run in order, each passing its answer on. |
| **Playground** | For developers. Try an ability, see how it behaves, and copy the code to use it. |
| **Runs** | What you've run, and what's waiting for you. |
| **Settings** | The AI your plugins share, and who can use it. |

Rules for every screen:

- **One pattern for choosing.** Rows with a plain name, one line saying what you get, and where it comes from. Opening one gives its own page with a link back.
- **One main button,** which names what happens.
- **Tools and Workflows have no developer folds.** They link to the Playground instead and carry your text across. Approvals keep a *Technical details* fold, because that's when it matters.
- **The Playground assumes a developer.** It uses the SDK's own words, such as Local, Mock, contract and schema.
- **The same three facts beside each action:** what's sent, what it costs, what changes. Section 13 lists them.
- **What you type stays** while you move around Model Studio. It's dropped when you leave, or when your account or access changes, as it is now. An ability that turns down one input isn't a change of access, so nothing is dropped for that.
- **The address follows you,** so Back, refresh and bookmarks work. EmDash's own Model Studio link goes back to the Overview.

EmDash's Plugins screen gets a new description, "Connect AI once and share it across your plugins", and the full install adds "Includes tools for writing, design and site checks." The sidebar icon becomes the plug that the platform install already uses.

## 6. Overview

```
Connect AI once. Build capabilities anywhere in EmDash.
Your plugins can share one AI connection, one approved model and the abilities developers register here.

  Shared AI isn't set up yet                                          [Set up shared AI]
  Until then, tools that don't use AI still work, and so do saved examples.

Use it
  Write a post             Turn a short brief into a draft you can edit.                >
  Customize theme          Try colors, fonts and spacing before visitors see them.      >
  Check your site          Find a phrase, places to add links or off-message wording.   >
  All tools                8 tools, from Model Studio and 1 extension                   >
  Workflows                1 workflow                                                   >

Build with it
  Open the Playground      Try any ability with your own input. Works without AI.       >
  Browse abilities         11 registered, with who provides each one and its contract.  >
  Build your own           Define an ability in TypeScript and use it in any plugin.    >

Status
  AI connection            Cloudflare Workers AI, connected                             >
  Shared model             llama-3.3-70b…, not tested yet                               >
  Background runs          Not set up                                                   >
  Waiting for you          Nothing                                                      >
```

- **The setup line** appears only while something is unfinished, and always shows the next step: connect, test, or turn on.
- **The three shortcuts** keep common jobs one click from the opening screen. An install without the editing tools shows its first few registered tools instead.
- **Status** reads only what the site already knows. It shows the approved model, not a count of available ones, because counting them can mean asking Cloudflare.
- **Waiting for you** checks your latest 100 background runs, because they arrive 20 at a time. If there are more, it says so.
- **Editors** see Use it and Build with it. The server shares the status of AI, workflows and background runs only with administrators, so editors see one line saying who manages them. **Anyone below editor** sees who can use Model Studio, because EmDash can still list it in their sidebar.

## 7. Tools

```
Tools
Get something done. Each tool does one job.

[Search tools        ]   [Every extension v]   [Any AI use v]

Model Studio · built in
  Write a post                       Turn a short brief into a draft you can edit.   Can use AI  >
  Customize theme                    Try a new look, then apply it to your site.     Can use AI  >
  Find a phrase                      See which pages use a word or phrase.                       >
  Find places to add links           Pages that mention a topic but don't link to it yet.        >
  Compare with approved wording      Flags copy that doesn't match the wording you approved.     >
  Ask about your site                Type a question, like "Where do we mention backups?"          >

Writing tools · version 1.0.0
  Draft FAQs                         Suggests two questions and answers for a page.  Uses shared AI  >
  Count words                        Counts the words in some text.                                  >

While you're editing
  Posts                              Excerpts, title ideas and drafts, in the editor's sidebar.  >
  Pages                              A checklist and better search text before you publish.       >
```

- **Every group names the extension** and its version, and adds its ID if two share a name. A tool you can't use shows a lock and who can, such as "Administrators".
- **Search and filters** appear once there are eight tools. Search covers names, descriptions and extensions, and each result names its extension.
- **Large catalogs stay short.** Above 40 tools, each group shows its first five, with "Show all 15".

A registered tool's page:

```
< Tools
Draft FAQs                                                         Writing tools · version 1.0.0
Give it the text of a page and it suggests two questions and answers to add.

Page text
[                                                      ]
[Review and send]   [See an example answer]   [Use example text]
Sends this text to Cloudflare AI (llama-3.3-70b…) after you review it.
Uses your account's quota and may be billed. Nothing on your site changes.

Building something with this?  Open in the Playground
```

**Examples are two different things, so they get two buttons:**

- **See an example answer** shows the saved text and its saved answer. Nothing runs or is sent, and it never touches what you've typed.
- **Use example text** puts the example in the box for you to edit and run. If you've already typed something, it asks before replacing it. **Load example** in the Playground asks too, because both edit the same text.
- **Text that's too long stays in its box.** The page says what the limit is, or about how much to cut.

A tool that doesn't use AI has a plain **Run** button and works with no setup.

**Forms show what will be sent.** A box that's on by default looks on, and an optional number says what's used if you leave it empty.

**The built-in tools** keep their own screens:

- **Write a post** has the brief on one side and the draft on the other. The brief's button is the main one until there's text, then **Save as draft** takes over. After saving, it says the draft stays private until you publish it.
- **Customize theme** puts **Apply theme** and **Discard** at the top of the preview, which stays in view. The controls become folds: Colors (open), More colors, Fonts, Shape and spacing, Contrast check.
- **The checks never use AI and never change your site.** They use your published pages when those are connected, and example pages when they aren't, and always say which. You can change that under "What gets checked", along with the account, fields and exclusions. Opening one reads nothing.
- **Find places to add links** starts with **Load published destinations**. Beside it: "Reads every published page and article on this site to build the list. Nothing leaves your site." The check reads them again, so the result is current.
- **Compare with approved wording** says that it can't tell you whether a fact is true.
- **Ask about your site** works wherever the checks do. It adds post fields and images where those are connected. AI is used only if you switch on help with post-field questions.

## 8. Workflows

The list works like Tools. Each row says what the workflow does, how many steps it has, and whether it uses AI. A workflow's page answers the same questions in the same order.

```
< Workflows
Draft FAQs from a page                                             Writing tools · version 1.0.0
Checks that your page has enough text, drafts two FAQs and counts the words in the answers.

When to use it    You want FAQs, and the page's length checked first.
                  A page that's too short never uses AI.
You'll need       The page's text, at least 20 characters.
You'll get        Two questions with answers, and word counts for the page and the answers.

How it works
  1  Count the words on your page.                                 On your site
  2  Draft two FAQs, if the page has at least eight words.         Uses shared AI
  3  Count the words in the suggested answers.                     On your site
     Skipped if there are no answers.

Page text
[                                                      ]
Test with an example:  [First consultation]  [Too short]

How do you want to run it?
(•) Test run
    No AI. The AI step shows a saved example, so its answer won't match your text.
    Your text is handled on this site, and the run is listed until you leave.
( ) Real run, ask me each time
    Uses AI. Pauses before each AI step until you approve what's sent.
    You can close this page. The run waits for you, and is kept for 24 hours.
( ) Real run, within limits I set
    Uses AI without pausing. You approve the number of requests and the
    answer length once, before it starts. Kept for 24 hours.

[Start test run]
```

The button changes with the choice: **Start test run**, or **Review and start** for real runs. The review then ends in **Start run** when each AI step still asks, or **Approve and start** when none will.

| Choice | Real AI | What you approve | If you close the page | Kept |
| --- | --- | --- | --- | --- |
| Test run | No, saved example | Nothing | It's gone | This visit |
| Run (a workflow with no AI step) | No | Nothing | It's gone | This visit |
| Either of those, with *Keep for 24 hours* | No | Starting it | It carries on | 24 hours |
| Real run, ask me each time | Yes, if it reaches an AI step | Starting it, then each AI request | It carries on, then waits for you | 24 hours |
| Real run, within limits I set | Yes, if it reaches an AI step | Starting it, with its limits | It carries on | 24 hours |

- **Test run is the default.** *Keep for 24 hours* appears once background runs are set up. It stores the text and result on the site's hosting, which can add hosting costs.
- **A test run needs a saved example for each AI step.** If one is missing, the page names the step and says its developer can add one.
- **Only administrators can list workflows.** An editor sees a line that says so.
- **A choice that isn't ready says why** and links to the fix: "Needs background runs, which aren't set up" or "Needs shared AI, which is off".
- **Real run, within limits I set** appears only if whoever hosts the site allows it for that workflow. The page says the limits cap requests and answer length, not the bill.
- **Approvals lead with plain facts:** the text being sent, the model, the cost and how long things are kept. They still expire after five minutes, and now close by themselves and say nothing was sent. Editing the text still cancels one.

**Where the words come from.** A workflow definition can carry four optional pieces of text: when to use it, what you get, what each step does, and why a step was skipped. Studio falls back to each ability's own description and "Only runs if needed". A workflow's name and text are already part of its identity, so changing them means stored runs of the old version can be listed and deleted but not read. This site has no background runner, so it has no stored runs. I'd write the text for the Lakefront workflow and document the fields for other developers.

## 9. Playground

This is the developer's home. It needs no AI connection, and it's reached directly from the tabs.

```
Playground
For developers. Try an ability, see how it behaves, and copy the code to use it.     [Build your own]

[Search            ]        Draft FAQs                                    lakefront/draft-faqs
[Every extension v]         Writing tools 1.0.0 · Contract 1 · Administrators · Uses shared AI

Abilities                   Input                               Result
  Writing tools 1.0.0       Mode [Mock v]   Example [... v]     Preview | JSON
    Draft FAQs              Form | JSON                         Input       passed   2 ms
    Count words             [                          ]        Execution   passed
  Model Studio · built in   [Validate input]  [Run mock]        Output      passed   1 ms
    Generate post
    ...                     Contract                            Use it in your plugin
Workflows                   Input and output schema             TypeScript | HTTP   [Copy]
  Draft FAQs from a page
```

- **It lists every registered ability and workflow,** not only the ones you can run. One that can't run here shows its contract and says why. A built-in names the screen that uses it, and an extension's ability needs its Playground option turned on by its developer. An ability registered the older way, without an extension, is listed under *This site* with its contract only.
- **All of today's controls stay in view:** Local, Mock, Example and Live modes, form or JSON, validation without sending, the full review before a live call, stages, timing, tokens, run ID, schemas, permission and MCP status.
- **Workflows get the same treatment:** where it runs, execution mode, limits, schemas, each step's mapped input and output, and diagnostics.
- **The model is shown, with a link to change it.** An ability can't use a different model for one run, so there's no picker.
- **Mock and Example use the example's own input.** It's shown beside the result as fixed, and your own text stays separate. An ability or workflow with no example says so.
- **Use it in your plugin** gives code that runs as copied, with input and result types written from the contract. The raw HTTP example stays beside it. Which code you get depends on what the ability supports:

| Ability | Code | What it says |
| --- | --- | --- |
| Uses AI, Playground option on | The SDK's client: review, then send | Show the review to the person first. Nothing goes to AI until they approve |
| Uses AI, Playground option off | A direct request | It runs at once and may be billed. Its developer can turn on reviewed calls with `playground: { enabled: true }` |
| No AI | A direct request | It runs the extension's code on the site |
| Workflow | The SDK's workflow client: test, or review and start | Real runs need background runs and shared AI |
- **Every run also goes to Runs,** where a failed one can be examined.

**Build your own** is one page, with code for the kind of install you have:

1. **Define an ability:** what goes in, what comes out and what it does.
2. **Register it** in this site's Model Studio setup. In a full install this also adds the SDK, if it isn't there yet.
3. **Point the site at that file.**
4. **Restart the site,** then choose **Check again**. The ability appears under your extension's name, and local abilities and saved examples need no AI. A mistake in a registration stops the site, as it does now, but the terminal names what to change.
5. **Add one that uses AI,** with the code for a provider if the site doesn't have one.
6. **Run them in order as a workflow,** then **register it**.
7. **Use it in another plugin,** with the code from its page.

It also names the guides that ship with the package. When nothing is registered, the Playground opens on this page.

## 10. Runs

```
Runs
What you've run, and what's waiting for you.

Waiting for you
  Draft FAQs from a page      Ready to send step 2 to AI             Started 10:42    [Continue]

Background runs, kept for 24 hours
  Draft FAQs from a page      Finished                               Yesterday 16:20  >
  Draft FAQs from a page      Stopped at step 2                      Yesterday 15:02  >

This visit, gone when you leave Model Studio
  Count words                 Finished, 14 words                     10:40            >
  Draft FAQs · Mock           Playground, passed                     10:38            >
```

A run opens on its result, laid out as in section 11, then what happened at each step. **Diagnostics** holds the JSON, inputs and outputs for each step, timings, attempts, delivery, tokens, limits, run ID and the copyable report.

A background run also has **Review and send** while it waits, **Check progress**, **Stop**, **Use this text again** and **Delete**, which asks first. Stop says that a request already sent may still be billed. Only a run that's waiting for you can be resumed. A failed one has to be started again.

| State of background runs | What you see |
| --- | --- |
| Never set up | What they're for, what's missing and a link to the setup. No error. *This visit* still works |
| Ready | Your runs |
| Turned off | Your runs, and a note that new ones can't start until it's turned on in Settings |
| Runner unavailable | Your runs, with **Stop** and **Delete** still working. "The background runner isn't available. You can still see, stop and delete your runs. Their text and results will show again when it's back." The server hides them until then, and I'd keep that rule. An open run's text and any approval go too, as soon as the page notices, and come back only once the server returns them again |
| A check on an open run fails for any other reason | "This page couldn't check on the run just now, so its text is hidden." Its text and any approval go, because nobody confirmed they may still be read. **Stop** keeps working, and the page keeps trying |
| An open run's workflow is removed or replaced | Its text and any approval go. **Stop** and **Delete** stay. If the server still allows the text, it's read again |
| No workflows registered any more | Your earlier runs, with **Stop** and **Delete** still working. "No workflows are registered now, so new runs can't start. You can still see, stop and delete earlier ones." |
| Can't reach stored runs | "Your runs couldn't be loaded. Any that are active may still be going." with **Try again** |

*This visit* holds your last 20 finished runs, and any that are still going, under these rules:

- **It stays in the browser tab's memory.** Nothing goes into storage or the address.
- **Background runs aren't copied into it.** They're read from the server each time. Once one is deleted, expired or out of reach, its text and result are gone from every screen.
- **Approvals never go in:** no review, receipt or key.
- **It clears** when you leave Model Studio, when your account changes or when you lose access. So does everything you've typed. **Clear finished** empties the list yourself, and keeps any run that's still waiting for an answer.
- **It survives moving between tabs,** and so does what you've typed. Today that's dropped, and a browser test checks for it, so that test changes on purpose.
- **A run you've started finishes** if you open another tab or start others, so a paid answer isn't lost. Newer runs never push out one that's still going, and its answer goes in as the newest.
- **Back opens the run you were looking at.** The browser's history holds a random label for it, never its ID.

## 11. Results

Tools, workflows and runs share one result layout. Nobody needs JSON to get their answer.

```
Test run finished
Saved example. These FAQs weren't written from your text.

FAQs                                                             [Copy all]
  Is the first consultation free?                                [Copy]
  Yes. It lasts 30 minutes.

  What happens after that?                                       [Copy]
  Everything after the first consultation is quoted.

14 words on the page
12 words in the answers

[Set up background runs]   Run it on your text with real AI.

What happened
  Done            Count the words on your page.                   14 words
  Saved example   Draft two FAQs.
  Done            Count the words in the suggested answers.       12 words

See this run
```

1. **The outcome comes first,** in words.
2. **Where the answer came from is always labeled:** "Saved example, not from your text", "Written by AI, check it before you use it" or "Worked out on your site". A test run of a workflow says that only its AI steps are saved examples, because its other steps use your text.
3. **Answers are laid out as text:** headings, paragraphs, lists, numbers with their meaning, Yes or No, and "None" when something is empty. Labels come from the field's title, or its name if it has none, so the box is never blank. This works for any extension's output, with no extra code from its developer.
4. **Copy gives formatted text** that pastes cleanly into a page. Lists also get a Copy button for each item.
5. **There's one clear next action.**
6. **What happened** shows each step in the same words as before the run.

| Outcome | What it says | Next action |
| --- | --- | --- |
| Test run finished | The AI answer is a saved example | Start a real run, or the setup that's missing |
| Real run finished | Written by AI, check it before you use it | Copy the answer |
| Waiting for you | Which step is next and what it will send | Review and send |
| A step was skipped | "Skipped: the page has fewer than eight words." "No AI was used" appears only if no AI step ran anywhere in the run | Edit the text |
| Stopped by you | What finished, and that a sent request may still be billed | Use this text again |
| Changed since the run | The text or choice has changed, so this result is from before | Run it again |

A failure names the step, the reason, whether anything was sent, and that your text is still there. Today's codes fall into these groups, and the code itself stays under Diagnostics:

| Reason | What it says | Next action |
| --- | --- | --- |
| The text doesn't fit | What's wrong with it, such as too long | Edit the text |
| The AI's answer wasn't usable | It was incomplete, declined or in the wrong form. You may have been charged | Review and try again |
| AI wasn't available | Busy, timed out or unreachable | Try again later |
| A limit was reached | Which limit, and how much was used | Start again with a higher limit, or approve each step |
| You don't have access | Who can use it | Ask an administrator |
| Setup changed | The model, limits or workflow changed after this run started | Open Settings |
| The approval expired | Five minutes passed, or access had to be checked again. Nothing was sent, and the run is still waiting | Review it again |
| The run expired | 24 hours passed, so its text and result are gone | Start a new run |
| We can't tell if it finished | The request may have been billed. Check your Cloudflare account before running it again. It's never retried for you | Open the run |
| Something in this ability failed | It needs its developer, who's named. AI and charges aren't mentioned unless an AI step ran | Open the run and copy its diagnostics |

## 12. Settings

```
Shared AI
  Connection and models      Connect AI, choose the model and turn it on for your plugins.   Needs a test
  Background runs            Let workflows use AI and carry on without this page.            Not set up
  Data, limits and access    Where text goes, what's kept, what's limited and who can do what.

Outside this site
  Connect an AI assistant    Let an assistant you already use work with this site.
```

**Connection and models** is the one place AI gets connected, in the order you need it:

1. **Connection:** which AI provider the site uses, whether it's reachable, and what to do if it isn't. The name and the processing notice come from the provider's own setup, so it doesn't have to be Cloudflare.
2. **AI on or off** for the whole site, in the full install. The platform install has no such switch.
3. **Shared model:** turning on one model for your plugins. A full install uses the default model from its settings. A platform install uses the host's default, or lets you find and choose one if there isn't a default. In a full install without the SDK, this says a developer needs to add it first.
4. **Models for Model Studio's own tools,** in the full install: Writing, Design, and Post-field questions. A row without its own choice says "Uses the default model". The last one says it isn't in use when post-field questions aren't connected.
5. **Advanced connection controls,** with the whole existing panel.

**Turning on shared AI** stays two separate decisions, as in Release 1. You can do it here, or on the page of a tool that needs it.

```
Set up shared AI · Step 1 of 2: test the model
Sends a short, fixed message to llama-3.3-70b… It contains none of your text.
Uses your account's quota and may be billed.
[Send test]   [Not now]

Set up shared AI · Step 2 of 2: turn it on for this site
The test passed.
Every registered ability, workflow and plugin on this site can then use this model.
Administrators still approve what's sent each time they run one here.
Turning it on sends nothing.
[Turn on for this site]   [Not now]
```

- **You keep your text** through both steps.
- **A decision covers only what's on screen.** If someone changes shared AI while you're reading, your click does nothing and the page shows the new state. That includes getting a test ready, because it would remove a test a colleague has passed since.
- **Hiding the page closes whatever you were deciding on.** If access can't be checked, an open test or approval has to be made ready again. Your text stays.
- **Nothing that uses AI, starts a run or changes something goes out while access is being checked.** Pressing **Send** in that moment waits for the newest check. If that check fails, or finds a different account, everything decided before it is canceled for good. Getting back in never sends it, whichever answer arrives last, so it has to be approved again. Requests that have already left aren't touched.
- **Settings never guesses about shared AI.** Until it has been checked again after a save, the page says what saving would do in each case.
- **Getting a test ready says what it costs you.** If going back to an earlier model would no longer work without a new test, the page says so above the button, and setup doesn't start by itself.
- **Changing the default model turns shared AI off** until the new one is tested and turned on. In a full install, turning AI off pauses shared AI, and turning it back on resumes it without a new test. Going back to the default model that was approved before resumes it too. Settings says which will happen before you save, and names the model.
- **Turning shared AI off asks first,** because turning it on again needs a new test. In a full install, the question also says that Model Studio's own tools keep using AI.
- **A passed test isn't wasted.** If turning on fails, or you close the page, you come back to step 2 for up to 24 hours. A new test is needed after that, for a different administrator, or if the model or connection changes. The page says which one applies.
- **A colleague's passed test is never thrown away by accident.** The page says another administrator has one that only they can use. Getting your own ready removes it, so that's a separate button.
- **A failed test says why** and what to try, such as a different default model.

**Data, limits and access** gathers facts Studio already has, in plain words. It's read-only.

- **Where text goes:** the provider, the route and the host's processing notice.
- **What's kept:** background runs for 24 hours, *This visit* in your browser tab only, and whether the host receives run events without your text.
- **Limits:** whether the host has set a quota, and what a real run without pausing may use.
- **Who can do what:** editors can use abilities that don't use AI, unless the developer asks for a higher role. Only administrators can run ones that do, or change any of this. EmDash roles control it.

**Connect an AI assistant** keeps the MCP address, scope and role note, saving a reviewed post, and the connection guide.

## 13. What each action does

This is what the line beside each button says.

| Action | What's sent | Cost | What changes |
| --- | --- | --- | --- |
| Write a draft, or suggest a look | Your brief, to Cloudflare AI | Uses quota, may be billed | Nothing until you save or apply |
| Save as draft | Nothing | None | Adds an unpublished post |
| Apply theme, or restore the original | Nothing | None | Every public page. Asks first |
| Run a tool without AI | Nothing leaves your site | None | Nothing on your site. Listed until you leave |
| See an example answer | Nothing | None | Nothing |
| Test run of a workflow | Nothing leaves your site | None | Nothing on your site. Listed until you leave |
| Test run kept for 24 hours | Nothing goes to AI | Can add hosting costs | Text and result are stored for 24 hours |
| Run an AI tool, or a Live run in the Playground | The text you reviewed, to Cloudflare AI | Uses quota, may be billed | Nothing on your site |
| Real run of a workflow | Each AI step's text, to Cloudflare AI | Uses quota and hosting, may be billed | Nothing on your site. Text and results are stored for 24 hours |
| Find a phrase, find places to add links, compare wording | Nothing leaves your site | None | Nothing |
| Ask about your site | Nothing, unless you switch on AI help for post-field questions. Then your question goes to Cloudflare AI | None, or uses quota with AI help on | Nothing |
| Send test | A short fixed message, to Cloudflare AI | Uses quota, may be billed | Nothing |
| Turn on for this site | Nothing | None by itself | Registered abilities can use the model, site-wide |

An extension's own code decides what a tool without AI does. Studio can't check that it changes nothing, so for other people's extensions the line says "Runs *extension name*'s code on your site. No AI."

## 14. Every kind of install

| Install | Overview | Tools and Workflows | Playground |
| --- | --- | --- | --- |
| **Platform only, nothing registered** | Leads with *Build your own* and shared AI setup | Say what will appear here, and that a developer adds it | Opens on *Build your own* |
| **Full, SDK not added** | The built-in tools and their AI setup. *Build with it* says a developer adds the SDK to share AI with other plugins | Built-in tools. Workflows says the same about the SDK | Built-in contracts, and *Build your own*, which starts by adding the SDK |
| **Full, SDK added, nothing registered** | The built-in tools, shared AI setup and *Build your own* | Built-in tools. Workflows says what they are and how one gets here | Built-in contracts, and *Build your own* with the code for a full install |
| **This site** | As sketched in section 6 | Built-in tools, one extension, one workflow | Everything registered |
| **Several independent extensions** | Counts by extension | One group for each | Grouped and filterable |
| **Hundreds of abilities** | The same | Search, filters and short groups | Search and filters |
| **Another AI provider, no default model** | Names that provider. The next step is choosing a model | The same tools, with that provider's notice in each review | The same |

All six tabs always show. An empty one explains what belongs there in one line for administrators and one link for developers.

## 15. Acceptance criteria

The work isn't finished until every one passes.

### Administrators

A first-time administrator, without documentation or a developer, can:

| # | They can | The journey that proves it |
| --- | --- | --- |
| A1 | Understand what Model Studio does from the Overview | Say what it's for, and pick the right row for four plain requests |
| A2 | Explain the difference between a tool and a workflow | Answer from the two lists, and know the Playground isn't where they need to go |
| A3 | Run a tool that doesn't use AI, with nothing set up | Count words on their own text with AI off and disconnected |
| A4 | Tell a saved example from a real AI answer | Compare an example answer, a test run and a real run |
| A5 | Set up AI and return to their task with their text intact | Type text, test, turn on, send. Repeat with turning on interrupted, and confirm no second test |
| A6 | Say what a workflow will do before starting it | Name its steps, its condition and what comes back |
| A7 | Tell whether a run will need approval later | Predict it from the choices, then start one of each |
| A8 | Read and copy a useful result without developer controls | Copy two FAQs and paste them |
| A9 | Find, inspect, resume and manage earlier runs | Leave a waiting run, come back, continue it, stop one and delete one |
| A10 | Say which actions cost money, send data or change the site | Match each main button to the table in section 13 |

### Developers

| # | They can | The journey that proves it |
| --- | --- | --- |
| D1 | Say what Model Studio is for: shared AI that plugins build on | Answer from the Overview alone |
| D2 | Install it without Lakefront's code or the editing tools | Install the platform package in a clean test site and open every tab |
| D3 | Register their own ability with the TypeScript SDK | Follow *Build your own* in a disposable site, starting with nothing registered |
| D4 | Find that ability in the interface | It appears under their extension's name in Tools and the Playground |
| D5 | Test it without a paid connection | Run it locally, and run an AI ability against its saved example |
| D6 | Inspect inputs, outputs, validation errors and diagnostics | Send bad input and see the field named, then read the stages of a good run |
| D7 | Use the approved shared model without writing provider code | Run an AI ability after an administrator approves the model, with simulated AI |
| D8 | Combine abilities into a workflow | Register one from two abilities and run it in the Playground |
| D9 | Use an ability from another plugin | Paste *Use it in your plugin* into an independent plugin's admin page and run it, for one ability with AI and one without |
| D10 | Diagnose a failed run, including permissions and limits | Cause one of each failure and find the reason in Runs |
| D11 | Combine independent extensions | Register two unrelated extensions, use an ability from each in one workflow, run it and read the result. Then use one of those abilities from a separate plugin. One AI approval covers all of it |

**Success measure:** a developer who's new to Model Studio finishes an integration in under 30 minutes. That's the existing Release 1 target.

### How they're tested

- **Setups:** disconnected, partly set up, failing and fully set up. "Failing" covers AI errors, turning on failing after a passed test, a run that fails or ends unknown, and the runner going down with runs in progress.
- **Installs:** platform only, full without the SDK, full with nothing registered, this site, four independent test extensions (products, documents, search and support), and 20 extensions with 300 abilities. The made-up extensions are test fixtures and don't ship.
- **Providers:** Workers AI, and a simulated provider that isn't Cloudflare and has no default model.
- **Browser tests** drive the redesigned screens with simulated AI and the simulated runner, which I've confirmed works. The same simulated answers also feed the real EmDash admin on a local copy.
- **D3, D8 and D9** are done by a separate AI developer who gets only the interface and the packaged guides, in a disposable site.
- **Whether the words make sense** can't be automated. For A1, A2, A4, A6, A7, A10 and D1, a separate AI reviewer who hasn't seen this spec or the code answers from the screens alone.
- **Both are stand-ins for people.** Before release I'd still suggest watching one real administrator and one real developer try it.

## 16. What stays, and where it goes

Every control that exists now, and its new home. A test for each area looks for these.

### Tools

- **Write a post** (was Post draft): Article brief · Generate post · Try example · replace-unsaved-text confirmation · Title, Excerpt and Body · formatting hint · Save as draft · Open saved draft · New post.
- **Customize theme** (was Theme): Design brief · Generate theme · Try example · Match surfaces · Core palette · Surfaces and borders · Primary actions and Night sections when the policy allows them · policy note · Font pairing · Type scale · Heading weight · Corners · Section spacing · Contrast check with every pair · contrast warning · Apply theme with confirmation · Discard · Restore original theme with confirmation · Current and Preview · preview page picker with discovered pages · Desktop and Mobile · Review link and Copy link · shared preview links and their three messages.
- **Find a phrase** (was Check a phrase): example or published source · what the check reads · phrase field · Check pages · Try example · Stop · Check again · partial and stale notices · results table · Inspect · previous and next match · search fields · search preview · Keep as is and Undo · Open in EmDash · example handoff · Change phrase · New check · checked pages · last completed check.
- **Find places to add links** (was Internal links): source · destination · topic phrase · Check link opportunities · Try example · Stop · Check again · Change destination · open source and destination in EmDash · every notice above.
- **Compare with approved wording** (was Editorial consistency): source · reference name, version and statements · Check wording · Try example · Stop · Check again · Change source · findings with citations · every notice above.
- **Ask about your site** (was Assistant): question box · field questions and follow-ups · site questions and their source · images with search, filters, details and preview · Media Library link · AI interpretation switch · Clear chat · Retry · read-only and example labels.
- **Registered tools** (was Playground, Tools): list and search · run on your own text · example answer · example text · example picker · review before sending · five-minute expiry · cancel · result, stale notice and copy.

### Workflows

List and search · examples · form · test, reviewed and unattended runs, including stored test runs · call and token limits · run review with storage and cost notices · Recover start · steps · result and copy.

### Playground

- **Abilities:** list and search · form or JSON · run mode · Validate input · review with model, route, instructions, input and output schema · result as preview or JSON · Copy result · stages, timing, tokens and run ID · name, tags, schema and API example · recheck and first-ability help.
- **Every registered ability** (was Abilities): all eleven, with method, address, permission, MCP tool name, versions and schemas.
- **Workflows:** form or JSON · runner · local, mock, reviewed and unattended modes · limits · schemas · step contracts, inputs and outputs · diagnostics · registration help.

### Runs

List, refresh and paging · open a run · clear finished · sync, cancel, edit as new, delete with confirmation · step approval · budget table · original input · recovery messages · expiry · list, status, cancel and delete while the runner is unavailable.

### Settings

- **Connection and models:** main switch · connection state and setup help · Refresh catalog · models and pricing link · default model and three task models · browse with search, task, author and compatibility · use default · test with confirmation · reasoning and numeric controls · Save, Discard, Restore defaults, Reload · revision conflicts · unsaved-changes guard · shared model test, turn on and turn off · Local, Cloudflare and Advanced panels · Recheck · detected services · Find models · select, review, test, activate · Disable SDK services and Disconnect with confirmation · host controls.
- **Background runs:** connection state · test, enable, disable, disconnect · unattended AI and its limits · refresh · host setup.
- **Connect an AI assistant:** MCP address and copy · scope and role note · saving a reviewed post · connection guide.

### Not touched

- Server routes, existing request and response fields, error codes, MCP tools and permissions. The only new fields are the optional workflow text in section 8. Some error messages now say what to do, and site questions understand the new names.
- Every confirmation, including separate approval to test and to turn on. Turning shared AI off gained one.
- Access rechecks, review expiry, revision checks, and dropping drafts when the account changes or you leave.
- The post and page editor panels.
- What each role can read or do. Screens explain a missing permission instead of asking the server for more.

### Words

| Before | After |
| --- | --- |
| Theme, Post draft | Customize theme, Write a post |
| Site intelligence, Assistant | Four named checks in Tools |
| Abilities | The Playground's catalog |
| Live AI, Connections | Shared AI |
| Sample answer, Use sample text | See an example answer, Use example text |
| Run now, Mock (in Workflows) | Test run |
| Review each step, Run unattended (in Workflows) | Real run, ask me each time. Real run, within limits I set |
| My runs | Runs |
| Sync run, Cancel run, Edit as new | Check progress, Stop, Use this text again |
| Inherited | Uses the default model |

The Playground keeps the SDK's own terms.

## 17. Not in this release

These came up while planning. Each needs new SDK features or infrastructure, so I've left them out. There are no placeholders for them.

- **Choosing a model for one ability or one run.** Abilities can only ask for the shared default.
- **Showing an ability in the Playground but not in Tools.** One option controls both today. This will matter once extensions have many abilities meant only for developers.
- **Listing which plugins use an ability.** Studio isn't told which plugin is calling.
- **A lasting history of tool runs,** or seeing other people's runs.
- **Editing permissions, agents, and a workflow builder.**

## 18. Addresses

`?studioView=` takes `tools`, `workflows`, `playground`, `runs` or `settings`. `&ability=`, `&workflow=` and `&studioPage=` open a page inside a tab. Links to `playground` and `workflows` keep working as they are. `connections` opens Settings, and shared theme previews open Customize theme.

Only names go in the address. Your text, results, run IDs and approvals never do.

## 19. Build order

1. Shared pieces with their own tests: addresses, catalog search, readable answers, failure wording, copied code, this visit's runs
2. The shell and Overview, for both installs from the start
3. Tools, and turning on shared AI with any provider
4. Workflows and run choices
5. Runs
6. Playground, *Build your own* and *Use it in your plugin*
7. Settings
8. The full install's built-in tools: writing, theme and checks
9. Acceptance journeys, before and after screenshots, and documentation. That includes the mission, which isn't in the repository yet

Existing browser tests use the old names, so I'll change those names and the steps to reach each screen. What they check stays. I'll also cover keyboard and phone use, dark mode and WebKit.

All of this stays on the `feat/model-studio-admin-ux` branch. Nothing gets deployed, no live setting changes and no real AI runs.

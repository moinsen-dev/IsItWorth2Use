# IsItWorth2Use

A local workbench for trying public GitHub repositories and deciding which ones fit your projects. A trial records the revision, commands, results, assessment and project context. The interface and new assessments use English. Imported descriptions, quoted evidence and historical reports retain their original wording.

## Install the public workbench

The [installer](https://isitworth2use.moinsen.dev/install) works without a GitHub account or repository access. Use a normal user account on macOS or Linux (x64 or arm64). [Review the shell script](https://isitworth2use.moinsen.dev/install.sh) before running downloaded code.

```sh
curl -fsSL https://isitworth2use.moinsen.dev/install.sh | sh
```

The installer verifies the release archive and uses Node.js 22.18+ if available. Otherwise it downloads a pinned, checksum-verified Node.js runtime into the release directory. The Linux fallback requires glibc. A normal installation starts the workbench in the foreground and opens its community view where possible. Use `sh install.sh --no-start` after downloading the script to install only. Press Ctrl+C to stop the server. No shell profile changes or administrator access are needed.

- Start or restart with `~/.local/bin/isitworth2use`. To use another port, set `LAB_PORT` for the workbench, CLI and MCP.
- Install Git and Python 3. Start Docker for practical tests. The trial report offers to prepare missing test images or continue with source analysis only. To prepare images in advance, run `~/.local/bin/isitworth2use prepare` (add `--nakama` for Nakama). Choose your signed-in AI CLI in Settings for assessments. Connect your GitHub CLI in Settings for private stars and higher API limits during trials.
- Connect MCP with the absolute path to the launcher as the command and `mcp` as its argument. Start the workbench first. The installed version connects to the public pool by default. Sharing requires a separate opt-in in Settings.
- To update, stop the workbench and repeat the installation. Releases live in `~/.isitworth2use/releases`. The lab is separate at `~/.isitworth2use/lab` unless `LAB_HOME` overrides it. To uninstall, remove the managed launcher and the releases directory. Keep your lab to preserve your history. Docker images are separate.
- Developer-only match adapters, the local preview pool and private evidence import are excluded from the public package. The browser assets, bundled Node runtime code and required trial scripts are inspectable. [Release instructions](deploy/pool/README.md).

## Disposable local VMs

In the local workbench, select **VM trial** beside a GitHub URL or open **VM lab**. Install [Lima 2.3 or later](https://lima-vm.io/docs/installation/) once. On macOS with Homebrew, use `brew install lima`. Linux requires a working Lima hypervisor. Each attempt creates a fresh Ubuntu 24.04 VM with two CPUs, 2 GiB of RAM and a 10 GiB sparse disk. The first boot downloads the base image. Guest commands use a separate unprivileged account with internet access and no mounted host folders or forwarded SSH agent. This mode clones public repositories without account credentials.

The lab detects npm projects, Python packages, Rust crates and static sites with a root `index.html`. It runs a declared npm test, discovered Python tests or Cargo tests inside the guest. You can also supply a representative task as a guest test command. HTTP demos use guest port 8080. A retained checkout without a functional result can run its first check from the same report. Unsupported layouts can supply a custom check.

After a VM trial, the workbench sends the tested revision, a README excerpt, commands and bounded output to the AI CLI selected in Settings (Codex by default). The report records its use recommendation, supporting steps, limitations and the next check. Earlier reports offer **Assess this trial**. An installation or an HTTP response alone leaves adoption undecided. The report distinguishes the AI recommendation from the Workbench score.

**Ask Codex about this trial** is available in completed VM and standard reports. Questions use your local Codex CLI login, this report’s evidence and recent turns in its conversation. Codex answers from the saved evidence with its tools disabled. Chats and assessments are stored in the local database, remain readable after VM cleanup and are excluded from community sharing.

In a retained VM report, enter a question and select **Plan a follow-up**, or plan a test from an earlier chat answer. Review the proposed success criterion and guest command, then select **Run in this VM**. The workbench verifies the saved Git revision and runs the check in the existing checkout for up to two minutes. The report keeps the output, previous recommendation and the AI’s explanation of what the new evidence changes.

Open **Preview VM cleanup** to inspect the instance files and their allocated size. **Delete this VM** stops the demo and deletes that instance. The SQLite report, Lima runtime and reusable base image remain. Storage lists undeleted instances, including interrupted attempts. Shared blocks and filesystem snapshots can affect the actual space reclaimed.

## Terminal and agent commands

The CLI works with the same local collection as the web app. Run `isitworth2use start` in one terminal and use the following commands in another. If the launcher directory is outside your PATH, use `~/.local/bin/isitworth2use`. From a checkout, use `npm run --silent cli --` followed by the same arguments.

```sh
isitworth2use --help
isitworth2use help agent --json
isitworth2use repo add heroiclabs/nakama
isitworth2use repo update heroiclabs/nakama --need "Compare season standings across two clients"
isitworth2use repo get heroiclabs/nakama --json
isitworth2use repo list
```

`repo delete` (alias `repo archive`) removes a repository from the active collection and records your reason. Reports and files stay available. Use `repo list --archived` to find the entry and `repo restore OWNER/NAME` to return it. For example, `repo delete OWNER/NAME --reason workflow --note "Requires a second editor"` records a workflow mismatch.

With an assessment profile configured, `trial start OWNER/NAME --json` returns immediately with a run ID. Use `trial get RUN_ID --json` to read progress and evidence. `project list` returns IDs for the optional `--project` argument. Each data command supports `--help` and `--json`. The agent guide lists side effects, exit codes, cancellation and terminal states. Set `LAB_PORT` to the same port for client and server when using another workspace.

## Open from a development checkout

Install Node.js 22.18 or later, npm, Git, tar and Docker with Linux containers. For AI assessments, sign in to Claude Code (`claude`), Codex (`codex`) or Google Antigravity (`agy`).

```sh
npm ci
npm run runner:prepare
npm start
```

Paste a GitHub URL or `owner/repository` and press **Enter** or **Run trial**. This saves the repository and opens its live report. On your first trial, the focus and provider are editable in the same form. **Save only** adds a repository without a profile or checkout. Use **Settings** to change the profile or CLI later. The provider receives your trial interests, relevant project descriptions, selected source excerpts and trial log through your existing account. [Open Workbench](http://127.0.0.1:4382/#repos) · [Read the MimVox example](http://127.0.0.1:4382/#beispiel)

Every trial report opens with **Using this tool**. It shows the claimed benefit, installation instructions linked to the inspected revision, and a way to measure the benefit without assigning a project. A proposed check describes a task and its success criterion. An observed outcome cites the actual test output. **Check evidence** opens the command and captured output of a separately recorded local check.

### Automatic use case checks

On a new **Run trial**, the selected AI looks for a useful task in the checked-out documentation or code. A confirmed need guides the choice but a project is optional. Before execution, the lab saves the source quote, two distinct inputs and predicted outputs, and the intended scope. This planning step uses the configured provider and can consume additional quota.

The lab controls execution and compares outputs independently of the AI. Supported tasks use a tracked Node.js or Python command or exported function, or a root Rust or Go command with the required tools and dependencies available. Commands take text through stdin, an argument or a temporary file. Functions take JSON arguments. Only the inputs go to the sandbox. The comparison checks the full text (normalizing line endings and ignoring one final newline) or the parsed JSON value. The AI cannot submit a shell script for an automatic case.

**2/2 examples matched** applies to the two displayed examples. **Output mismatch** means a prediction disagreed with the observed output. The prediction itself may need correction. Missing tools, truncated output, unavailable providers, unsupported layouts and unreadable results leave the question open. A passing test suite, successful command or HTTP response alone never verifies this task. A separate personal score still requires a confirmed need.

**Compare inputs and outputs** shows the inputs, predictions, actual values and rationale. The standard runner uses temporary offline containers. A new automatic VM trial checks the examples in the guest with network access disabled for those commands. Custom VM commands, explicit follow-ups, archive retests and source-only reviews keep their own scope. Automatic examples remain local to the lab and its configured AI, outside the community contribution. CLI `repo get --json` and MCP `get_repository_context` include recent standard and VM findings in `recentTrials`.

## Community pool

Open [Community pool](http://127.0.0.1:4382/#community) to search technical results by GitHub owner or repository. A visitor can also open the [public HTTPS view](https://isitworth2use.moinsen.dev/) without a lab, GitHub account or AI provider. A result in your workbench links to your saved decision. **Set up my trial** prepares the regular intake without starting a paid request.

Each person runs **one private lab under their own OS account**, with their own `LAB_HOME`, GitHub CLI identity, star inbox, projects, provider and history. The lab on port 4382 remains loopback-only. Sharing a lab or exposing the workbench to the network would expose its personal data and allow trials using its owner’s quota. Keep personal installations separate, including their CLI credential stores. Changing the GitHub identity inside one workspace does not create a new private workspace.

**Personal AI access.** Choose the signed-in CLI in Settings. For BYOK, inject [CODEX_API_KEY](https://developers.openai.com/codex/noninteractive/) or [ANTHROPIC_API_KEY](https://code.claude.com/docs/en/env-vars) from your own local secret manager when launching the lab. Only the matching assessment CLI receives that variable. Antigravity uses the local CLI login. The settings page shows the access method and installed CLI, without checking model quota. Never put secrets in your profile, the pool address, a Git checkout or the browser. The AI still receives the evidence described above. Browsing the pool does not invoke it.

### Connect several workbenches

Start the [installed workbench](#install-the-public-workbench) or run `npm start` from a checkout. The workbench and MCP now use [the shared pool](https://isitworth2use.moinsen.dev/) by default. Opening Community pool sends the search to that host. Anyone can read the results. To contribute, check the exact destination in [Settings → Community sharing](http://127.0.0.1:4382/#profil/sharing), choose **Enable automatic sharing**, then start a new public trial. Check the report for the submission receipt. Consent for a previous local pool does not apply to this address.

If your workbench already supports community sharing but still starts a local pool, point it at the shared service from its project folder:

```sh
COMMUNITY_URL=https://isitworth2use.moinsen.dev npm start
```

For a local-only pool use `npm run start:local`. This explicitly uses the separate [loopback listener](http://127.0.0.1:4383/) and its original database, even if a different URL is configured. To keep MCP on the same local destination, set `COMMUNITY_URL=http://127.0.0.1:4383` in its environment too. A second lab on the same computer can use that URL with `npm start`, a different `LAB_PORT` and its own private `LAB_HOME`. Use a separate OS account per person.

### Operate a pool

[Production setup and verification](deploy/pool/README.md) cover the standalone HTTPS service at `isitworth2use.moinsen.dev`.

For a shared installation, run only the pool service on the host. It requires Node.js and the project dependencies. No Docker, AI access or personal database is needed.

```sh
POOL_HOME=/var/lib/isitworth2use-pool POOL_PORT=4383 npm run pool
```

The service binds to 127.0.0.1 by default. Put only its port behind a trusted HTTPS reverse proxy with request rate limits. Keep the data directory persistent and private. Set `COMMUNITY_URL` to that HTTPS origin in each lab before starting it. The client refuses credentials, path prefixes, query strings, non-loopback HTTP and redirects. A change of destination requires consent for the new host. The server serves the public web view, `GET /v1/repos?q=…&offset=0` and signed `POST /v1/results` only. No user account endpoints are exposed. Searches go to the configured pool. Its operator and reverse proxy can observe network metadata, including IP addresses. Minimize access logs.

### What a contribution means

- Each lab starts in read-only mode. **Settings → Community sharing → Enable automatic sharing** applies to future starts through the workbench and MCP. No historical uploads. Starring, saving, re-evaluating a score or importing a private match report does not publish anything. Turning sharing off cancels queued uploads. A transmission already in flight may have reached the server. Accepted results stay in the pool.
- The lab needs a successful checkout and positive public identity evidence from [GitHub](https://docs.github.com/en/rest/repos/repos#get-a-repository). It checks again before sending. The pool separately verifies public visibility, the numeric repository ID, name and commit. It hides entries when visibility verification expires after an hour, or earlier on a failed visibility check. The pool runs its own anonymous verification without receiving GitHub credentials. Its separate rate limit can delay verification and temporarily hide entries even when the workbench is signed in. The lab retries delivery failures on restart, after a trial and every five minutes. Its report shows the contribution status and fields.
- The signed record contains the public repository ID and name, commit, UTC day, per-repository sequence and up to two fixed checks with test version, Linux container environment, result and optional release. Special project trials stay local. For a fresh public checkout without an eligible standard check, only the repository and revision are listed. No account, personal score, project, secret, free text, code, paths or logs are sent. The pool never receives the private signing key.
- Each lab generates a separate Ed25519 key per repository and destination. The pool keeps the latest reported outcome per key, commit, release and test version. Public responses contain counts only. **Blocked** means no usable test result. Failures and successes from different labs are shown together. A valid signature proves consistency of a reporting key. It cannot prove a unique human, an independent machine or truthful execution. The community counts do not modify personal scores.

## GitHub access for trials

Connect once in [Settings → GitHub](http://127.0.0.1:4382/#profil/github). The workbench uses the connected GitHub CLI account for public repository metadata, release discovery, commits, published advisories, update and archive checks, and the visibility check before contributing. The Nakama preparation command reads the same connection from the lab. The CLI account must match the saved account ID and login. An expired or changed account produces an error. Reconnect in Settings or explicitly disconnect to use anonymous access.

In **Project maintenance**, the trial report shows the access method and remaining REST requests at the time GitHub responded. GitHub normally permits [60 requests per hour per IP without authentication and 5,000 per hour per authenticated user](https://docs.github.com/en/rest/using-the-rest-api/rate-limits-for-the-rest-api). Other clients using the same account can consume this allowance. The GraphQL points shown for star imports are separate.

Only public repositories qualify for trials. Git checkout and the test container receive no GitHub credentials from this connection. The project score and the REST budget stay out of public submissions.

## Star inbox

Select a starred repository name or **Key questions** to open its nine answers in place. The GitHub link still opens the original repository. The brief uses saved metadata, README excerpts, local project suggestions and any existing reports. Opening a star requests its README from GitHub only when needed. Reopening it reuses the result while the list stays loaded. With GitHub connected, the lab verifies the account, repository ID and visibility before showing excerpts. The brief never sends project details to GitHub, runs code, changes a score or adds the star to the Workbench.

Enter a GitHub username in the [Star inbox](http://127.0.0.1:4382/#stars) to import public stars. The lab checks for new stars every 30 minutes while running, and refreshes the complete list every 24 hours to reconcile removals and older metadata. **Sync now** checks for new stars immediately. A failed request keeps the last complete local snapshot. The lab never writes to GitHub.

For higher limits and private stars, open [Settings](http://127.0.0.1:4382/#profil) and choose **Connect GitHub**. The lab uses the active github.com account in [GitHub CLI](https://cli.github.com/). If the CLI needs a sign-in, follow the device link in Settings and approve the one-time code on GitHub. GitHub CLI manages credentials. On installations with Secretariat, the lab runs the CLI through the `werkzeuge` profile. The lab never asks for an access token or writes one to its database. Connecting runs a full import immediately, independent of saving the trial profile.

The signed-in importer reads the [authenticated user's starred repositories](https://docs.github.com/en/graphql/reference/objects#user) through GitHub CLI. It checks the account ID on each page, and shows the [GraphQL point budget](https://docs.github.com/en/graphql/overview/rate-limits-and-query-limits-for-the-graphql-api) reported at the last sync. Visibility depends on the CLI account and organization permissions. An expired session or a changed account leaves the last successful snapshot available locally. Disconnect before changing accounts.

Use **Show → Private** to see [private stars](http://127.0.0.1:4382/#stars/private). Their repository metadata is stored in the local lab database and included in search and project matching. Private entries have no trial or Workbench action. Their embeddings are excluded from the disk cache. **Disconnect** removes private entries from the inbox and restores public sync without signing out of GitHub CLI or affecting reports, public stars or your GitHub account.

Search by name, description, topic, language or suggested project. Use **Project** to see relevant repositories, or open **Find matching GitHub stars** from a project. Existing trial evidence and explicit links come first. Suggestions compare repository descriptions and topics with project descriptions and open questions. They are leads for a trial and do not affect the score. Missing, stopped and frozen Kajuto projects are excluded from new suggestions.

Matching runs locally. It uses keywords and, when available, a cached multilingual MiniLM model. To configure another installation, set `LAB_STAR_PYTHON` to a Python executable with NumPy, PyTorch and Transformers, and `LAB_STAR_MODEL` to the local snapshot directory of `sentence-transformers/paraphrase-multilingual-MiniLM-L12-v2` with safetensors weights. The lab does not download model files. It caches embeddings in `LAB_HOME/star-embeddings.sqlite`.

### Analyze unmatched stars

With GitHub connected, a sync waits for local matching to finish, then checks stars with no project suggestion, including private and hidden stars. Hidden items stay hidden. **Analyze unmatched** resumes missing checks. Once all have been checked, **Recheck unmatched** reads the remaining misses again. Leave the lab running. Completed batches survive a restart. A changed push date invalidates the previous sample on sync.

The lab reads the default branch through GitHub CLI and pins further requests to that commit. It inspects folder names and samples up to five files per repository, prioritizing a README, a package manifest, application code and a test. It extracts a short README introduction, structural terms, dependency names and identifiers locally. It does not clone repositories, run their code or send portfolio data to GitHub. The sample can miss files in deep trees, unsupported languages and large or binary files. Disconnecting also removes private samples.

Open [Content matches](http://127.0.0.1:4382/#stars/content) for suggestions from this analysis or [No project match](http://127.0.0.1:4382/#stars/unmatched) to review the rest. Expand the source summary on a row for the exact GitHub revision and file links. A content match is a hypothesis for a trial. It never creates a project link, a report or a score.

**Save to Workbench** adds a bookmark. **Run trial** uses the displayed project, which you can change before starting. Only a trial checks out code. **Hide from inbox** preserves the GitHub star, saved repository and reports. Select **Hidden** under **Show** to return it to the inbox.

## Library and trial history

Use **Tool or task** to find a repository by what you tried. Search covers saved questions, observations, measurements and limitations, including older reports and removed VMs. The star inbox searches these records for repositories already in your library. Trial history includes archived tools. Search works locally without an AI request or a project. It combines words in any order and recognizes a small English and German vocabulary, so both “typo-tolerant place search” and “Ortssuche mit Tippfehlern” can find the same evidence.

The row shows the latest result and what remains open. **Matched report** links to the source of a search hit. **Measured separately** identifies a recorded comparison alongside the original software test. **Follow up** opens an editable question in a retained VM's report. A removed VM offers **New VM trial** instead. Neither action runs a command until you confirm the test. VM findings and separate measurements do not recalculate a personal score.

Click a repository row to expand **Key questions**, even after **Save only**. The nine answers cover purpose, owner, problem, audience, setup, cost, maturity, project fit and local tests. **Documented** links to GitHub, the README at the inspected commit or a saved project link. README excerpts reflect the author's claims. **Tested here** links to the latest completed check in each area, including failures. Examples and skipped tests do not count. **Open** marks missing evidence, possible project matches and unanswered trial questions. Opening the brief never checks out code, calls an AI provider or changes a score.

Trial reports open with three of these questions: what the tool is, which problem it solves and what this particular trial verified. Expand the other six for the audience, workflow, owner, cost, maturity and potential project fit. New assessments can explain a use case in plain English and cite an excerpt from a sampled file at the trial revision. The report retains the README findings after cleanup. For an older trial it can recover the original README from the retained Git checkout. Missing sources and blocked tests remain open.

Each library row shows the repository's purpose, the latest local trial result or blocker, and your decision. A missing test image can appear alongside **No current need**. **Set need** records a concrete problem, also available in the URL form. A deliberately linked, unanswered project question can also confirm a need. An AI-selected project, a star or a passing demo alone leaves the need open. You can still explore a new tool and collect technical evidence.

**Use tested need** connects a project-specific follow-up to the exact question it tested and opens a new scoring preview. It requires a named project and a verified result in its trial log. Editing the question breaks the link to that evidence. A Neon Coil practice score covers the two independent Nakama leaderboard reads. The separate City League report shows whether a bot-free ranked duel actually occurred. Empty standings alone cannot establish that.

A personal recommendation requires a confirmed need and a finding backed by a quote from an executed test or scenario. A pass count alone is insufficient. The reviewer considers workflow changes, integration effort and ongoing complexity. For the tested need, the score weights task fit at 50%, reliability at 25% and ease of setup at 25%. A different need never inherits the previous rating as its recommendation. **Latest report** opens the evidence. Earlier reports keep their original verdict, project context and calculation.

**Re-evaluate** compares one saved assessment against the current scoring rules and your current decision. **Re-evaluate all** covers every active Workbench repository, including rows hidden by filters. The preview shows the previous and proposed results, the reason, unchanged technical findings and the source report. It explains which entries lack usable evidence or are already current. This local calculation runs without a checkout, installation, retest or AI request.

Select the proposals you want and choose **Apply** or **Apply selected**. **Cancel** leaves every assessment unchanged. If a selected assessment or decision has changed in the meantime, refresh the preview before applying the batch. Open the score or **Technical findings** to see **Re-evaluation history**. Each review stays attached to its source report. A new assessment takes precedence over reviews of older reports.

**Not for me** records a reason and optional note. **Archive & remember** removes the entry from the active collection without deleting anything. **Save without archiving** leaves a visible decision in the workbench. Pasting a paused or archived URL opens the decision. Only an explicit retest from the review screen can start another run. Restoring a tool never starts a test.

**Watch for…** flags possible matches when the workbench refreshes. Choose a new matching project question, simpler deployment, an integration, a new example or manual review. The question check uses the repository name or shared words in new open questions. GitHub watches look at new commit titles and release excerpts. A phrase can narrow the match. These are local text matches on available data, so a change may be missed. No watch installs code, confirms a need or runs a trial. **Check for updates** refreshes the visible GitHub comparison on demand.

Visible rows and repository details check the current GitHub state. Successful results are cached for 15 minutes. **Refresh GitHub status** checks immediately. The baseline is the latest completed trial with an executed software test or functional scenario. Failed setup does not advance it. The comparison shows changes on the default branch and releases (including prereleases) published since the trial. It displays up to ten commits and ten release excerpts, checks up to 90 releases, and labels partial results. A failed refresh keeps the previous successful snapshot and its date. [GitHub comparisons](https://docs.github.com/en/rest/commits/commits#compare-two-commits) · [GitHub releases](https://docs.github.com/en/rest/releases/releases#list-releases)

## Projects and Kajuto

**Projects** contains the searchable directory and open questions. Create a project, add questions, link a repository to a project or question, and record or reopen answers. Suggested uses link to the report that supports them.

**Import from Kajuto** reads local watched projects through Kajuto’s MCP server. **Sync with Kajuto** refreshes their names, status and descriptions from `report.vision`. Import identifies projects by folder. A missing path keeps its questions and links and is marked missing after a complete sync. A moved folder appears as a separate entry. Manual projects remain independent. Failed or incomplete imports preserve the existing directory. Set `LAB_KAJUTO_MCP` when the executable is outside `/Applications/Kajuto.app/Contents/MacOS/kajuto-mcp`.

Manual projects and explicit links stay in the trial profile. If no project is linked or selected, the lab compares your interests and the repository description, topics and README with the local Kajuto directory. It sends the configured AI up to twelve matching names, statuses and short descriptions. The AI can select up to three projects and explain why, or leave the selection empty. Only selected projects contribute their open questions to the assessment. The report saves that selection without creating links or changing the saved profile. Follow-ups retain their original context.

Open **Choose projects for this trial** to include up to eight additional projects instead of automatic selection. Settings can explicitly include the entire Kajuto portfolio. Local folder paths are omitted from the CLI input. Suggested uses recorded later via MCP require a project source, report and next trial. You decide which links to add.

## Archiving, retesting and cleanup

In repository details, **Preview files before discarding** shows paths, sizes, directories and estimated space to recover. Enter the reason and confirm. Filtering the preview leaves the total deletion scope visible. If the files change, the lab requires a fresh preview. You can archive a repository with zero local files.

**Archive** retains the reason, decision date and original report. Entering the same repository again finds the previous decision. The workbench checks recent commits and releases against the archived reason, including English and German keywords for issues such as storage and offline use. Each suggestion links to its evidence. The check covers up to 50 commits, ten releases and 1,600 characters per release. It runs on opening the workbench or **Check for changes**, with a 15-minute cache. [GitHub commits](https://docs.github.com/en/rest/commits/commits#list-commits)

**Retest reason** starts a trial against the selected decision and links the old and new reports. For Python repositories, up to eight identifiable previously failing pytest cases can be rerun individually. Confirmed and resolved findings require a quotation from the new log. Inconclusive results explain what is missing. **Restore to collection** returns the repository to the library. **Keep archived** opens a preview of this trial’s files. Cleanup requires confirmation. Both the decision and the receipt remain in the report.

**Storage** also supports cleanup for retained tools. On macOS and Linux, local Python 3 inspects the checkout, source archive, packages, offline lockfile and trial bundle in each run directory. Imported example reports have no local trial files. Estimates use allocated blocks and account for shared hardlinks. Receipts record allocation removed and, when available, the volume’s measured change in free space. Snapshots, filesystem clones and concurrent writes can affect those figures.

## Follow-up trials

**Start follow-up** in a report carries forward its question and project context. Both reports stay linked. The lab can run named Python or Node test files and examples. The report states whether the procedure actually answered the question.

For Nakama and a local Neon Coil project, two automated clients can play a full Grid Dominion game. The lab transfers versioned game sources and verified runtime packages to the configured Docker host. A lab adapter records points in a private Nakama practice season. Both accounts read it independently, and the trial also reads the game’s official league. This requires the local game checkout and prepared Nakama images. Follow-up files are included in cleanup previews.

After the practice comparison, the selected AI reviews the observed players, points, ranks, consistency of reads and setup in the prepared lab. The Workbench links the practice score to this follow-up. The original report keeps its assessment. Missing evidence or an unavailable provider leaves the measurements intact.

A subsequent official-league trial prequalifies two lab accounts and lets the game’s league service schedule a duel. The clients check in, play in the available Dominion room and read the standings before and after the game. The report records the roster and native rating receipt. Matching empty tables alone do not establish that the game rated the match. This separate test of the game’s own league leaves the Nakama practice score unchanged.

For Neon Coil revisions with a persistent City League, the lab requests a separate signed ticket for each account. Both clients must receive the same receipt from the native ranked room. The lab checks the server’s placements against the scores and reopens the isolated SQLite database to verify the receipt and standings. No public league is contacted.

From a completed two-client, two-bot report, start the two-seat comparison to isolate the effect of bots. It uses the original game revision and limits the roster in memory inside the disposable container. The loader checks the engine hash and rejects unknown versions. The lab checks control of each slot on every active simulation step, compares both clients’ final scores with the server, and counts calls to the league’s result service. It never supplies a match result. The original room, checkout and league rules are unchanged.

### Compare separate Neon Coil practice tests

Open **Workbench → Compare · Neon Coil** to see current scores that share the same reference match. The [expanded comparison](http://127.0.0.1:4382/#repos/compare) links to the weighted calculation, the original evidence and a separate City League check when available. A changed decision or stale score removes that entry from the comparison until reviewed.

The local importer accepts the Neon Coil SpacetimeDB and Supabase harness outputs. Preview with `npm run import:practice -- <directory>`. Add `--apply` to confirm the tested needs, link the repositories to the project and save both reports atomically. The importer reads local JSON only. Use files from a trusted test run. The checks validate internal consistency, not who produced the files.

- In `practice.json`, supply the current Nakama practice `referenceId`, the full Neon Coil `projectRevision`, and a `sources` array. Each entry contains `kind` (`space` or `supabase`), the original repository `attemptId`, `testedAt` (UTC) and the versioned runtime `images`. Each attempt must still be the latest for that repository, with the same active project and no prior decision.
- Provide `<kind>-live.json` from a fresh two-client match and `<kind>-proof.json` from replaying the reference result. The importer checks points against both reads, duplicate handling, a rejected player write and a synthetic change. SpacetimeDB also requires both subscription updates. It stores the observations and file hashes in the new report. Reimporting the same evidence preserves existing reports and decisions.
- After those checks pass, the practice rubric gives 4/5 for matching points without rank or account checks, and 4/5 for consistent results without load or reconnect tests. Manual setup with one compiled server module receives 3/5. Coordinating two services with database roles, SQL and signed tokens receives 2/5. The standard Workbench rules weight these observations. The original Nakama assessment retains its own evidence and ratings.

## What the lab assesses

Every new trial records available GitHub signals including project age, stars, last push, archive status, activity in the previous 90 days, and the latest stable release among up to 30 releases. More than 100 commits is reported as a lower bound. The assessment relates maintenance signals, source, tests and workflows to demonstrated functionality and project needs.

The passive security review compares up to 100 pinned package versions in supported npm, Go, Python and Rust manifests with OSV. It also checks public repository advisories and up to twelve container configurations. Reports include affected versions, advisory IDs, scope and remaining runtime uncertainty. [OSV batch API](https://google.github.io/osv.dev/api/post-v1-querybatch/)

## Trial execution

The Node service binds to loopback. SQLite stores profiles and reports. Each checkout and source archive has a dedicated directory under `.labor/proben`. Optional local `.env` settings include `LAB_HOME`, `LAB_PORT` and `LAB_DOCKER_CONTEXT`. A remote Docker context receives the source archive. Preparing the image downloads the pinned test tools. The provider CLI runs on the local host.

When a trial started in the app needs containers, its report checks Docker and the images for that specific trial. **Prepare environment and run** builds or downloads missing images, checks them again and continues the same trial. If Docker is unavailable, start it or reconnect the selected context and choose **Check Docker again**. **Analyze sources only** saves a report without installation or runtime tests. The personal score stays open. **Stop trial** keeps a record of the interrupted attempt.

Repository code runs as an unprivileged user in a temporary Linux container with limits on memory, time and filesystem access. Generic test containers have networking disabled. The host reads Git objects and supplies bounded text excerpts to the AI. Command results are recorded independently of the assessment.

**Trial evidence → View trial plan and setup** shows project choices, setup attempts and any workarounds. The provider selects from checkout test files, import roots and declared dependencies. It cannot submit shell commands or change the checkout. A Python startup failure can trigger one revised plan for the same tests. Self-contained cases can exclude unrelated global pytest fixtures when a plugin or fixture blocks startup. The lab can also retry an npm peer conflict once with legacy peer resolution and the same lockfile. Assertion failures stay visible. A pre-test crash or an all-skipped suite provides no score evidence.

Python manifest parsing requires Python 3.11+ on the host. A separate container downloads selected binary wheels from PyPI without access to the checkout. The lab mounts them read-only for offline installation and removes the temporary volume after the trial. Direct references, source distributions and unsupported declarations are excluded. An editable install covers the selected scope and does not verify a full production setup.

| Project | Executed check |
| --- | --- |
| Python | A temporary virtual environment with the lab's Python 3.14, pytest, NumPy, SciPy, SoundFile and FFmpeg. The lab installs selected dependencies and installable projects offline before running the suite or selected tests. |
| CorvinOS | For playtest feedback, two upstream suites plus two fresh local trials with three synthetic reports each. A reader checks identities, severity and priority after the writing process exits. No game, Discord, live delivery or dashboard is connected. |
| Node.js | The project test script or detected Node tests. Supported npm lockfiles allow SHA-512 verification of public tarballs and offline installation with lifecycle scripts disabled. |
| Go and Rust | Offline Go or Cargo tests when the required official image is available in the chosen Docker context. |
| MimVox | Also imports German text and checks word count, chapter count and text preservation. |
| Nakama | Five standalone Go packages from the checkout, plus a trial of the identified official stable release. Two accounts check the leaderboard, console home and messages in a shared match. Nakama and PostgreSQL use a temporary internal Docker network. Prepare the images with `npm run runner:prepare -- --nakama`. |
| Documented demos | Supported Python, Node, npm, Go and Cargo examples from the README run in a time-limited container. |
| Other layouts | Source review with an explicit indication when no runtime trial was available. |

For a mixed project the runner selects one suite. Desktop interaction, GPU workloads and audio quality need their own practical tests. Reports distinguish failed tests, unavailable execution and missing AI verdicts. The lab permits one active trial at a time and identifies interrupted runs after restart.

## MCP integration

Keep the local lab running with `npm start`. Open **Settings → Connect an AI client → MCP setup** and choose Codex, Claude Code or Antigravity. Merge the generated entry into the client's configuration. It includes the absolute Node and server paths and the current lab port. A minimal JSON example follows.

Only connect trusted local clients. They can access reports and project details, change the profile and start trials using the configured AI provider. The server uses stdio and the existing loopback lab. No remote listener or separate API key is required.

```json
{
  "mcpServers": {
    "isitworth2use": {
      "command": "node",
      "args": ["/absolute/path/IsItWorth2Use/src/mcp.js"]
    }
  }
}
```

### Skills and background work

Try asking *Find multiplayer backends in my GitHub stars for Neon Coil. Compare the strongest candidates and test the best one.* For discovery alone, omit the request to test.

The [Skills extension](https://modelcontextprotocol.io/extensions/skills/overview) exposes three bundled workflows through `skills/list`, `skills/get` and `resources/read`. The same instructions are available through `get_workflow` without native skill support.

- [Find project tools](skills/find-project-tools/SKILL.md) searches visible public stars, resolves project names and weighs evidence. Project-only searches use saved matches. A keyword search can surface additional ideas without a prior match.
- [Evaluate a repository](skills/evaluate-repository/SKILL.md) runs the existing lab and preserves previous decisions. The client sequences multiple requested trials, one at a time. Closing the client leaves the active run in the lab. Further candidates require the client to resume the workflow.
- [Review evidence](skills/review-evidence/SKILL.md) explains the saved score in its original scope, subsequent tests and remaining questions.

The [2026-07-28 Tasks extension](https://github.com/modelcontextprotocol/ext-tasks/blob/main/specification/2026-07-28/tasks.md) is negotiated per request. When a client declares `io.modelcontextprotocol/tasks`, `start_evaluation` returns a durable task handle. Poll `tasks/get` at the returned interval for progress and the inline terminal result. `tasks/cancel` requests a cooperative stop. Checkout and AI processes can stop immediately. Container work can finish its current phase before the lab releases the trial slot. `tasks/update` acknowledges late input for known tasks. Trials request no additional input while running. The server uses polling and does not publish task notifications.

Without the extension, `start_evaluation` returns the run ID, report URL and a private cancellation key. Follow the run with `get_evaluation` and stop it with `cancel_evaluation`. Keep the key or task ID private. A public run ID cannot cancel work. Reconnecting a client preserves task access by handle. If the lab process itself stops, interrupted work is reported after restart. Cancellation retains the report and any trial files for the normal cleanup preview.

A completed task can contain a failed checkout, an inconclusive trial or a negative verdict. Check `isError`, scope and evidence. A missing score stays empty. Task handles are stored separately from ordinary trial history in the same SQLite database.

### Tools

| Tool | Purpose |
| --- | --- |
| get_workflow | List workflows or read one by name. |
| search_stars | Search public, visible stars, with optional project and keyword filters. |
| get_repository_context | Read one repository's decision, saved score, source trial and recent follow-ups. |
| cancel_evaluation | Request a stop with the cancellation key returned to a client without Tasks. |
| get_workspace | Read projects, questions, repository links and saved state. |
| save_repository | Save a GitHub repository and optionally link a project or question. |
| get_repository_updates | Compare GitHub with the last executed trial. |
| add_project_question | Add an open project question. |
| import_kajuto_projects | Sync the local Kajuto portfolio. |
| record_project_fit | Save a suggested use with its project source, report and next trial. |
| get_profile / set_profile | Read or replace interests, projects and provider. |
| start_evaluation | Start a public repository trial and return a task or run ID. |
| list_evaluations / get_evaluation | List trials or read progress and the finished report. |

Run `npm test` for backend and MCP checks, including all fifteen tools, both MCP modes and reconnects. Run `npm run test:ui` for the workbench-to-report flow, project links, filters, scores, archive decisions and scoped cleanup in a temporary lab. The browser check uses installed Google Chrome or the Chromium executable in `CHROME_PATH`.

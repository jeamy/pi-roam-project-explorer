# Project Explorer

See every project by what its agents are doing, and browse the project folders of every machine you may use, with file
contents and Git diffs. A plugin for Pi Roam, in English and German.

## Install

In Pi Roam on the Plugins page › **Add plugin**, or in a terminal:

```sh
pi-roam plugin install git:github.com/jeamy/pi-roam-project-explorer
```

A plugin's server part runs with access to all data of your Pi: only install what you trust.

Then **+ New** › Project Explorer, in a project or at the top.

## Overview

The first tab lists every project you may see, live, by the state of the sessions right in it:

- **Running** (red, pulsing): an agent runs now.
- **Needs you** (orange): a session failed or waits for someone.
- **Done** (green): it has sessions and nothing runs, or only archived ones. Pi does not know whether the work itself is
  finished; a session stopped by hand counts as done too.
- **No session**: folded in. A project that only holds other projects is left out.

The projects' rows in the sidebar carry the same states, there for the sessions at any level below.

## Files

In a project the tab shows that project's folder, on whichever machine it is. Elsewhere you pick one of the machines you
may use; it starts in the usual folders for projects it has (`~/projects`, `~/code`, `~/src` and the like), else in the
home folder, and shows the Pi Roam projects' folders outside them. Changed files are marked with their git state, and
folders with a running agent too. It only reads. `.env` files are listed, their contents never shown.

Opening anything needs a right on the machine itself, as in Pi's own Files: with Use its whole file system, with Read
alone only the folders of the session the explorer is opened in.

## Settings

None are needed. The owner of the Pi may write `~/.config/pi-roam-plugins/project-explorer.json` on the machine Pi runs
on; it is read anew each time.

```json
{
	"folders": ["/work", "~/clients"],
	"pis": [
		{ "name": "desk", "hostname": "desk", "ssh": "desk", "url": "https://pi.desk.example" },
		{ "name": "laptop", "hostname": "laptop", "ssh": "laptop", "url": "https://pi.laptop.example" }
	]
}
```

> **Tip: ask your agent.** You don't have to write this by hand. In a session on that machine, say for example:
> *"Add ~/clients to the Project Explorer plugin's folders. Read its README first and show me the file before you write it."*
> The agent can also explain each setting. Read the file before you rely on it.

- `folders`: more folders to start in, on every machine that has them.
- `pis`: your other Pis, whose projects and sessions the overview shows beside this one's. `hostname` is what the
  machine calls itself, so the same file works on each; `ssh` a host in the `~/.ssh/config` of the user Pi runs as.

### Other Pis: experimental

**Whoever may open folders in the explorer (Participant and up) then sees the names of all projects and sessions of the
other Pis, whatever their rights there.** Every 30 seconds while the page shows, the server reads names, places and times
from the other Pi's store over SSH, read only and no conversation; that machine needs `python3`. The store is Pi's own
and no API: after an update of Pi the read may fail, and the overview then says so.

A link opens the other Pi in a tab of its own, with its own sign-in. Later links show in that tab without loading it
again, if the plugin is installed there too and its overview was opened once in this browser.

## Develop

```sh
npm install --ignore-scripts
npm run check
npm test
npm run test:page
```

Run them with Node 26.15 or newer.

## License

[MIT](LICENSE)

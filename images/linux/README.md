# The week 5 mission box

The `linux` runtime of [`docs/design/week-5-missions.md`](../../docs/design/week-5-missions.md): a
small Alpine Linux for 32-bit x86 that [`v86`](https://github.com/copy/v86) runs, with one snapshot
per mission. The missions themselves (seed, probes, goal, hints, Show me) are in
`packages/engine/terminal/missions/`, and the runtime that drives the box is
`apps/web/src/features/terminal/linuxRuntime.ts`.

Nothing here is served by the site yet. See "What is not decided" below.

## Build and test

```sh
make build/linux-image   # needs Docker and the network; about 4 minutes
make test/missions       # the missions in the real box, under v86 in Node; about 5 minutes
```

`build/linux-image` writes `images/linux/build/` (ignored by git):

| File                         | What it is                                                               |
| ---------------------------- | ------------------------------------------------------------------------ |
| `vmlinuz`                    | Alpine's `linux-virt` kernel                                             |
| `initramfs.gz`               | the whole root filesystem; the box has no disk                           |
| `packages.txt`               | every Alpine package in the box, with its version and license            |
| `seabios.bin`, `vgabios.bin` | the BIOS `v86` boots with, from its repository at the commit in Makefile |
| `snapshots/<mission>.bin.zst` | a `v86` state for each mission, compressed with zstd                    |
| `snapshots/sizes.json`       | each snapshot's size                                                     |
| `snapshots/timings.json`     | written by `make test/missions`: start, probe and reset times            |

Only the snapshots are needed to play: a snapshot holds the machine's memory, and the root
filesystem lives in memory. The kernel, the initramfs and the BIOS are only read to build them.

## What is in the box

- **`Dockerfile`** builds the root filesystem from `i386/alpine`, with `openrc`, `procps-ng`,
  `iproute2-ss`, `lsof`, `socat` and `git` on top of BusyBox, and packs it as an initramfs. Git's
  HTTP programs are deleted: the box has no network.
- **`inkwelld.c`** is one small daemon that plays every Inkwell service. The image holds a copy per
  service name (`billing`, `web`, `search`, `backup`, …), so `ps`, `ss` and `/proc` show the names a
  mission talks about. Flags say what a copy does: listen on a port, write a log, re-read a config
  on `SIGHUP`, fork workers, leak file descriptors, use CPU.
- **`rootfs/etc/init.d/inkwell`** is the OpenRC script every service links to;
  `rootfs/etc/conf.d/<service>` holds what differs, which is where a learner changes a limit.
- **`rootfs/sbin/sra-agent`** is the guest agent. `inittab` keeps it running on the second serial
  port (`ttyS1`); the learner's shell is on the first. It reads one request per line
  (`<id> <probe> <argument>`), runs a fixed collector, and frames the output with `<id> BEGIN` and
  `<id> END <exit code>`. `packages/engine/terminal/agent.ts` writes the requests and parses the
  answers.
- **`rootfs/opt/sra/missions/<mission>`** has two steps. `setup` runs once, before the mission's
  snapshot is saved: mount the small log disk, fill it, start the services. `seed name=value …`
  runs after every restore and makes what differs between learners: which file is biggest, which
  process holds the port, the stale pidfile. A mission's `seed()` in the engine names its snapshot
  and builds that `seed` command line.
- **The two Git missions** (`git-what-changed`, `git-lost-work`) each have a working repository and
  a bare `origin` under `/srv/git`. Their `setup` builds one copy of the repositories for every
  seed the engine can give (twelve and eight), under `/var/lib/sra/<mission>/`, and `seed` only
  moves the chosen copy into place. `setup` also sets the box's clock to the day the story happens
  on, 2026-11-03, and a snapshot keeps its clock, so `git log --since=09:00` means what the page
  says. What a goal compares against is in `origin`, under `refs/sra`, which `origin` hides from
  `git fetch` and `git ls-remote`. `rootfs/root/.gitconfig` is the learner's Git identity.
- **`build-snapshots.mjs`** boots the box under `v86` in Node, and for each mission restores the
  freshly booted state, runs `setup` through the agent and saves the state.
- **`box.json`** holds the machine's memory size and kernel command line. The build and the runtime
  both read it: `v86` restores a state only into a machine built with the same options.

## Adding a mission

1. Write `rootfs/opt/sra/missions/<id>` with a `setup` and a `seed` step. Keep `seed` to renames,
   small writes and starting a process: it runs on every reset, in an emulator that runs everything
   about ten times slower for the first seconds after a restore. With a `seed` that made five
   commits and pushed them, a reset took 5 to 7 seconds; with one that moves a prepared repository
   into place, it takes 0.6.
2. Write the mission in `packages/engine/terminal/missions/`, with `linuxSetup('<id>', values)` as
   its setup, and add it to `LINUX_MISSIONS`.
3. Add its seeded state to `packages/engine/terminal/linuxMissions.test.ts`, and its seeds and
   traps to `images/linux/missions.test.ts`.
4. `make build/linux-image && make test/missions`.

## Measured

On an Intel Core Ultra 7 355, `v86` 0.5.494 under Node 26, 2026-12-21. A browser on a slower
machine has not been measured.

| Mission                  | Snapshot (zstd) | In memory | Start | Reset | One goal check |
| ------------------------ | --------------- | --------- | ----- | ----- | -------------- |
| `disk-full`              | 14.6 MB         | 68.6 MB   | 1.6 s | 1.3 s | 1.9 s          |
| `disk-still-full`        | 14.6 MB         | 81.3 MB   | 0.8 s | 0.6 s | 2.0 s          |
| `port-taken`             | 14.4 MB         | 51.6 MB   | 1.0 s | 0.6 s | 2.1 s          |
| `reload-without-restart` | 14.4 MB         | 51.7 MB   | 1.9 s | 1.3 s | 1.3 s          |
| `runaway-job`            | 14.4 MB         | 51.7 MB   | 0.8 s | 0.6 s | 2.3 s          |
| `too-many-open-files`    | 14.4 MB         | 51.4 MB   | 0.7 s | 0.5 s | 1.9 s          |
| `git-what-changed`       | 15.0 MB         | 66.6 MB   | 0.8 s | 0.6 s | 1.5 s          |
| `git-lost-work`          | 14.6 MB         | 55.5 MB   | 0.8 s | 0.6 s | 1.0 s          |

Start is reading the snapshot from disk, restoring it and running the seed step. Reset is the
restore and the seed step. A goal check is every probe of the mission; for the first six most of it
is `ps` and `ss` walking `/proc` in the emulator, and for the Git missions it is four or five `git`
commands. Booting the kernel to the agent, which only the snapshot build does, takes about 13
seconds.

Git is in every snapshot, because every snapshot holds the whole root filesystem: it and the
libraries its package depends on made the initramfs 9.8 MB (it was 5.3 MB) and each snapshot about
3.6 MB bigger. The eight snapshots are 116 MB together.

Nearly all of a snapshot is the same booted box: the smallest, which holds little else, is 14.4 MB.
One shared snapshot with each mission's `setup` run after restore would be one download of about
that size for all eight instead of 116 MB, at the cost of a slower start: `setup` fills a 32 MB
disk, starts services through OpenRC or builds a dozen repositories, which takes several seconds
in the emulator.

## What is not decided

These are the design note's open questions, and they decide whether and how the site serves the
snapshots. Until they are answered the missions run in Node only.

- **Source for the GPL parts.** A snapshot is a memory image that contains the Linux kernel,
  BusyBox, `procps-ng`, `iproute2`, `socat` and more under the GPL, and SeaBIOS under the LGPL.
  `packages.txt` lists all 47 packages; Git and `git-init-template` are GPL-2.0 too. Serving a snapshot distributes them.
- **Where the snapshots are hosted.** 116 MB for the eight, against GitHub Pages' limits.
- **Whether CI builds the image and runs `make test/missions`.** Today nothing in CI does: the unit
  tests cover the missions' goals on fixture state, the agent's parser and the runtime against a
  fake box.

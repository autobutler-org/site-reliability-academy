### The one thing

On call, you don't guess from filenames, the loudest error, or a memorized recipe. You ask the
running machine what it actually loaded, what changed in the logs when users broke, and what a fix
would undo before you touch it.

### Hook

On November 25, 2020, AWS added a small amount of capacity to the Amazon Kinesis front-end fleet in
Northern Virginia. Because each front-end server opened operating system threads for every other
server in the fleet, the extra servers pushed every host past the maximum thread count allowed by
its operating system configuration, breaking Kinesis and services built on it like CloudWatch and
Cognito for hours. The logs were full of side-effect errors, and the team's leading guess — memory
pressure — turned out to be wrong; checking the real operating system limit saved them from a wrong
fix and a second slow restart. When noisy logs point everywhere and the first guess is wrong, how
do you ask the machine what is actually happening?
[AWS's summary of the November 2020 Kinesis event](https://aws.amazon.com/message/11201/)

### Beats

1. **Ask the running machine, not the directory.** Files on disk lie quietly: old backups, staging
   copies and stale configs all look plausible by name. What matters is what the running service
   actually opened and what ceilings the operating system enforces around it — threads, open files,
   memory and disk space. When a limit trips, the application logs downstream symptoms while the
   real cause sits in the operating system underneath.
   _Diagram:_ one running service pointing to its live config file, with crossed-out backup and
   staging copies nearby and an OS limit ceiling drawn around the process.
2. **Separate what changed from what is always noisy.** Production logs are rarely quiet; harmless
   warnings run all day and often outnumber the real fault. Look at the time window when customers
   started hurting, across current and rotated archives, and ask what is new rather than what is
   most common. Then follow a single failing request by its ID from the service that saw the
   symptom to the service that actually failed it.
   _Diagram:_ a log timeline with a steady background of common warnings and a spike of a new error
   inside the incident window, with one request ID traced across three services.
3. **Files, disks and processes keep promises to each other.** On Linux, removing a file's name
   does not return its disk space while a running process still holds that file open, and killing a
   process without asking what owns it or what port it holds can turn a small problem into a larger
   one. Understanding how files, open handles, ports and signals relate lets you clear pressure
   without breaking the service depending on them.
   _Diagram:_ a running process holding an open handle to a log file whose name is crossed out,
   beside a disk gauge that stays full until the handle closes.
4. **Change one thing, and keep the history.** During an incident, you are rarely the only person
   who touched a config or a repository that day. Copying an old backup over a live file or forcing
   a branch back to yesterday throws away unrelated changes that someone else needed. Reading what
   changed lets you undo only the broken piece and leave a clear trail for the next responder.
   ([School of SRE's Linux Basics](https://linkedin.github.io/school-of-sre/level101/linux_basics/intro/)
   and [Git](https://linkedin.github.io/school-of-sre/level101/git/git-basics/) notes go deeper on
   both.)
   _Diagram:_ a before-and-after diff with two changed lines — one kept and labeled "intended," one
   reverted and labeled "broken" — contrasted with an overwritten file.

### Handoff

Four messages from the team are waiting in a terminal, and each one has a shortcut that looks right
and fails. Ask the machine what is actually happening before you touch anything.

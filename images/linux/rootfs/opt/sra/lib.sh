# Shared by the mission scripts in /opt/sra/missions. Each of those takes `setup` (run once, before
# the mission's snapshot is saved) or `seed name=value ...` (run after every restore, for what
# differs between learners).

filler=/opt/sra/filler
megabyte="$filler/log.1m"

# name=value arguments become shell variables. The values come from the mission's seed.
for pair in "$@"; do
    case "$pair" in
    *=*) eval "${pair%%=*}=\${pair#*=}" ;;
    esac
done

# Start a process that outlives this script and holds none of its files.
spawn() {
    setsid "$@" </dev/null >/dev/null 2>&1 &
}

# A small, fixed /var/log, so df reads the same in every run.
log_disk() {
    mount -t tmpfs -o size=32m,mode=755 logs /var/log
    mkdir -p /var/log/billing /var/log/web
}

# append_megabytes FILE N
append_megabytes() {
    count=0
    while [ "$count" -lt "$2" ]; do
        cat "$megabyte" >>"$1"
        count=$((count + 1))
    done
}

# archives DIR NAME FIRST LAST
archives() {
    number="$3"
    while [ "$number" -le "$4" ]; do
        cp "$filler/archive.gz" "$1/$2.$number.gz"
        number=$((number + 1))
    done
}

# The Git missions' story happens on one day. Their setup step sets the box's clock to it, and a
# snapshot keeps its clock, so `git log --since=09:00` and "2 hours ago" mean what the page says.
today=2026-11-03
yesterday=2026-11-02

# as NAME 'DATE TIME' COMMAND...: run a Git command as one of the team at that time. The committer
# is set too, because that is whose name and time a reflog entry carries.
as() {
    local name="$1" when="$2 +0000" email
    shift 2
    email="$(echo "${name%% *}" | tr 'A-Z' 'a-z')@inkwell.example"
    GIT_AUTHOR_NAME="$name" GIT_AUTHOR_EMAIL="$email" GIT_AUTHOR_DATE="$when" \
        GIT_COMMITTER_NAME="$name" GIT_COMMITTER_EMAIL="$email" GIT_COMMITTER_DATE="$when" "$@"
}

# full_name FIRST
full_name() {
    case "$1" in
    Morgan) echo 'Morgan Diaz' ;;
    Kai) echo 'Kai Nakamura' ;;
    Alex) echo 'Alex Chen' ;;
    esac
}

# repository ORIGIN WORK: an empty bare origin and a clone of it. refs/sra in the origin holds what
# a goal compares against, and is hidden from fetch and ls-remote.
repository() {
    git init -q --bare -b main "$1"
    git -C "$1" config uploadpack.hideRefs refs/sra
    git clone -q "$1" "$2" 2>/dev/null
}

# set_key FILE KEY VALUE, in a file of key=value lines.
set_key() {
    sed -i "s/^$2=.*/$2=$3/" "$1"
}

# A Git mission's setup step builds one copy of its repositories for every seed it can be given,
# because a seed step that runs Git is slow: for the first seconds after a restore the emulator
# runs everything about ten times slower. The seed step only moves the chosen copy into place.
#
# copy_of BASE WORK: a copy of the repository BASE at WORK.
copy_of() {
    cp -a "$1" "$2"
}

# keep_copy WORK: refresh the index, which still describes the files the copy was made from.
keep_copy() {
    git -C "$1" status >/dev/null
}

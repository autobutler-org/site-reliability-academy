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

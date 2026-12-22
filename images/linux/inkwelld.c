/*
 * inkwelld plays every Inkwell service in the week 5 mission boxes. The image installs one copy
 * per service name (billing, web, search, ...), so ps, ss and /proc show the names a mission talks
 * about. What a copy does is set by its flags; see usage().
 */
#define _GNU_SOURCE
#include <errno.h>
#include <fcntl.h>
#include <getopt.h>
#include <libgen.h>
#include <netinet/in.h>
#include <poll.h>
#include <signal.h>
#include <stdarg.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/socket.h>
#include <sys/stat.h>
#include <time.h>
#include <unistd.h>

#define TICK_MS 100

static volatile sig_atomic_t got_hup, got_term;
static const char *name = "inkwelld";
static const char *config_path, *active_path;
static int log_fd = -1;

static void on_hup(int sig) { (void)sig; got_hup = 1; }
static void on_term(int sig) { (void)sig; got_term = 1; }

static long long now_ms(void)
{
	struct timespec ts;
	clock_gettime(CLOCK_MONOTONIC, &ts);
	return ts.tv_sec * 1000LL + ts.tv_nsec / 1000000;
}

static void say(const char *level, const char *fmt, ...)
{
	char line[512];
	time_t t = time(NULL);
	struct tm tm;
	va_list ap;
	int n;

	gmtime_r(&t, &tm);
	n = strftime(line, sizeof line, "%Y-%m-%dT%H:%M:%SZ ", &tm);
	n += snprintf(line + n, sizeof line - n, "%s %s[%d] ", level, name, (int)getpid());
	va_start(ap, fmt);
	n += vsnprintf(line + n, sizeof line - n - 1, fmt, ap);
	va_end(ap);
	if (n > (int)sizeof line - 2)
		n = sizeof line - 2;
	line[n++] = '\n';
	if (write(log_fd >= 0 ? log_fd : 2, line, n) < 0) {
		/* A full disk is the point of two missions: keep running and try again next time. */
	}
}

static void load_config(void)
{
	char buf[4096];
	FILE *in = fopen(config_path, "r");
	FILE *out;
	size_t n;

	if (!in) {
		say("ERROR", "cannot read %s: %s", config_path, strerror(errno));
		return;
	}
	n = fread(buf, 1, sizeof buf, in);
	fclose(in);
	say("INFO", "loaded %s", config_path);
	if (!active_path)
		return;
	out = fopen(active_path, "w");
	if (!out) {
		say("ERROR", "cannot write %s: %s", active_path, strerror(errno));
		return;
	}
	fprintf(out, "# what %s (pid %d) is running with, from %s\n", name, (int)getpid(), config_path);
	fwrite(buf, 1, n, out);
	fclose(out);
}

static int listen_on(int port)
{
	struct sockaddr_in addr = { .sin_family = AF_INET, .sin_port = htons(port) };
	int one = 1;
	int fd = socket(AF_INET, SOCK_STREAM, 0);

	if (fd < 0)
		return -1;
	setsockopt(fd, SOL_SOCKET, SO_REUSEADDR, &one, sizeof one);
	if (bind(fd, (struct sockaddr *)&addr, sizeof addr) < 0 || listen(fd, 16) < 0) {
		int saved = errno;
		close(fd);
		errno = saved;
		return -1;
	}
	return fd;
}

static void set_title(int argc, char **argv, const char *title)
{
	char *end = argv[argc - 1] + strlen(argv[argc - 1]);
	size_t room = end - argv[0];

	memset(argv[0], 0, room);
	snprintf(argv[0], room, "%s", title);
}

static void usage(void)
{
	fprintf(stderr,
		"usage: %s [options]\n"
		"  --listen PORT       accept TCP connections on PORT and answer each with one line\n"
		"  --log FILE          append a line to FILE every --log-every milliseconds\n"
		"  --log-every MS      default 1000\n"
		"  --debug-log FILE    append a line to FILE ten times a second\n"
		"  --config FILE       read FILE at start, and again on SIGHUP\n"
		"  --active FILE       write the config that was loaded to FILE\n"
		"  --pidfile FILE      go to the background and write the pid to FILE\n"
		"  --workers N         fork N workers\n"
		"  --leak-every MS     open a file every MS milliseconds and never close it\n"
		"  --leaked N          start with N files already leaked\n"
		"  --busy PERCENT      spend PERCENT of the time on the CPU\n",
		name);
	exit(2);
}

int main(int argc, char **argv)
{
	static const struct option options[] = {
		{ "listen", required_argument, 0, 'l' },   { "log", required_argument, 0, 'o' },
		{ "log-every", required_argument, 0, 'e' }, { "config", required_argument, 0, 'c' },
		{ "active", required_argument, 0, 'a' },   { "pidfile", required_argument, 0, 'p' },
		{ "workers", required_argument, 0, 'w' },  { "leak-every", required_argument, 0, 'k' },
		{ "leaked", required_argument, 0, 'n' },   { "busy", required_argument, 0, 'b' },
		{ "debug-log", required_argument, 0, 'd' },
		{ 0, 0, 0, 0 },
	};
	const char *log_path = NULL, *debug_path = NULL, *pidfile = NULL;
	int port = 0, log_every = 1000, workers = 0, leak_every = 0, leaked = 0, busy = 0;
	int listen_fd = -1, debug_fd = -1, is_worker = 0, opt, i;
	long long next_log, next_leak;
	pid_t parent;
	unsigned long requests = 0;

	name = basename(strdup(argv[0]));
	while ((opt = getopt_long(argc, argv, "", options, NULL)) != -1) {
		switch (opt) {
		case 'l': port = atoi(optarg); break;
		case 'o': log_path = optarg; break;
		case 'e': log_every = atoi(optarg); break;
		case 'c': config_path = optarg; break;
		case 'a': active_path = optarg; break;
		case 'p': pidfile = optarg; break;
		case 'w': workers = atoi(optarg); break;
		case 'k': leak_every = atoi(optarg); break;
		case 'n': leaked = atoi(optarg); break;
		case 'b': busy = atoi(optarg); break;
		case 'd': debug_path = optarg; break;
		default: usage();
		}
	}
	if (log_every <= 0 || busy < 0 || busy > 90)
		usage();

	if (port) {
		listen_fd = listen_on(port);
		if (listen_fd < 0) {
			fprintf(stderr, "%s: cannot listen on port %d: %s\n", name, port, strerror(errno));
			return 1;
		}
	}
	if (log_path) {
		log_fd = open(log_path, O_WRONLY | O_CREAT | O_APPEND, 0644);
		if (log_fd < 0) {
			fprintf(stderr, "%s: cannot open %s: %s\n", name, log_path, strerror(errno));
			return 1;
		}
	}

	if (debug_path) {
		debug_fd = open(debug_path, O_WRONLY | O_CREAT | O_APPEND, 0644);
		if (debug_fd < 0) {
			fprintf(stderr, "%s: cannot open %s: %s\n", name, debug_path, strerror(errno));
			return 1;
		}
	}

	if (pidfile) {
		pid_t child = fork();
		if (child < 0) {
			perror("fork");
			return 1;
		}
		if (child > 0) {
			FILE *f = fopen(pidfile, "w");
			if (f) {
				fprintf(f, "%d\n", (int)child);
				fclose(f);
			}
			return 0;
		}
		setsid();
		if (!freopen("/dev/null", "r", stdin) || !freopen("/dev/null", "w", stdout) ||
		    !freopen("/dev/null", "w", stderr))
			return 1;
	}

	signal(SIGPIPE, SIG_IGN);
	signal(SIGTERM, on_term);
	signal(SIGINT, on_term);
	if (config_path) {
		signal(SIGHUP, on_hup);
		load_config();
	}
	say("INFO", "started");
	for (i = 0; i < leaked; i++)
		if (open("/dev/null", O_RDONLY) < 0)
			break;

	for (i = 0; i < workers && !is_worker; i++) {
		pid_t child = fork();
		if (child == 0) {
			char title[64];
			is_worker = 1;
			signal(SIGHUP, SIG_IGN);
			snprintf(title, sizeof title, "%s: worker", name);
			set_title(argc, argv, title);
		}
	}
	parent = getppid();
	next_log = now_ms() + log_every;
	next_leak = now_ms() + leak_every;

	while (!got_term) {
		struct pollfd pfd = { .fd = listen_fd, .events = POLLIN };
		long long start = now_ms();

		if (is_worker && getppid() != parent)
			break;
		if (got_hup) {
			got_hup = 0;
			load_config();
		}
		while (now_ms() - start < busy) {
		}
		if (poll(&pfd, !is_worker && listen_fd >= 0 ? 1 : 0, TICK_MS - busy) > 0) {
			int client = accept(listen_fd, NULL, NULL);
			if (client < 0) {
				say("ERROR", "accept failed: %s", strerror(errno));
			} else {
				dprintf(client, "%s ok\n", name);
				close(client);
				requests++;
			}
		}
		if (log_fd >= 0 && !is_worker && now_ms() >= next_log) {
			next_log = now_ms() + log_every;
			say("INFO", "ok requests=%lu", requests);
		}
		if (debug_fd >= 0 && !is_worker &&
		    dprintf(debug_fd, "DEBUG %s[%d] tick=%lld queue=0 cache=warm upstream=ok requests=%lu\n",
			    name, (int)getpid(), start, requests) < 0) {
			/* The debug log is what fills the disk in one mission; see say(). */
		}
		if (leak_every && !is_worker && now_ms() >= next_leak) {
			next_leak = now_ms() + leak_every;
			/* musl words EMFILE differently; the mission teaches the message most systems print. */
			if (open("/dev/null", O_RDONLY) < 0)
				say("ERROR", "cannot open a connection: %s",
				    errno == EMFILE ? "Too many open files" : strerror(errno));
		}
	}
	say("INFO", "stopped");
	return 0;
}

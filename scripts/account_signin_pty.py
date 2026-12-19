#!/usr/bin/env python3
"""Run a command under a pseudo terminal and capture the sign-in page URL it prints.

Used by the manual "Account sign-in probe" workflow. The provider CLIs draw an
interactive screen and print their sign-in link only when they have a terminal,
so the Rust probe test runs under this script as its terminal.

    account_signin_pty.py --url-file FILE [--stop-host TEXT] --timeout SECONDS -- command [args...]

While no URL has been seen the script presses Enter every few seconds, which
accepts the default entry of a first-run dialog (the "Sign in with Google"
entry, the folder trust question). When an https URL appears, the script writes
it to FILE (one distinct URL per line) and stops pressing keys once a URL
whose host contains `--stop-host` is there, or any URL when that is not given.
The command's output is passed through, and
the exit status is the command's own. Standard library only, Linux and macOS.
"""
import argparse
import fcntl
import os
import pty
import re
import select
import struct
import sys
import termios
import time

ANSI = re.compile(rb"\x1b\[[0-?]*[ -/]*[@-~]|\x1b\][^\x07\x1b]*(?:\x07|\x1b\\)|\x1b[()][A-Za-z0-9]|\x1b[=>]")
URL = re.compile(rb"https://[A-Za-z0-9\-._~:/?#\[\]@!$&'()*+,;=%]+")


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--url-file", required=True)
    parser.add_argument("--timeout", type=float, default=600.0)
    parser.add_argument("--stop-host", default="")
    parser.add_argument("--enter-every", type=float, default=4.0)
    parser.add_argument("command", nargs=argparse.REMAINDER)
    options = parser.parse_args()
    command = options.command[1:] if options.command[:1] == ["--"] else options.command
    if not command:
        parser.error("no command")
    pid, master = pty.fork()
    if pid == 0:
        os.execvp(command[0], command)
    # A wide terminal keeps the long sign-in link on one line.
    fcntl.ioctl(master, termios.TIOCSWINSZ, struct.pack("HHHH", 50, 1000, 0, 0))
    seen = b""
    urls_seen = []
    found = False
    started = time.monotonic()
    last_enter = started
    status = None
    while True:
        now = time.monotonic()
        if now - started > options.timeout:
            os.kill(pid, 15)
            print("account_signin_pty: timeout", file=sys.stderr)
            break
        ready, _, _ = select.select([master], [], [], 0.5)
        if ready:
            try:
                chunk = os.read(master, 65536)
            except OSError:
                chunk = b""
            if not chunk:
                break
            sys.stdout.buffer.write(chunk)
            sys.stdout.buffer.flush()
            seen = (seen + ANSI.sub(b"", chunk))[-200000:]
            # The link can be drawn inside a box, so strip box characters first.
            text = seen.replace("│".encode(), b" ").replace("║".encode(), b" ")
            fresh = [url.decode() for url in URL.findall(text) if url.decode() not in urls_seen]
            if fresh:
                urls_seen.extend(dict.fromkeys(fresh))
                with open(options.url_file, "w", encoding="utf-8", newline="\n") as handle:
                    handle.write("\n".join(urls_seen) + "\n")
                host = options.stop_host
                found = any(host in url.split("/")[2] for url in urls_seen if len(url.split("/")) > 2) if host else True
        elif not found and now - last_enter >= options.enter_every:
            os.write(master, b"\r")
            last_enter = now
    try:
        _, raw = os.waitpid(pid, 0)
        status = os.waitstatus_to_exitcode(raw)
    except ChildProcessError:
        status = 1
    return 0 if status == 0 else 1


if __name__ == "__main__":
    sys.exit(main())

"""Runs a command in a real terminal and types keys.

Usage: terminal.py '[["text to wait for", "keys to type"], ...]' command...
Prints everything the command wrote, then its exit code on the last line.
"""
import json, os, pty, re, select, sys, time

steps = json.loads(sys.argv[1])
pid, fd = pty.fork()
if pid == 0:
    os.execvp(sys.argv[2], sys.argv[2:])

output = ''
seen = 0
deadline = time.time() + 20
while time.time() < deadline:
    if select.select([fd], [], [], 0.1)[0]:
        try:
            data = os.read(fd, 65536)
        except OSError:  # Linux reports the end of the output like this
            break
        if not data:
            break
        output += data.decode('utf-8', 'replace')
    if steps:
        match = re.search(steps[0][0], output[seen:], re.S)
        if match:
            seen = len(output)
            os.write(fd, steps.pop(0)[1].encode())
else:
    os.kill(pid, 9)
_, status = os.waitpid(pid, 0)
code = os.WEXITSTATUS(status) if os.WIFEXITED(status) else 'killed'
sys.stdout.write(output + '\n%s' % code)

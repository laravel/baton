"""Runs a command in a pty, types scripted keys, and logs every output chunk with its timestamp."""
import json, os, pty, select, sys, time

def run(argv, steps, out, cols=90, rows=32, env_extra=None, tail=1.5):
    env = {**os.environ, 'TERM': 'xterm-256color', 'COLORTERM': 'truecolor', 'COLUMNS': str(cols), 'LINES': str(rows), 'FORCE_COLOR': '3'}
    for k in list(env):
        if k.startswith('CLAUDE') or k in ('AI_AGENT', 'CI'):
            env.pop(k)
    env.update(env_extra or {})
    pid, fd = pty.fork()
    if pid == 0:
        import fcntl, termios, struct
        fcntl.ioctl(0, termios.TIOCSWINSZ, struct.pack('HHHH', rows, cols, 0, 0))
        os.execvpe(argv[0], argv, env)
    import fcntl, termios, struct
    fcntl.ioctl(fd, termios.TIOCSWINSZ, struct.pack('HHHH', rows, cols, 0, 0))
    start = time.time()
    events = []
    def pump(until):
        while time.time() < until:
            r, _, _ = select.select([fd], [], [], 0.02)
            if r:
                try:
                    data = os.read(fd, 65536)
                except OSError:
                    return False
                if not data:
                    return False
                events.append({'t': time.time() - start, 'o': data.decode('utf-8', 'replace')})
        return True
    alive = True
    for delay, keys in steps:
        alive = pump(time.time() + delay)
        if not alive:
            break
        events.append({'t': time.time() - start, 'mark': repr(keys)})
        os.write(fd, keys.encode())
    if alive:
        pump(time.time() + tail)
    try:
        os.kill(pid, 9)
    except ProcessLookupError:
        pass
    json.dump({'cols': cols, 'rows': rows, 'events': events}, open(out, 'w'))

if __name__ == '__main__':
    spec = json.load(open(sys.argv[1]))
    run(spec['argv'], spec['steps'], sys.argv[2], spec.get('cols', 90), spec.get('rows', 32), spec.get('env'), spec.get('tail', 1.5))

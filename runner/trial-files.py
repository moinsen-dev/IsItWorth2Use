"""List and unlink reviewed lab artifacts relative to pinned POSIX directory descriptors."""

import hashlib
import json
import os
import stat
import sys
import uuid
from collections import Counter
from contextlib import contextmanager

ROOTS = ("repo", "source.tar.gz", "packages", "offline-lock.json", "bundle.tar")
DIR = os.O_RDONLY | os.O_DIRECTORY | os.O_NOFOLLOW


@contextmanager
def directory(parent, name, identity=None):
    child = os.open(name, DIR, dir_fd=parent)
    try:
        actual = os.fstat(child)
        if identity and (actual.st_dev, actual.st_ino) != identity:
            raise OSError("directory changed")
        yield child
    finally:
        os.close(child)


def inspect(home, request):
    rows = []
    directories = {}
    counts = Counter()

    def walk(parent, name, path, device):
        info = os.stat(name, dir_fd=parent, follow_symlinks=False)
        if info.st_dev != device:
            raise OSError("different volume")
        kind = (
            "directory"
            if stat.S_ISDIR(info.st_mode)
            else "link"
            if stat.S_ISLNK(info.st_mode)
            else "file"
        )
        if kind == "file" and not stat.S_ISREG(info.st_mode):
            raise OSError("unexpected file type")
        key = (info.st_dev, info.st_ino)
        if kind == "directory":
            directories[path] = key
            with directory(parent, name, key) as child:
                for entry in sorted(os.listdir(child)):
                    walk(child, entry, path + "/" + entry, device)
        else:
            counts[key] += 1
        rows.append((path, kind, info))

    def collect(base):
        for run in sorted(request["runs"]):
            if str(uuid.UUID(run)) != run:
                raise ValueError("invalid trial ID")
            try:
                with directory(base, run) as trial:
                    info = os.fstat(trial)
                    if info.st_dev != os.fstat(base).st_dev:
                        raise OSError("different trial volume")
                    directories[run] = (info.st_dev, info.st_ino)
                    owned = set(os.listdir(trial)).intersection(ROOTS)
                    for name in sorted(owned):
                        walk(trial, name, run + "/" + name, info.st_dev)
                    # Preserve the trial directory when it also contains personal exports.
                    if owned == set(os.listdir(trial)):
                        rows.append((run, "directory", info))
            except FileNotFoundError:
                if os.path.lexists(os.path.join(home, "proben", run)):
                    raise

    def apply(base, path, kind, info):
        components = path.split("/")
        fd = os.dup(base)
        try:
            prefix = []
            for part in components[:-1]:
                prefix.append(part)
                child = os.open(part, DIR, dir_fd=fd)
                os.close(fd)
                fd = child
                here = os.fstat(fd)
                if (here.st_dev, here.st_ino) != directories["/".join(prefix)]:
                    raise OSError("parent changed")
            name = components[-1]
            now = os.stat(name, dir_fd=fd, follow_symlinks=False)
            if (info.st_dev, info.st_ino, info.st_mode) != (
                now.st_dev,
                now.st_ino,
                now.st_mode,
            ):
                raise OSError("entry changed")
            if kind == "directory":
                os.rmdir(name, dir_fd=fd)
                return info.st_blocks * 512
            else:
                if (now.st_size, now.st_mtime_ns) != (info.st_size, info.st_mtime_ns):
                    raise OSError("file changed")
                os.unlink(name, dir_fd=fd)
                return now.st_blocks * 512 if now.st_nlink == 1 else 0
        finally:
            os.close(fd)

    def operation(base):
        if base is not None:
            collect(base)
        digest = hashlib.sha256()
        digest.update(json.dumps(request["context"], ensure_ascii=True).encode())
        entries, allocated, accounted = [], 0, set()
        for path, kind, s in rows:
            signature = [
                path,
                kind,
                s.st_dev,
                s.st_ino,
                s.st_mode,
                s.st_nlink,
                s.st_blocks,
                s.st_size,
                s.st_ctime_ns,
                s.st_mtime_ns,
            ]
            digest.update(json.dumps(signature, ensure_ascii=True).encode() + b"\n")
            key = (s.st_dev, s.st_ino)
            estimate = 0
            if key not in accounted and (
                kind == "directory" or counts[key] == s.st_nlink
            ):
                estimate = s.st_blocks * 512
                accounted.add(key)
            allocated += estimate
            entries.append(
                dict(
                    path="proben/" + path,
                    type=kind,
                    bytes=s.st_size if kind != "directory" else 0,
                    allocated=estimate,
                )
            )
        token = digest.hexdigest()
        if "confirm" not in request:
            return dict(token=token, files=entries, bytes=allocated)
        if request["confirm"] != token:
            return dict(stale=True)
        removed, total = 0, 0

        def volume_free():
            if base is None:
                return None
            try:
                volume = os.fstatvfs(base)
                return volume.f_bavail * volume.f_frsize
            except OSError:
                return None

        before = volume_free()
        for path, kind, info in rows:
            try:
                total += apply(base, path, kind, info)
            except OSError:
                return dict(
                    complete=False,
                    removed=removed,
                    bytes=total,
                    failed="proben/" + path,
                )
            removed += 1
        after = volume_free()
        delta = after - before if before is not None and after is not None else None
        return dict(complete=True, removed=removed, bytes=total, volumeDelta=delta)

    with directory(None, home) as root:
        if "proben" not in os.listdir(root):
            return operation(None)
        with directory(root, "proben") as folder:
            if os.fstat(folder).st_dev != os.fstat(root).st_dev:
                raise OSError("different volume")
            return operation(folder)


try:
    print(json.dumps(inspect(sys.argv[1], json.load(sys.stdin)), ensure_ascii=True))
except (OSError, ValueError, RecursionError):
    print(json.dumps({"unavailable": True}))

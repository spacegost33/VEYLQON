"""Trusted bootstrap, executed only INSIDE the disposable isolated Python process."""
import ctypes
import errno
import os
import resource
import sys

MAX_SOURCE = 19200

def isolate():
    if os.getuid() == 0:
        raise RuntimeError("Refuse root execution")
    for item, value in (
        (resource.RLIMIT_CPU, 2),
        (resource.RLIMIT_AS, 256 * 1024 * 1024),
        (resource.RLIMIT_FSIZE, 256 * 1024),
        (resource.RLIMIT_NOFILE, 32),
        (resource.RLIMIT_NPROC, 8),
        (resource.RLIMIT_CORE, 0),
        (resource.RLIMIT_STACK, 8 * 1024 * 1024),
    ):
        _soft, hard = resource.getrlimit(item)
        if hard != resource.RLIM_INFINITY:
            value = min(value, hard)
        resource.setrlimit(item, (value, value))

    # Also block creating processes/threads and making socket syscalls, even
    # inside the disconnected network namespace. Linux kernel/namespace
    # isolation remains the primary boundary. Never silently omit seccomp.
    lib = ctypes.CDLL("libseccomp.so.2")
    lib.seccomp_init.argtypes = [ctypes.c_uint32]
    lib.seccomp_init.restype = ctypes.c_void_p
    lib.seccomp_syscall_resolve_name.argtypes = [ctypes.c_char_p]
    lib.seccomp_syscall_resolve_name.restype = ctypes.c_int
    lib.seccomp_rule_add.argtypes = [ctypes.c_void_p, ctypes.c_uint32, ctypes.c_int, ctypes.c_uint]
    lib.seccomp_rule_add.restype = ctypes.c_int
    lib.seccomp_load.argtypes = [ctypes.c_void_p]
    lib.seccomp_load.restype = ctypes.c_int
    lib.seccomp_release.argtypes = [ctypes.c_void_p]
    allow = 0x7FFF0000
    deny = 0x00050000 | errno.EPERM
    ctx = lib.seccomp_init(allow)
    if not ctx:
        raise RuntimeError("Seccomp setup failed")
    mandatory = {"clone", "execve", "socket"}
    blocked = (
        "clone", "clone3", "fork", "vfork", "execve", "execveat",
        "socket", "socketpair", "unshare", "setns", "mount", "umount2",
        "pivot_root", "chroot", "ptrace", "bpf", "perf_event_open",
        "keyctl", "request_key", "add_key", "open_by_handle_at",
        "process_vm_readv", "process_vm_writev", "io_uring_setup",
        "io_uring_enter", "io_uring_register", "userfaultfd", "reboot",
        "swapon", "swapoff", "kexec_load", "kexec_file_load", "mknod", "mknodat",
    )
    try:
        for name in blocked:
            syscall = lib.seccomp_syscall_resolve_name(name.encode("ascii"))
            if syscall < 0:
                if name in mandatory:
                    raise RuntimeError("Mandatory syscall rule unavailable")
                continue
            if lib.seccomp_rule_add(ctx, deny, syscall, 0) != 0:
                raise RuntimeError("Seccomp syscall rule failed")
        if lib.seccomp_load(ctx) != 0:
            raise RuntimeError("Seccomp load failed")
    finally:
        lib.seccomp_release(ctx)

try:
    isolate()
    source = sys.stdin.buffer.read(MAX_SOURCE + 1)
    if not source or len(source) > MAX_SOURCE:
        raise RuntimeError("Invalid source input")
    code = compile(source.decode("utf-8"), "<air-generated-python>", "exec")
except Exception:
    # A nonzero setup/compile exit means no user code executed. Do not expose
    # host-specific configuration or stack traces.
    print("AIR sandbox could not initialize or compile the draft.", file=sys.stderr)
    raise SystemExit(78)

# The parent discards all runtime/setup diagnostics unless this trusted bootstrap
# reports success before the user code starts.
print("AIR_SANDBOX_BOOT_1", flush=True)

# This uses Python exec inside the isolated, resource-limited child only.
# It is not an eval/exec path on the web Worker, gateway process, or phone.
exec(code, {"__name__": "__main__", "__file__": "<air-generated-python>"})

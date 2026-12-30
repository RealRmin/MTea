#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
مدیریت رنک‌های فان (Fun Ranks) در TeamSpeak.

رنک فان یک Server Group بدون دسترسی خاص است: فقط نام، آیکون (اختیاری) و ترتیب.
این اسکریپت با ServerQuery رنک فان می‌سازد، لیست می‌دهد و حذف می‌کند.

استفاده:
    python fun_ranks.py list
    python fun_ranks.py add "اختاپوس"
    python fun_ranks.py add "اختاپوس" --icon 2846261407
    python fun_ranks.py add "اختاپوس" "پنگوئن" "خرس"
    python fun_ranks.py del "اختاپوس"
"""

import socket
import sys
import time

HOST = "ts.teamspeakiran.ir"
QUERY_PORT = 11111
VIRTUAL_SERVER_ID = 5883
QUERY_USER = "TST"
QUERY_PASS = "dOp30bvGO9N5"

# بخش Fun در سرور: رنک‌های فان sortid بین 7000 تا 7999 دارند.
FUN_SORT_MIN = 7000
FUN_SORT_MAX = 7999
FUN_SORT_STEP = 10

# همان تنظیمات رنک‌های فان فعلی سرور (بدون دسترسی خاص).
FUN_PERMS = [
    ("b_group_is_permanent", 1),
    ("i_group_show_name_in_tree", 0),
    ("i_server_group_needed_modify_power", 96),
    ("i_server_group_needed_member_add_power", 50),
    ("i_server_group_needed_member_remove_power", 50),
    ("i_group_needed_member_add_power", 50),
    ("i_group_needed_member_remove_power", 50),
    ("i_group_needed_modify_power", 96),
]


def escape_ts3(t):
    return (
        str(t).replace("\\", "\\\\").replace("/", "\\/").replace(" ", "\\s")
        .replace("|", "\\p").replace("\n", "\\n").replace("\r", "\\r").replace("\t", "\\t")
    )


def unescape_ts3(t):
    return (
        t.replace("\\s", " ").replace("\\p", "|").replace("\\/", "/")
        .replace("\\n", "\n").replace("\\r", "\r").replace("\\t", "\t").replace("\\\\", "\\")
    )


class TS3Query:
    def __init__(self, host, port):
        self.sock = socket.create_connection((host, port), timeout=15)
        self.buf = ""
        self.sock.settimeout(2.0)
        try:
            end = time.time() + 2.0
            while time.time() < end:
                c = self.sock.recv(4096)
                if not c or "command." in c.decode("utf-8", "replace"):
                    break
        except socket.timeout:
            pass
        self.sock.settimeout(15.0)

    def cmd(self, command, ignore_error=False):
        self.sock.sendall((command + "\n").encode("utf-8"))
        data = []
        while True:
            if "\n" in self.buf:
                lines = self.buf.split("\n")
                self.buf = lines[-1]
                for raw in lines[:-1]:
                    line = raw.strip("\r").strip()
                    if not line:
                        continue
                    if line.startswith("error "):
                        kv = dict(x.split("=", 1) for x in line.split(" ") if "=" in x)
                        eid = int(kv.get("id", -1))
                        msg = unescape_ts3(kv.get("msg", ""))
                        if eid != 0 and not ignore_error:
                            raise RuntimeError(f"{command} -> {eid} {msg}")
                        return "\n".join(data), eid, msg
                    data.append(line)
            c = self.sock.recv(4096)
            if not c:
                raise ConnectionError("closed")
            self.buf += c.decode("utf-8", "replace")

    def close(self):
        self.cmd("quit", ignore_error=True)
        self.sock.close()


def parse_list(raw):
    out = []
    for entry in raw.split("|"):
        kv = {}
        for item in entry.split(" "):
            if "=" in item:
                k, v = item.split("=", 1)
                kv[k] = unescape_ts3(v)
        if kv:
            out.append(kv)
    return out


def fun_groups(ts):
    """گروه‌های سرور داخل بخش Fun، به ترتیب sortid."""
    raw, _, _ = ts.cmd("servergrouplist")
    groups = []
    for g in parse_list(raw):
        if g.get("type", "1") != "1":
            continue
        try:
            sortid = int(g.get("sortid", 0))
            gid = int(g["sgid"])
        except (KeyError, ValueError):
            continue
        if FUN_SORT_MIN <= sortid <= FUN_SORT_MAX:
            groups.append({"sgid": gid, "name": g.get("name", ""), "sortid": sortid})
    groups.sort(key=lambda x: x["sortid"])
    return groups


def clean_name(name):
    """اسم را برای مقایسه ساده می‌کند: پیشوندهایی مثل «┃★ » و فاصله‌ها حذف می‌شوند."""
    text = str(name or "").strip()
    for prefix in ("┃★", "┃☰", "★", "☰"):
        if text.startswith(prefix):
            text = text[len(prefix):].strip()
            break
    return " ".join(text.split()).lower()


def next_sortid(groups):
    used = {g["sortid"] for g in groups}
    start = max(used) if used else FUN_SORT_MIN
    value = start + FUN_SORT_STEP
    if value > FUN_SORT_MAX:
        raise RuntimeError(
            f"جای خالی در بخش Fun نیست (آخرین sortid={start}). "
            "باید ترتیب رنک‌ها را دستی مرتب کنید."
        )
    return value


def list_ranks(ts):
    groups = fun_groups(ts)
    if not groups:
        print("هیچ رنک فانی پیدا نشد.")
        return
    print(f"رنک‌های فان ({len(groups)}):")
    for g in groups:
        print(f"  - {g['name']}  (sgid={g['sgid']}, sortid={g['sortid']})")


def set_perm(ts, sgid, permsid, value):
    ts.cmd(
        f"servergroupaddperm sgid={sgid} permsid={permsid} "
        f"permvalue={value} permskip=0 permnegated=0"
    )


def add_ranks(ts, names, icon_id=None):
    groups = fun_groups(ts)
    by_name = {clean_name(g["name"]): g for g in groups}
    created, skipped = [], []

    for name in names:
        name = name.strip()
        if not name:
            continue
        if clean_name(name) in by_name:
            existing = by_name[clean_name(name)]
            print(f"  [skip] «{name}» از قبل هست: «{existing['name']}» (sgid={existing['sgid']})")
            skipped.append(name)
            continue

        sortid = next_sortid(groups)
        raw, _, _ = ts.cmd(f"servergroupadd name={escape_ts3(name)} type=1")
        rows = parse_list(raw)
        if not rows or "sgid" not in rows[0]:
            raise RuntimeError(f"ساخت گروه «{name}» جواب نداد: {raw}")
        sgid = int(rows[0]["sgid"])

        for permsid, value in FUN_PERMS:
            set_perm(ts, sgid, permsid, value)
        set_perm(ts, sgid, "i_group_sort_id", sortid)
        if icon_id is not None:
            set_perm(ts, sgid, "i_icon_id", int(icon_id))

        groups.append({"sgid": sgid, "name": name, "sortid": sortid})
        by_name[clean_name(name)] = groups[-1]
        created.append((sgid, name, sortid))
        print(f"  [OK] «{name}» ساخته شد (sgid={sgid}, sortid={sortid})")

    if created:
        print("\nیادآوری: آیکون رنک را از TeamSpeak -> Permissions -> Server Groups تنظیم کنید.")
    if not created and not skipped:
        print("اسمی داده نشد.")
    return created, skipped


def del_ranks(ts, names):
    groups = fun_groups(ts)
    by_name = {clean_name(g["name"]): g for g in groups}
    for name in names:
        g = by_name.get(clean_name(name))
        if not g:
            print(f"  [skip] «{name}» در بخش Fun پیدا نشد")
            continue
        if g["sortid"] == FUN_SORT_MIN:
            print(f"  [skip] «{name}» سرگروه بخش Fun است و حذف نمی‌شود")
            continue
        ts.cmd(f"servergroupdel sgid={g['sgid']} force=1")
        print(f"  [OK] «{g['name']}» حذف شد (sgid={g['sgid']})")


def usage():
    print(__doc__.strip())


def main():
    args = sys.argv[1:]
    if not args or args[0] in ("-h", "--help"):
        usage()
        return

    cmd = args[0].lower()
    if cmd in ("list", "ls"):
        action, names, icon_id = "list", [], None
    elif cmd in ("add", "create"):
        action = "add"
        icon_id = None
        names = []
        i = 1
        while i < len(args):
            if args[i] == "--icon":
                if i + 1 >= len(args):
                    print("بعد از --icon یک عدد بدهید.")
                    return
                icon_id = int(args[i + 1])
                i += 2
                continue
            names.append(args[i])
            i += 1
        if not names:
            print("اسم رنک را بدهید. مثال: python fun_ranks.py add \"اختاپوس\"")
            return
    elif cmd in ("del", "delete", "remove"):
        action, names, icon_id = "del", args[1:], None
        if not names:
            print("اسم رنک را بدهید. مثال: python fun_ranks.py del \"اختاپوس\"")
            return
    else:
        # اگر کاربر فقط اسم داده باشد، همان را اضافه می‌کنیم.
        action, names, icon_id = "add", args, None

    ts = TS3Query(HOST, QUERY_PORT)
    try:
        ts.cmd(f"login {escape_ts3(QUERY_USER)} {escape_ts3(QUERY_PASS)}")
        ts.cmd(f"use sid={VIRTUAL_SERVER_ID}")
        if action == "list":
            list_ranks(ts)
        elif action == "add":
            add_ranks(ts, names, icon_id)
        elif action == "del":
            del_ranks(ts, names)
        print("\nتمام شد. در TeamSpeak یک بار Permissions -> Reload بزنید.")
    finally:
        ts.close()


if __name__ == "__main__":
    try:
        main()
    except Exception as exc:
        print(f"خطا: {exc}")
        sys.exit(1)

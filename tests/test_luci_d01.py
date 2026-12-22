#!/usr/bin/env python3
"""Static contract & syntax tests for D01 LuCI customization (luci-app-d01).

Verifies consistency across:
- files/usr/share/luci/menu.d/luci-app-d01.json
- files/usr/share/rpcd/acl.d/luci-app-d01.json
- files/usr/libexec/rpcd/luci.d01
- files/www/luci-static/resources/view/d01/*.js
"""

import json
import pathlib
import re
import subprocess
import sys

ROOT = pathlib.Path(__file__).resolve().parent.parent
MENU_PATH = ROOT / "files/usr/share/luci/menu.d/luci-app-d01.json"
ACL_PATH = ROOT / "files/usr/share/rpcd/acl.d/luci-app-d01.json"
RPCD_PATH = ROOT / "files/usr/libexec/rpcd/luci.d01"
VIEW_DIR = ROOT / "files/www/luci-static/resources/view/d01"


def fail(msg: str) -> None:
    print(f"[FAIL] {msg}", file=sys.stderr)
    sys.exit(1)


def ok(msg: str) -> None:
    print(f"[PASS] {msg}")


def test_menu_and_views() -> None:
    menu = json.loads(MENU_PATH.read_text(encoding="utf-8"))
    if "admin/d01" not in menu:
        fail("menu.d missing admin/d01 root entry")

    acls = menu["admin/d01"].get("depends", {}).get("acl", [])
    if "luci-app-d01" not in acls:
        fail("admin/d01 does not depend on luci-app-d01 ACL")

    for key, entry in menu.items():
        action = entry.get("action", {})
        if action.get("type") == "view":
            rel = action.get("path", "")
            js_file = ROOT / "files/www/luci-static/resources/view" / f"{rel}.js"
            if not js_file.is_file():
                fail(f"menu entry {key} points to missing view file: {js_file}")
    ok("menu.d entries and view JS paths match")


def extract_rpcd_list_methods() -> dict[str, list[str]]:
    text = RPCD_PATH.read_text(encoding="utf-8")
    m = re.search(r"list_methods\(\)\s*\{(.*?)\n\}", text, re.S)
    if not m:
        fail("could not locate list_methods() in luci.d01")
    body = m.group(1)

    methods: dict[str, list[str]] = {}
    current = None
    for line in body.splitlines():
        s = line.strip()
        obj_m = re.match(r'json_add_object\s+"([^"]+)"', s)
        if obj_m:
            current = obj_m.group(1)
            methods[current] = []
            continue
        if s == "json_close_object":
            current = None
            continue
        if current is not None:
            param_m = re.match(r'json_add_(?:string|boolean|int)\s+"([^"]+)"', s)
            if param_m:
                methods[current].append(param_m.group(1))
    return methods


def extract_rpcd_call_cases() -> set[str]:
    text = RPCD_PATH.read_text(encoding="utf-8")
    m = re.search(r"call\)\s*case\s+\"\$2\"\s+in(.*?)esac", text, re.S)
    if not m:
        fail("could not locate call dispatch switch in luci.d01")
    cases = set()
    for line in m.group(1).splitlines():
        s = line.strip()
        cm = re.match(r"([a-zA-Z0-9_]+)\)", s)
        if cm and cm.group(1) != "*":
            cases.add(cm.group(1))
    return cases


def test_acl_and_rpcd_contract() -> None:
    acl = json.loads(ACL_PATH.read_text(encoding="utf-8"))
    if "luci-app-d01" not in acl:
        fail("acl.d missing luci-app-d01 section")

    read_methods = set(acl["luci-app-d01"].get("read", {}).get("ubus", {}).get("luci.d01", []))
    write_methods = set(acl["luci-app-d01"].get("write", {}).get("ubus", {}).get("luci.d01", []))
    acl_methods = read_methods | write_methods

    listed = extract_rpcd_list_methods()
    listed_methods = set(listed.keys())
    call_cases = extract_rpcd_call_cases()

    if acl_methods != listed_methods:
        fail(
            f"ACL methods mismatch luci.d01 list_methods: "
            f"only_in_acl={sorted(acl_methods - listed_methods)}, "
            f"only_in_list={sorted(listed_methods - acl_methods)}"
        )
    if listed_methods != call_cases:
        fail(
            f"luci.d01 list_methods mismatch call cases: "
            f"only_in_list={sorted(listed_methods - call_cases)}, "
            f"only_in_call={sorted(call_cases - listed_methods)}"
        )
    ok(f"ACL, list_methods, and call dispatch agree on {len(acl_methods)} methods")

    # Verify JS rpc.declare calls match rpcd list_methods and params
    for js_file in sorted(VIEW_DIR.glob("*.js")):
        js_text = js_file.read_text(encoding="utf-8")
        # Find each rpc.declare({...}) block targeting luci.d01
        for block in re.findall(r"rpc\.declare\s*\(\s*\{(.*?)\}\s*\)", js_text, re.S):
            if "'luci.d01'" not in block and '"luci.d01"' not in block:
                continue
            mm = re.search(r"method\s*:\s*['\"]([^'\"]+)['\"]", block)
            if not mm:
                fail(f"{js_file.name}: rpc.declare missing method name")
            method = mm.group(1)
            if method not in listed:
                fail(f"{js_file.name}: calls unknown rpcd method '{method}'")
            pm = re.search(r"params\s*:\s*\[(.*?)\]", block, re.S)
            if pm:
                js_params = re.findall(r"['\"]([^'\"]+)['\"]", pm.group(1))
                if js_params != listed[method]:
                    fail(
                        f"{js_file.name}: params for '{method}' mismatch luci.d01\n"
                        f"  JS:   {js_params}\n"
                        f"  RPCD: {listed[method]}"
                    )
    ok("All JS rpc.declare() methods and param orders match luci.d01")


def test_shell_and_js_syntax() -> None:
    exec_files = [
        RPCD_PATH,
        ROOT / "files/usr/bin/d01-auto-pair",
        ROOT / "files/www/cgi-bin/d01-pair",
        ROOT / "files/etc/init.d/d01-plc",
        ROOT / "files/etc/init.d/d01-auto-pair",
    ]
    for ef in exec_files:
        if not (ef.stat().st_mode & 0o111):
            fail(f"{ef.relative_to(ROOT)} must have executable (+x) bit set")

    for sh_file in exec_files + [ROOT / "files/etc/uci-defaults/99-d01-custom"]:
        subprocess.run(["sh", "-n", str(sh_file)], check=True)
    ok("Shell syntax checks passed (sh -n) and all executables have +x")

    for js_file in sorted(VIEW_DIR.glob("*.js")):
        subprocess.run(["node", "--check", str(js_file)], check=True)
    ok("All LuCI view JS files passed node --check")


def main() -> None:
    test_menu_and_views()
    test_acl_and_rpcd_contract()
    test_shell_and_js_syntax()
    print("\nAll D01 LuCI static & contract tests passed!")


if __name__ == "__main__":
    main()

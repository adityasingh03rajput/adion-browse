import os, sys, json, shutil, subprocess, time, urllib.request, urllib.error

ENV_PATH = r"D:\Adion Browse\.env"
PKG = "com.adion.browse"
LOCAL_TMP = os.path.join(os.getcwd(), "adion-provision.env")
DEVICE_TMP = "/data/local/tmp/adion-provision.env"
DEVICE_DEST = "/data/data/com.adion.browse/files/adion-provision.env"

def parse_env(path):
    d = {}
    try:
        with open(path, encoding="utf-8", errors="replace") as f:
            for line in f:
                line = line.strip()
                if not line or line.startswith("#") or "=" not in line:
                    continue
                k, v = line.split("=", 1)
                d[k.strip()] = v.strip().strip('"').strip("'")
    except FileNotFoundError:
        pass
    return d

def registry_key(name):
    try:
        import winreg
        with winreg.OpenKey(winreg.HKEY_CURRENT_USER, "Environment") as k:
            v, _ = winreg.QueryValueEx(k, name)
            return str(v)
    except Exception:
        return ""

def tail(s, n=400):
    s = (s or "").strip()
    return s[-n:] if len(s) > n else s

def run(args, timeout=60):
    try:
        r = subprocess.run(args, capture_output=True, text=True, errors="replace", timeout=timeout)
        return r.returncode, (r.stdout or "") + (r.stderr or "")
    except Exception as e:
        return -1, str(e)

env = parse_env(ENV_PATH)
or_key = env.get("OPENROUTER_API_KEY", "") or registry_key("OPENROUTER_API_KEY")
or_key_source = ".env" if env.get("OPENROUTER_API_KEY") else ("windows-user-env" if or_key else "none")
print("OPENROUTER_KEY_SOURCE:", or_key_source)

auth_status = None
auth_ok = False
if or_key:
    try:
        req = urllib.request.Request("https://openrouter.ai/api/v1/auth/key", headers={"Authorization": "Bearer " + or_key})
        with urllib.request.urlopen(req, timeout=15) as resp:
            auth_status = resp.status
            body = json.loads(resp.read().decode("utf-8", "replace") or "{}")
            d = body.get("data") or {}
            print("OPENROUTER_AUTH http=%s usage=%s limit=%s is_free_tier=%s" % (resp.status, d.get("usage"), d.get("limit"), d.get("is_free_tier")))
            auth_ok = resp.status == 200 and bool(d)
    except urllib.error.HTTPError as e:
        auth_status = e.code
        msg = ""
        try:
            msg = (json.loads(e.read().decode("utf-8", "replace") or "{}").get("error") or {}).get("message", "")
        except Exception:
            pass
        print("OPENROUTER_AUTH http=%s error=%s" % (e.code, str(msg)[:160]))
    except Exception as e:
        print("OPENROUTER_AUTH network_error=%s" % str(e)[:160])

mercury_key = env.get("MERCURY_API_KEY", "")
if or_key and auth_status not in (401, 403):
    active = "OPENROUTER"
elif mercury_key:
    active = "MERCURY"
elif or_key:
    active = "OPENROUTER"
elif env.get("GROQ_API_KEY"):
    active = "GROQ"
else:
    active = "OPENROUTER"

pairs = [("ADION_ACTIVE_PROVIDER", active)]
if or_key:
    pairs.append(("OPENROUTER_API_KEY", or_key))
    pairs.append(("OPENROUTER_MODEL", env.get("OPENROUTER_MODEL") or "nvidia/nemotron-3.5-super-vl:free"))
if mercury_key:
    pairs.append(("MERCURY_API_KEY", mercury_key))
    pairs.append(("MERCURY_MODEL", env.get("MERCURY_MODEL") or "mercury-3"))
if env.get("GROQ_API_KEY"):
    pairs.append(("GROQ_API_KEY", env["GROQ_API_KEY"]))
    if env.get("GROQ_MODEL"):
        pairs.append(("GROQ_MODEL", env["GROQ_MODEL"]))
if env.get("OPENAI_API_KEY"):
    pairs.append(("OPENAI_API_KEY", env["OPENAI_API_KEY"]))
if env.get("ANTHROPIC_API_KEY"):
    pairs.append(("ANTHROPIC_API_KEY", env["ANTHROPIC_API_KEY"]))
    if env.get("ANTHROPIC_MODEL"):
        pairs.append(("ANTHROPIC_MODEL", env["ANTHROPIC_MODEL"]))

provider_names = []
for env_name, _v in pairs:
    if env_name.endswith("_API_KEY"):
        provider_names.append(env_name[:-len("_API_KEY")])
print("PROVISION_PROVIDERS:", ",".join(provider_names) or "none")
print("PROVISION_ACTIVE:", active)

adb = shutil.which("adb")
if not adb:
    for cand in [os.path.expandvars(r"%LOCALAPPDATA%\Android\Sdk\platform-tools\adb.exe"), r"C:\Android\platform-tools\adb.exe"]:
        if os.path.exists(cand):
            adb = cand
            break
if not adb:
    print("ADB_NOT_FOUND")
    sys.exit(3)

rc, out = run([adb, "devices"], timeout=30)
serial = None
for line in out.splitlines():
    parts = line.split()
    if len(parts) >= 2 and parts[1] == "device" and not parts[0].startswith("*"):
        serial = parts[0]
        break
if not serial:
    print("NO_ANDROID_DEVICE")
    print(tail(out))
    sys.exit(2)
print("ADB_DEVICE:", serial)

try:
    with open(LOCAL_TMP, "w", encoding="utf-8", newline="\n") as f:
        for k, v in pairs:
            f.write(k + "=" + v + "\n")
    rc, out = run([adb, "-s", serial, "push", LOCAL_TMP, DEVICE_TMP], timeout=60)
    print("ADB_PUSH rc=%s %s" % (rc, tail(out, 200)))
    if rc != 0:
        sys.exit(4)
    rc, out = run([adb, "-s", serial, "shell", "run-as", PKG, "cp", DEVICE_TMP, DEVICE_DEST], timeout=30)
    print("RUNAS_CP rc=%s %s" % (rc, tail(out, 200)))
finally:
    run([adb, "-s", serial, "shell", "rm", "-f", DEVICE_TMP], timeout=30)
    try:
        if os.path.exists(LOCAL_TMP):
            os.remove(LOCAL_TMP)
            print("LOCAL_TMP_DELETED: True")
    except Exception as e:
        print("LOCAL_TMP_DELETE_ERROR:", str(e)[:120])

if rc != 0:
    print("PROVISION_COPY_FAILED")
    sys.exit(5)

rc, out = run([adb, "-s", serial, "shell", "am", "force-stop", PKG], timeout=30)
print("FORCE_STOP rc=%s" % rc)
rc, out = run([adb, "-s", serial, "shell", "am", "start", "-n", PKG + "/.MainActivity"], timeout=30)
print("AM_START rc=%s %s" % (rc, tail(out, 300)))
time.sleep(4)
rc, out = run([adb, "-s", serial, "shell", "run-as", PKG, "ls", "-l", "files"], timeout=30)
print("PROVISION_FILE_AFTER_LAUNCH:", "present" if "adion-provision.env" in out else "absent")
rc2, out2 = run([adb, "-s", serial, "logcat", "-d", "-t", "300"], timeout=40)
fatal = "FATAL EXCEPTION" in out2
print("LOG_FATAL_EXCEPTION_PRESENT:", fatal, "count=", out2.count("FATAL EXCEPTION"))
print("PROVISION_DONE")

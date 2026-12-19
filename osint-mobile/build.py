#!/usr/bin/env python
# -*- coding: utf-8 -*-
"""
构建 OsintMobile.apk（不使用 Gradle，全程离线）

流程: aapt2 link -> javac -> d8 -> 合并 dex -> zipalign -> apksigner 签名

注意: 本机 aapt2 / 原生工具打不开含非 ASCII（中文）的父目录路径，
因此源码 / 资源 / 清单先复制到 ASCII 临时暂存目录完成编译签名，
最后把签名好的 APK 拷回工程目录。
依赖本机已有的 JDK 与 Android SDK（见下方路径常量）。
"""

import os
import shutil
import subprocess
import sys
import tempfile
import zipfile

ROOT = os.path.dirname(os.path.abspath(__file__))

def _first_existing(candidates, fallback):
    for c in candidates:
        if c and os.path.isdir(c):
            return c
    return fallback


# SDK / JDK 路径优先取环境变量，避免把本机绝对路径写死在脚本里。
SDK = _first_existing(
    [os.environ.get("ANDROID_SDK_ROOT"), os.environ.get("ANDROID_HOME")],
    r"D:\TOOL\Android\Sdk",
)
def _pick_build_tools():
    bt_root = os.path.join(SDK, "build-tools")
    for ver in ("35.0.0", "34.0.0", "36.0.0"):
        cand = os.path.join(bt_root, ver)
        if os.path.isdir(cand) and os.path.exists(os.path.join(cand, "aapt2.exe")):
            return cand
    return os.path.join(bt_root, "34.0.0")

BUILD_TOOLS = _pick_build_tools()
PLATFORM_JAR = os.path.join(SDK, "platforms", "android-35", "android.jar")
JDK = _first_existing([os.environ.get("JAVA_HOME")], r"D:\TOOL\jdk")

JAVA = os.path.join(JDK, "bin", "java.exe")
JAVAC = os.path.join(JDK, "bin", "javac.exe")
KEYTOOL = os.path.join(JDK, "bin", "keytool.exe")
AAPT2 = os.path.join(BUILD_TOOLS, "aapt2.exe")
ZIPALIGN = os.path.join(BUILD_TOOLS, "zipalign.exe")
D8_JAR = os.path.join(BUILD_TOOLS, "lib", "d8.jar")
APKSIGNER_JAR = os.path.join(BUILD_TOOLS, "lib", "apksigner.jar")

MIN_SDK, TARGET_SDK = "29", "34"
VERSION_CODE, VERSION_NAME = "2", "0.3.0"
# 签名库口令优先取环境变量 KS_PASS，避免弱口令明文写死在脚本里。
KS_PASS, KS_ALIAS = os.environ.get("KS_PASS") or "123456", "osintmobile"
KS_NAME = "osint-mobile.jks"
FINAL_NAME = "OsintMobile.apk"


def decode(b: bytes) -> str:
    for enc in ("utf-8", "gbk", "mbcs"):
        try:
            return b.decode(enc)
        except Exception:
            continue
    return b.decode("utf-8", "replace")


def run(cmd, cwd, quiet=False):
    printable = " ".join(cmd) if isinstance(cmd, list) else cmd
    if not quiet:
        print("  >", printable if len(printable) < 200 else printable[:200] + " ...")
    r = subprocess.run(cmd, cwd=cwd, stdout=subprocess.PIPE, stderr=subprocess.PIPE)
    out = (decode(r.stdout or b"") + decode(r.stderr or b"")).strip()
    if out and not quiet:
        tail = out if len(out) < 4000 else out[-4000:]
        for line in tail.splitlines():
            print("    " + line)
    if r.returncode != 0:
        raise SystemExit("\n[构建失败] 退出码 %d\n%s" % (r.returncode, out))
    return out


def step(n, total, title):
    print("\n[%d/%d] %s" % (n, total, title))


def collect_sources(stage_src):
    files = []
    for dirpath, _, names in os.walk(stage_src):
        for n in names:
            if n.endswith(".java"):
                files.append(os.path.join(dirpath, n))
    return files


def main():
    total = 8
    for p in (AAPT2, JAVAC, JAVA, PLATFORM_JAR):
        if not os.path.exists(p):
            raise SystemExit("缺少工具: %s" % p)

    # ASCII 暂存目录（避开中文路径导致原生工具打不开目录）
    stage = tempfile.mkdtemp(prefix="osintmobile_")
    out = os.path.join(stage, "out")
    classes = os.path.join(out, "classes")
    dex = os.path.join(out, "dex")
    os.makedirs(classes)
    os.makedirs(dex)

    try:
        step(1, total, "复制源码 / 资源 / 清单到暂存目录")
        shutil.copytree(os.path.join(ROOT, "res"), os.path.join(stage, "res"))
        shutil.copytree(os.path.join(ROOT, "src"), os.path.join(stage, "src"))
        shutil.copyfile(os.path.join(ROOT, "AndroidManifest.xml"),
                         os.path.join(stage, "AndroidManifest.xml"))
        print("    暂存: ", stage)

        step(2, total, "aapt2 compile 编译资源（图标等）")
        res_zip = os.path.join(out, "res.zip")
        run([AAPT2, "compile", "--dir", os.path.join(stage, "res"), "-o", res_zip], stage)

        step(3, total, "aapt2 link 生成基础 APK（清单 + 资源）")
        base_apk = os.path.join(out, "base.apk")
        link_cmd = [AAPT2, "link", "-o", base_apk, "-I", PLATFORM_JAR,
                    "--manifest", os.path.join(stage, "AndroidManifest.xml"),
                    "--min-sdk-version", MIN_SDK, "--target-sdk-version", TARGET_SDK,
                    "--version-code", VERSION_CODE, "--version-name", VERSION_NAME,
                    "-R", res_zip, "--auto-add-overlay"]
        run(link_cmd, stage)

        step(4, total, "javac 编译 Java 源码")
        stage_src = os.path.join(stage, "src")
        sources = collect_sources(stage_src)
        if not sources:
            raise SystemExit("src/ 下没有找到 .java 文件")
        for s in sources:
            print("    源码:", s)
        src_list = os.path.join(out, "sources.txt")
        with open(src_list, "w", encoding="utf-8") as fh:
            fh.write("\n".join(sources))
        run([JAVAC, "-encoding", "UTF-8", "-source", "1.8", "-target", "1.8",
             "-nowarn", "-classpath", PLATFORM_JAR, "-d", classes, "@" + src_list], stage)

        step(5, total, "d8 转换为 classes.dex")
        class_files = []
        for dirpath, _, names in os.walk(classes):
            for n in names:
                if n.endswith(".class"):
                    class_files.append(os.path.join(dirpath, n))
        if not class_files:
            raise SystemExit("javac 没有产出 class 文件")
        run([JAVA, "-cp", D8_JAR, "com.android.tools.r8.D8",
             "--release", "--min-api", MIN_SDK, "--lib", PLATFORM_JAR,
             "--output", dex] + class_files, stage)

        dex_file = os.path.join(dex, "classes.dex")
        if not os.path.exists(dex_file):
            raise SystemExit("d8 未生成 classes.dex")

        step(6, total, "把 dex 打包进 APK")
        unaligned = os.path.join(out, "unaligned.apk")
        aligned = os.path.join(out, "aligned.apk")
        shutil.copyfile(base_apk, unaligned)
        with zipfile.ZipFile(unaligned, "a", zipfile.ZIP_DEFLATED) as z:
            z.write(dex_file, "classes.dex")
        print("    APK 条目:", len(zipfile.ZipFile(unaligned).namelist()))

        step(7, total, "zipalign 对齐")
        run([ZIPALIGN, "-f", "4", unaligned, aligned], stage)

        step(8, total, "生成签名并签名 APK")
        ks_local = os.path.join(ROOT, KS_NAME)
        ks_stage = os.path.join(stage, KS_NAME)
        if os.path.exists(ks_local):
            shutil.copyfile(ks_local, ks_stage)
            print("    复用已有签名:", KS_NAME)
        else:
            run([KEYTOOL, "-genkeypair", "-keystore", ks_stage, "-alias", KS_ALIAS,
                 "-keyalg", "RSA", "-keysize", "2048", "-validity", "10000",
                 "-storetype", "JKS", "-storepass", KS_PASS, "-keypass", KS_PASS,
                 "-dname", "CN=OsintMobile,OU=Osint,O=Osint,L=Beijing,ST=Beijing,C=CN"], stage)
            shutil.copyfile(ks_stage, ks_local)

        signed = os.path.join(stage, FINAL_NAME)
        run([JAVA, "-cp", APKSIGNER_JAR, "com.android.apksigner.ApkSignerTool", "sign",
             "--ks", ks_stage, "--ks-key-alias", KS_ALIAS,
             "--ks-pass", "pass:" + KS_PASS, "--key-pass", "pass:" + KS_PASS,
             "--out", signed, aligned], stage)
        run([JAVA, "-cp", APKSIGNER_JAR, "com.android.apksigner.ApkSignerTool",
             "verify", "--print-certs", signed], stage)

        final_apk = os.path.join(ROOT, FINAL_NAME)
        shutil.copyfile(signed, final_apk)
        size = os.path.getsize(final_apk)
        print("\n构建完成")
        print("  产物 : %s" % final_apk)
        print("  大小 : %.2f MB (%d 字节)" % (size / 1024.0 / 1024.0, size))
    finally:
        shutil.rmtree(stage, ignore_errors=True)


if __name__ == "__main__":
    try:
        main()
    except SystemExit:
        raise
    except Exception as e:
        import traceback
        traceback.print_exc()
        sys.exit(1)

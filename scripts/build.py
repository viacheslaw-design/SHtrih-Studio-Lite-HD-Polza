"""Validate the site and build an unpackable Chromium extension."""
import hashlib
import json
import re
import subprocess
from pathlib import Path
from zipfile import ZIP_DEFLATED, ZipFile, ZipInfo

ROOT = Path(__file__).resolve().parents[1]
DIST = ROOT / "dist"


def read(name):
    return (ROOT / name).read_text(encoding="utf-8")


def require(condition, message):
    if not condition:
        raise SystemExit(message)


def collect(manifest):
    files = {"manifest.json", "editor.html", "LICENSE.md", manifest["background"]["service_worker"]}
    files.update(manifest["icons"].values())
    files.update(manifest["action"]["default_icon"].values())
    files.update(re.findall(r'<(?:script|link)\b[^>]*?(?:src|href)="([^"]+)"', read("editor.html")))
    pending = list(files)
    while pending:
        name = pending.pop()
        source = ROOT / name
        require(re.fullmatch(r'(?:[\w-]+\.(?:js|css)|icons/icon-\d+\.png|manifest\.json|editor\.html|LICENSE\.md)', name)
                and source.is_file() and source.resolve() == source, f"Invalid or missing asset: {name}")
        if name.endswith(".js"):
            subprocess.run(["node", "--check", str(source)], check=True)
            for dep in re.findall(r"""(?:\bfrom\s*|\bimport\s*\(?\s*)['"]\./([^'"]+)['"]""", read(name)):
                if dep not in files:
                    pending.append(dep)
                    files.add(dep)
    return sorted(files)


def main():
    manifest = json.loads(read("manifest.json"))
    version = manifest["version"]
    require(re.fullmatch(r"\d+\.\d+\.\d+", version), "Invalid version")
    require(f"BUILD_VERSION = '{version}'" in read("build-meta.js"), "Version mismatch")
    require(f"Polza Edition {version}</title>" in read("editor.html"), "Check editor title")
    site = read("index.html")
    require("static.cloudflareinsights.com" not in site, "Unexpected analytics injection")
    for anchor in re.findall(r'href="#([^"]+)"', site):
        require(f'id="{anchor}"' in site, f"Missing anchor: {anchor}")
    links = re.findall(r'href="([^"]+/releases/download/[^"]+)"', site)
    require(len(links) == 2 and len(set(links)) == 1 and links[0] in read("README.md"),
            "Check release links in README and index.html")
    files = collect(manifest)
    DIST.mkdir(exist_ok=True)
    output = DIST / f"SHtrih-Studio-Lite-HD-Polza-v{version}-extension.zip"
    with ZipFile(output, "w") as archive:
        for name in files:
            info = ZipInfo(name)
            info.create_system = 3
            info.external_attr = 0o100644 << 16
            archive.writestr(info, (ROOT / name).read_bytes(), ZIP_DEFLATED, compresslevel=9)
    with ZipFile(output) as archive:
        require(archive.testzip() is None and archive.namelist() == files, "Invalid ZIP")
    digest = hashlib.sha256(output.read_bytes()).hexdigest()
    output.with_suffix(".zip.sha256").write_text(f"{digest}  {output.name}\n", encoding="ascii")
    print(output.name, len(files), digest)


if __name__ == "__main__":
    main()
